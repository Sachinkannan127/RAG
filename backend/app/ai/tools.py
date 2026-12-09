from datetime import datetime, timezone
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError, available_timezones
import httpx
from langchain_core.tools import tool
from pydantic import BaseModel, Field
from app.ai.code_tools import CODE_TOOLS
from app.core.config import settings

KEENABLE_SEARCH_URL = "https://api.keenable.ai/v1/search"
TAVILY_SEARCH_URL = "https://api.tavily.com/search"

TIMEZONE_ALIASES: dict[str, str] = {
    "utc": "UTC",
    "gmt": "UTC",
    "ist": "Asia/Kolkata",
    "india": "Asia/Kolkata",
    "chennai": "Asia/Kolkata",
    "mumbai": "Asia/Kolkata",
    "delhi": "Asia/Kolkata",
    "new delhi": "Asia/Kolkata",
    "bengaluru": "Asia/Kolkata",
    "bangalore": "Asia/Kolkata",
    "hyderabad": "Asia/Kolkata",
    "pune": "Asia/Kolkata",
    "kolkata": "Asia/Kolkata",
    "est": "America/New_York",
    "edt": "America/New_York",
    "new york": "America/New_York",
    "cst": "America/Chicago",
    "cdt": "America/Chicago",
    "mst": "America/Denver",
    "mdt": "America/Denver",
    "pst": "America/Los_Angeles",
    "pdt": "America/Los_Angeles",
    "san francisco": "America/Los_Angeles",
    "uk": "Europe/London",
    "bst": "Europe/London",
    "london": "Europe/London",
    "cet": "Europe/Berlin",
    "cest": "Europe/Berlin",
    "jst": "Asia/Tokyo",
    "japan": "Asia/Tokyo",
    "sgt": "Asia/Singapore",
    "aest": "Australia/Sydney",
    "aedt": "Australia/Sydney",
    "dubai": "Asia/Dubai",
    "uae": "Asia/Dubai",
}


class WebSearchInput(BaseModel):
    query: str = Field(..., description="Focused web search query")
    max_results: int = Field(default=5, ge=1, le=10, description="Maximum results to return")


class CurrentDateTimeInput(BaseModel):
    timezone_name: str = Field(
        default="UTC",
        description="IANA timezone name (e.g. 'Asia/Kolkata', 'America/New_York', 'UTC') or city/abbreviation (e.g. 'Chennai', 'IST').",
    )


class KnowledgeSearchInput(BaseModel):
    query: str = Field(..., description="Semantic query to search uploaded documents in MongoDB")
    top_k: int = Field(default=5, ge=1, le=15, description="Number of chunks to retrieve")


def _resolve_timezone(timezone_name: str) -> str:
    raw = (timezone_name or "UTC").strip()
    lowered = raw.lower()
    if lowered in TIMEZONE_ALIASES:
        return TIMEZONE_ALIASES[lowered]

    try:
        ZoneInfo(raw)
        return raw
    except ZoneInfoNotFoundError:
        pass

    slug = lowered.replace(" ", "_")
    for zone in sorted(available_timezones()):
        if zone.lower() == lowered or zone.lower().endswith(f"/{slug}"):
            return zone

    raise ValueError(
        f"Unknown timezone '{timezone_name}'. Use a valid IANA name such as 'Asia/Kolkata', 'America/New_York', or 'UTC'."
    )


@tool("get_current_datetime", args_schema=CurrentDateTimeInput)
def get_current_datetime(timezone_name: str = "UTC") -> str:
    """Get the exact current live date, day of week, and time for any timezone or city using the system real-time clock."""
    iana_name = _resolve_timezone(timezone_name)
    now_utc = datetime.now(timezone.utc)
    local_dt = now_utc.astimezone(ZoneInfo(iana_name))
    offset = local_dt.strftime("%z")
    formatted_offset = f"UTC{offset[:3]}:{offset[3:]}" if len(offset) == 5 else "UTC"
    tz_abbr = local_dt.tzname() or iana_name
    return (
        f"Requested: {timezone_name}\n"
        f"IANA Timezone: {iana_name} ({tz_abbr}, {formatted_offset})\n"
        f"Current Local Date & Time: {local_dt.strftime('%A, %B %d, %Y, %I:%M:%S %p')} ({local_dt.strftime('%H:%M:%S')})\n"
        f"ISO 8601: {local_dt.isoformat(timespec='seconds')}\n"
        f"Current UTC: {now_utc.strftime('%Y-%m-%d %H:%M:%S UTC')}"
    )


async def run_keenable_search(query: str, max_results: int = 5) -> list[dict[str, Any]]:
    """Query the KeenAble Web Search API and return normalized result items."""
    if not settings.KEENABLE_API_KEY:
        raise RuntimeError("KEENABLE_API_KEY is not configured in .env")

    async with httpx.AsyncClient(timeout=15.0) as client:
        response = await client.post(
            KEENABLE_SEARCH_URL,
            headers={
                "Content-Type": "application/json",
                "X-API-Key": settings.KEENABLE_API_KEY,
            },
            json={"query": query, "max_results": max_results},
        )
        response.raise_for_status()
        payload = response.json()

    results = payload.get("results", []) if isinstance(payload, dict) else []
    normalized: list[dict[str, Any]] = []
    for idx, item in enumerate(results):
        title = item.get("title") or "Untitled"
        url = item.get("url") or ""
        acquired_at = (item.get("acquired_at") or "").strip()
        snippet = (item.get("snippet") or item.get("description") or "").strip()
        if len(snippet) > 500:
            snippet = snippet[:500].rstrip() + "..."
        normalized.append(
            {
                "index": idx,
                "title": title,
                "url": url,
                "acquired_at": acquired_at,
                "snippet": snippet,
            }
        )
    return normalized


