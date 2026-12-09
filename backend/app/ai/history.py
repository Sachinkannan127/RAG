from datetime import datetime, timezone
from typing import Any
from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.collection import Collection
from app.core.config import settings
from app.core.database import create_mongo_client


def _derive_title(messages: list[dict[str, Any]], explicit_title: str | None = None) -> str:
    if explicit_title and explicit_title.strip():
        return explicit_title.strip()[:80]
    for msg in messages:
        if msg.get("role") == "user" and str(msg.get("content", "")).strip():
            first_line = str(msg["content"]).strip().splitlines()[0]
            return (first_line[:52] + "...") if len(first_line) > 52 else first_line
    return "New conversation"


class ChatHistoryStore:
    """Persists past chat sessions and messages in MongoDB (Chatbot.conversations)."""

    def __init__(
        self,
        uri: str | None = None,
        db_name: str | None = None,
        collection_name: str = "conversations",
    ) -> None:
        self.uri = uri
        self.db_name = db_name or settings.MONGODB_DB
        self.collection_name = collection_name
        self._client: MongoClient | None = None

    def _get_collection(self) -> Collection:
        if self._client is None:
            self._client = create_mongo_client(self.uri)
        collection = self._client[self.db_name][self.collection_name]
        try:
            indexes = collection.index_information()
            if "session_id_1" in indexes and indexes["session_id_1"].get("unique"):
                collection.drop_index("session_id_1")
        except Exception:
            pass
        collection.create_index([("user_id", ASCENDING), ("session_id", ASCENDING)], unique=True)
        collection.create_index([("user_id", ASCENDING), ("updated_at", DESCENDING)])
        return collection

    def save_conversation(
        self,
        session_id: str,
        messages: list[dict[str, Any]],
        title: str | None = None,
        user_id: str = "default",
    ) -> dict[str, Any]:
        """Insert or update a user-scoped chat session's messages in MongoDB."""
        cleaned_id = session_id.strip()
        if not cleaned_id:
            raise ValueError("session_id cannot be empty.")
        owner_id = (user_id or "default").strip() or "default"

        collection = self._get_collection()
        now = datetime.now(timezone.utc).isoformat()
        resolved_title = _derive_title(messages, title)

        collection.update_one(
            {"user_id": owner_id, "session_id": cleaned_id},
            {
                "$set": {
                    "user_id": owner_id,
                    "session_id": cleaned_id,
                    "title": resolved_title,
                    "messages": messages,
                    "message_count": len(messages),
                    "updated_at": now,
                },
                "$setOnInsert": {"created_at": now},
            },
            upsert=True,
        )
        return {
            "user_id": owner_id,
            "session_id": cleaned_id,
            "title": resolved_title,
            "message_count": len(messages),
            "updated_at": now,
        }

    def list_conversations(self, limit: int = 30, user_id: str = "default") -> list[dict[str, Any]]:
        """Return recent saved conversations belonging strictly to user_id."""
        owner_id = (user_id or "default").strip() or "default"
        collection = self._get_collection()
        cursor = (
            collection.find(
                {"user_id": owner_id},
                {
                    "_id": 0,
                    "user_id": 1,
                    "session_id": 1,
                    "title": 1,
                    "message_count": 1,
                    "updated_at": 1,
                    "created_at": 1,
                },
            )
            .sort("updated_at", DESCENDING)
            .limit(limit)
        )
        return list(cursor)

    def get_conversation(self, session_id: str, user_id: str = "default") -> dict[str, Any] | None:
        """Fetch a single saved conversation belonging to user_id."""
        owner_id = (user_id or "default").strip() or "default"
        collection = self._get_collection()
        return collection.find_one({"user_id": owner_id, "session_id": session_id}, {"_id": 0})

    def delete_conversation(self, session_id: str, user_id: str = "default") -> int:
        """Delete a saved conversation belonging to user_id."""
        owner_id = (user_id or "default").strip() or "default"
        collection = self._get_collection()
        return collection.delete_one({"user_id": owner_id, "session_id": session_id}).deleted_count
