import json
import time
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from app.ai.graph import describe_agent_graph, run_agent_structured, stream_agent_graph
from app.ai.llm import (
    ModelChoice,
    OutputFormat,
    StructuredAnswer,
    create_chat_stream,
)
from app.rag.pipeline import (
    build_rag_system_prompt,
    get_vector_store,
    ingest_file,
    ingest_text,
    retrieve_context,
)

router = APIRouter(prefix="/rag", tags=["RAG"])


class IngestTextRequest(BaseModel):
    text: str = Field(..., min_length=1)
    source: str = Field(default="inline", min_length=1)
    chunk_size: int = Field(default=1000, gt=0)
    chunk_overlap: int = Field(default=200, ge=0)
    replace_existing: bool = False


class SearchRequest(BaseModel):
    query: str = Field(..., min_length=1)
    top_k: int = Field(default=5, gt=0, le=50)
    source: str | None = None


@router.post("/ingest-file")
async def ingest_uploaded_file(
    file: UploadFile = File(...),
    chunk_size: int = Form(default=1000),
    chunk_overlap: int = Form(default=200),
    replace_existing: bool = Form(default=True),
):
    data = await file.read()
    filename = file.filename or "uploaded.txt"
    try:
        result = await run_in_threadpool(
            ingest_file,
            data,
            filename,
            chunk_size,
            chunk_overlap,
            None,
            replace_existing,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return {
        "source": result.source,
        "characters_extracted": result.characters_extracted,
        "chunks_created": result.chunks_created,
        "chunks_stored": result.chunks_stored,
    }


@router.post("/ingest-text")
async def ingest_raw_text(payload: IngestTextRequest):
    try:
        result = await run_in_threadpool(
            ingest_text,
            payload.text,
            payload.source,
            payload.chunk_size,
            payload.chunk_overlap,
            None,
            payload.replace_existing,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return {
        "source": result.source,
        "characters_extracted": result.characters_extracted,
        "chunks_created": result.chunks_created,
        "chunks_stored": result.chunks_stored,
    }


@router.post("/search")
async def search_documents(payload: SearchRequest):
    try:
        matches = await run_in_threadpool(
            retrieve_context,
            payload.query,
            payload.top_k,
            payload.source,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return {
        "query": payload.query,
        "count": len(matches),
        "results": [
            {
                "source": m.source,
                "chunk_index": m.chunk_index,
                "score": round(m.score, 4),
                "text": m.text,
                "metadata": m.metadata,
            }
            for m in matches
        ],
    }


@router.get("/sources")
async def list_rag_sources():
    try:
        sources = await run_in_threadpool(get_vector_store().list_sources)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {"sources": sources}


@router.delete("/sources/{source}")
async def delete_rag_source(source: str):
    try:
        deleted = await run_in_threadpool(get_vector_store().delete_source, source)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {"source": source, "deleted_chunks": deleted}


@router.post("/ask")
async def rag_ask(
    question: str,
    model: ModelChoice = ModelChoice.FAST,
    top_k: int = 5,
    source: str | None = None,
):
    try:
        matches = await run_in_threadpool(retrieve_context, question, top_k, source)
        rag_system_prompt = build_rag_system_prompt(matches)
        token_stream = await create_chat_stream(
            question,
            mode=model,
            system_prompt=rag_system_prompt,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return StreamingResponse(
        token_stream,
        media_type="text/plain; charset=utf-8",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


def _ndjson(payload: dict) -> str:
    return json.dumps(payload, ensure_ascii=False) + "\n"


@router.get("/graph")
async def get_rag_graph():
    """Return the compiled LangGraph workflow topology and Mermaid diagram."""
    return describe_agent_graph()


@router.post("/ask-structured", response_model=StructuredAnswer)
async def rag_ask_structured(
    question: str,
    model: ModelChoice = ModelChoice.FAST,
    top_k: int = 5,
    source: str | None = None,
    use_rag: bool = False,
    use_web_search: bool = False,
    use_code_tools: bool = False,
    use_memory: bool = False,
    session_id: str | None = None,
    user_id: str = "default",
):
    """Return a Pydantic-validated structured JSON answer executed via LangGraph."""
    if not question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    try:
        return await run_agent_structured(
            question=question,
            model=model,
            top_k=top_k,
            source=source,
            use_rag=use_rag,
            use_web_search=use_web_search,
            use_code_tools=use_code_tools,
            use_memory=use_memory,
            session_id=session_id,
            user_id=user_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.post("/ask-events")
async def rag_ask_events(
    question: str,
    model: ModelChoice = ModelChoice.FAST,
    top_k: int = 5,
    source: str | None = None,
    use_rag: bool = False,
    use_web_search: bool = False,
    use_code_tools: bool = False,
    use_memory: bool = False,
    output_format: OutputFormat = OutputFormat.MARKDOWN,
    session_id: str | None = None,
    user_id: str = "default",
):
    """Stream NDJSON reasoning steps, MongoDB context cards, tool calls, and tokens via LangGraph."""
    if not question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    async def event_stream():
        started = time.perf_counter()
        try:
            async for event in stream_agent_graph(
                question=question,
                model=model,
                top_k=top_k,
                source=source,
                use_rag=use_rag,
                use_web_search=use_web_search,
                use_code_tools=use_code_tools,
                use_memory=use_memory,
                output_format=output_format,
                session_id=session_id,
                user_id=user_id,
            ):
                yield _ndjson(event)

            yield _ndjson({
                "type": "done",
                "ms": round((time.perf_counter() - started) * 1000),
            })
        except Exception as exc:
            yield _ndjson({"type": "error", "detail": str(exc)})

    return StreamingResponse(
        event_stream(),
        media_type="application/x-ndjson; charset=utf-8",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
