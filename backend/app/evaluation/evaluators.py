import json
import re
from typing import Any
from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field
from app.ai.llm import ModelChoice, get_chat_model


class JudgeVerdict(BaseModel):
    """Structured score returned by LLM-as-judge evaluators."""

    score: float = Field(..., ge=0.0, le=1.0, description="Quality score between 0.0 and 1.0")
    reasoning: str = Field(..., description="One or two concise sentences explaining the score")


def answer_non_empty(outputs: dict[str, Any]) -> dict[str, Any]:
    """Verify the pipeline returned a meaningful non-empty response."""
    answer = str((outputs or {}).get("answer") or "").strip()
    if not answer:
        return {"key": "answer_non_empty", "score": 0.0, "comment": "Empty answer returned."}
    score = 1.0 if len(answer) >= 20 else 0.5
    return {
        "key": "answer_non_empty",
        "score": score,
        "comment": f"Answer length: {len(answer)} chars.",
    }


def keyword_coverage(
    outputs: dict[str, Any],
    reference_outputs: dict[str, Any],
) -> dict[str, Any]:
    """Check what fraction of expected reference keywords appear in the generated answer."""
    expected = [
        str(k).strip()
        for k in ((reference_outputs or {}).get("expected_keywords") or [])
        if str(k).strip()
    ]
    if not expected:
        return {
            "key": "keyword_coverage",
            "score": 1.0,
            "comment": "No expected keywords configured for this example.",
        }

    answer = str((outputs or {}).get("answer") or "").lower()
    matched = [kw for kw in expected if kw.lower() in answer]
    ratio = round(len(matched) / len(expected), 3)
    missing = [kw for kw in expected if kw.lower() not in answer]
    comment = f"Matched {len(matched)}/{len(expected)}" + (f" (missing: {', '.join(missing)})" if missing else "")
    return {
        "key": "keyword_coverage",
        "score": ratio,
        "comment": comment,
    }


def retrieval_grounding(
    inputs: dict[str, Any],
    outputs: dict[str, Any],
) -> dict[str, Any]:
    """Check whether context-expecting queries received retrieved/injected evidence."""
    contexts = (outputs or {}).get("contexts") or []
    expects_context = bool((inputs or {}).get("context")) or (inputs or {}).get("category") == "rag_grounding"
    if not expects_context:
        return {
            "key": "retrieval_grounding",
            "score": 1.0 if contexts else 0.8,
            "comment": f"{len(contexts)} context chunks attached (optional for this category).",
        }
    if not contexts:
        return {
            "key": "retrieval_grounding",
            "score": 0.0,
            "comment": "Expected RAG context chunks, but none were retrieved.",
        }
    return {
        "key": "retrieval_grounding",
        "score": 1.0,
        "comment": f"Grounded against {len(contexts)} context chunk(s).",
    }


async def _run_judge(
    *,
    metric_key: str,
    rubric: str,
    user_payload: str,
    judge_model: ModelChoice | str,
) -> dict[str, Any]:
    llm = get_chat_model(judge_model, streaming=False)
    messages = [
        SystemMessage(
            content=(
                f"{rubric}\n\n"
                "Respond ONLY with valid JSON matching: "
                '{"score": <float between 0.0 and 1.0>, "reasoning": "<concise explanation>"}'
            )
        ),
        HumanMessage(content=user_payload),
    ]
    try:
        structured = llm.with_structured_output(JudgeVerdict, method="json_mode")
        verdict = await structured.ainvoke(messages)
        return {
            "key": metric_key,
            "score": round(float(verdict.score), 3),
            "comment": verdict.reasoning.strip(),
        }
    except Exception:
        try:
            raw = await llm.ainvoke(messages)
            text = str(getattr(raw, "content", "") or "")
            match = re.search(r"\{.*\}", text, re.DOTALL)
            if not match:
                raise ValueError("Judge response did not contain JSON.")
            parsed = JudgeVerdict.model_validate(json.loads(match.group(0)))
            return {
                "key": metric_key,
                "score": round(float(parsed.score), 3),
                "comment": parsed.reasoning.strip(),
            }
        except Exception as exc:
            return {
                "key": metric_key,
                "score": None,
                "comment": f"Judge evaluation skipped: {exc}",
            }


