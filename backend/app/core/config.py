from dotenv import load_dotenv
import hashlib
import os
from pathlib import Path
import secrets

load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=True)


def _env_flag(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


_LANGSMITH_KEY = (os.getenv("LANGSMITH_API_KEY") or os.getenv("LANGCHAIN_API_KEY") or "").strip() or None
_LANGSMITH_PROJECT = (os.getenv("LANGSMITH_PROJECT") or os.getenv("LANGCHAIN_PROJECT") or "AetherRAG").strip()
_LANGSMITH_ENDPOINT = (
    os.getenv("LANGSMITH_ENDPOINT")
    or os.getenv("LANGCHAIN_ENDPOINT")
    or "https://api.smith.langchain.com"
).strip()
_LANGSMITH_TRACING = (
    _env_flag("LANGSMITH_TRACING", _env_flag("LANGCHAIN_TRACING_V2", bool(_LANGSMITH_KEY)))
    if _LANGSMITH_KEY
    else False
)

if _LANGSMITH_KEY:
    os.environ.setdefault("LANGSMITH_API_KEY", _LANGSMITH_KEY)
    os.environ.setdefault("LANGCHAIN_API_KEY", _LANGSMITH_KEY)
    os.environ.setdefault("LANGSMITH_ENDPOINT", _LANGSMITH_ENDPOINT)
    os.environ.setdefault("LANGCHAIN_ENDPOINT", _LANGSMITH_ENDPOINT)
    os.environ.setdefault("LANGSMITH_PROJECT", _LANGSMITH_PROJECT)
    os.environ.setdefault("LANGCHAIN_PROJECT", _LANGSMITH_PROJECT)
    os.environ.setdefault("LANGSMITH_TRACING", "true" if _LANGSMITH_TRACING else "false")
    os.environ.setdefault("LANGCHAIN_TRACING_V2", "true" if _LANGSMITH_TRACING else "false")


class Settings:
    GROQ_API_KEY: str | None = os.getenv("GROQ_API_KEY")
    GEMINI_API_KEY: str | None = os.getenv("GEMINI_API_KEY")
    MISTRAL_API_KEY: str | None = os.getenv("MISTRAL_API_KEY")
    OPEN_ROUTER_API_KEY: str | None = os.getenv("OPEN_ROUTER_API_KEY")
    APINEX_API_KEY: str | None = os.getenv("APINEX_API_KEY")
    APINEX_BASE_URL: str = os.getenv("APINEX_BASE_URL", "https://api.apinex.bond/v1")
    APINEX_MODEL: str = os.getenv("APINEX_MODEL", "free/gemini-4-hydrogen")
    KEENABLE_API_KEY: str | None = os.getenv("KEENABLE_API_KEY")
    TAVILY_API_KEY: str | None = os.getenv("TAVILY_API_KEY")
    LANGSMITH_API_KEY: str | None = _LANGSMITH_KEY
    LANGSMITH_PROJECT: str = _LANGSMITH_PROJECT
    LANGSMITH_ENDPOINT: str = _LANGSMITH_ENDPOINT
    LANGSMITH_TRACING: bool = _LANGSMITH_TRACING
    CLERK_PUBLISHABLE_KEY: str | None = (
        os.getenv("CLERK_PUBLISHABLE_KEY") or os.getenv("VITE_CLERK_PUBLISHABLE_KEY") or ""
    ).strip() or None
    CLERK_SECRET_KEY: str | None = (
        os.getenv("CLERK_SECRET_KEY") or os.getenv("VITE_CLERK_SECRET_KEY") or ""
    ).strip() or None
    CLERK_AUTHORIZED_PARTIES: list[str] = [
        origin.strip().rstrip("/")
        for origin in os.getenv("CLERK_AUTHORIZED_PARTIES", "").split(",")
        if origin.strip().rstrip("/")
    ]
    CORS_ALLOW_ORIGINS: list[str] = [
        origin.strip().rstrip("/")
        for origin in os.getenv(
            "CORS_ALLOW_ORIGINS",
            "https://rag-frontend-i3ls.vercel.app,https://rag-frontend-three-sigma.vercel.app,https://rag-xcb1.onrender.com,http://localhost:5173,http://127.0.0.1:5173",
        ).split(",")
        if origin.strip().rstrip("/")
    ]
    AUTH_JWT_SECRET: str = os.getenv("AUTH_JWT_SECRET") or hashlib.sha256(
        (
            os.getenv("CLERK_SECRET_KEY")
            or os.getenv("VITE_CLERK_SECRET_KEY")
            or os.getenv("GROQ_API_KEY")
            or secrets.token_hex(32)
        ).encode("utf-8")
    ).hexdigest()
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "15"))
    REFRESH_TOKEN_EXPIRE_DAYS: int = int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "7"))
    MONGODB_URI: str | None = os.getenv("MONGODB_URI")
    MONGODB_DB: str = os.getenv("MONGODB_DB", "Chatbot")
    MONGODB_COLLECTION: str = os.getenv("MONGODB_COLLECTION", "documents")
    MONGODB_VECTOR_INDEX: str | None = os.getenv("MONGODB_VECTOR_INDEX")


settings = Settings()