import asyncio
import json
import re
import time
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from app.ai.llm import (
    ModelChoice,
    OutputFormat,
    StructuredAnswer,
    chat_structured,
    create_chat_stream,
    run_with_tools,
    stream_messages,
    structured_from_messages,
)
from app.ai.tools import get_available_tools
from app.rag.embedder import embed_query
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


@router.post("/ask-structured", response_model=StructuredAnswer)
async def rag_ask_structured(
    question: str,
    model: ModelChoice = ModelChoice.FAST,
    top_k: int = 5,
    source: str | None = None,
    use_rag: bool = False,
):
    """Return a Pydantic-validated structured JSON answer grounded in MongoDB RAG."""
    if not question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    try:
        system_prompt: str | None = None
        if use_rag:
            matches = await run_in_threadpool(retrieve_context, question, top_k, source)
            system_prompt = build_rag_system_prompt(matches)
        return await chat_structured(question, mode=model, system_prompt=system_prompt)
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
    output_format: OutputFormat = OutputFormat.MARKDOWN,
):
    """Stream NDJSON reasoning steps, retrieved MongoDB context cards, tool calls, and answer tokens/JSON."""
    if not question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    async def event_stream():
        started = time.perf_counter()
        system_prompt: str | None = None
        events_queue: list[dict] = []

        async def collect_event(evt: dict) -> None:
            events_queue.append(evt)

        try:
            if use_rag:
                yield _ndjson({
                    "type": "step",
                    "step": "embed",
                    "label": "Embedding query · gemini-embedding-001",
                    "status": "running",
                })
                t0 = time.perf_counter()
                query_vec = await run_in_threadpool(embed_query, question)
                yield _ndjson({
                    "type": "step",
                    "step": "embed",
                    "label": "Embedded query · 3072 dims",
                    "status": "completed",
                    "ms": round((time.perf_counter() - t0) * 1000),
                })

                yield _ndjson({
                    "type": "step",
                    "step": "search",
                    "label": "Searching MongoDB Chatbot.documents",
                    "status": "running",
                })
                t1 = time.perf_counter()
                matches = await run_in_threadpool(
                    get_vector_store().similarity_search,
                    query_vec,
                    top_k,
                    source,
                )
                yield _ndjson({
                    "type": "step",
                    "step": "search",
                    "label": f"Retrieved {len(matches)} context chunks",
                    "status": "completed",
                    "ms": round((time.perf_counter() - t1) * 1000),
                })
                yield _ndjson({
                    "type": "context",
                    "matches": [
                        {
                            "source": m.source,
                            "chunk_index": m.chunk_index,
                            "score": round(m.score, 4),
                            "text": m.text,
                            "chars": len(m.text),
                        }
                        for m in matches
                    ],
                })
                system_prompt = build_rag_system_prompt(matches)

            tools = get_available_tools(
                enable_web_search=use_web_search,
                enable_rag_search=False,
            )

            engine_label = "Groq (gpt-oss-20b)" if model == ModelChoice.FAST else "Gemini (3.5 Flash)"
            if tools:
                yield _ndjson({
                    "type": "step",
                    "step": "tools_check",
                    "label": "Checking web search tools (Tavily & KeenAble)",
                    "status": "running",
                })
                prepared_messages, final_answer = await run_with_tools(
                    question=question,
                    tools=tools,
                    mode=model,
                    system_prompt=system_prompt,
                    on_event=collect_event,
                )
                for evt in events_queue:
                    yield _ndjson(evt)
                yield _ndjson({
                    "type": "step",
                    "step": "tools_check",
                    "label": "Tool execution complete" if events_queue else "Answered directly without web search",
                    "status": "completed",
                })

                yield _ndjson({
                    "type": "step",
                    "step": "generate",
                    "label": f"Generating {output_format.value} · {model.value} ({engine_label})",
                    "status": "running",
                })
                t2 = time.perf_counter()
                if output_format == OutputFormat.JSON:
                    structured = await structured_from_messages(prepared_messages, mode=model)
                    yield _ndjson({"type": "structured", "data": structured.model_dump()})
                elif final_answer:
                    for word_chunk in re.findall(r"\S+\s*", final_answer):
                        yield _ndjson({"type": "token", "text": word_chunk})
                        await asyncio.sleep(0.015)
                else:
                    async for chunk in stream_messages(prepared_messages, mode=model):
                        yield _ndjson({"type": "token", "text": chunk})
            else:
                yield _ndjson({
                    "type": "step",
                    "step": "generate",
                    "label": f"Generating {output_format.value} · {model.value} ({engine_label})",
                    "status": "running",
                })
                t2 = time.perf_counter()

                if output_format == OutputFormat.JSON:
                    structured = await chat_structured(
                        question,
                        mode=model,
                        system_prompt=system_prompt,
                    )
                    yield _ndjson({"type": "structured", "data": structured.model_dump()})
                else:
                    token_stream = await create_chat_stream(
                        question,
                        mode=model,
                        system_prompt=system_prompt,
                    )
                    async for chunk in token_stream:
                        yield _ndjson({"type": "token", "text": chunk})

            yield _ndjson({
                "type": "step",
                "step": "generate",
                "label": f"Generated {output_format.value} · {model.value} ({engine_label})",
                "status": "completed",
                "ms": round((time.perf_counter() - t2) * 1000),
            })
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