def make_correctness_evaluator(judge_model: ModelChoice | str = ModelChoice.FAST):
    """Build an async LLM-as-judge evaluator scoring factual correctness against reference_answer."""

    async def correctness_judge(
        inputs: dict[str, Any],
        outputs: dict[str, Any],
        reference_outputs: dict[str, Any],
    ) -> dict[str, Any]:
        question = str((inputs or {}).get("question") or "")
        answer = str((outputs or {}).get("answer") or "")
        reference = str((reference_outputs or {}).get("reference_answer") or "")
        if not reference:
            return {"key": "correctness", "score": None, "comment": "No reference answer provided."}
        return await _run_judge(
            metric_key="correctness",
            rubric=(
                "You are grading factual correctness of an AI assistant's answer against a reference answer. "
                "Score 1.0 if all key facts match without contradictions, 0.5 if partially correct, 0.0 if wrong."
            ),
            user_payload=(
                f"Question:\n{question}\n\n"
                f"Reference Answer:\n{reference}\n\n"
                f"Model Answer:\n{answer}"
            ),
            judge_model=judge_model,
        )

    return correctness_judge


def make_faithfulness_evaluator(judge_model: ModelChoice | str = ModelChoice.FAST):
    """Build an async LLM-as-judge evaluator verifying answers stay grounded in retrieved contexts."""

    async def faithfulness_judge(
        inputs: dict[str, Any],
        outputs: dict[str, Any],
    ) -> dict[str, Any]:
        question = str((inputs or {}).get("question") or "")
        answer = str((outputs or {}).get("answer") or "")
        contexts = (outputs or {}).get("contexts") or []
        if not contexts:
            return {
                "key": "faithfulness",
                "score": None,
                "comment": "No context chunks present; faithfulness check skipped.",
            }
        formatted_context = "\n\n---\n\n".join(str(c.get("text", c)) for c in contexts)
        return await _run_judge(
            metric_key="faithfulness",
            rubric=(
                "You are grading RAG faithfulness (groundedness). Check whether every factual claim in Model Answer "
                "is supported by the Provided Context (or honest refusal if context lacks the answer). "
                "Score 1.0 for fully grounded answers and 0.0 for fabricated claims contradicting or absent from context."
            ),
            user_payload=(
                f"Question:\n{question}\n\n"
                f"Provided Context:\n{formatted_context}\n\n"
                f"Model Answer:\n{answer}"
            ),
            judge_model=judge_model,
        )

    return faithfulness_judge


def make_relevance_evaluator(judge_model: ModelChoice | str = ModelChoice.FAST):
    """Build an async LLM-as-judge evaluator grading answer relevance and completeness."""

    async def relevance_judge(
        inputs: dict[str, Any],
        outputs: dict[str, Any],
    ) -> dict[str, Any]:
        question = str((inputs or {}).get("question") or "")
        answer = str((outputs or {}).get("answer") or "")
        return await _run_judge(
            metric_key="relevance",
            rubric=(
                "You are grading answer relevance to the user's question. "
                "Score 1.0 if directly helpful, clear, and complete—or if the model honestly states the provided context "
                "lacks the requested details when context is insufficient. Score 0.5 if partially off-topic; 0.0 if irrelevant."
            ),
            user_payload=f"Question:\n{question}\n\nModel Answer:\n{answer}",
            judge_model=judge_model,
        )

    return relevance_judge


def build_evaluators(
    *,
    include_llm_judge: bool = True,
    judge_model: ModelChoice | str = ModelChoice.FAST,
) -> list[Any]:
    """Assemble deterministic + optional LLM-as-judge evaluators for LangSmith aevaluate()."""
    evaluators: list[Any] = [
        answer_non_empty,
        keyword_coverage,
        retrieval_grounding,
    ]
    if include_llm_judge:
        evaluators.extend([
            make_correctness_evaluator(judge_model=judge_model),
            make_faithfulness_evaluator(judge_model=judge_model),
            make_relevance_evaluator(judge_model=judge_model),
        ])
    return evaluators
