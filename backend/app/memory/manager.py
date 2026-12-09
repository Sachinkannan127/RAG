import json
import re
import time
from typing import Any
from uuid import uuid4
from langchain_core.messages import HumanMessage, SystemMessage
import langmem
from app.ai.llm import ModelChoice, get_chat_model
from app.memory.store import (
    ensure_hydrated,
    get_memory_store,
    is_placeholder_memory,
    memory_namespace,
    sync_namespace_to_mongo,
)

LANGMEM_INSTRUCTIONS = (
    "You manage long-term user memory across conversations. "
    "Extract ONLY concrete, positive facts explicitly shared by the user (name, role, preferences, stack, projects, "
    "or explicit remember/forget instructions). Consolidate duplicates cleanly. "
    "NEVER record negative absences or meta-notes like 'name not provided', 'information missing', or 'assistant could not answer'."
)

_APINEX_COOLDOWN_SECONDS = 60.0
_apinex_blocked_until = 0.0
_apinex_last_reason = ""


def get_langmem_model(mode: ModelChoice | str = ModelChoice.APINEX):
    """Return the LLM configured for LangMem extraction (defaults to APInex)."""
    return get_chat_model(mode, streaming=False)


def get_memory_manager(
    user_id: str = "default",
    mode: ModelChoice | str = ModelChoice.APINEX,
):
    """Build a LangMem MemoryStoreManager backed by the configured LLM and shared store."""
    ensure_hydrated(user_id)
    return langmem.create_memory_store_manager(
        get_langmem_model(mode),
        instructions=LANGMEM_INSTRUCTIONS,
        store=get_memory_store(),
        namespace=memory_namespace(user_id),
        enable_inserts=True,
        enable_deletes=True,
    )


def get_memory_tools(user_id: str = "default") -> list[Any]:
    """Return LangMem manage_memory and search_memory agent tools bound to the shared store."""
    ensure_hydrated(user_id)
    ns = memory_namespace(user_id)
    store = get_memory_store()
    return [
        langmem.create_manage_memory_tool(
            namespace=ns,
            store=store,
            instructions=(
                "Proactively call manage_memory when the user shares their name, identity, preferences, "
                "project details, or asks to remember/update/delete a fact."
            ),
        ),
        langmem.create_search_memory_tool(namespace=ns, store=store),
    ]


async def _extract_with_direct_json(
    *,
    messages: list[dict[str, Any]],
    user_id: str,
    mode: ModelChoice | str,
) -> list[dict[str, Any]]:
    """Single-shot JSON memory extraction fallback for providers without trustcall tool-call support."""
    llm = get_chat_model(mode, streaming=False)
    transcript = "\n".join(
        f"{m.get('role', 'user')}: {m.get('content', '')}" for m in messages
    )
    prompt = [
        SystemMessage(
            content=(
                f"{LANGMEM_INSTRUCTIONS}\n\n"
                'Return ONLY JSON: {"memories": ["fact 1"]}. Return {"memories": []} if the user shared no durable facts.'
            )
        ),
        HumanMessage(content=transcript),
    ]
    raw = await llm.ainvoke(prompt)
    text = str(getattr(raw, "content", "") or "")
    match = re.search(r"\{.*\}", text, re.DOTALL)
    facts: list[str] = []
    if match:
        parsed = json.loads(match.group(0))
        if isinstance(parsed.get("memories"), list):
            facts = [str(x).strip() for x in parsed["memories"] if str(x).strip()]

    store = get_memory_store()
    ns = memory_namespace(user_id)
    saved_items: list[dict[str, Any]] = []
    for fact in facts:
        val = {"kind": "Memory", "content": {"content": fact}}
        if is_placeholder_memory(val):
            continue
        key = str(uuid4())
        store.put(ns, key, val)
        saved_items.append({"key": key, "value": val})
    sync_namespace_to_mongo(user_id)
    return saved_items


def _serialize_extracted_items(result: Any) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for item in result or []:
        val = getattr(item, "value", None) if not isinstance(item, dict) else item.get("value", item)
        if is_placeholder_memory(val):
            continue
        items.append({
            "key": getattr(item, "key", None) or (item.get("key") if isinstance(item, dict) else None),
            "value": val,
        })
    return items


async def extract_memories(
    messages: list[dict[str, Any]],
    user_id: str = "default",
    mode: ModelChoice | str = ModelChoice.APINEX,
    fallback_on_quota: bool = True,
) -> tuple[list[dict[str, Any]], str, str | None]:
    """Run APInex-backed LangMem extraction (with JSON & Fast fallbacks on tool/rate-limit errors).

    Returns (extracted_items, provider_used, fallback_reason).
    """
    global _apinex_blocked_until, _apinex_last_reason

    if not messages:
        raise ValueError("messages cannot be empty.")

    ensure_hydrated(user_id)
    store = get_memory_store()
    ns = memory_namespace(user_id)
    # Normalize any raw manage_memory/save_memory entries so MemoryStoreManager always sees 'kind'
    for existing in list(store.search(ns, limit=200)):
        val = existing.value
        if is_placeholder_memory(val):
            store.delete(ns, existing.key)
        elif isinstance(val, dict) and "kind" not in val:
            normalized = {"kind": "Memory", "content": val if "content" in val else {"content": str(val)}}
            store.put(ns, existing.key, normalized)

    resolved = mode.value if isinstance(mode, ModelChoice) else str(mode)
    invoke_config = {"configurable": {"langgraph_user_id": user_id}, "recursion_limit": 8}

    # Fast-path fallback if APInex hit 402/429 in the last 60s so UI memory stays responsive
    now = time.monotonic()
    if fallback_on_quota and resolved.lower() == "apinex" and now < _apinex_blocked_until:
        manager = get_memory_manager(user_id=user_id, mode=ModelChoice.FAST)
        result = await manager.ainvoke({"messages": messages}, config=invoke_config)
        sync_namespace_to_mongo(user_id)
        return _serialize_extracted_items(result), ModelChoice.FAST.value, _apinex_last_reason

    try:
        manager = get_memory_manager(user_id=user_id, mode=mode)
        result = await manager.ainvoke({"messages": messages}, config=invoke_config)
        sync_namespace_to_mongo(user_id)
        return _serialize_extracted_items(result), resolved, None
    except Exception as exc:
        err_text = str(exc)
        if not (fallback_on_quota and resolved.lower() == "apinex"):
            raise

        is_quota_or_billing = any(code in err_text for code in ("402", "429", "Top up", "Rate limit", "timed out"))
        if not is_quota_or_billing:
            try:
                items = await _extract_with_direct_json(messages=messages, user_id=user_id, mode=mode)
                return items, resolved, None
            except Exception as direct_exc:
                err_text = f"{err_text} | direct_json: {direct_exc}"

        _apinex_blocked_until = time.monotonic() + _APINEX_COOLDOWN_SECONDS
        _apinex_last_reason = err_text

        manager = get_memory_manager(user_id=user_id, mode=ModelChoice.FAST)
        result = await manager.ainvoke({"messages": messages}, config=invoke_config)
        sync_namespace_to_mongo(user_id)
        return _serialize_extracted_items(result), ModelChoice.FAST.value, err_text
