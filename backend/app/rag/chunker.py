from dataclasses import dataclass, field
from typing import Any
from langchain_core.documents import Document
from langchain_text_splitters import RecursiveCharacterTextSplitter

DEFAULT_SEPARATORS = ["\n\n", "\n", ". ", " ", ""]


@dataclass(frozen=True)
class TextChunk:
    chunk_index: int
    text: str
    source: str
    metadata: dict[str, Any] = field(default_factory=dict)


def chunk_text(
    text: str,
    source: str = "inline",
    chunk_size: int = 1000,
    chunk_overlap: int = 200,
    metadata: dict[str, Any] | None = None,
) -> list[TextChunk]:
    """Split text into overlapping chunks using RecursiveCharacterTextSplitter."""
    cleaned = text.strip()
    if not cleaned:
        raise ValueError("Cannot chunk empty text.")
    if chunk_size <= 0:
        raise ValueError("chunk_size must be greater than 0.")
    if chunk_overlap < 0 or chunk_overlap >= chunk_size:
        raise ValueError("chunk_overlap must be >= 0 and less than chunk_size.")

    splitter = RecursiveCharacterTextSplitter(
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        separators=DEFAULT_SEPARATORS,
    )
    parts = splitter.split_text(cleaned)
    base_meta = dict(metadata or {})

    return [
        TextChunk(
            chunk_index=idx,
            text=part,
            source=source,
            metadata={**base_meta, "chunk_index": idx, "source": source},
        )
        for idx, part in enumerate(parts)
    ]


def chunk_to_documents(
    text: str,
    source: str = "inline",
    chunk_size: int = 1000,
    chunk_overlap: int = 200,
    metadata: dict[str, Any] | None = None,
) -> list[Document]:
    """Split text recursively into LangChain Document objects."""
    chunks = chunk_text(
        text=text,
        source=source,
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        metadata=metadata,
    )
    return [Document(page_content=c.text, metadata=c.metadata) for c in chunks]
