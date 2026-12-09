import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Code2,
  Database,
  Download,
  FileText,
  History,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import {
  AmbientBackground,
  Button,
  ClerkAuthControls,
  ConnectorsModal,
  Input,
  Modal,
  Textarea,
  useToast,
} from '../components';
import { CodeContainer, PromptBar, StreamingAnswer, TaskRows } from '../components/ai';
import { usePwaInstall } from '../utils/usePwaInstall';
import {
  deleteChat,
  deleteSource,
  extractLangMem,
  getChat,
  ingestFile,
  ingestText,
  listChats,
  saveChat,
  searchDocuments,
  streamAskEvents,
  synthesizeSpeech,
} from '../services/ragApi';

function createSessionId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const STARTER_PROMPTS = [
  'Summarize key points from my docs',
  'Explain the system architecture',
  'Find definitions and action items',
];

function createPipelineTasks(stage = 'idle', meta = {}) {
  const stages = [
    { id: 'extract', label: 'Text Extraction' },
    { id: 'chunk', label: 'Recursive Chunking' },
    { id: 'embed', label: 'Google Embeddings' },
    { id: 'store', label: 'MongoDB Atlas Store' },
  ];
  const order = ['extract', 'chunk', 'embed', 'store'];
  const activeIdx = order.indexOf(stage);

  return stages.map((item, idx) => {
    let status = 'pending';
    if (stage === 'done') status = 'completed';
    else if (stage === 'failed') status = idx === activeIdx ? 'failed' : idx < activeIdx ? 'completed' : 'pending';
    else if (idx < activeIdx) status = 'completed';
    else if (idx === activeIdx) status = 'running';

    return { ...item, status, meta: meta[item.id] };
  });
}

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Claude-inspired Chatbot Home page:
 * - Collapsible left rail for New Chat, model/RAG mode, and MongoDB Knowledge Base
 * - Centered greeting + composer on empty chat; narrow max-w-3xl editorial thread once chatting
 */
