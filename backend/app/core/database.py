from typing import Any
import certifi
from pymongo import MongoClient
from app.core.config import settings


def create_mongo_client(uri: str | None = None) -> MongoClient:
    """Create a PyMongo client with certifi TLS CA bundle for Atlas SRV URIs."""
    resolved_uri = uri if uri is not None else settings.MONGODB_URI
    if not resolved_uri:
        raise RuntimeError("MONGODB_URI is not configured in .env")

    client_kwargs: dict[str, Any] = {"serverSelectionTimeoutMS": 5000}
    if resolved_uri.startswith("mongodb+srv://") or "tls=true" in resolved_uri.lower():
        client_kwargs["tlsCAFile"] = certifi.where()

    return MongoClient(resolved_uri, **client_kwargs)
