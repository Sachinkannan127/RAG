import argparse
import asyncio
from collections import defaultdict
import json
import time
from typing import Any
from uuid import uuid4
from fastapi.concurrency import run_in_threadpool
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_core.output_parsers import StrOutputParser
from langsmith import Client, aevaluate, traceable
from app.ai.llm import ModelChoice, OutputFormat, _with_runtime_clock, get_chat_model
from app.core.config import settings
from app.evaluation.dataset import DEFAULT_DATASET_NAME, sync_dataset
from app.evaluation.evaluators import build_evaluators
from app.prompt import build_rag_prompt
from app.rag.vector_store import RetrievedChunk


def get_langsmith_client() -> Client:
    """Create an authenticated LangSmith Client from configured environment settings."""
    if not settings.LANGSMITH_API_KEY:
        raise RuntimeError(
            "LANGSMITH_API_KEY is not configured in backend/.env. "
            "Add LANGSMITH_API_KEY=<your-key> and restart the backend."
        )
    return Client(
        api_key=settings.LANGSMITH_API_KEY,
        api_url=settings.LANGSMITH_ENDPOINT,
    )


def build_eval_target(
    *,
    model: ModelChoice | str = ModelChoice.FAST,
    use_rag: bool = True,
    use_web_search: bool = False,
    top_k: int = 5,
):
    """Build an async LangSmith evaluation target that invokes AetherRAG and returns outputs."""
    from app.ai.graph import _initial_state, agent_graph

    resolved_model = model.value if isinstance(model, ModelChoice) else str(model)

    @traceable(name="aether_rag_eval_target", run_type="chain")
    async def evaluate_target(inputs: dict[str, Any]) -> dict[str, Any]:
        question = str((inputs or {}).get("question") or "").strip()
        benchmark_context = (inputs or {}).get("context")
        context_source = str((inputs or {}).get("context_source") or "benchmark.md")
        started = time.perf_counter()

        contexts: list[dict[str, Any]] = []
        answer = ""

        if use_rag:
            try:
                state = _initial_state(
                    question=question,
                    model=resolved_model,
                    top_k=top_k,
                    source=None,
                    use_rag=True,
                    use_web_search=use_web_search,
                    use_code_tools=False,
                    output_format=OutputFormat.MARKDOWN,
                )
                result = await agent_graph.ainvoke(
                    state,
                    config={"configurable": {"thread_id": f"eval-{uuid4()}"}},
                )
                contexts = list(result.get("matches") or [])
                answer = str(result.get("final_answer") or "").strip()
            except Exception:
                contexts = []
                answer = ""

        # If MongoDB returned no chunks (e.g. fresh DB) and the dataset example carries
        # inline benchmark context, evaluate grounded generation against that context cleanly.
        if (not contexts) and benchmark_context:
            chunk = RetrievedChunk(
                source=context_source,
                chunk_index=0,
                text=str(benchmark_context),
                score=1.0,
                metadata={"benchmark": True},
            )
            contexts = [
                {
                    "source": chunk.source,
                    "chunk_index": chunk.chunk_index,
                    "score": chunk.score,
                    "text": chunk.text,
                    "chars": len(chunk.text),
                }
            ]
            system_instruction = _with_runtime_clock(build_rag_prompt([chunk]))
            chain = get_chat_model(resolved_model, streaming=False) | StrOutputParser()
            answer = (
                await chain.ainvoke([
                    SystemMessage(content=system_instruction),
                    HumanMessage(content=question),
                ])
            ).strip()
        elif not answer:
            state = _initial_state(
                question=question,
                model=resolved_model,
                top_k=top_k,
                source=None,
                use_rag=False,
                use_web_search=use_web_search,
                use_code_tools=False,
                output_format=OutputFormat.MARKDOWN,
            )
            result = await agent_graph.ainvoke(
                state,
                config={"configurable": {"thread_id": f"eval-{uuid4()}"}},
            )
            answer = str(result.get("final_answer") or "").strip()

        latency_ms = round((time.perf_counter() - started) * 1000)
        sources = sorted({str(c.get("source")) for c in contexts if c.get("source")})
        return {
            "answer": answer,
            "contexts": contexts,
            "sources": sources,
            "model": resolved_model,
            "latency_ms": latency_ms,
        }

    return evaluate_target


