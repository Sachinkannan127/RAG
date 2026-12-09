from typing import Any
import httpx
from app.core.config import settings

GROQ_TRANSCRIBE_URL = "https://api.groq.com/openai/v1/audio/transcriptions"
DEFAULT_STT_MODEL = "whisper-large-v3-turbo"
MAX_AUDIO_BYTES = 25 * 1024 * 1024  # 25 MB limit


async def transcribe_audio(
    audio_bytes: bytes,
    filename: str = "recording.webm",
    content_type: str = "audio/webm",
    language: str | None = None,
    prompt: str | None = None,
    model: str = DEFAULT_STT_MODEL,
) -> dict[str, Any]:
    """Transcribe audio bytes to text in Python via Groq Whisper STT."""
    if not audio_bytes:
        raise ValueError("Audio file cannot be empty.")
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise ValueError("Audio file exceeds 25 MB limit.")
    if not settings.GROQ_API_KEY:
        raise RuntimeError("GROQ_API_KEY is not configured in .env")

    form_data: dict[str, str] = {
        "model": model,
        "response_format": "verbose_json",
    }
    if language and language.strip():
        form_data["language"] = language.strip()
    if prompt and prompt.strip():
        form_data["prompt"] = prompt.strip()

    async with httpx.AsyncClient(timeout=45.0) as client:
        response = await client.post(
            GROQ_TRANSCRIBE_URL,
            headers={"Authorization": f"Bearer {settings.GROQ_API_KEY}"},
            data=form_data,
            files={"file": (filename or "recording.webm", audio_bytes, content_type or "audio/webm")},
        )
        response.raise_for_status()
        payload = response.json()

    return {
        "text": (payload.get("text") or "").strip(),
        "language": payload.get("language"),
        "duration": payload.get("duration"),
        "model": model,
        "bytes": len(audio_bytes),
    }
