from typing import Any
from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from app.ai.history import ChatHistoryStore
from app.ai.llm import ModelChoice, create_chat_stream
from app.ai.tools import run_keenable_search, run_tavily_search
from app.core.config import settings

router = APIRouter()
_history_store = ChatHistoryStore()


class SaveConversationRequest(BaseModel):
    session_id: str = Field(..., min_length=1)
    title: str | None = None
    messages: list[dict[str, Any]] = Field(default_factory=list)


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
async def list_saved_chats(limit: int = 30):
    try:
        items = await run_in_threadpool(_history_store.list_conversations, limit)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {"conversations": items}


@router.get("/chats/{session_id}", tags=["History"])
async def get_saved_chat(session_id: str):
    try:
        doc = await run_in_threadpool(_history_store.get_conversation, session_id)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    if not doc:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return doc


@router.post("/chats/save", tags=["History"])
async def save_chat_messages(payload: SaveConversationRequest):
    try:
        saved = await run_in_threadpool(
            _history_store.save_conversation,
            payload.session_id,
            payload.messages,
            payload.title,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return saved


@router.delete("/chats/{session_id}", tags=["History"])
async def delete_saved_chat(session_id: str):
    try:
        deleted = await run_in_threadpool(_history_store.delete_conversation, session_id)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    return {"session_id": session_id, "deleted": deleted}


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
