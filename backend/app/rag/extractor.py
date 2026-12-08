import csv
from io import BytesIO, StringIO
from pathlib import Path
from pypdf import PdfReader
from docx import Document

TEXT_EXTENSIONS = {".txt", ".md", ".json", ".log", ".yaml", ".yml"}
TABULAR_EXTENSIONS = {".csv", ".tsv"}
SUPPORTED_EXTENSIONS = TEXT_EXTENSIONS | TABULAR_EXTENSIONS | {".pdf", ".docx"}


def _normalize_text(text: str) -> str:
    lines = [line.strip() for line in text.splitlines()]
    cleaned = "\n".join(line for line in lines if line)
    return cleaned.strip()


def _decode_text(data: bytes) -> str:
    for encoding in ("utf-8", "utf-8-sig", "latin-1"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace")


def _extract_pdf(data: bytes) -> str:
    reader = PdfReader(BytesIO(data))
    pages = [page.extract_text() or "" for page in reader.pages]
    return "\n\n".join(pages)


def _extract_docx(data: bytes) -> str:
    doc = Document(BytesIO(data))
    parts = [p.text for p in doc.paragraphs if p.text]
    for table in doc.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if cells:
                parts.append(" | ".join(cells))
    return "\n".join(parts)


def _extract_tabular(data: bytes, ext: str) -> str:
    delimiter = "\t" if ext == ".tsv" else ","
    reader = csv.reader(StringIO(_decode_text(data)), delimiter=delimiter)
    rows = [" | ".join(cell.strip() for cell in row) for row in reader if any(cell.strip() for cell in row)]
    return "\n".join(rows)


def extract_text_from_bytes(data: bytes, filename: str) -> str:
    """Extract clean text from an uploaded file buffer."""
    if not data:
        raise ValueError("Uploaded file is empty.")

    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        supported = ", ".join(sorted(SUPPORTED_EXTENSIONS))
        raise ValueError(f"Unsupported file type '{ext}'. Supported types: {supported}")

    if ext == ".pdf":
        raw = _extract_pdf(data)
    elif ext == ".docx":
        raw = _extract_docx(data)
    elif ext in TABULAR_EXTENSIONS:
        raw = _extract_tabular(data, ext)
    else:
        raw = _decode_text(data)

    text = _normalize_text(raw)
    if not text:
        raise ValueError(f"No readable text could be extracted from '{filename}'.")
    return text


def extract_text(file_path: str | Path) -> str:
    """Extract clean text from a local file path."""
    path = Path(file_path)
    if not path.is_file():
        raise FileNotFoundError(f"File not found: {path}")
    return extract_text_from_bytes(path.read_bytes(), path.name)
