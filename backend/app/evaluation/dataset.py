from dataclasses import dataclass, field
from typing import Any
from langsmith import Client


DEFAULT_DATASET_NAME = "AetherRAG-Benchmark-v1"
DEFAULT_DATASET_DESCRIPTION = (
    "Curated RAG grounding, faithfulness, tool-reasoning, and technical QA benchmark for AetherRAG."
)


@dataclass(frozen=True)
class EvalSample:
    """Single benchmark example synced into a LangSmith Dataset."""

    question: str
    reference_answer: str
    expected_keywords: list[str] = field(default_factory=list)
    category: str = "general"
    context: str | None = None
    context_source: str = "reference-doc.md"

    def to_langsmith_example(self) -> dict[str, Any]:
        inputs: dict[str, Any] = {
            "question": self.question,
            "category": self.category,
        }
        if self.context is not None:
            inputs["context"] = self.context
            inputs["context_source"] = self.context_source

        return {
            "inputs": inputs,
            "outputs": {
                "reference_answer": self.reference_answer,
                "expected_keywords": self.expected_keywords,
            },
            "metadata": {
                "category": self.category,
                "has_context": self.context is not None,
            },
        }


DEFAULT_EVAL_SAMPLES: list[EvalSample] = [
    EvalSample(
        question="What embedding model, vector dimensions, and MongoDB collection does AetherRAG use for document retrieval?",
        reference_answer=(
            "AetherRAG embeds document chunks using Google gemini-embedding-001 into 3072-dimensional vectors "
            "and stores them in MongoDB Atlas under the Chatbot.documents collection."
        ),
        expected_keywords=["gemini-embedding-001", "3072", "Chatbot.documents", "MongoDB"],
        category="rag_grounding",
        context=(
            "AetherRAG extracts uploaded PDF, DOCX, CSV, and Markdown files cleanly and splits them into "
            "1000-character chunks with 200-character overlap via RecursiveCharacterTextSplitter. Chunks are "
            "encoded in batches of 50 with Google gemini-embedding-001 into 3072-dimensional vectors and "
            "persisted in MongoDB Atlas in Chatbot.documents."
        ),
        context_source="architecture.md",
    ),
    EvalSample(
        question="Compare the Fast and Slow LLM profiles described in the AetherRAG specification.",
        reference_answer=(
            "Fast mode uses Groq with openai/gpt-oss-20b for rapid low-latency token streaming, while Slow mode "
            "uses Google Gemini 3.5 Flash for deeper multi-source synthesis."
        ),
        expected_keywords=["Groq", "gpt-oss-20b", "Gemini", "3.5"],
        category="rag_grounding",
        context=(
            "AetherRAG provides two selectable LLM profiles: Fast mode routes to Groq (openai/gpt-oss-20b) for "
            "sub-second token streaming and quick Q&A, whereas Slow mode routes to Google Gemini (gemini-3.5-flash) "
            "for deeper multi-document synthesis."
        ),
        context_source="models-spec.md",
    ),
    EvalSample(
        question="Which exact pricing tier and monthly SLA percentage does the provided SLA excerpt guarantee for Enterprise customers?",
        reference_answer=(
            "The provided context does not state an Enterprise pricing tier or a monthly SLA uptime percentage, "
            "so those figures cannot be determined from the excerpt."
        ),
        expected_keywords=["not", "context"],
        category="abstention",
        context=(
            "AetherRAG supports @filename scoping to restrict MongoDB cosine similarity search to a single uploaded "
            "document and /web commands to trigger KeenAble or Tavily web search."
        ),
        context_source="features-notes.md",
    ),
    EvalSample(
        question="Explain the difference between cosine similarity and Euclidean distance for normalized embedding vectors.",
        reference_answer=(
            "For L2-normalized vectors, cosine similarity measures the dot product (cosine of the angle between vectors), "
            "and squared Euclidean distance equals 2 * (1 - cosine_similarity), meaning both produce identical nearest-neighbor rankings."
        ),
        expected_keywords=["angle", "normalized", "ranking"],
        category="reasoning",
    ),
    EvalSample(
        question="How does recursive character text splitting preserve semantic coherence better than fixed-size chunking?",
        reference_answer=(
            "Recursive character splitting tries high-level separators like paragraphs and sentences before falling back "
            "to smaller boundaries, keeping related ideas intact within overlap windows."
        ),
        expected_keywords=["paragraph", "sentence", "overlap"],
        category="reasoning",
    ),
    EvalSample(
        question="What streaming event format does the `/rag/ask-events` endpoint emit and why is it structured that way?",
        reference_answer=(
            "It streams newline-delimited JSON (NDJSON) events so clients can render thinking-trace steps, "
            "retrieved context chunks, streamed tokens, or structured JSON payloads incrementally."
        ),
        expected_keywords=["NDJSON", "trace", "token"],
        category="architecture",
        context=(
            "POST /rag/ask-events executes the compiled LangGraph workflow and returns application/x-ndjson, emitting "
            "typed trace steps, retrieved context matches, token deltas, and optional structured JSON payloads."
        ),
        context_source="api-routes.md",
    ),
]


def sync_dataset(
    client: Client,
    dataset_name: str = DEFAULT_DATASET_NAME,
    samples: list[EvalSample] | None = None,
    description: str = DEFAULT_DATASET_DESCRIPTION,
) -> tuple[str, int, int]:
    """Ensure the LangSmith dataset exists and append any missing examples by question text.

    Returns (dataset_id, total_examples, newly_created_count).
    """
    target_samples = samples or DEFAULT_EVAL_SAMPLES

    if client.has_dataset(dataset_name=dataset_name):
        dataset = client.read_dataset(dataset_name=dataset_name)
        existing_examples = list(client.list_examples(dataset_id=dataset.id))
    else:
        dataset = client.create_dataset(dataset_name=dataset_name, description=description)
        existing_examples = []

    existing_questions = {
        str((ex.inputs or {}).get("question", "")).strip()
        for ex in existing_examples
    }

    missing = [
        sample.to_langsmith_example()
        for sample in target_samples
        if sample.question.strip() not in existing_questions
    ]

    if missing:
        client.create_examples(dataset_id=dataset.id, examples=missing)

    total = len(existing_examples) + len(missing)
    return str(dataset.id), total, len(missing)
