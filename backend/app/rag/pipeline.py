from dataclasses import dataclass
from typing import Any
from langchain_core.documents import Document
from app.prompt import build_rag_prompt
from app.rag.chunker import chunk_text
from app.rag.embedder import embed_query, embed_texts
from app.rag.extractor import extract_text_from_bytes
from app.rag.vector_store import MongoRetriever, MongoVectorStore, RetrievedChunk


@dataclass(frozen=True)
class IngestResult:
    source: str
    characters_extracted: int
    chunks_created: int
    chunks_stored: int


def get_vector_store() -> MongoVectorStore:
    return MongoVectorStore()


def ingest_text(
    text: str,
    source: str = "inline",
    chunk_size: int = 1000,
    chunk_overlap: int = 200,
    metadata: dict[str, Any] | None = None,
    replace_existing: bool = False,
    store: MongoVectorStore | None = None,
    user_id: str = "default",
) -> IngestResult:
    """Chunk text recursively, generate Google embeddings, and store in MongoDB."""
    chunks = chunk_text(
        text=text,
        source=source,
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        metadata=metadata,
    )
    embeddings = embed_texts([chunk.text for chunk in chunks])
    vector_store = store or get_vector_store()
    stored = vector_store.insert_chunks(
        chunks,
        embeddings,
        replace_existing=replace_existing,
        user_id=user_id,
    )
    return IngestResult(
        source=source,
        characters_extracted=len(text),
        chunks_created=len(chunks),
        chunks_stored=stored,
    )


def ingest_file(
    data: bytes,
    filename: str,
    chunk_size: int = 1000,
    chunk_overlap: int = 200,
    metadata: dict[str, Any] | None = None,
    replace_existing: bool = True,
    store: MongoVectorStore | None = None,
    user_id: str = "default",
) -> IngestResult:
    """Extract text from a file, chunk it recursively, embed with Google, and store in MongoDB."""
    extracted = extract_text_from_bytes(data, filename)
    merged_meta = {"filename": filename, **(metadata or {})}
    return ingest_text(
        text=extracted,
        source=filename,
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        metadata=merged_meta,
        replace_existing=replace_existing,
        store=store,
        user_id=user_id,
    )


def get_retriever(
    top_k: int = 5,
    source: str | None = None,
    store: MongoVectorStore | None = None,
    user_id: str = "default",
) -> MongoRetriever:
    """Return a LangChain BaseRetriever connected to MongoDB Atlas."""
    vector_store = store or get_vector_store()
    return vector_store.as_retriever(top_k=top_k, source=source, user_id=user_id)


def retrieve_documents(
    query: str,
    top_k: int = 5,
    source: str | None = None,
    store: MongoVectorStore | None = None,
    user_id: str = "default",
) -> list[Document]:
    """Retrieve matching chunks as LangChain Document objects."""
    return get_retriever(top_k=top_k, source=source, store=store, user_id=user_id).invoke(query)


def retrieve_context(
    query: str,
    top_k: int = 5,
    source: str | None = None,
    store: MongoVectorStore | None = None,
    user_id: str = "default",
) -> list[RetrievedChunk]:
    """Embed query with Google embedding model and search MongoDB vectors."""
    query_vec = embed_query(query)
    vector_store = store or get_vector_store()
    return vector_store.similarity_search(query_vec, top_k=top_k, source=source, user_id=user_id)


def build_rag_system_prompt(matches: list[RetrievedChunk]) -> str:
    """Format retrieved chunks into a grounded system instruction for the LLM."""
    return build_rag_prompt(matches)
