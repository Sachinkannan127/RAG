from typing import Any
from fastapi import APIRouter, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from app.ai.code_tools import SUPPORTED_LANGUAGES, execute_code, execute_python_snippet
from app.ai.history import ChatHistoryStore
from app.ai.llm import ModelChoice, create_chat_stream
from app.ai.tools import run_keenable_search, run_tavily_search
from app.core.auth import resolve_request_user_id
from app.core.config import settings

router = APIRouter()
_history_store = ChatHistoryStore()


class SaveConversationRequest(BaseModel):
    session_id: str = Field(..., min_length=1)
    title: str | None = None
    messages: list[dict[str, Any]] = Field(default_factory=list)
    user_id: str | None = None


class RunPythonRequest(BaseModel):
    code: str = Field(..., min_length=1)


class RunCodeRequest(BaseModel):
    code: str = Field(..., min_length=1)
    language: str = Field(default="python")
    stdin: str = Field(default="")


@router.get("/")
async def landing_page():
    return {
        "message": "Welcome to LLM Backend API"
    }


@router.get("/health")
async def health():
    return {
        "status": "healthy"
    }


@router.post("/ask")
async def ask_question(
    question: str,
    model: ModelChoice = ModelChoice.FAST,
):
    try:
        token_stream = await create_chat_stream(question, mode=model)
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


@router.get("/chats", tags=["History"])
async def list_saved_chats(request: Request, limit: int = 30, user_id: str | None = None):
    owner_id = resolve_request_user_id(request, user_id)
    try:
        items = await run_in_threadpool(_history_store.list_conversations, limit, owner_id)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {"user_id": owner_id, "conversations": items}


@router.get("/chats/{session_id}", tags=["History"])
async def get_saved_chat(session_id: str, request: Request, user_id: str | None = None):
    owner_id = resolve_request_user_id(request, user_id)
    try:
        doc = await run_in_threadpool(_history_store.get_conversation, session_id, owner_id)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    if not doc:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return doc


@router.post("/chats/save", tags=["History"])
async def save_chat_messages(payload: SaveConversationRequest, request: Request):
    owner_id = resolve_request_user_id(request, payload.user_id)
    try:
        saved = await run_in_threadpool(
            _history_store.save_conversation,
            payload.session_id,
            payload.messages,
            payload.title,
            owner_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return saved


@router.delete("/chats/{session_id}", tags=["History"])
async def delete_saved_chat(session_id: str, request: Request, user_id: str | None = None):
    owner_id = resolve_request_user_id(request, user_id)
    try:
        deleted = await run_in_threadpool(_history_store.delete_conversation, session_id, owner_id)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {"session_id": session_id, "user_id": owner_id, "deleted": deleted}


@router.post("/tools/web-search", tags=["Tools"])
async def web_search_tool(
    query: str,
    max_results: int = 5,
    provider: str = "auto",
):
    """Search the live web via Tavily and/or KeenAble Search APIs."""
    cleaned = query.strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Query cannot be empty.")

    selected = provider.strip().lower()
    if selected not in {"auto", "tavily", "keenable"}:
        raise HTTPException(status_code=400, detail="Unsupported provider. Use 'auto', 'tavily', or 'keenable'.")

    try:
        use_tavily = selected == "tavily" or (selected == "auto" and bool(settings.TAVILY_API_KEY))
        if use_tavily:
            data = await run_tavily_search(query=cleaned, max_results=max_results)
            return {
                "query": cleaned,
                "provider": "tavily",
                "answer": data.get("answer", ""),
                "count": len(data.get("results", [])),
                "results": data.get("results", []),
            }

        results = await run_keenable_search(query=cleaned, max_results=max_results)
        return {
            "query": cleaned,
            "provider": "keenable",
            "answer": "",
            "count": len(results),
            "results": results,
        }
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.get("/tools/languages", tags=["Tools"])
async def list_supported_languages():
    """Return all programming languages supported by /tools/run-code."""
    return {"languages": SUPPORTED_LANGUAGES}


@router.post("/tools/run-code", tags=["Tools"])
async def multi_language_code_tool(payload: RunCodeRequest):
    """Compile and execute code across all supported programming languages."""
    try:
        return await run_in_threadpool(execute_code, payload.code, payload.language, payload.stdin)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.post("/tools/run-python", tags=["Tools"])
async def python_code_tool(payload: RunPythonRequest):
    """Run Python 3 snippet in an isolated subprocess without .env secrets."""
    try:
        return await run_in_threadpool(execute_python_snippet, payload.code)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
