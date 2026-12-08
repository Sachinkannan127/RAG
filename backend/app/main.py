from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routes.chat import router
from app.rag.router import router as rag_router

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

app.include_router(router)
app.include_router(rag_router)
