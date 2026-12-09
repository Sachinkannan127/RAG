# AetherRAG

Full-stack **Agentic RAG & AI Workspace** built with **FastAPI**, **LangChain / LangGraph**, **LangMem**, **LangSmith**, **MongoDB Atlas**, and a **React + Vite + Tailwind CSS** studio interface.

---

## Features

- **Document Ingestion & Vector Search** (`backend/app/rag/`)
  - Extracts text from `.pdf` (`pypdf`), `.docx` (`python-docx`), `.csv`, Markdown, JSON, and plain text.
  - Chunks text via `RecursiveCharacterTextSplitter` (default `1000` chars, `200` overlap).
  - Embeds chunks in batches of `50` into **3072-dimensional vectors** using Google `gemini-embedding-001`.
  - Stores and searches vectors in **MongoDB Atlas** (`Chatbot.documents`) with cosine similarity or Atlas `$vectorSearch`.
- **LangGraph Agent Orchestration** (`backend/app/ai/graph.py`)
  - Stateful multi-step `StateGraph` with `MemorySaver` thread checkpointing and shared `InMemoryStore`.
  - Streams typed NDJSON UI events (`step`, `context`, `token`, `structured`, `done`) via `POST /rag/ask-events`, plus Pydantic-validated `StructuredAnswer` payloads via `POST /rag/ask-structured`.
- **Multi-Provider LLM Routing** (`backend/app/ai/llm.py`)
  - **`Fast`**: Groq (`openai/gpt-oss-20b`) for low-latency streaming.
  - **`Slow`**: Google Gemini (`gemini-3.5-flash`) for deeper multi-source synthesis.
  - **`Apinex`**: APInex OpenAI-compatible gateway (`https://api.apinex.bond/v1`, default `free/gemini-4-hydrogen`).
- **Agent Tools & Multi-Language Code Runner** (`backend/app/ai/tools.py`, `backend/app/ai/code_tools.py`)
  - Real-time web search via **Tavily** and **KeenAble** APIs + timezone-aware `get_current_datetime`.
  - Isolated code execution supporting Python, JavaScript/TypeScript, SQLite SQL, PowerShell, JSON, and 30+ compiled/interpreted languages inside the UI `CodeContainer`.
- **Long-Term Memory via LangMem** (`backend/app/memory/`)
  - Automatic cross-session user memory injection (`prepare_node`), `manage_memory` / `search_memory` agent tools, positive-only extraction (`MemoryStoreManager`), and MongoDB persistence (`Chatbot.memories`).
- **Voice STT / TTS** (`backend/app/voice/`)
  - Speech-to-text via Groq `whisper-large-v3-turbo` (`POST /voice/stt`) and WAV speech synthesis (`POST /voice/tts`).
- **LangSmith Evaluation Suite** (`backend/app/evaluation/`)
  - Benchmark dataset sync (`AetherRAG-Benchmark-v1`), deterministic metrics (`answer_non_empty`, `keyword_coverage`, `retrieval_grounding`), and structured LLM-as-judge evaluators (`correctness`, `faithfulness`, `relevance`).
- **Modern Studio UI** (`frontend/src/`)
  - Centered Minimalist Spotlight welcome page over animated **Silk Waves** canvas (`Indigo & Gold` dark/light themes).
  - Chat workspace with `+` menu (`Upload document`, `Scope @ source`), `/commands`, `@source` scoping, persistent history (`Chatbot.conversations`), interactive `CodeContainer`, and 10 upcoming MCP Connectors (`ConnectorsPage`).

---

## Project Structure

```text
RAG/
├── backend/
│   ├── app/
│   │   ├── ai/            # LLM configs, LangGraph StateGraph, web & code tools
│   │   ├── core/          # Settings & MongoDB Atlas client factory
│   │   ├── evaluation/    # LangSmith benchmark dataset, evaluators, CLI & API
│   │   ├── memory/        # LangMem store, APInex-backed manager & /memory routes
│   │   ├── prompt/        # System & RAG prompt templates
│   │   ├── rag/           # Extractor, chunker, embedder, vector store & /rag routes
│   │   ├── routes/        # Health, /ask, /chats history, web-search & code-runner routes
│   │   ├── voice/         # Whisper STT & Gemini TTS /voice routes
│   │   └── main.py        # FastAPI application entrypoint
│   ├── requirements.txt
│   └── server.py          # Uvicorn runner (127.0.0.1:8080)
├── frontend/
│   ├── src/
│   │   ├── components/    # UI primitives, AmbientBackground, AI cards, CodeContainer, PromptBar
│   │   ├── pages/         # WelcomePage, ChatbotHomePage, ConnectorsPage, RagWorkspacePage
│   │   ├── services/      # ragApi.js client helpers
│   │   └── utils/         # Canvas wave animations
│   ├── package.json
│   ├── tailwind.config.js
│   └── vite.config.js
└── README.md
```

