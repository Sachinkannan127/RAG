from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.auth import router as auth_router
from app.memory import router as memory_router
from app.evaluation import router as evaluation_router
from app.routes.chat import router
from app.rag.router import router as rag_router
from app.voice import router as voice_router

app = FastAPI(title="AetherRAG API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def landing_page():
    return {
        "message": "Welcome to the LLM API!"
    }
@app.get("/health")
def health_check():
    return {
        "status": "healthy"
    }

app.include_router(auth_router)
app.include_router(router)
app.include_router(rag_router)
app.include_router(voice_router)
app.include_router(evaluation_router)
app.include_router(memory_router)
