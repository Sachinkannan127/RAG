from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any
from langchain_core.callbacks import CallbackManagerForRetrieverRun
from langchain_core.documents import Document
from langchain_core.retrievers import BaseRetriever
import numpy as np
from pymongo import ASCENDING, MongoClient
from pymongo.collection import Collection
from app.core.config import settings
from app.core.database import create_mongo_client
from app.rag.chunker import TextChunk
from app.rag.embedder import embed_query


@dataclass(frozen=True)
class RetrievedChunk:
    source: str
    chunk_index: int
    text: str
    score: float
    metadata: dict[str, Any]


class MongoVectorStore:
    """Stores document chunks + embeddings in MongoDB and performs vector similarity search."""

    def __init__(
        self,
        uri: str | None = None,
        db_name: str | None = None,
        collection_name: str | None = None,
        vector_index_name: str | None = None,
    ) -> None:
        self.uri = uri if uri is not None else settings.MONGODB_URI
        self.db_name = db_name or settings.MONGODB_DB
        self.collection_name = collection_name or settings.MONGODB_COLLECTION
        self.vector_index_name = (
            vector_index_name
            if vector_index_name is not None
            else settings.MONGODB_VECTOR_INDEX
        )
        self._client: MongoClient | None = None

    def _get_collection(self) -> Collection:
        if self._client is None:
            self._client = create_mongo_client(self.uri)
        collection = self._client[self.db_name][self.collection_name]
        collection.create_index([("user_id", ASCENDING), ("source", ASCENDING), ("chunk_index", ASCENDING)])
        return collection

    def insert_chunks(
        self,
        chunks: list[TextChunk],
        embeddings: list[list[float]],
        replace_existing: bool = False,
        user_id: str = "default",
    ) -> int:
        """Persist chunks and their embedding vectors in MongoDB scoped to user_id."""
        if len(chunks) != len(embeddings):
            raise ValueError("Number of chunks must match number of embeddings.")
        if not chunks:
            return 0

        owner_id = (user_id or "default").strip() or "default"
        collection = self._get_collection()
        if replace_existing:
            sources = {chunk.source for chunk in chunks}
            collection.delete_many({"user_id": owner_id, "source": {"$in": list(sources)}})

        now = datetime.now(timezone.utc)
        docs = [
            {
                "user_id": owner_id,
                "source": chunk.source,
                "chunk_index": chunk.chunk_index,
                "text": chunk.text,
                "embedding": embedding,
                "metadata": chunk.metadata,
                "created_at": now,
            }
            for chunk, embedding in zip(chunks, embeddings)
        ]
        result = collection.insert_many(docs)
        return len(result.inserted_ids)

    def similarity_search(
        self,
        query_embedding: list[float],
        top_k: int = 5,
        source: str | None = None,
        user_id: str = "default",
    ) -> list[RetrievedChunk]:
        """Return top-k chunks owned by user_id most similar to query_embedding."""
        if top_k <= 0:
            raise ValueError("top_k must be greater than 0.")

        owner_id = (user_id or "default").strip() or "default"
        collection = self._get_collection()
        if self.vector_index_name:
            return self._atlas_vector_search(collection, query_embedding, top_k, source, owner_id)
        return self._cosine_search(collection, query_embedding, top_k, source, owner_id)

    def _atlas_vector_search(
        self,
        collection: Collection,
        query_embedding: list[float],
        top_k: int,
        source: str | None,
        user_id: str = "default",
    ) -> list[RetrievedChunk]:
        search_filter: dict[str, Any] = {"user_id": user_id}
        if source:
            search_filter["source"] = source
        stage: dict[str, Any] = {
            "index": self.vector_index_name,
            "path": "embedding",
            "queryVector": query_embedding,
            "numCandidates": max(top_k * 10, 50),
            "limit": top_k,
            "filter": search_filter,
        }

        pipeline = [
            {"$vectorSearch": stage},
            {
                "$project": {
                    "_id": 0,
                    "source": 1,
                    "chunk_index": 1,
                    "text": 1,
                    "metadata": 1,
                    "score": {"$meta": "vectorSearchScore"},
                }
            },
        ]
        return [
            RetrievedChunk(
                source=doc["source"],
                chunk_index=doc["chunk_index"],
                text=doc["text"],
                score=float(doc["score"]),
                metadata=doc.get("metadata", {}),
            )
            for doc in collection.aggregate(pipeline)
        ]

    def _cosine_search(
        self,
        collection: Collection,
        query_embedding: list[float],
        top_k: int,
        source: str | None,
        user_id: str = "default",
    ) -> list[RetrievedChunk]:
        query_filter: dict[str, Any] = {"user_id": user_id}
        if source:
            query_filter["source"] = source
        docs = list(
            collection.find(
                query_filter,
                {"_id": 0, "source": 1, "chunk_index": 1, "text": 1, "embedding": 1, "metadata": 1},
            )
        )
        if not docs:
            return []

        q_vec = np.asarray(query_embedding, dtype=np.float32)
        q_norm = np.linalg.norm(q_vec)
        if q_norm == 0:
            return []

        matrix = np.asarray([doc["embedding"] for doc in docs], dtype=np.float32)
        norms = np.linalg.norm(matrix, axis=1) * q_norm
        scores = np.divide(matrix @ q_vec, norms, out=np.zeros(len(docs)), where=norms > 0)

        top_indices = np.argsort(scores)[::-1][:top_k]
        return [
            RetrievedChunk(
                source=docs[idx]["source"],
                chunk_index=docs[idx]["chunk_index"],
                text=docs[idx]["text"],
                score=float(scores[idx]),
                metadata=docs[idx].get("metadata", {}),
            )
            for idx in top_indices
        ]

    def list_sources(self, user_id: str = "default") -> list[str]:
        owner_id = (user_id or "default").strip() or "default"
        collection = self._get_collection()
        return sorted(collection.distinct("source", {"user_id": owner_id}))

    def delete_source(self, source: str, user_id: str = "default") -> int:
        owner_id = (user_id or "default").strip() or "default"
        collection = self._get_collection()
        return collection.delete_many({"user_id": owner_id, "source": source}).deleted_count

    def as_retriever(
        self,
        top_k: int = 5,
        source: str | None = None,
        user_id: str = "default",
    ) -> "MongoRetriever":
        """Expose this MongoDB vector store as a standard LangChain BaseRetriever."""
        return MongoRetriever(store=self, top_k=top_k, source=source, user_id=user_id)


class MongoRetriever(BaseRetriever):
    """LangChain BaseRetriever backed by MongoVectorStore and Google embeddings."""

    store: Any
    top_k: int = 5
    source: str | None = None
    user_id: str = "default"

    def _get_relevant_documents(
        self,
        query: str,
        *,
        run_manager: CallbackManagerForRetrieverRun | None = None,
    ) -> list[Document]:
        query_vec = embed_query(query)
        matches = self.store.similarity_search(
            query_vec,
            top_k=self.top_k,
            source=self.source,
            user_id=self.user_id,
        )
        return [
            Document(
                page_content=m.text,
                metadata={
                    **m.metadata,
                    "source": m.source,
                    "chunk_index": m.chunk_index,
                    "score": round(m.score, 4),
                },
            )
            for m in matches
        ]
