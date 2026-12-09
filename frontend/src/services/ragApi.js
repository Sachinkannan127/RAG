const API_BASE =
  (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '') ||
  (import.meta.env.DEV ? 'http://127.0.0.1:8080' : '');
const ACCESS_TOKEN_KEY = 'aether-access-token';
const REFRESH_TOKEN_KEY = 'aether-refresh-token';
const GUEST_USER_ID_KEY = 'aether-guest-user-id';

let activeUserIdMemory = null;

export function getOrCreateGuestUserId() {
  if (typeof window === 'undefined') return 'anon-server';
  try {
    let existing = window.localStorage.getItem(GUEST_USER_ID_KEY);
    if (!existing) {
      const randomPart =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      existing = `anon-${randomPart}`;
      window.localStorage.setItem(GUEST_USER_ID_KEY, existing);
    }
    return existing;
  } catch {
    return 'anon-session';
  }
}

export function setActiveUserId(userId) {
  activeUserIdMemory = (userId || '').trim() || getOrCreateGuestUserId();
}

export function getActiveUserId() {
  return activeUserIdMemory || getOrCreateGuestUserId();
}

export function getStoredAuthTokens() {
  if (typeof window === 'undefined') return { accessToken: null, refreshToken: null };
  try {
    return {
      accessToken: window.localStorage.getItem(ACCESS_TOKEN_KEY),
      refreshToken: window.localStorage.getItem(REFRESH_TOKEN_KEY),
    };
  } catch {
    return { accessToken: null, refreshToken: null };
  }
}

export function setAuthTokens({ accessToken, refreshToken }) {
  if (typeof window === 'undefined') return;
  try {
    if (accessToken) window.localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    if (refreshToken) window.localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  } catch {
    // ignore storage errors
  }
}

export function clearAuthTokens() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ACCESS_TOKEN_KEY);
    window.localStorage.removeItem(REFRESH_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function refreshAuthTokens() {
  const { refreshToken } = getStoredAuthTokens();
  if (!refreshToken) return null;

  const res = await fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  if (!res.ok) {
    clearAuthTokens();
    return null;
  }
  const data = await res.json();
  setAuthTokens({
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
  });
  return data;
}

export async function exchangeClerkToken(clerkToken) {
  if (!clerkToken) return null;
  const res = await fetch(`${API_BASE}/auth/token`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${clerkToken}` },
  });
  if (!res.ok) return null;
  const data = await res.json();
  setAuthTokens({
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
  });
  return data;
}

export async function revokeAuthSession() {
  const { refreshToken } = getStoredAuthTokens();
  clearAuthTokens();
  if (!refreshToken) return;
  try {
    await fetch(`${API_BASE}/auth/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
  } catch {
    // ignore network errors on logout
  }
}

export async function authFetch(url, options = {}) {
  const { accessToken } = getStoredAuthTokens();
  const headers = new Headers(options.headers || {});
  if (accessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  if (!headers.has('X-User-Id')) {
    headers.set('X-User-Id', getActiveUserId());
  }
  let res = await fetch(url, { ...options, headers });
  if (res.status === 401) {
    const refreshed = await refreshAuthTokens();
    if (refreshed?.access_token) {
      headers.set('Authorization', `Bearer ${refreshed.access_token}`);
      res = await fetch(url, { ...options, headers });
    }
  }
  return res;
}

async function parseError(response) {
  try {
    const data = await response.json();
    return data.detail || response.statusText;
  } catch {
    return (await response.text()) || `HTTP ${response.status}`;
  }
}

export function getApiBase() {
  return API_BASE;
}

export async function probeHealth() {
  const target = `${API_BASE}/health`;
  try {
    const res = await fetch(target);
    if (res.ok) {
      return { ok: true, status: res.status, apiBase: API_BASE };
    }
    return {
      ok: false,
      status: res.status,
      apiBase: API_BASE,
      error: `HTTP ${res.status} from ${target}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      apiBase: API_BASE,
      error: `${err?.message || 'Failed to fetch'} (${target})`,
    };
  }
}

export async function checkHealth() {
  const result = await probeHealth();
  return result.ok;
}

export async function listSources(userId = getActiveUserId()) {
  const params = new URLSearchParams();
  if (userId) params.set('user_id', userId);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await authFetch(`${API_BASE}/rag/sources${qs}`);
  if (!res.ok) throw new Error(await parseError(res));
  const data = await res.json();
  return data.sources || [];
}

export async function deleteSource(source, userId = getActiveUserId()) {
  const params = new URLSearchParams();
  if (userId) params.set('user_id', userId);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await authFetch(`${API_BASE}/rag/sources/${encodeURIComponent(source)}${qs}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function ingestFile(
  file,
  { chunkSize = 1000, chunkOverlap = 200, replaceExisting = true, userId = getActiveUserId() } = {}
) {
  const form = new FormData();
  form.append('file', file);
  form.append('chunk_size', String(chunkSize));
  form.append('chunk_overlap', String(chunkOverlap));
  form.append('replace_existing', String(replaceExisting));
  if (userId) form.append('user_id', userId);

  const res = await authFetch(`${API_BASE}/rag/ingest-file`, {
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
  userId = getActiveUserId(),
}) {
  const res = await authFetch(`${API_BASE}/rag/ingest-text`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      source,
      chunk_size: Number(chunkSize),
      chunk_overlap: Number(chunkOverlap),
      replace_existing: Boolean(replaceExisting),
      user_id: userId,
    }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function searchDocuments({ query, topK = 5, source = '', userId = getActiveUserId() }) {
  const res = await authFetch(`${API_BASE}/rag/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query,
      top_k: Number(topK),
      source: source || null,
      user_id: userId,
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
  userId = getActiveUserId(),
  signal,
  onChunk,
}) {
  const params = new URLSearchParams({ question, model });
  if (useRag) {
    params.set('top_k', String(topK));
    if (source) params.set('source', source);
    if (userId) params.set('user_id', userId);
  }

  const endpoint = useRag ? `${API_BASE}/rag/ask` : `${API_BASE}/ask`;
  const res = await authFetch(`${endpoint}?${params.toString()}`, {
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

  const res = await authFetch(`${API_BASE}/rag/ask-events?${params.toString()}`, {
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

export async function listChats(limit = 30, userId = getActiveUserId()) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (userId) params.set('user_id', userId);
  const res = await authFetch(`${API_BASE}/chats?${params.toString()}`);
  if (!res.ok) throw new Error(await parseError(res));
  const data = await res.json();
  return data.conversations || [];
}

export async function getChat(sessionId, userId = getActiveUserId()) {
  const params = new URLSearchParams();
  if (userId) params.set('user_id', userId);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await authFetch(`${API_BASE}/chats/${encodeURIComponent(sessionId)}${qs}`);
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function saveChat({ sessionId, title = null, messages = [], userId = getActiveUserId() }) {
  const res = await authFetch(`${API_BASE}/chats/save`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: sessionId, title, messages, user_id: userId }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function deleteChat(sessionId, userId = getActiveUserId()) {
  const params = new URLSearchParams();
  if (userId) params.set('user_id', userId);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await authFetch(`${API_BASE}/chats/${encodeURIComponent(sessionId)}${qs}`, {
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
  const res = await authFetch(`${API_BASE}/memory/extract`, {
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
  const res = await authFetch(`${API_BASE}/memory?${params.toString()}`);
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export { API_BASE };
