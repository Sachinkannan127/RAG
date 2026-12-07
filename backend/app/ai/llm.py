from collections.abc import AsyncIterator
from openai import AsyncOpenAI, OpenAI
from app.core.config import settings

GROQ_BASE_URL = "https://api.groq.com/openai/v1"
DEFAULT_MODEL = "openai/gpt-oss-20b"
SYSTEM_PROMPT = "You are a helpful AI assistant. Answer the user's question clearly and concisely."


def _require_api_key() -> str:
    if not settings.GROQ_API_KEY:
        raise RuntimeError("GROQ_API_KEY is not configured in .env")
    return settings.GROQ_API_KEY


def _build_request_kwargs(question: str) -> dict:
    return {
        "model": DEFAULT_MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": question},
        ],
        "temperature": 0.3,
        "max_tokens": 500,
    }


def chat(question: str) -> str:
    """Return the full assistant reply for a question."""
    api_key = _require_api_key()
    with OpenAI(api_key=api_key, base_url=GROQ_BASE_URL) as client:
        response = client.chat.completions.create(**_build_request_kwargs(question))
    return response.choices[0].message.content or ""


async def create_chat_stream(question: str) -> AsyncIterator[str]:
    """Open a streaming Groq completion and yield text chunks as they arrive."""
    api_key = _require_api_key()
    client = AsyncOpenAI(api_key=api_key, base_url=GROQ_BASE_URL)
    try:
        stream = await client.chat.completions.create(
            **_build_request_kwargs(question),
            stream=True,
        )
    except Exception:
        await client.close()
        raise

    async def _token_generator() -> AsyncIterator[str]:
        try:
            async for chunk in stream:
                delta = chunk.choices[0].delta.content if chunk.choices else None
                if delta:
                    yield delta
        finally:
            await client.close()

    return _token_generator()
