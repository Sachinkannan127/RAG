const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8080';

async function parseError(response) {
  try {
    const data = await response.json();
    return data.detail || response.statusText;
  } catch {
    return (await response.text()) || `HTTP ${response.status}`;
  }
}

export async function checkHealth() {
  const res = await fetch(`${API_BASE}/health`);
  return res.ok;
}

export async function listSources() {
  const res = await fetch(`${API_BASE}/rag/sources`);
  if (!res.ok) throw new Error(await parseError(res));
  const data = await res.json();
  return data.sources || [];
}

export async function deleteSource(source) {
  const res = await fetch(`${API_BASE}/rag/sources/${encodeURIComponent(source)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function ingestFile(file, { chunkSize = 1000, chunkOverlap = 200, replaceExisting = true } = {}) {
  const form = new FormData();
  form.append('file', file);
  form.append('chunk_size', String(chunkSize));
  form.append('chunk_overlap', String(chunkOverlap));
  form.append('replace_existing', String(replaceExisting));

  const res = await fetch(`${API_BASE}/rag/ingest-file`, {
    method: 'POST',
    body: form,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function ingestText({
  text,
  source,
  chunkSize = 1000,
  chunkOverlap = 200,
  replaceExisting = true,
}) {
  const res = await fetch(`${API_BASE}/rag/ingest-text`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      source,
      chunk_size: Number(chunkSize),
      chunk_overlap: Number(chunkOverlap),
      replace_existing: Boolean(replaceExisting),
    }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function searchDocuments({ query, topK = 5, source = '' }) {
  const res = await fetch(`${API_BASE}/rag/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query,
      top_k: Number(topK),
      source: source || null,
    }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

/**
 * Stream tokens incrementally from /rag/ask (with MongoDB context) or /ask (direct LLM).
 */
export async function streamAsk({
  question,
  model = 'Fast',
  topK = 5,
  source = '',
  useRag = false,
  signal,
  onChunk,
}) {
  const params = new URLSearchParams({ question, model });
  if (useRag) {
    params.set('top_k', String(topK));
    if (source) params.set('source', source);
  }

  const endpoint = useRag ? `${API_BASE}/rag/ask` : `${API_BASE}/ask`;
  const res = await fetch(`${endpoint}?${params.toString()}`, {
    method: 'POST',
    signal,
  });
  if (!res.ok) throw new Error(await parseError(res));
  if (!res.body) throw new Error('Streaming response body is unavailable.');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    if (chunk) onChunk(chunk);
  }
}

/**
 * Stream NDJSON reasoning trace, retrieved context cards, and answer tokens from /rag/ask-events.
 */
export async function streamAskEvents({
  question,
  model = 'Fast',
  topK = 5,
  source = '',
  useRag = false,
  useWebSearch = false,
  useCodeTools = false,
  useMemory = true,
  outputFormat = 'markdown',
  sessionId = '',
  userId = 'default',
  signal,
  onEvent,
}) {
  const params = new URLSearchParams({
    question,
    model,
    top_k: String(topK),
    use_rag: String(useRag),
    use_web_search: String(useWebSearch),
    use_code_tools: String(useCodeTools),
    use_memory: String(useMemory),
    output_format: outputFormat,
    user_id: userId,
  });
  if (source) params.set('source', source);
  if (sessionId) params.set('session_id', sessionId);

  const res = await fetch(`${API_BASE}/rag/ask-events?${params.toString()}`, {
    method: 'POST',
    signal,
  });
  if (!res.ok) throw new Error(await parseError(res));
  if (!res.body) throw new Error('Streaming response body is unavailable.');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      onEvent?.(JSON.parse(trimmed));
    }
  }

  const tail = buffer.trim();
  if (tail) {
    onEvent?.(JSON.parse(tail));
  }
}

export async function listChats(limit = 30) {
  const res = await fetch(`${API_BASE}/chats?limit=${limit}`);
  if (!res.ok) throw new Error(await parseError(res));
  const data = await res.json();
  return data.conversations || [];
}

export async function getChat(sessionId) {
  const res = await fetch(`${API_BASE}/chats/${encodeURIComponent(sessionId)}`);
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function saveChat({ sessionId, title = null, messages = [] }) {
  const res = await fetch(`${API_BASE}/chats/save`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId, title, messages }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function deleteChat(sessionId) {
  const res = await fetch(`${API_BASE}/chats/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

/**
 * Transcribe recorded audio blob into text via Python /voice/stt (Groq Whisper).
 */
export async function transcribeAudio({ audioBlob, filename = 'recording.webm', language = '' }) {
  const form = new FormData();
  form.append('file', audioBlob, filename);
  if (language) form.append('language', language);

  const res = await fetch(`${API_BASE}/voice/stt`, {
    method: 'POST',
    body: form,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

/**
 * Synthesize spoken WAV audio from text via Python /voice/tts (Gemini TTS).
 */
export async function synthesizeSpeech({ text, voice = 'Kore', signal }) {
  const res = await fetch(`${API_BASE}/voice/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice }),
    signal,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.blob();
}

/**
 * Compile and execute code across all supported languages via POST /tools/run-code.
 */
export async function runCode({ code, language = 'python', stdin = '' }) {
  const res = await fetch(`${API_BASE}/tools/run-code`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, language, stdin }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

/**
 * Execute Python 3 code in the backend's isolated subprocess via POST /tools/run-python.
 */
export async function runPythonCode({ code }) {
  return runCode({ code, language: 'python' });
}

/**
 * Extract durable LangMem memories from conversation messages via POST /memory/extract.
 */
export async function extractLangMem({ messages, userId = 'default', model = 'Apinex' }) {
  const res = await fetch(`${API_BASE}/memory/extract`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, user_id: userId, model }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

/**
 * List stored LangMem entries via GET /memory.
 */
export async function listLangMem(userId = 'default') {
  const params = new URLSearchParams({ user_id: userId });
  const res = await fetch(`${API_BASE}/memory?${params.toString()}`);
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export { API_BASE };