@tool("keenable_web_search", args_schema=WebSearchInput)
async def keenable_web_search(query: str, max_results: int = 5) -> str:
    """Search the web using KeenAble for broad web snippets and supplementary results. Do NOT use for current clock time or today's date (use get_current_datetime instead)."""
    items = await run_keenable_search(query=query, max_results=max_results)
    if not items:
        return "No web search results found."

    lines = [
        f"[{i['index'] + 1}] {i['title']}\nURL: {i['url']}"
        + (f"\nCrawled: {i['acquired_at']}" if i.get("acquired_at") else "")
        + f"\nSnippet: {i['snippet']}"
        for i in items
    ]
    return "\n\n".join(lines)


async def run_tavily_search(
    query: str,
    max_results: int = 5,
    search_depth: str = "basic",
) -> dict[str, Any]:
    """Query the Tavily Search API and return normalized results plus optional answer."""
    if not settings.TAVILY_API_KEY:
        raise RuntimeError("TAVILY_API_KEY is not configured in .env")

    async with httpx.AsyncClient(timeout=15.0) as client:
        response = await client.post(
            TAVILY_SEARCH_URL,
            headers={"Content-Type": "application/json"},
            json={
                "api_key": settings.TAVILY_API_KEY,
                "query": query,
                "max_results": max_results,
                "search_depth": search_depth,
                "include_answer": True,
            },
        )
        response.raise_for_status()
        payload = response.json()

    results = payload.get("results", []) if isinstance(payload, dict) else []
    normalized: list[dict[str, Any]] = []
    for idx, item in enumerate(results):
        title = item.get("title") or "Untitled"
        url = item.get("url") or ""
        snippet = (item.get("content") or item.get("snippet") or "").strip()
        if len(snippet) > 500:
            snippet = snippet[:500].rstrip() + "..."
        normalized.append(
            {
                "index": idx,
                "title": title,
                "url": url,
                "score": item.get("score"),
                "snippet": snippet,
            }
        )
    return {
        "answer": (payload.get("answer") or "").strip() if isinstance(payload, dict) else "",
        "results": normalized,
    }


@tool("tavily_web_search", args_schema=WebSearchInput)
async def tavily_web_search(query: str, max_results: int = 5) -> str:
    """Search the live web using Tavily AI Search for up-to-date facts, docs, release versions, news, and cited sources. Prefer as primary web search. Do NOT use for current clock time or today's date."""
    data = await run_tavily_search(query=query, max_results=max_results)
    items = data.get("results", [])
    answer = data.get("answer", "")
    if not items and not answer:
        return "No web search results found via Tavily."

    sections: list[str] = []
    if answer:
        sections.append(f"Tavily Summary: {answer}")
    for i in items:
        score_str = f" (score: {i['score']:.2f})" if isinstance(i.get("score"), (int, float)) else ""
        sections.append(
            f"[{i['index'] + 1}] {i['title']}{score_str}\nURL: {i['url']}\nSnippet: {i['snippet']}"
        )
    return "\n\n".join(sections)


@tool("search_knowledge_base", args_schema=KnowledgeSearchInput)
def search_knowledge_base(query: str, top_k: int = 5) -> str:
    """Search the user's uploaded documents stored in MongoDB Atlas Chatbot.documents."""
    from app.rag.pipeline import get_retriever

    docs = get_retriever(top_k=top_k).invoke(query)
    if not docs:
        return "No matching documents found in the MongoDB knowledge base."

    lines = [
        f"[{idx + 1}] (source: {d.metadata.get('source', 'unknown')}, "
        f"chunk: {d.metadata.get('chunk_index', 0)}, score: {d.metadata.get('score', 0)})\n{d.page_content}"
        for idx, d in enumerate(docs)
    ]
    return "\n\n".join(lines)


def get_available_tools(
    enable_web_search: bool = True,
    enable_rag_search: bool = False,
    enable_code_tools: bool = False,
    enable_memory_tools: bool = False,
    user_id: str = "default",
) -> list[Any]:
    """Return enabled LangChain tools for agentic tool calling."""
    tools: list[Any] = []
    if enable_web_search or enable_rag_search or enable_code_tools:
        tools.append(get_current_datetime)
    if enable_web_search and settings.TAVILY_API_KEY:
        tools.append(tavily_web_search)
    if enable_web_search and settings.KEENABLE_API_KEY:
        tools.append(keenable_web_search)
    if enable_code_tools:
        tools.extend(CODE_TOOLS)
    if enable_rag_search:
        tools.append(search_knowledge_base)
    if enable_memory_tools:
        from app.memory import get_memory_tools

        tools.extend(get_memory_tools(user_id=user_id))
    return tools