---

## Prerequisites

- **Python 3.11+** (tested with Python 3.14)
- **Node.js 18+** and **npm**
- **MongoDB Atlas** cluster (or local MongoDB URI)
- API keys for your chosen providers (Groq, Gemini, Tavily/KeenAble, LangSmith, APInex)

---

## Setup & Installation

### 1. Backend Setup

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Create `backend/.env` with your environment variables:

```env
GROQ_API_KEY=your_groq_api_key
GEMINI_API_KEY=your_gemini_api_key
OPEN_ROUTER_API_KEY=your_openrouter_api_key

# Optional APInex gateway (used by Apinex model profile & LangMem)
APINEX_API_KEY=your_apinex_api_key
APINEX_BASE_URL=https://api.apinex.bond/v1
APINEX_MODEL=free/gemini-4-hydrogen

# MongoDB Atlas
MONGODB_URI=your_mongodb_connection_string
MONGODB_DB=Chatbot
MONGODB_COLLECTION=documents
# Optional if using Atlas $vectorSearch index instead of in-app cosine ranking
MONGODB_VECTOR_INDEX=

# Web Search Tools
TAVILY_API_KEY=your_tavily_api_key
KEENABLE_API_KEY=your_keenable_api_key

# LangSmith Tracing & Evaluation
LANGSMITH_API_KEY=your_langsmith_api_key
LANGSMITH_PROJECT=AetherRAG
LANGSMITH_TRACING=true
```

Start the FastAPI server (`http://127.0.0.1:8080`):

```powershell
cd backend
.\venv\Scripts\python.exe server.py
```

Interactive Swagger docs are available at `http://127.0.0.1:8080/docs`.

### 2. Frontend Setup

```powershell
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173/` in your browser.

To create a production build:

```powershell
cd frontend
npm run build
```

---

## Key API Endpoints

| Group | Method & Path | Description |
| :--- | :--- | :--- |
| **Core** | `GET /health` | Backend health check |
| **Chat & Tools** | `POST /ask` | Direct streaming LLM completion (`Fast` / `Slow` / `Apinex`) |
| **Chat & Tools** | `POST /tools/web-search` | Live web search via Tavily or KeenAble |
| **Chat & Tools** | `GET /tools/languages` | List programming languages supported by `/tools/run-code` |
| **Chat & Tools** | `POST /tools/run-code` | Compile and run code across supported languages |
| **History** | `GET /chats`, `GET /chats/{session_id}`, `POST /chats/save` | Persistent conversation history in MongoDB |
| **RAG & Graph** | `POST /rag/ingest-file`, `POST /rag/ingest-text` | Extract, chunk, embed, and store documents |
| **RAG & Graph** | `POST /rag/search` | Cosine similarity search over `Chatbot.documents` |
| **RAG & Graph** | `POST /rag/ask-events` | NDJSON streaming LangGraph execution (`use_rag`, `use_web_search`, `use_code_tools`, `use_memory`) |
| **RAG & Graph** | `POST /rag/ask-structured` | Pydantic-validated structured JSON response |
| **RAG & Graph** | `GET /rag/graph` | Compiled LangGraph nodes, edges, and Mermaid diagram |
| **Memory (LangMem)** | `GET /memory/status`, `GET /memory` | Inspect LangMem store & configured provider |
| **Memory (LangMem)** | `POST /memory/save`, `POST /memory/search`, `POST /memory/extract`, `DELETE /memory` | Manage and extract persistent cross-session user memories |
| **Voice** | `GET /voice/voices`, `POST /voice/stt`, `POST /voice/tts` | Groq Whisper transcription & WAV speech synthesis |
| **Evaluation (LangSmith)** | `GET /evaluation/status`, `GET /evaluation/dataset`, `POST /evaluation/dataset/sync`, `POST /evaluation/run` | Check LangSmith connectivity, sync dataset, and run evaluations |

---

## Running LangSmith Evaluations (CLI)

Run the built-in benchmark suite against LangSmith from `backend/`:

```powershell
.\venv\Scripts\python.exe -m app.evaluation.runner --model Fast --prefix aetherrag-eval
```

Useful flags:
- `--limit 2` — Evaluate only the first 2 examples
- `--no-rag` — Skip live MongoDB retrieval (uses inline benchmark contexts where provided)
- `--web` — Enable web search tools during evaluation
- `--no-llm-judge` — Run only deterministic evaluators (`answer_non_empty`, `keyword_coverage`, `retrieval_grounding`)
