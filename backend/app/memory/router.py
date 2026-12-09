from typing import Any
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from app.ai.llm import ModelChoice
from app.core.config import settings
from app.memory.manager import extract_memories
from app.memory.store import (
    delete_memories,
    list_memories,
    memory_namespace,
    save_memory,
    search_memories,
)

router = APIRouter(prefix="/memory", tags=["Memory (LangMem)"])


class MemorySearchRequest(BaseModel):
    query: str = Field(..., min_length=1)
    user_id: str = Field(default="default", min_length=1)
    limit: int = Field(default=10, gt=0, le=50)


class SaveMemoryRequest(BaseModel):
    content: str = Field(..., min_length=1)
    user_id: str = Field(default="default", min_length=1)
    key: str | None = None


class ExtractMemoryRequest(BaseModel):
    messages: list[dict[str, Any]] = Field(..., min_length=1)
    user_id: str = Field(default="default", min_length=1)
    model: ModelChoice = ModelChoice.APINEX


@router.get("/status")
async def memory_status(user_id: str = "default"):
    """Report LangMem store status and active APInex provider configuration."""
    return {
        "enabled": True,
        "provider": "Apinex",
        "model": settings.APINEX_MODEL,
        "base_url": settings.APINEX_BASE_URL,
        "api_key_configured": bool(settings.APINEX_API_KEY),
        "namespace": list(memory_namespace(user_id)),
        "stored_count": len(list_memories(user_id=user_id, limit=500)),
    }


@router.get("")
async def get_memories(user_id: str = "default", limit: int = 50):
    """List memories stored in LangMem for the given user_id."""
    items = list_memories(user_id=user_id, limit=limit)
    return {"user_id": user_id, "count": len(items), "memories": items}


@router.post("/search")
async def post_search_memories(payload: MemorySearchRequest):
    """Search memories stored in LangMem."""
    items = search_memories(query=payload.query, user_id=payload.user_id, limit=payload.limit)
    return {"query": payload.query, "count": len(items), "memories": items}


@router.post("/save")
async def post_save_memory(payload: SaveMemoryRequest):
    """Save a memory entry directly into the shared LangMem store."""
    try:
        saved = save_memory(content=payload.content, user_id=payload.user_id, key=payload.key)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"status": "saved", "memory": saved}


@router.post("/extract")
async def post_extract_memories(payload: ExtractMemoryRequest):
    """Extract and consolidate long-term memories from messages using APInex + LangMem."""
    try:
        extracted, provider_used, fallback_reason = await extract_memories(
            messages=payload.messages,
            user_id=payload.user_id,
            mode=payload.model,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"LangMem extraction failed: {exc}") from exc
    return {
        "requested_provider": payload.model.value,
        "provider": provider_used,
        "fallback_reason": fallback_reason,
        "user_id": payload.user_id,
        "extracted_count": len(extracted),
        "extracted": extracted,
        "memories": list_memories(user_id=payload.user_id, limit=50),
    }


@router.delete("")
async def delete_user_memories(user_id: str = "default", key: str | None = None):
    """Delete a specific memory key or clear all memories for a user_id."""
    deleted = delete_memories(user_id=user_id, key=key)
    return {"user_id": user_id, "deleted": deleted}
