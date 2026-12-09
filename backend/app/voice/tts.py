import base64
import io
import re
import wave
import httpx
from app.core.config import settings

DEFAULT_TTS_MODEL = "gemini-3.8-flash-tts"
FALLBACK_TTS_MODELS = ("gemini-3.8-flash-lite-tts", "gemini-2.5-flash-preview-tts")
DEFAULT_TTS_VOICE = "Kore"
AVAILABLE_VOICES = ("Kore", "Puck", "Charon", "Fenrir", "Aoede", "Zephyr")
GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"


def clean_text_for_speech(text: str, max_chars: int = 1200) -> str:
    """Convert Markdown text into natural spoken prose capped cleanly at max_chars."""
    cleaned = text or ""
    cleaned = re.sub(r"```[\s\S]*?```", " Code snippet omitted. ", cleaned)
    cleaned = re.sub(r"`([^`]+)`", r"\1", cleaned)
    cleaned = re.sub(r"!\[[^\]]*\]\([^)]+\)", "", cleaned)
    cleaned = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", cleaned)
    cleaned = re.sub(r"https?://\S+", "", cleaned)
    cleaned = re.sub(r"^#{1,6}\s+", "", cleaned, flags=re.MULTILINE)
    cleaned = re.sub(r"[*_~>|]+", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if len(cleaned) > max_chars:
        truncated = cleaned[:max_chars].rsplit(" ", 1)[0]
        cleaned = f"{truncated}..."
    return cleaned


def pcm16_to_wav(pcm_bytes: bytes, sample_rate: int = 24000, channels: int = 1) -> bytes:
    """Wrap raw 16-bit signed PCM frames into a standard RIFF WAV container."""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_bytes)
    return buf.getvalue()


def _parse_sample_rate(mime_type: str | None) -> int:
    if not mime_type:
        return 24000
    match = re.search(r"rate=(\d+)", mime_type)
    return int(match.group(1)) if match else 24000


async def _call_gemini_tts(
    client: httpx.AsyncClient,
    model: str,
    spoken_text: str,
    voice: str,
) -> bytes:
    url = f"{GEMINI_API_BASE}/{model}:generateContent"
    payload = {
        "contents": [
            {
                "parts": [
                    {
                        "text": (
                            "Read the following transcript aloud word for word. "
                            "Do not answer or add commentary:\n\n"
                            f"{spoken_text}"
                        )
                    }
                ]
            }
        ],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {
                    "prebuiltVoiceConfig": {"voiceName": voice},
                }
            },
        },
    }
    response = await client.post(
        url,
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": settings.GEMINI_API_KEY or "",
        },
        json=payload,
    )
    if response.status_code >= 400:
        err_msg = response.text[:300]
        try:
            err_msg = response.json().get("error", {}).get("message", err_msg)
        except Exception:
            pass
        raise RuntimeError(f"TTS provider error ({response.status_code}) on {model}: {err_msg}")

    data = response.json()
    candidates = data.get("candidates") or []
    parts = (candidates[0].get("content", {}).get("parts") or []) if candidates else []
    inline = next((p.get("inlineData") for p in parts if isinstance(p, dict) and p.get("inlineData")), None)
    if not inline or not inline.get("data"):
        raise RuntimeError(f"TTS model '{model}' did not return audio data.")

    pcm_bytes = base64.b64decode(inline["data"])
    sample_rate = _parse_sample_rate(inline.get("mimeType"))
    return pcm16_to_wav(pcm_bytes, sample_rate=sample_rate, channels=1)


async def synthesize_speech(
    text: str,
    voice: str = DEFAULT_TTS_VOICE,
    model: str = DEFAULT_TTS_MODEL,
) -> bytes:
    """Synthesize spoken WAV audio in Python via Gemini TTS with fallback models."""
    spoken_text = clean_text_for_speech(text)
    if not spoken_text:
        raise ValueError("Text for speech synthesis cannot be empty.")
    if not settings.GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY is not configured in .env")

    resolved_voice = voice if voice in AVAILABLE_VOICES else DEFAULT_TTS_VOICE
    candidate_models = [model, *[m for m in FALLBACK_TTS_MODELS if m != model]]

    last_exc: Exception | None = None
    async with httpx.AsyncClient(timeout=30.0) as client:
        for candidate in candidate_models:
            try:
                return await _call_gemini_tts(client, candidate, spoken_text, resolved_voice)
            except Exception as exc:
                last_exc = exc

    raise RuntimeError(str(last_exc) if last_exc else "Text-to-speech synthesis failed.")
