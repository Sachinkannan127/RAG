from datetime import datetime, timezone
from typing import Any
from uuid import uuid4
from langgraph.store.memory import InMemoryStore
from pymongo import ASCENDING
from pymongo.collection import Collection
from app.core.config import settings
from app.core.database import create_mongo_client

_memory_store = InMemoryStore()
_hydrated_users: set[str] = set()
_mongo_collection: Collection | None = None

_NEGATIVE_PATTERNS = (
    "name not provided",
    "not provided",
    "unknown name",
    "no information available",
    "could not answer",
)


def memory_namespace(user_id: str = "default") -> tuple[str, ...]:
    cleaned = (user_id or "default").strip() or "default"
    return ("memories", cleaned)


def _get_mongo_collection() -> Collection | None:
    global _mongo_collection
    if not settings.MONGODB_URI:
        return None
    try:
        if _mongo_collection is None:
            client = create_mongo_client()
            col = client[settings.MONGODB_DB]["memories"]
            col.create_index([("user_id", ASCENDING), ("key", ASCENDING)], unique=True)
            _mongo_collection = col
        return _mongo_collection
    except Exception:
        return None


def extract_memory_text(value: Any) -> str:
    """Extract clean human-readable text from either LangMem or raw memory dict values."""
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, dict):
        inner = value.get("content")
        if isinstance(inner, dict):
            return str(inner.get("content") or inner.get("text") or "").strip()
        if isinstance(inner, str):
            return inner.strip()
        if "text" in value:
            return str(value["text"]).strip()
    return str(value or "").strip()


def is_placeholder_memory(value: Any) -> bool:
    text = extract_memory_text(value).lower()
    if not text:
        return True
    return any(pat in text for pat in _NEGATIVE_PATTERNS)


def ensure_hydrated(user_id: str = "default") -> None:
    """Load persisted memories for user_id from MongoDB Chatbot.memories into InMemoryStore once."""
    cleaned = (user_id or "default").strip() or "default"
    if cleaned in _hydrated_users:
        return
    _hydrated_users.add(cleaned)

    col = _get_mongo_collection()
    if col is None:
        return

    ns = memory_namespace(cleaned)
    try:
        for doc in col.find({"user_id": cleaned}):
            key = str(doc.get("key") or "")
            val = doc.get("value")
            if key and isinstance(val, dict) and not is_placeholder_memory(val):
                _memory_store.put(ns, key, val)
    except Exception:
        pass


def sync_namespace_to_mongo(user_id: str = "default") -> None:
    """Mirror the user's current InMemoryStore memories cleanly to MongoDB Chatbot.memories."""
    cleaned = (user_id or "default").strip() or "default"
    ns = memory_namespace(cleaned)
    items = list(_memory_store.search(ns, limit=500))

    # Prune any negative placeholder items created by LLM extraction
    valid_items: list[Any] = []
    for item in items:
        if is_placeholder_memory(item.value):
            _memory_store.delete(ns, item.key)
        else:
            valid_items.append(item)

    col = _get_mongo_collection()
    if col is None:
        return

    try:
        now = datetime.now(timezone.utc).isoformat()
        active_keys = [item.key for item in valid_items]
        for item in valid_items:
            col.update_one(
                {"user_id": cleaned, "key": item.key},
                {
                    "$set": {
                        "user_id": cleaned,
                        "key": item.key,
                        "value": item.value,
                        "updated_at": now,
                    }
                },
                upsert=True,
            )
        if active_keys:
            col.delete_many({"user_id": cleaned, "key": {"$nin": active_keys}})
        else:
            col.delete_many({"user_id": cleaned})
    except Exception:
        pass


def get_memory_store() -> InMemoryStore:
    """Return the shared LangGraph BaseStore backing LangMem tools and managers."""
    ensure_hydrated("default")
    return _memory_store


def serialize_memory_item(item: Any) -> dict[str, Any]:
    return {
        "key": item.key,
        "namespace": list(item.namespace),
        "value": item.value,
        "created_at": item.created_at.isoformat() if getattr(item, "created_at", None) else None,
        "updated_at": item.updated_at.isoformat() if getattr(item, "updated_at", None) else None,
        "score": getattr(item, "score", None),
    }


def list_memories(user_id: str = "default", limit: int = 50) -> list[dict[str, Any]]:
    """List persisted LangMem items for a user namespace."""
    ensure_hydrated(user_id)
    items = [
        item
        for item in _memory_store.search(memory_namespace(user_id), limit=limit)
        if not is_placeholder_memory(item.value)
    ]
    return [serialize_memory_item(item) for item in items]


def format_memories_prompt(user_id: str = "default", limit: int = 20) -> str:
    """Format stored LangMem facts as prompt context for automatic cross-turn recall."""
    memories = list_memories(user_id=user_id, limit=limit)
    if not memories:
        return ""
    lines = [f"- {extract_memory_text(m.get('value'))}" for m in memories]
    cleaned_lines = [line for line in lines if line != "- "]
    if not cleaned_lines:
        return ""
    return (
        "\n\nLong-term User Memory (LangMem — persisted facts across conversations):\n"
        + "\n".join(cleaned_lines)
        + "\nUse these remembered facts naturally when relevant (and call manage_memory if the user asks to remember, update, or forget information)."
    )


def search_memories(query: str, user_id: str = "default", limit: int = 10) -> list[dict[str, Any]]:
    """Search LangMem items using keyword/query matching."""
    ensure_hydrated(user_id)
    cleaned = query.strip()
    if not cleaned:
        return list_memories(user_id=user_id, limit=limit)
    items = [
        item
        for item in _memory_store.search(memory_namespace(user_id), query=cleaned, limit=limit)
        if not is_placeholder_memory(item.value)
    ]
    return [serialize_memory_item(item) for item in items]


def save_memory(content: str, user_id: str = "default", key: str | None = None) -> dict[str, Any]:
    """Directly create or update a memory entry in the shared LangMem store + MongoDB."""
    ensure_hydrated(user_id)
    cleaned = content.strip()
    if not cleaned:
        raise ValueError("Memory content cannot be empty.")
    mem_key = (key or "").strip() or str(uuid4())
    ns = memory_namespace(user_id)
    _memory_store.put(ns, mem_key, {"kind": "Memory", "content": {"content": cleaned}})
    sync_namespace_to_mongo(user_id)
    item = _memory_store.get(ns, mem_key)
    return serialize_memory_item(item) if item is not None else {
        "key": mem_key,
        "value": {"kind": "Memory", "content": {"content": cleaned}},
    }


def delete_memories(user_id: str = "default", key: str | None = None) -> int:
    """Delete a single memory key or clear all memories in a user namespace."""
    ensure_hydrated(user_id)
    ns = memory_namespace(user_id)
    if key and key.strip():
        _memory_store.delete(ns, key.strip())
        sync_namespace_to_mongo(user_id)
        return 1
    items = list(_memory_store.search(ns, limit=500))
    for item in items:
        _memory_store.delete(ns, item.key)
    sync_namespace_to_mongo(user_id)
    return len(items)
