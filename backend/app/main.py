from fastapi import FastAPI
from app.routes.chat import router

app = FastAPI()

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