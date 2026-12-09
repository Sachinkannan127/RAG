import React, { useState } from 'react';
import {
  ArrowRight,
  Cpu,
  Database,
  FileSearch,
  Globe,
  History,
  Layers,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import {
  AmbientBackground,
  Button,
  Card,
  ConnectorsGrid,
  DataTable,
  DemoVideoPlayer,
  Footer,
  Navbar,
} from '../components';
import {
  ContextCards,
  LoadingState,
  StructuredOutputCard,
  TaskRows,
  ThinkingTrace,
} from '../components/ai';
import { API_BASE } from '../services/ragApi';

const SYSTEM_SPECS = [
  { label: 'Embeddings', value: '3072-d · gemini-embedding-001' },
  { label: 'Chunker', value: '1000 chars · 200 overlap' },
  { label: 'Vector DB', value: 'Atlas · Chatbot.documents' },
  { label: 'Tools', value: 'KeenAble Web + Live Clock' },
];

const PIPELINE_STEPS = [
  {
    step: '01',
    title: 'Text Extraction',
    badge: '.pdf · .docx · .csv · .md',
    description:
      'Extracts PDFs with pypdf, Word files with python-docx, tables with stdlib csv, and UTF-8 Markdown/JSON.',
    icon: FileSearch,
    accent: 'text-accent-indigo',
  },
  {
    step: '02',
    title: 'Recursive Chunking',
    badge: 'LangChain Splitter',
    description:
      'Splits documents along semantic paragraph and sentence boundaries using RecursiveCharacterTextSplitter.',
    icon: Layers,
    accent: 'text-accent-gold',
  },
  {
    step: '03',
    title: 'Google Embeddings',
    badge: 'gemini-embedding-001',
    description:
      'Encodes chunks in batches of 50 into 3072-dimensional vectors via Google OpenAI-compatible embeddings.',
    icon: Cpu,
    accent: 'text-status-success',
  },
  {
    step: '04',
    title: 'MongoDB Atlas DB',
    badge: 'Cosine / $vectorSearch',
    description:
      'Persists chunks and vectors in Chatbot.documents and ranks top-k matches by cosine similarity.',
    icon: Database,
    accent: 'text-accent-indigo',
  },
];

const SAMPLE_TRACE_STEPS = [
  { step: 'embed', label: 'Embedded query · gemini-embedding-001', status: 'completed', ms: 184 },
  { step: 'search', label: 'Retrieved 2 context chunks from MongoDB', status: 'completed', ms: 62 },
  { step: 'tools_check', label: 'Tool · keenable_web_search (latest FastAPI docs)', status: 'completed', ms: 215 },
  { step: 'generate', label: 'Generated structured output · Fast (Groq)', status: 'completed', ms: 340 },
];

const SAMPLE_INGEST_TASKS = [
  { id: 'extract', label: 'Text Extraction', status: 'completed', meta: '14,280 chars' },
  { id: 'chunk', label: 'Recursive Chunking', status: 'completed', meta: '16 chunks' },
  { id: 'embed', label: 'Google Embeddings', status: 'completed', meta: '3072-d' },
  { id: 'store', label: 'MongoDB Atlas Store', status: 'completed', meta: '16 saved' },
];

const SAMPLE_CHUNKS = [
  {
    source: 'architecture.pdf',
    chunk_index: 0,
    score: 0.918,
    text: 'Documents are extracted cleanly and split with RecursiveCharacterTextSplitter before embedding.',
    chars: 94,
  },
  {
    source: 'mongodb-guide.md',
    chunk_index: 2,
    score: 0.874,
    text: 'Vectors are persisted in MongoDB Atlas Chatbot.documents and ranked by cosine similarity.',
    chars: 91,
  },
];

const SAMPLE_STRUCTURED = {
  title: 'AetherRAG Hybrid Architecture',
  summary:
    'Documents are chunked, embedded with gemini-embedding-001, stored in MongoDB Atlas, and paired with KeenAble LangChain tools for real-time answers.',
  key_points: [
    'Fast mode uses Groq (openai/gpt-oss-20b) for instant token streaming.',
    'Slow mode uses Google Gemini (3.5 Flash) for deeper multi-source synthesis.',
    'KeenAble Web Search + live system clock tools run on demand via LangChain.',
  ],
  citations: ['architecture.pdf', 'mongodb-guide.md'],
  confidence: 'high',
};

const PLATFORM_CAPABILITIES = [
  {
    title: 'KeenAble Web + Clock Tools',
    description:
      'LangChain binds keenable_web_search and live timezone resolution so answers cite fresh web pages and accurate real-time dates.',
    icon: Globe,
    tone: 'text-sky-400',
  },
  {
    title: 'Dual Output Modes',
    description:
      'Stream live Structured Markdown or toggle validated Pydantic JSON insights with citations and confidence.',
    icon: Terminal,
    tone: 'text-accent-indigo',
  },
  {
    title: 'Persistent Atlas History',
    description:
      'Conversations persist to Chatbot.conversations while @ scopes retrieval and / commands toggle tools fast.',
    icon: History,
    tone: 'text-accent-gold',
  },
];

const API_ENDPOINTS = [
  { method: 'POST', path: '/rag/ingest-file', purpose: 'Extract, chunk, embed & store uploaded files', target: 'Chatbot.documents' },
  { method: 'POST', path: '/rag/ingest-text', purpose: 'Chunk & embed raw text snippets into Atlas', target: 'Chatbot.documents' },
  { method: 'POST', path: '/rag/search', purpose: 'Cosine similarity search across stored vectors', target: 'Chatbot.documents' },
  { method: 'POST', path: '/rag/ask-events', purpose: 'Stream NDJSON trace, tools, context & tokens/JSON', target: 'Groq / Gemini + Tools' },
  { method: 'POST', path: '/tools/web-search', purpose: 'Direct KeenAble web search query helper', target: 'KeenAble API' },
  { method: 'POST', path: '/chats/save', purpose: 'Save or update conversation turns & metadata', target: 'Chatbot.conversations' },
  { method: 'GET', path: '/chats', purpose: 'List recent saved conversations', target: 'Chatbot.conversations' },
];

const ENDPOINT_COLUMNS = [
  {
    key: 'method',
    label: 'Method',
    render: (row) => (
      <span
        className={`rounded-md px-2 py-0.5 font-mono text-xs font-medium ${row.method === 'POST'
          ? 'bg-accent-indigo/15 text-accent-indigo'
          : 'bg-status-success/15 text-emerald-700 dark:text-status-success'
          }`}
      >
        {row.method}
      </span>
    ),
  },
  {
    key: 'path',
    label: 'Endpoint',
    render: (row) => <code className="font-mono text-xs font-medium">{row.path}</code>,
  },
  {
    key: 'purpose',
    label: 'Capability',
    render: (row) => (
      <span className="text-xs text-ink-light-muted dark:text-ink-dark-muted">{row.purpose}</span>
    ),
  },
  {
    key: 'target',
    label: 'Target',
    align: 'right',
    render: (row) => <span className="font-mono text-xs text-accent-gold">{row.target}</span>,
  },
];

const SHOWCASE_TABS = [
  { id: 'all', label: 'All Layers' },
  { id: 'trace', label: 'Trace & Tools' },
  { id: 'chunks', label: 'Vector Chunks' },
  { id: 'json', label: 'Structured JSON' },
  { id: 'api', label: 'FastAPI Routes' },
];

/**
 * Welcome page built with an asymmetric Split-Hero, Bento Grid architecture,
 * and sticky-rail interactive telemetry showcase floating over flowing Silk Waves.
 */
export function WelcomePage({
  theme,
  onToggleTheme,
  activeModel,
  onModelChange,
  sourceCount = 0,
  backendOnline = true,
  onEnterChat,
}) {
  const [showcaseTab, setShowcaseTab] = useState('all');

  const showSection = (id) => showcaseTab === 'all' || showcaseTab === id;

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-canvas-light/95 dark:bg-canvas-dark text-ink-light dark:text-ink-dark transition-colors duration-200">
      <AmbientBackground theme={theme} showDotGrid={false} showSilkWaves />
      <Navbar
        theme={theme}
        onToggleTheme={onToggleTheme}
        currentPage="welcome"
        onNavigate={(page) => {
          if (page === 'chat') onEnterChat?.();
        }}
        activeModel={activeModel}
        onModelChange={onModelChange}
      />

      <main className="relative z-10 mx-auto max-w-7xl space-y-14 px-4 py-10 sm:px-6 lg:px-8">
        {/* Asymmetric Split Hero (Editorial Left + Walkthrough Canvas Right) */}
        <section className="animate-fade-in grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-stroke-light dark:border-stroke-dark bg-surface-light/85 dark:bg-surface-dark/85 px-3.5 py-1.5 backdrop-blur-md">
              <span
                className={`h-2 w-2 rounded-full ${backendOnline ? 'bg-status-success animate-pulse' : 'bg-status-danger'
                  }`}
              />
              <span className="font-mono text-xs text-ink-light-muted dark:text-ink-dark-muted">
                {backendOnline
                  ? `Atlas Connected · ${sourceCount} sources · KeenAble ready`
                  : 'Connecting to FastAPI Backend...'}
              </span>
            </div>

            <h1 className="font-heading text-3xl sm:text-4xl lg:text-[42px] font-extrabold leading-[1.12] tracking-tight text-ink-light dark:text-ink-dark">
              Private knowledge meets{' '}
              <span className="bg-gradient-to-r from-accent-indigo via-sky-400 to-accent-gold bg-clip-text text-transparent">
                real-time intelligence.
              </span>
            </h1>

            <p className="text-base leading-relaxed text-ink-light-muted dark:text-ink-dark-muted">
              Extract documents cleanly, embed with Google{' '}
              <code className="font-mono text-sm text-accent-gold">gemini-embedding-001</code>, query
              MongoDB Atlas vectors, and invoke KeenAble web search tools via LangChain — streamed via
              Groq or Gemini.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button variant="primary" size="lg" onClick={onEnterChat}>
                <MessageSquare className="h-5 w-5" />
                Launch Chatbot
                <ArrowRight className="h-4 w-4" />
              </Button>
              <a
                href={`${API_BASE}/docs`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center rounded-xl border border-stroke-light dark:border-stroke-dark bg-surface-light/85 dark:bg-surface-dark/85 px-5 py-3 text-sm font-medium text-ink-light dark:text-ink-dark backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-indigo/60 hover:shadow-glow-soft"
              >
                Explore API Docs
              </a>
            </div>

            <dl className="grid grid-cols-2 gap-2.5 pt-2">
              {SYSTEM_SPECS.map((spec) => (
                <div
                  key={spec.label}
                  className="rounded-xl border border-stroke-light/80 dark:border-stroke-dark/80 bg-surface-light/75 dark:bg-surface-dark/75 px-3.5 py-2.5 backdrop-blur-md"
                >
                  <dt className="font-mono text-[10px] uppercase tracking-wider text-ink-light-muted dark:text-ink-dark-muted">
                    {spec.label}
                  </dt>
                  <dd className="mt-0.5 truncate font-mono text-xs font-medium text-ink-light dark:text-ink-dark">
                    {spec.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-stroke-light dark:border-stroke-dark bg-surface-light/80 dark:bg-surface-dark/80 p-3 shadow-glow-soft backdrop-blur-xl">
              <DemoVideoPlayer theme={theme} />
            </div>
          </div>
        </section>

        {/* Bento Architecture Grid (Pipeline Matrix + Engine Switcher + Capabilities) */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Bento Card: 2x2 RAG Pipeline Stages */}
          <Card
            className="lg:col-span-7"
            title="Four-Stage Retrieval Architecture"
            subtitle="From raw document upload to grounded, streamed generation."
            action={
              <Button variant="ghost" size="sm" onClick={onEnterChat}>
                Try Live →
              </Button>
            }
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {PIPELINE_STEPS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.step}
                    className="rounded-xl border border-stroke-light dark:border-stroke-dark bg-canvas-light/70 dark:bg-canvas-dark/70 p-4 transition-colors hover:border-accent-indigo/40"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-semibold text-ink-light-muted dark:text-ink-dark-muted">
                        STAGE {item.step}
                      </span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-stroke-light dark:border-stroke-dark bg-surface-light dark:bg-surface-dark">
                        <Icon className={`h-4 w-4 ${item.accent}`} />
                      </span>
                    </div>
                    <h3 className="mt-3 font-heading text-base font-bold tracking-tight text-ink-light dark:text-ink-dark">
                      {item.title}
                    </h3>
                    <p className="mt-0.5 font-mono text-[11px] text-accent-gold">{item.badge}</p>
                    <p className="mt-2 text-xs leading-relaxed text-ink-light-muted dark:text-ink-dark-muted">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Right Bento Column: Engines + Core Capabilities */}
          <div className="flex flex-col gap-6 lg:col-span-5">
            <Card
              goldAccent
              title="Dual LangChain Engines"
              subtitle="Click an engine to launch with that profile active."
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
                <button
                  type="button"
                  onClick={() => {
                    onModelChange?.('Fast');
                    onEnterChat?.();
                  }}
                  className={`group flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-all ${activeModel === 'Fast'
                    ? 'border-accent-indigo bg-accent-indigo/10 shadow-glow-soft'
                    : 'border-stroke-light dark:border-stroke-dark bg-canvas-light/70 dark:bg-canvas-dark/70 hover:border-accent-indigo/50'
                    }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Zap className="h-4 w-4 text-accent-indigo" />
                      <span className="font-heading text-sm font-bold text-ink-light dark:text-ink-dark">
                        Fast · Groq (gpt-oss-20b)
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ink-light-muted dark:text-ink-dark-muted">
                      Sub-second streaming for instant Q&amp;A and rapid tool calls.
                    </p>
                  </div>
                  <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-accent-indigo opacity-70 transition-transform group-hover:translate-x-0.5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onModelChange?.('Slow');
                    onEnterChat?.();
                  }}
                  className={`group flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-all ${activeModel === 'Slow'
                    ? 'border-accent-gold bg-accent-gold/10 shadow-glow-gold'
                    : 'border-stroke-light dark:border-stroke-dark bg-canvas-light/70 dark:bg-canvas-dark/70 hover:border-accent-gold/50'
                    }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-accent-gold" />
                      <span className="font-heading text-sm font-bold text-ink-light dark:text-ink-dark">
                        Slow · Gemini (3.5 Flash)
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ink-light-muted dark:text-ink-dark-muted">
                      Deep synthesis across multi-document evidence and schemas.
                    </p>
                  </div>
                  <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-accent-gold opacity-70 transition-transform group-hover:translate-x-0.5" />
                </button>
              </div>
            </Card>

            <Card title="Built-in Workspace Capabilities">
              <div className="space-y-3">
                {PLATFORM_CAPABILITIES.map((cap) => {
                  const Icon = cap.icon;
                  return (
                    <div key={cap.title} className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-stroke-light dark:border-stroke-dark bg-canvas-light dark:bg-canvas-dark">
                        <Icon className={`h-4 w-4 ${cap.tone}`} />
                      </span>
                      <div>
                        <h3 className="font-heading text-sm font-semibold text-ink-light dark:text-ink-dark">
                          {cap.title}
                        </h3>
                        <p className="text-xs leading-relaxed text-ink-light-muted dark:text-ink-dark-muted">
                          {cap.description}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        </section>

        {/* Sticky Narrative Rail + Filterable AI-Native Inspector */}
        <section className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="space-y-5 lg:sticky lg:top-24 lg:col-span-4">
            <div>
              <p className="font-mono text-xs uppercase tracking-wider text-accent-indigo">
                Interactive Inspector
              </p>
              <h2 className="mt-1 font-heading text-2xl sm:text-3xl font-bold tracking-tight text-ink-light dark:text-ink-dark">
                Full transparency at every step
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-light-muted dark:text-ink-dark-muted">
                Every request emits structured NDJSON trace events, vector scores, tool calls, and
                validated responses. Filter the inspection panels on the right.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {SHOWCASE_TABS.map((tab) => {
                const active = showcaseTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setShowcaseTab(tab.id)}
                    className={`rounded-full border px-3 py-1.5 font-mono text-xs transition-all ${active
                      ? 'border-accent-indigo bg-accent-indigo text-white shadow-glow-soft'
                      : 'border-stroke-light dark:border-stroke-dark bg-surface-light/80 dark:bg-surface-dark/80 text-ink-light-muted dark:text-ink-dark-muted hover:text-ink-light dark:hover:text-ink-dark'
                      }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl border border-stroke-light dark:border-stroke-dark bg-surface-light/80 dark:bg-surface-dark/80 p-4 backdrop-blur-md">
              <div className="flex items-center gap-2 font-mono text-xs text-status-success">
                <ShieldCheck className="h-4 w-4" />
                <span>Ground-truth citations &amp; tool provenance</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-light-muted dark:text-ink-dark-muted">
                Use <code className="font-mono text-accent-gold">@filename</code> to scope MongoDB
                search or <code className="font-mono text-accent-indigo">/web</code> to toggle
                KeenAble search live in the composer.
              </p>
            </div>
          </div>

          <div className="space-y-6 lg:col-span-8">
            {showSection('trace') && (
              <Card
                title="Thinking Trace & Ingestion Telemetry"
                subtitle="Step-by-step timings across embedding, MongoDB retrieval, KeenAble tools, and LLM streaming."
              >
                <div className="space-y-4">
                  <LoadingState label="Embedding, Searching & Calling Tools" variant="grid" elapsedMs={801} />
                  <ThinkingTrace steps={SAMPLE_TRACE_STEPS} totalMs={801} />
                  <TaskRows tasks={SAMPLE_INGEST_TASKS} />
                </div>
              </Card>
            )}

            {showSection('chunks') && (
              <Card
                goldAccent
                title="Retrieved MongoDB Vector Chunks"
                subtitle="Inspect exact source fragments and cosine similarity scores before answering."
              >
                <ContextCards matches={SAMPLE_CHUNKS} />
              </Card>
            )}

            {showSection('json') && (
              <Card
                title="Pydantic-Validated Structured Output"
                subtitle="Toggle formatted insights vs raw JSON schema payload inside any answer."
              >
                <StructuredOutputCard data={SAMPLE_STRUCTURED} />
              </Card>
            )}

            {showSection('api') && (
              <Card
                title="FastAPI Backend Architecture"
                subtitle="REST & NDJSON endpoints powering ingestion, vector search, KeenAble tools, and persistence."
                action={
                  <a
                    href={`${API_BASE}/docs`}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-xs text-accent-indigo hover:underline"
                  >
                    Open Swagger →
                  </a>
                }
              >
                <DataTable
                  columns={ENDPOINT_COLUMNS}
                  rows={API_ENDPOINTS}
                  getRowKey={(row) => `${row.method}-${row.path}`}
                />
              </Card>
            )}
          </div>
        </section>

        {/* Upcoming App Connectors Showcase */}
        <section id="welcome-connectors" className="space-y-5 scroll-mt-24">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono text-xs uppercase tracking-wider text-accent-gold">
                Integrations &amp; Connectors
              </p>
              <h2 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-ink-light dark:text-ink-dark">
                Connect your tools &amp; channels
              </h2>
            </div>
            <span className="inline-flex w-fit items-center rounded-full border border-accent-gold/35 bg-accent-gold/15 px-3 py-1 font-mono text-xs text-amber-700 dark:text-accent-gold">
              10 Connectors · Coming Soon
            </span>
          </div>

          <ConnectorsGrid onSelect={() => onEnterChat?.()} />
        </section>

        {/* Horizontal Split Closing Banner */}
        <section className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-accent-indigo/30 bg-surface-light/85 dark:bg-surface-dark/85 p-7 backdrop-blur-xl shadow-glow-soft sm:flex-row sm:items-center">
          <div className="max-w-xl space-y-1.5">
            <h2 className="font-heading text-xl sm:text-2xl font-bold tracking-tight text-ink-light dark:text-ink-dark">
              Ready to chat with your knowledge base and live web tools?
            </h2>
            <p className="text-sm text-ink-light-muted dark:text-ink-dark-muted">
              Upload documents to MongoDB Atlas, scope with <code className="font-mono">@</code>,
              and stream cited responses immediately.
            </p>
          </div>
          <Button variant="primary" size="lg" onClick={onEnterChat} className="shrink-0">
            <MessageSquare className="h-5 w-5" />
            Open Workspace
            <ArrowRight className="h-4 w-4" />
          </Button>
        </section>
      </main>

      <Footer apiUrl={API_BASE} />
    </div>
  );
}
