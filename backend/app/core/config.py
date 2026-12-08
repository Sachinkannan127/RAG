from dotenv import load_dotenv
import os
from pathlib import Path

load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=True)

class Settings:
    GROQ_API_KEY: str | None = os.getenv("GROQ_API_KEY")
    GEMINI_API_KEY: str | None = os.getenv("GEMINI_API_KEY")
    MISTRAL_API_KEY: str | None = os.getenv("MISTRAL_API_KEY")
    OPEN_ROUTER_API_KEY: str | None = os.getenv("OPEN_ROUTER_API_KEY")
    KEENABLE_API_KEY: str | None = os.getenv("KEENABLE_API_KEY")
    TAVILY_API_KEY: str | None = os.getenv("TAVILY_API_KEY")
    MONGODB_URI: str | None = os.getenv("MONGODB_URI")
    MONGODB_DB: str = os.getenv("MONGODB_DB", "Chatbot")
    MONGODB_COLLECTION: str = os.getenv("MONGODB_COLLECTION", "documents")
    MONGODB_VECTOR_INDEX: str | None = os.getenv("MONGODB_VECTOR_INDEX")

settings = Settings()