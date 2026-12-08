from langchain_openai import OpenAIEmbeddings
from app.core.config import settings

GEMINI_OPENAI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"
EMBEDDING_MODEL = "gemini-embedding-001"


def _require_gemini_key() -> str:
    if not settings.GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY is not configured in .env")
    return settings.GEMINI_API_KEY


def get_embeddings_model(batch_size: int = 50) -> OpenAIEmbeddings:
    """Return a LangChain OpenAIEmbeddings instance backed by Google gemini-embedding-001."""
    return OpenAIEmbeddings(
        model=EMBEDDING_MODEL,
        api_key=_require_gemini_key(),
        base_url=GEMINI_OPENAI_BASE_URL,
        chunk_size=batch_size,
        check_embedding_ctx_length=False,
    )


def embed_texts(texts: list[str], batch_size: int = 50) -> list[list[float]]:
    """Generate Google embeddings (gemini-embedding-001) via LangChain OpenAIEmbeddings."""
    if not texts:
        return []
    return get_embeddings_model(batch_size=batch_size).embed_documents(texts)


def embed_query(query: str) -> list[float]:
    """Generate a single Google embedding vector for a search query via LangChain."""
    cleaned = query.strip()
    if not cleaned:
        raise ValueError("Query cannot be empty.")
    return get_embeddings_model().embed_query(cleaned)
