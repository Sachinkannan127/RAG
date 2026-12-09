from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field
from app.ai.llm import ModelChoice
from app.core.config import settings
from app.evaluation.dataset import DEFAULT_DATASET_NAME, DEFAULT_EVAL_SAMPLES, sync_dataset
from app.evaluation.runner import get_langsmith_client, run_langsmith_evaluation

router = APIRouter(prefix="/evaluation", tags=["Evaluation"])


class RunEvaluationRequest(BaseModel):
    dataset_name: str = Field(default=DEFAULT_DATASET_NAME, min_length=1)
    experiment_prefix: str = Field(default="aetherrag-api", min_length=1)
    model: ModelChoice = ModelChoice.FAST
    judge_model: ModelChoice = ModelChoice.FAST
    use_rag: bool = True
    use_web_search: bool = False
    include_llm_judge: bool = True
    top_k: int = Field(default=5, gt=0, le=20)
    max_examples: int | None = Field(default=None, gt=0, le=50)
    max_concurrency: int = Field(default=2, gt=0, le=5)


@router.get("/status")
async def evaluation_status():
    """Verify LangSmith configuration, tracing flag, and API connectivity without leaking secrets."""
    configured = bool(settings.LANGSMITH_API_KEY)
    if not configured:
        return {
            "configured": False,
            "tracing_enabled": False,
            "project": settings.LANGSMITH_PROJECT,
            "endpoint": settings.LANGSMITH_ENDPOINT,
            "connected": False,
            "detail": "LANGSMITH_API_KEY is not set in backend/.env.",
        }

    try:
        client = get_langsmith_client()
        projects = await run_in_threadpool(lambda: list(client.list_projects(limit=5)))
        return {
            "configured": True,
            "tracing_enabled": settings.LANGSMITH_TRACING,
            "project": settings.LANGSMITH_PROJECT,
            "endpoint": settings.LANGSMITH_ENDPOINT,
            "connected": True,
            "projects_visible": [p.name for p in projects],
        }
    except Exception as exc:
        return {
            "configured": True,
            "tracing_enabled": settings.LANGSMITH_TRACING,
            "project": settings.LANGSMITH_PROJECT,
            "endpoint": settings.LANGSMITH_ENDPOINT,
            "connected": False,
            "detail": str(exc),
        }


@router.get("/dataset")
async def preview_evaluation_dataset():
    """Return the built-in benchmark examples synced into LangSmith."""
    return {
        "dataset_name": DEFAULT_DATASET_NAME,
        "count": len(DEFAULT_EVAL_SAMPLES),
        "examples": [
            {
                "question": s.question,
                "category": s.category,
                "expected_keywords": s.expected_keywords,
                "has_context": s.context is not None,
                "context_source": s.context_source if s.context is not None else None,
            }
            for s in DEFAULT_EVAL_SAMPLES
        ],
    }


@router.post("/dataset/sync")
async def sync_evaluation_dataset(dataset_name: str = DEFAULT_DATASET_NAME):
    """Create or update the benchmark dataset in LangSmith."""
    try:
        client = get_langsmith_client()
        dataset_id, total, added = await run_in_threadpool(sync_dataset, client, dataset_name)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"LangSmith dataset sync failed: {exc}") from exc

    return {
        "dataset_id": dataset_id,
        "dataset_name": dataset_name,
        "total_examples": total,
        "newly_added": added,
    }


@router.post("/run")
async def trigger_evaluation(payload: RunEvaluationRequest):
    """Run the LangSmith evaluation suite against AetherRAG and return metric summaries."""
    try:
        return await run_langsmith_evaluation(
            dataset_name=payload.dataset_name,
            experiment_prefix=payload.experiment_prefix,
            model=payload.model,
            judge_model=payload.judge_model,
            use_rag=payload.use_rag,
            use_web_search=payload.use_web_search,
            include_llm_judge=payload.include_llm_judge,
            top_k=payload.top_k,
            max_examples=payload.max_examples,
            max_concurrency=payload.max_concurrency,
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"LangSmith evaluation failed: {exc}") from exc
