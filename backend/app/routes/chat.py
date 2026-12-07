from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from app.ai.llm import create_chat_stream

router = APIRouter()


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
async def ask_question(question: str):
    try:
        token_stream = await create_chat_stream(question)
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