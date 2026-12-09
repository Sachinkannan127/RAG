from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from app.voice.stt import DEFAULT_STT_MODEL, transcribe_audio
from app.voice.tts import AVAILABLE_VOICES, DEFAULT_TTS_MODEL, DEFAULT_TTS_VOICE, synthesize_speech

router = APIRouter(prefix="/voice", tags=["Voice"])


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1)
    voice: str = Field(default=DEFAULT_TTS_VOICE)
    model: str = Field(default=DEFAULT_TTS_MODEL)


@router.get("/voices")
async def list_voices():
    """Return available Python TTS voices and STT/TTS model metadata."""
    return {
        "stt_model": DEFAULT_STT_MODEL,
        "tts_model": DEFAULT_TTS_MODEL,
        "default_voice": DEFAULT_TTS_VOICE,
        "voices": list(AVAILABLE_VOICES),
    }


@router.post("/stt")
async def speech_to_text(
    file: UploadFile = File(...),
    language: str | None = Form(default=None),
    prompt: str | None = Form(default=None),
):
    """Transcribe uploaded audio into text using Python STT (Groq Whisper)."""
    audio_bytes = await file.read()
    try:
        return await transcribe_audio(
            audio_bytes=audio_bytes,
            filename=file.filename or "recording.webm",
            content_type=file.content_type or "audio/webm",
            language=language,
            prompt=prompt,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.post("/tts")
async def text_to_speech(payload: TTSRequest):
    """Synthesize spoken WAV audio from text using Python TTS (Gemini TTS)."""
    try:
        wav_bytes = await synthesize_speech(
            text=payload.text,
            voice=payload.voice,
            model=payload.model,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return Response(
        content=wav_bytes,
        media_type="audio/wav",
        headers={
            "Content-Disposition": 'inline; filename="speech.wav"',
            "Cache-Control": "no-store",
        },
    )