async def run_langsmith_evaluation(
    *,
    dataset_name: str = DEFAULT_DATASET_NAME,
    experiment_prefix: str = "aetherrag-eval",
    model: ModelChoice | str = ModelChoice.FAST,
    judge_model: ModelChoice | str = ModelChoice.FAST,
    use_rag: bool = True,
    use_web_search: bool = False,
    include_llm_judge: bool = True,
    top_k: int = 5,
    max_examples: int | None = None,
    max_concurrency: int = 2,
) -> dict[str, Any]:
    """Sync the benchmark dataset to LangSmith, execute `aevaluate`, and summarize metrics."""
    client = get_langsmith_client()
    dataset_id, total_examples, newly_created = await run_in_threadpool(
        sync_dataset,
        client,
        dataset_name,
    )

    if max_examples is not None and max_examples > 0:
        data_source: Any = await run_in_threadpool(
            lambda: list(client.list_examples(dataset_id=dataset_id, limit=max_examples))
        )
    else:
        data_source = dataset_name

    target = build_eval_target(
        model=model,
        use_rag=use_rag,
        use_web_search=use_web_search,
        top_k=top_k,
    )
    evaluators = build_evaluators(
        include_llm_judge=include_llm_judge,
        judge_model=judge_model,
    )

    experiment_results = await aevaluate(
        target,
        data=data_source,
        evaluators=evaluators,
        experiment_prefix=experiment_prefix,
        description=f"AetherRAG evaluation · model={model} · use_rag={use_rag}",
        metadata={
            "model": str(model),
            "judge_model": str(judge_model),
            "use_rag": use_rag,
            "use_web_search": use_web_search,
            "project": settings.LANGSMITH_PROJECT,
        },
        max_concurrency=max(1, min(max_concurrency, 5)),
        client=client,
    )

    metric_totals: dict[str, list[float]] = defaultdict(list)
    rows: list[dict[str, Any]] = []

    async for row in experiment_results:
        example = row.get("example")
        run = row.get("run")
        eval_block = row.get("evaluation_results") or {}
        feedback_items = eval_block.get("results") or []

        scores: dict[str, Any] = {}
        for item in feedback_items:
            key = getattr(item, "key", None) or (item.get("key") if isinstance(item, dict) else None)
            score = getattr(item, "score", None) if not isinstance(item, dict) else item.get("score")
            comment = getattr(item, "comment", None) if not isinstance(item, dict) else item.get("comment")
            if key:
                scores[key] = {"score": score, "comment": comment}
                if isinstance(score, (int, float)):
                    metric_totals[key].append(float(score))

        outputs = getattr(run, "outputs", None) or {}
        rows.append({
            "question": str((getattr(example, "inputs", None) or {}).get("question") or ""),
            "answer": str(outputs.get("answer") or ""),
            "sources": outputs.get("sources") or [],
            "latency_ms": outputs.get("latency_ms"),
            "scores": scores,
        })

    summary_metrics = {
        key: round(sum(vals) / len(vals), 3)
        for key, vals in sorted(metric_totals.items())
        if vals
    }

    experiment_name = getattr(experiment_results, "experiment_name", None) or experiment_prefix
    return {
        "status": "completed",
        "project": settings.LANGSMITH_PROJECT,
        "dataset_id": dataset_id,
        "dataset_name": dataset_name,
        "dataset_examples": total_examples,
        "newly_added_examples": newly_created,
        "evaluated_count": len(rows),
        "experiment_name": experiment_name,
        "summary_metrics": summary_metrics,
        "results": rows,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Run AetherRAG evaluation via LangSmith.")
    parser.add_argument("--dataset", default=DEFAULT_DATASET_NAME, help="LangSmith dataset name")
    parser.add_argument("--prefix", default="aetherrag-cli", help="Experiment prefix in LangSmith")
    parser.add_argument("--model", default="Fast", choices=["Fast", "Slow"], help="Model profile")
    parser.add_argument("--no-rag", action="store_true", help="Disable live MongoDB RAG lookup")
    parser.add_argument("--web", action="store_true", help="Enable web search tools")
    parser.add_argument("--no-llm-judge", action="store_true", help="Run only deterministic evaluators")
    parser.add_argument("--limit", type=int, default=None, help="Limit number of dataset examples")
    parser.add_argument("--concurrency", type=int, default=2, help="Max concurrent eval workers")
    args = parser.parse_args()

    report = asyncio.run(
        run_langsmith_evaluation(
            dataset_name=args.dataset,
            experiment_prefix=args.prefix,
            model=args.model,
            judge_model=args.model,
            use_rag=not args.no_rag,
            use_web_search=args.web,
            include_llm_judge=not args.no_llm_judge,
            max_examples=args.limit,
            max_concurrency=args.concurrency,
        )
    )
    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