export function ChatbotHomePage({
  theme,
  onToggleTheme,
  onNavigate,
  model,
  onModelChange,
  sources,
  loadingSources,
  onRefreshSources,
  userId,
  userName = '',
}) {
  const { notify } = useToast();
  const threadEndRef = useRef(null);
  const composerRef = useRef(null);
  const fileInputRef = useRef(null);
  const abortRef = useRef(null);
  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);
  const ttsAbortRef = useRef(null);

  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 768
  );
  const { canInstall, installApp } = usePwaInstall();
  const closeMobileSidebar = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
  }, []);
  const [useRag, setUseRag] = useState(false);
  const [useWebSearch, setUseWebSearch] = useState(true);
  const [useCodeTools, setUseCodeTools] = useState(true);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState(null);
  const [speakingStatus, setSpeakingStatus] = useState('idle'); // 'idle' | 'loading' | 'playing'
  const [outputFormat, setOutputFormat] = useState('markdown');
  const [selectedSource, setSelectedSource] = useState('');
  const [sessionId, setSessionId] = useState(() => createSessionId());
  const [chatHistory, setChatHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [messages, setMessages] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  // Ingestion TaskRows state
  const [uploading, setUploading] = useState(false);
  const [ingestTasks, setIngestTasks] = useState([]);
  const [chunkSize, setChunkSize] = useState(1000);
  const [chunkOverlap, setChunkOverlap] = useState(200);

  // Modals
  const [ingestModalOpen, setIngestModalOpen] = useState(false);
  const [rawSource, setRawSource] = useState('notes.txt');
  const [rawText, setRawText] = useState('');
  const [ingestingText, setIngestingText] = useState(false);

  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);

  const [connectorsOpen, setConnectorsOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [codeContainerOpen, setCodeContainerOpen] = useState(false);
  const [containerCode, setContainerCode] = useState(
    'def greet(name: str) -> str:\n    return f"Hello from {name} Code Container!"\n\nprint(greet("AetherRAG"))\n'
  );
  const [containerLang, setContainerLang] = useState('python');
  const [containerTitle, setContainerTitle] = useState('workspace.py');
  const [containerAutoRun, setContainerAutoRun] = useState(0);

  const openInCodeContainer = useCallback(({ code, language = 'python', autoRun = false } = {}) => {
    if (typeof code === 'string') {
      setContainerCode(code);
    }
    if (language) {
      setContainerLang(language);
      setContainerTitle(`snippet.${language === 'python' || language === 'py' ? 'py' : language}`);
    }
    setCodeContainerOpen(true);
    if (autoRun) {
      setContainerAutoRun((n) => n + 1);
    }
  }, []);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  const prevUserIdRef = useRef(userId);

  const refreshHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const items = await listChats(30, userId);
      setChatHistory(items);
    } catch {
      // Keep UI responsive if history endpoint is temporarily unavailable
    } finally {
      setLoadingHistory(false);
    }
  }, [userId]);

  useEffect(() => {
    if (prevUserIdRef.current !== userId) {
      prevUserIdRef.current = userId;
      abortRef.current?.abort();
      setSessionId(createSessionId());
      setMessages([]);
      setPrompt('');
      setSelectedSource('');
      setChatHistory([]);
      setSearchResults([]);
      setSearchQuery('');
      setIngestTasks([]);
      setDeleteTarget(null);
    }
    refreshHistory();
  }, [userId, refreshHistory]);

  const updateAssistantMessage = (botMsgId, updater) => {
    setMessages((prev) => prev.map((m) => (m.id === botMsgId ? updater(m) : m)));
  };

  const stopAudio = useCallback(() => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setSpeakingMsgId(null);
    setSpeakingStatus('idle');
  }, []);

  useEffect(() => stopAudio, [stopAudio]);

  const handleSpeak = useCallback(
    async (msgId, text) => {
      const cleaned = (text || '').trim();
      if (!cleaned) return;

      if (speakingMsgId === msgId && speakingStatus !== 'idle') {
        stopAudio();
        return;
      }

      stopAudio();
      const controller = new AbortController();
      ttsAbortRef.current = controller;
      setSpeakingMsgId(msgId);
      setSpeakingStatus('loading');

      try {
        const blob = await synthesizeSpeech({
          text: cleaned,
          voice: 'Kore',
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;

        audio.onended = () => stopAudio();
        audio.onerror = () => {
          stopAudio();
          notify({ variant: 'danger', title: 'Audio playback failed' });
        };

        setSpeakingStatus('playing');
        await audio.play();
      } catch (err) {
        if (err.name !== 'AbortError') {
          stopAudio();
          notify({ variant: 'danger', title: 'TTS failed', description: err.message });
        }
      }
    },
    [speakingMsgId, speakingStatus, stopAudio, notify]
  );

  const sendPrompt = useCallback(
    async (textToSend) => {
      const trimmed = textToSend.trim();
      if (!trimmed || isStreaming) return;

      const userMsgId = `u-${Date.now()}`;
      const botMsgId = `a-${Date.now() + 1}`;
      const activeMode = model;
      const activeRag = useRag;
      const activeWeb = useWebSearch;
      const activeCode = useCodeTools;
      const activeFormat = outputFormat;
      const activeSessionId = sessionId;

      const userMsg = { id: userMsgId, role: 'user', content: trimmed };
      let botSnapshot = {
        id: botMsgId,
        role: 'assistant',
        content: '',
        structured: null,
        model: activeMode,
        useRag: activeRag,
        useWebSearch: activeWeb,
        useCodeTools: activeCode,
        outputFormat: activeFormat,
        source: selectedSource,
        steps: [],
        matches: [],
        totalMs: null,
      };
      const priorMessages = messages;

      setMessages((prev) => [...prev, userMsg, botSnapshot]);
      setPrompt('');
      setIsStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        await streamAskEvents({
          question: trimmed,
          model: activeMode,
          topK: 5,
          source: selectedSource,
          useRag: activeRag,
          useWebSearch: activeWeb,
          useCodeTools: activeCode,
          useMemory: true,
          outputFormat: activeFormat,
          sessionId,
          userId,
          signal: controller.signal,
          onEvent: (evt) => {
            if (evt.type === 'step') {
              const others = botSnapshot.steps.filter((s) => s.step !== evt.step);
              botSnapshot = { ...botSnapshot, steps: [...others, evt] };
              updateAssistantMessage(botMsgId, () => botSnapshot);
            } else if (evt.type === 'context') {
              botSnapshot = { ...botSnapshot, matches: evt.matches || [] };
              updateAssistantMessage(botMsgId, () => botSnapshot);
            } else if (evt.type === 'token') {
              botSnapshot = { ...botSnapshot, content: botSnapshot.content + evt.text };
              updateAssistantMessage(botMsgId, () => botSnapshot);
            } else if (evt.type === 'structured') {
              botSnapshot = { ...botSnapshot, structured: evt.data };
              updateAssistantMessage(botMsgId, () => botSnapshot);
            } else if (evt.type === 'done') {
              botSnapshot = { ...botSnapshot, totalMs: evt.ms ?? null };
              updateAssistantMessage(botMsgId, () => botSnapshot);
            } else if (evt.type === 'error') {
              throw new Error(evt.detail || 'Streaming failed');
            }
          },
        });

        setIsStreaming(false);
        abortRef.current = null;

        if (botSnapshot.content || botSnapshot.structured) {
          saveChat({
            sessionId: activeSessionId,
            messages: [...priorMessages, userMsg, botSnapshot],
            userId,
          })
            .then(() => refreshHistory())
            .catch(() => {});

          const assistantSummary = botSnapshot.structured
            ? botSnapshot.structured.summary || JSON.stringify(botSnapshot.structured)
            : botSnapshot.content;
          if (trimmed.length >= 6) {
            extractLangMem({
              userId,
              model: 'Apinex',
              messages: [
                { role: 'user', content: trimmed },
                { role: 'assistant', content: assistantSummary },
              ],
            }).catch(() => {});
          }

          if (autoSpeak) {
            const spokenText = botSnapshot.structured
              ? [
                botSnapshot.structured.title,
                botSnapshot.structured.summary,
                ...(botSnapshot.structured.key_points || []),
              ]
                .filter(Boolean)
                .join('. ')
              : botSnapshot.content;
            handleSpeak(botMsgId, spokenText);
          }
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          botSnapshot = {
            ...botSnapshot,
            content: `Error: ${err.message}`,
            isError: true,
          };
          updateAssistantMessage(botMsgId, () => botSnapshot);
          notify({
            variant: 'danger',
            title: 'Response failed',
            description: err.message,
          });
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
        composerRef.current?.focus();
      }
    },
    [
      isStreaming,
      model,
      useRag,
      useWebSearch,
      useCodeTools,
      autoSpeak,
      outputFormat,
      selectedSource,
      sessionId,
      userId,
      messages,
      refreshHistory,
      handleSpeak,
      notify,
    ]
  );

  const handleRegenerate = () => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUser) sendPrompt(lastUser.content);
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    setSessionId(createSessionId());
    setMessages([]);
    setPrompt('');
    closeMobileSidebar();
    composerRef.current?.focus();
  };

  const handleLoadChat = async (targetSessionId) => {
    if (isStreaming) abortRef.current?.abort();
    try {
      const doc = await getChat(targetSessionId, userId);
      setSessionId(doc.session_id);
      setMessages(doc.messages || []);
      setPrompt('');
      closeMobileSidebar();
    } catch (err) {
      notify({
        variant: 'danger',
        title: 'Could not load chat',
        description: err.message,
      });
    }
  };

  const handleDeleteChat = async (event, targetSessionId) => {
    event.stopPropagation();
    try {
      await deleteChat(targetSessionId, userId);
      if (targetSessionId === sessionId) {
        setSessionId(createSessionId());
        setMessages([]);
      }
      await refreshHistory();
      notify({ variant: 'success', title: 'Removed conversation' });
    } catch (err) {
      notify({
        variant: 'danger',
        title: 'Delete failed',
        description: err.message,
      });
    }
  };

  const handleFileSelected = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setUploading(true);
    setIngestTasks(createPipelineTasks('extract', { extract: file.name }));
    const timer = window.setTimeout(() => {
      setIngestTasks(createPipelineTasks('embed', { extract: 'ok', chunk: `${chunkSize}ch` }));
    }, 500);

    try {
      const res = await ingestFile(file, { chunkSize, chunkOverlap, userId });
      window.clearTimeout(timer);
      setIngestTasks(
        createPipelineTasks('done', {
          extract: `${res.characters_extracted} chars`,
          chunk: `${res.chunks_created} chunks`,
          embed: '3072-d',
          store: `${res.chunks_stored} saved`,
        })
      );
      notify({
        variant: 'success',
        title: `Indexed ${res.source}`,
        description: `${res.chunks_stored} chunks stored in Atlas Chatbot DB.`,
      });
      await onRefreshSources?.();
    } catch (err) {
      window.clearTimeout(timer);
      setIngestTasks(createPipelineTasks('failed'));
      notify({ variant: 'danger', title: 'Upload failed', description: err.message });
    } finally {
      setUploading(false);
    }
  };

  const handleIngestRawText = async (event) => {
    event.preventDefault();
    if (!rawSource.trim() || !rawText.trim()) {
      notify({ variant: 'danger', title: 'Provide both source name and text' });
      return;
    }
    setIngestingText(true);
    setIngestTasks(createPipelineTasks('embed', { extract: 'inline', chunk: `${chunkSize}ch` }));
    try {
      const res = await ingestText({
        text: rawText,
        source: rawSource.trim(),
        chunkSize,
        chunkOverlap,
        userId,
      });
      setIngestTasks(
        createPipelineTasks('done', {
          extract: `${res.characters_extracted} chars`,
          chunk: `${res.chunks_created} chunks`,
          embed: '3072-d',
          store: `${res.chunks_stored} saved`,
        })
      );
      notify({
        variant: 'success',
        title: `Saved ${res.source}`,
        description: `${res.chunks_stored} chunks embedded with Google gemini-embedding-001.`,
      });
      setRawText('');
      setIngestModalOpen(false);
      await onRefreshSources?.();
    } catch (err) {
      setIngestTasks(createPipelineTasks('failed'));
      notify({ variant: 'danger', title: 'Text ingest failed', description: err.message });
    } finally {
      setIngestingText(false);
    }
  };

  const handleVectorSearch = async (event) => {
    event.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await searchDocuments({
        query: searchQuery.trim(),
        topK: 5,
        source: selectedSource,
        userId,
      });
      setSearchResults(res.results || []);
    } catch (err) {
      notify({ variant: 'danger', title: 'Search failed', description: err.message });
    } finally {
      setSearching(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await deleteSource(deleteTarget, userId);
      notify({
        variant: 'success',
        title: `Deleted ${deleteTarget}`,
        description: `Removed ${res.deleted_chunks} chunks from MongoDB.`,
      });
      if (selectedSource === deleteTarget) setSelectedSource('');
      setDeleteTarget(null);
      await onRefreshSources?.();
    } catch (err) {
      notify({ variant: 'danger', title: 'Delete failed', description: err.message });
    }
  };

  const handleCopy = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      notify({ variant: 'danger', title: 'Clipboard unavailable' });
    }
  };

  const isEmpty = messages.length === 0;

  return (
    <div className="relative flex h-[100dvh] overflow-hidden bg-canvas-light dark:bg-canvas-dark text-ink-light dark:text-ink-dark transition-colors duration-200">
      <AmbientBackground theme={theme} showDotGrid={false} showAurora />
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-sm md:hidden"
        />
      )}
      {/* Shared hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.txt,.md,.csv,.tsv,.json,.log,.yaml,.yml"
        onChange={handleFileSelected}
        className="sr-only"
      />

      {/* Claude-style Left Sidebar (Slide-over drawer on mobile, collapsible rail on md+) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex h-full min-h-0 shrink-0 flex-col border-r border-stroke-light dark:border-stroke-dark bg-surface-light/95 dark:bg-surface-dark/95 backdrop-blur-xl transition-all duration-200 md:static md:z-10 md:translate-x-0 md:bg-surface-light/85 md:dark:bg-surface-dark/85 ${
          sidebarOpen
            ? 'translate-x-0 w-72'
            : '-translate-x-full w-72 md:w-16'
        }`}
      >
        {/* Sidebar Header */}
        <div className="flex shrink-0 items-center justify-between px-3 py-3.5 border-b border-stroke-light/60 dark:border-stroke-dark/60">
          {sidebarOpen && (
            <button
              type="button"
              onClick={() => onNavigate?.('welcome')}
              className="flex items-center gap-2.5 rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-canvas-light dark:hover:bg-canvas-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-accent-indigo to-indigo-600 text-white">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <span className="font-heading text-base font-bold tracking-tight">
                Aether<span className="text-accent-gold">RAG</span>
              </span>
            </button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSidebarOpen((prev) => !prev)}
            aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
          >
            {sidebarOpen ? (
              <PanelLeftClose className="h-4 w-4" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" />
            )}
          </Button>
        </div>

        {/* New Chat Button */}
        <div className="shrink-0 p-3">
          {sidebarOpen ? (
            <Button variant="secondary" size="sm" className="w-full justify-start" onClick={handleNewChat}>
              <Plus className="h-4 w-4 text-accent-gold" />
              New chat
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={handleNewChat}
              aria-label="New chat"
            >
              <Plus className="h-4 w-4 text-accent-gold" />
            </Button>
          )}
        </div>

        {/* Independently Scrollable Message History + Bottom Knowledge Base */}
        {sidebarOpen ? (
          <div className="flex flex-1 min-h-0 flex-col">
            {/* Scrollable Message History (Recents) */}
            <div className="flex flex-1 min-h-0 flex-col px-3 pb-2">
              <div className="flex shrink-0 items-center justify-between pb-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-ink-light-muted dark:text-ink-dark-muted">
                  <History className="h-3.5 w-3.5 text-accent-indigo" />
                  <span>Recents</span>
                  {chatHistory.length > 0 && (
                    <span className="rounded-full bg-canvas-light dark:bg-canvas-dark px-1.5 py-0.5 text-[10px]">
                      {chatHistory.length}
                    </span>
                  )}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={refreshHistory}
                  loading={loadingHistory}
                  aria-label="Refresh chat history"
                >
                  <RefreshCw className="h-3 w-3" />
                </Button>
              </div>

              <div
                aria-label="Saved message history"
                className="sidebar-scroll flex-1 min-h-0 space-y-1 overflow-y-auto overscroll-contain pr-1"
              >
                {chatHistory.map((item) => {
                  const active = item.session_id === sessionId && messages.length > 0;
                  return (
                    <div
                      key={item.session_id}
                      className={`group flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs transition-colors ${active
                        ? 'bg-accent-indigo/15 text-accent-indigo'
                        : 'text-ink-light dark:text-ink-dark hover:bg-canvas-light dark:hover:bg-canvas-dark'
                        }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadChat(item.session_id)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" />
                        <span className="truncate">{item.title}</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteChat(e, item.session_id)}
                        aria-label={`Delete ${item.title}`}
                        className="ml-1 rounded p-1 text-ink-light-muted opacity-0 transition-opacity hover:text-status-danger group-hover:opacity-100 focus:opacity-100"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}

                {!chatHistory.length && (
                  <p className="rounded-xl border border-dashed border-stroke-light dark:border-stroke-dark px-2.5 py-2 text-center text-xs text-ink-light-muted dark:text-ink-dark-muted">
                    No saved chats yet.
                  </p>
                )}
              </div>
            </div>

            {/* Pinned Knowledge Base Sources Drawer */}
            <div className="shrink-0 space-y-2.5 border-t border-stroke-light/60 dark:border-stroke-dark/60 px-3 py-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-ink-light-muted dark:text-ink-dark-muted">
                  <Database className="h-3.5 w-3.5 text-accent-gold" />
                  Chatbot DB
                </span>
                <div className="flex items-center gap-0.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setSearchModalOpen(true)}
                    aria-label="Search vector chunks"
                  >
                    <Search className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onRefreshSources}
                    loading={loadingSources}
                    aria-label="Refresh sources"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  loading={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setIngestModalOpen(true)}>
                  <Plus className="h-3.5 w-3.5" />
                  Text
                </Button>
              </div>

              {ingestTasks.length > 0 && <TaskRows tasks={ingestTasks} />}

              <div className="sidebar-scroll max-h-40 space-y-1 overflow-y-auto overscroll-contain pr-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedSource('')}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors ${selectedSource === ''
                    ? 'bg-accent-indigo/15 font-medium text-accent-indigo'
                    : 'text-ink-light-muted hover:bg-canvas-light dark:text-ink-dark-muted dark:hover:bg-canvas-dark'
                    }`}
                >
                  <span>All sources</span>
                  <span className="font-mono">{sources.length}</span>
                </button>

                {sources.map((src) => {
                  const active = selectedSource === src;
                  return (
                    <div
                      key={src}
                      className={`group flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs transition-colors ${active
                        ? 'bg-accent-indigo/15 text-accent-indigo'
                        : 'text-ink-light dark:text-ink-dark hover:bg-canvas-light dark:hover:bg-canvas-dark'
                        }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSource(src);
                          closeMobileSidebar();
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate font-mono">{src}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(src)}
                        aria-label={`Delete ${src}`}
                        className="ml-1 rounded p-1 text-ink-light-muted opacity-0 transition-opacity hover:text-status-danger group-hover:opacity-100 focus:opacity-100"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center gap-2 py-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Upload document"
            >
              <Upload className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSearchModalOpen(true)}
              aria-label="Vector search"
            >
              <Search className="h-4 w-4" />
            </Button>
          </div>
        )}

        {/* Sidebar Footer */}
        <div className="flex items-center justify-between gap-1 border-t border-stroke-light/60 dark:border-stroke-dark/60 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:pb-3">
          {sidebarOpen && (
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={() => onNavigate?.('welcome')}>
                <ArrowLeft className="h-3.5 w-3.5" />
                Welcome
              </Button>
              {canInstall && (
                <Button variant="ghost" size="sm" onClick={installApp} aria-label="Install App">
                  <Download className="h-3.5 w-3.5 text-accent-gold" />
                </Button>
              )}
            </div>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-accent-gold" />
            ) : (
              <Moon className="h-4 w-4 text-accent-indigo" />
            )}
          </Button>
        </div>
      </aside>

      {/* Main Claude-style Workspace */}
      <main className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Minimal floating top header */}
        <header className="flex items-center justify-between gap-2 px-3 py-2.5 sm:px-6 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2 font-mono text-xs text-ink-light-muted dark:text-ink-dark-muted">
            <Button
              variant="ghost"
              size="sm"
              className="md:hidden shrink-0"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar menu"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </Button>
            <span className="truncate font-heading text-xs sm:text-sm font-semibold text-ink-light dark:text-ink-dark">
              {model === 'Fast' ? 'Groq · Fast' : 'Gemini · Slow'}
            </span>
            <span className="hidden sm:inline">·</span>
            <span className="hidden sm:inline truncate">
              {useRag ? selectedSource || 'All MongoDB sources' : 'Direct LLM'}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="hidden sm:inline-flex"
              onClick={() => setIngestModalOpen(true)}
            >
              Add Text
            </Button>
            <Button
              variant={codeContainerOpen ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setCodeContainerOpen((prev) => !prev)}
              aria-label="Toggle Code Container"
            >
              <Code2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Code Container</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onNavigate?.('connectors')}
              aria-label="Open Connectors"
            >
              <Plug className="h-3.5 w-3.5 text-accent-indigo" />
              <span className="hidden sm:inline">Connectors</span>
              <span className="hidden md:inline rounded-full bg-accent-gold/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-700 dark:text-accent-gold">
                Soon
              </span>
            </Button>
            <ClerkAuthControls />
          </div>
        </header>

        {isEmpty ? (
          /* Centered Claude-like Empty Greeting + Composer */
          <div className="flex flex-1 flex-col items-center justify-center px-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-4 sm:pb-12">
            <div className="w-full max-w-2xl space-y-5 sm:space-y-6">
              <div className="flex flex-col items-center text-center space-y-2.5 sm:space-y-3">
                <div className="flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-2xl border border-stroke-light dark:border-stroke-dark bg-surface-light dark:bg-surface-dark shadow-glow-gold">
                  <Sparkles className="h-5 w-5 sm:h-6 sm:w-6 text-accent-gold" />
                </div>
                <h1 className="font-heading text-2xl sm:text-4xl font-bold tracking-tight text-ink-light dark:text-ink-dark">
                  {userName ? `${getGreeting()}, ${userName}` : getGreeting()}
                </h1>
                <p className="text-sm text-ink-light-muted dark:text-ink-dark-muted">
                  Ask anything about your MongoDB <code className="text-accent-gold">Chatbot</code>{' '}
                  documents, or type <code className="text-accent-indigo">@</code> /{' '}
                  <code className="text-accent-gold">/</code> for commands.
                </p>
              </div>

              <PromptBar
                value={prompt}
                onChange={setPrompt}
                onSubmit={() => sendPrompt(prompt)}
                onStop={() => abortRef.current?.abort()}
                isStreaming={isStreaming}
                uploading={uploading}
                model={model}
                onModelChange={onModelChange}
                useRag={useRag}
                onToggleRag={setUseRag}
                useWebSearch={useWebSearch}
                onToggleWebSearch={setUseWebSearch}
                useCodeTools={useCodeTools}
                onToggleCodeTools={setUseCodeTools}
                autoSpeak={autoSpeak}
                onToggleAutoSpeak={setAutoSpeak}
                onVoiceError={(msg) => notify({ variant: 'danger', title: 'Voice input error', description: msg })}
                outputFormat={outputFormat}
                onOutputFormatChange={setOutputFormat}
                sources={sources}
                selectedSource={selectedSource}
                onSelectSource={setSelectedSource}
                onUploadClick={() => fileInputRef.current?.click()}
                onOpenSearch={() => setSearchModalOpen(true)}
                onOpenCodeContainer={() => setCodeContainerOpen(true)}
                onOpenConnectors={() => setConnectorsOpen(true)}
                composerRef={composerRef}
              />

              <div className="flex flex-wrap items-center justify-center gap-2">
                {STARTER_PROMPTS.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => sendPrompt(starter)}
                    className="rounded-full border border-stroke-light dark:border-stroke-dark bg-surface-light dark:bg-surface-dark px-3.5 py-1.5 text-xs text-ink-light-muted transition-all duration-150 hover:-translate-y-0.5 hover:border-accent-indigo/60 hover:text-ink-light dark:text-ink-dark-muted dark:hover:text-ink-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo"
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* Centered Narrow Editorial Reading Column */
          <>
            <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
              <div className="mx-auto max-w-3xl space-y-8 pb-6">
                {messages.map((msg, idx) => {
                  const isUser = msg.role === 'user';
                  const isLastAssistant = !isUser && idx === messages.length - 1;

                  if (isUser) {
                    return (
                      <div key={msg.id} className="animate-fade-in flex justify-end">
                        <div className="flex max-w-[82%] items-start gap-3 rounded-2xl border border-stroke-light dark:border-stroke-dark bg-surface-light dark:bg-surface-dark px-4 py-3 text-sm leading-relaxed">
                          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-indigo/15 text-accent-indigo">
                            <User className="h-3.5 w-3.5" />
                          </span>
                          <div className="whitespace-pre-wrap">{msg.content}</div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className="animate-fade-in flex items-start gap-4">
                      <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-stroke-light dark:border-stroke-dark bg-surface-light dark:bg-surface-dark text-accent-gold">
                        <Bot className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        {msg.isError ? (
                          <div className="rounded-xl border border-status-danger/40 bg-status-danger/10 px-4 py-3 text-sm text-red-700 dark:text-status-danger">
                            {msg.content}
                          </div>
                        ) : (
                          <StreamingAnswer
                            message={msg}
                            isStreaming={isStreaming && isLastAssistant}
                            isLast={isLastAssistant}
                            onCopy={handleCopy}
                            copied={copiedId === msg.id}
                            onSpeak={handleSpeak}
                            speakingState={speakingMsgId === msg.id ? speakingStatus : 'idle'}
                            onOpenCodeBlock={openInCodeContainer}
                            onRegenerate={handleRegenerate}
                            onFollowUp={sendPrompt}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={threadEndRef} />
              </div>
            </div>

            {/* Bottom-anchored ChatGPT-style PromptBar */}
            <div className="mx-auto w-full max-w-3xl px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-4 sm:pb-4">
              <PromptBar
                value={prompt}
                onChange={setPrompt}
                onSubmit={() => sendPrompt(prompt)}
                onStop={() => abortRef.current?.abort()}
                isStreaming={isStreaming}
                uploading={uploading}
                model={model}
                onModelChange={onModelChange}
                useRag={useRag}
                onToggleRag={setUseRag}
                useWebSearch={useWebSearch}
                onToggleWebSearch={setUseWebSearch}
                useCodeTools={useCodeTools}
                onToggleCodeTools={setUseCodeTools}
                autoSpeak={autoSpeak}
                onToggleAutoSpeak={setAutoSpeak}
                onVoiceError={(msg) => notify({ variant: 'danger', title: 'Voice input error', description: msg })}
                outputFormat={outputFormat}
                onOutputFormatChange={setOutputFormat}
                sources={sources}
                selectedSource={selectedSource}
                onSelectSource={setSelectedSource}
                onUploadClick={() => fileInputRef.current?.click()}
                onOpenSearch={() => setSearchModalOpen(true)}
                onOpenCodeContainer={() => setCodeContainerOpen(true)}
                onOpenConnectors={() => setConnectorsOpen(true)}
                composerRef={composerRef}
              />
            </div>
          </>
        )}
      </main>

      <CodeContainer
        isOpen={codeContainerOpen}
        code={containerCode}
        language={containerLang}
        title={containerTitle}
        autoRunTick={containerAutoRun}
        onChangeCode={setContainerCode}
        onChangeLanguage={setContainerLang}
        onClose={() => setCodeContainerOpen(false)}
      />

      {/* Paste Raw Text Modal */}
      <Modal
        isOpen={ingestModalOpen}
        onClose={() => setIngestModalOpen(false)}
        title="Add Text to Knowledge Base"
        subtitle="Chunks recursively, embeds with Google gemini-embedding-001, and saves to Atlas Chatbot."
        footer={
          <>
            <Button variant="ghost" onClick={() => setIngestModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="chatbot-ingest-form"
              variant="primary"
              loading={ingestingText}
            >
              Embed &amp; Store
            </Button>
          </>
        }
      >
        <form id="chatbot-ingest-form" onSubmit={handleIngestRawText} className="space-y-4">
          <Input
            label="Source Name"
            value={rawSource}
            onChange={(e) => setRawSource(e.target.value)}
            placeholder="e.g. product-faq.md"
          />
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Chunk Size"
              type="number"
              min={100}
              max={4000}
              value={chunkSize}
              onChange={(e) => setChunkSize(Number(e.target.value))}
            />
            <Input
              label="Overlap"
              type="number"
              min={0}
              max={1000}
              value={chunkOverlap}
              onChange={(e) => setChunkOverlap(Number(e.target.value))}
            />
          </div>
          <Textarea
            label="Content"
            rows={5}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Paste notes or documentation..."
          />
        </form>
      </Modal>

      {/* Vector Search Modal */}
      <Modal
        isOpen={searchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        title="Vector Similarity Inspector"
        subtitle="Test MongoDB cosine retrieval before chatting."
      >
        <form onSubmit={handleVectorSearch} className="flex gap-2">
          <Input
            className="flex-1"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search stored chunks..."
          />
          <Button type="submit" variant="primary" loading={searching}>
            Search
          </Button>
        </form>
        <div className="max-h-72 space-y-3 overflow-y-auto pt-2">
          {searchResults.map((hit, idx) => (
            <div
              key={`${hit.source}-${hit.chunk_index}-${idx}`}
              className="rounded-xl border border-stroke-light dark:border-stroke-dark bg-canvas-light dark:bg-canvas-dark p-3 text-xs space-y-1"
            >
              <div className="flex items-center justify-between font-mono">
                <span className="text-accent-indigo">
                  {hit.source} #{hit.chunk_index}
                </span>
                <span className="text-accent-gold">score {hit.score}</span>
              </div>
              <p className="leading-relaxed text-ink-light dark:text-ink-dark">{hit.text}</p>
            </div>
          ))}
        </div>
      </Modal>

      {/* Connectors Catalog Modal */}
      <ConnectorsModal
        isOpen={connectorsOpen}
        onClose={() => setConnectorsOpen(false)}
        onSelectConnector={(item) =>
          notify({
            variant: 'info',
            title: `${item.name} · Coming Soon`,
            description: `${item.category} integration is on the roadmap.`,
          })
        }
      />

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Document Source"
        subtitle={`Remove "${deleteTarget}" from MongoDB Chatbot database?`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={confirmDelete}>
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-light-muted dark:text-ink-dark-muted">
          All embedded chunks for <code className="text-ink-light dark:text-ink-dark">{deleteTarget}</code>{' '}
          will be permanently deleted.
        </p>
      </Modal>
    </div>
  );
}
