import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileText,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  Button,
  Card,
  DataTable,
  Footer,
  HeroHeader,
  Input,
  Modal,
  Navbar,
  Select,
  Textarea,
  useToast,
} from '../components';
import {
  API_BASE,
  checkHealth,
  deleteSource,
  ingestFile,
  ingestText,
  listSources,
  searchDocuments,
  streamAsk,
} from '../services/ragApi';

export function RagWorkspacePage({ theme, onToggleTheme }) {
  const { notify } = useToast();
  const questionInputRef = useRef(null);
  const streamAbortRef = useRef(null);

  const [backendOnline, setBackendOnline] = useState(true);
  const [model, setModel] = useState('Fast');
  const [useRag, setUseRag] = useState(false);
  const [sources, setSources] = useState([]);
  const [selectedSource, setSelectedSource] = useState('');
  const [loadingSources, setLoadingSources] = useState(false);

  // Ask / streaming state
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);

  // File upload state
  const [selectedFile, setSelectedFile] = useState(null);
  const [chunkSize, setChunkSize] = useState(1000);
  const [chunkOverlap, setChunkOverlap] = useState(200);
  const [uploading, setUploading] = useState(false);

  // Semantic search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);

  // Modals
  const [ingestModalOpen, setIngestModalOpen] = useState(false);
  const [rawSource, setRawSource] = useState('notes.txt');
  const [rawText, setRawText] = useState('');
  const [ingestingText, setIngestingText] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const refreshData = useCallback(async () => {
    setLoadingSources(true);
    try {
      const ok = await checkHealth();
      setBackendOnline(ok);
      const list = await listSources();
      setSources(list);
    } catch (err) {
      setBackendOnline(false);
      notify({
        variant: 'danger',
        title: 'Could not reach backend',
        description: err.message,
      });
    } finally {
      setLoadingSources(false);
    }
  }, [notify]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const handleAskSubmit = async (event) => {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) {
      notify({ variant: 'danger', title: 'Enter a question first' });
      return;
    }

    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setAnswer('');
    setIsStreaming(true);

    try {
      await streamAsk({
        question: trimmed,
        model,
        source: selectedSource,
        useRag,
        signal: controller.signal,
        onChunk: (chunk) => setAnswer((prev) => prev + chunk),
      });
    } catch (err) {
      if (err.name !== 'AbortError') {
        notify({
          variant: 'danger',
          title: 'Generation failed',
          description: err.message,
        });
      }
    } finally {
      setIsStreaming(false);
    }
  };

  const handleUploadFile = async (event) => {
    event.preventDefault();
    if (!selectedFile) {
      notify({ variant: 'danger', title: 'Choose a file to upload' });
      return;
    }
    setUploading(true);
    try {
      const res = await ingestFile(selectedFile, { chunkSize, chunkOverlap });
      notify({
        variant: 'success',
        title: `Indexed ${res.source}`,
        description: `${res.chunks_stored} chunks embedded & stored in MongoDB.`,
      });
      setSelectedFile(null);
      await refreshData();
    } catch (err) {
      notify({ variant: 'danger', title: 'Ingestion failed', description: err.message });
    } finally {
      setUploading(false);
    }
  };

  const handleIngestRawText = async (event) => {
    event.preventDefault();
    if (!rawText.trim() || !rawSource.trim()) {
      notify({ variant: 'danger', title: 'Source name and text are required' });
      return;
    }
    setIngestingText(true);
    try {
      const res = await ingestText({
        text: rawText,
        source: rawSource.trim(),
        chunkSize,
        chunkOverlap,
      });
      notify({
        variant: 'success',
        title: `Stored ${res.source}`,
        description: `${res.chunks_stored} chunks embedded with Google gemini-embedding-001.`,
      });
      setRawText('');
      setIngestModalOpen(false);
      await refreshData();
    } catch (err) {
      notify({ variant: 'danger', title: 'Text ingestion failed', description: err.message });
    } finally {
      setIngestingText(false);
    }
  };

  const handleSearch = async (event) => {
    event.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await searchDocuments({
        query: searchQuery.trim(),
        topK: 5,
        source: selectedSource,
      });
      setSearchResults(res.results || []);
      notify({
        variant: 'info',
        title: `Found ${res.count} matching chunks`,
      });
    } catch (err) {
      notify({ variant: 'danger', title: 'Search failed', description: err.message });
    } finally {
      setSearching(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await deleteSource(deleteTarget);
      notify({
        variant: 'success',
        title: `Removed ${deleteTarget}`,
        description: `Deleted ${res.deleted_chunks} vector chunks.`,
      });
      if (selectedSource === deleteTarget) setSelectedSource('');
      setDeleteTarget(null);
      await refreshData();
    } catch (err) {
      notify({ variant: 'danger', title: 'Delete failed', description: err.message });
    }
  };

  const sourceOptions = [
    { value: '', label: 'All indexed sources' },
    ...sources.map((src) => ({ value: src, label: src })),
  ];

  const sourceRows = sources.map((src) => ({ source: src }));

  const sourceColumns = [
    {
      key: 'source',
      label: 'Document Source',
      render: (row) => (
        <div className="flex items-center gap-3">
          <FileText className="h-4 w-4 text-accent-indigo" />
          <span className="font-mono text-sm font-medium">{row.source}</span>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Vector Store',
      render: () => (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-status-success/15 px-2.5 py-0.5 font-mono text-xs text-emerald-700 dark:text-status-success">
          MongoDB Indexed
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSelectedSource(row.source)}
          >
            Scope
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => setDeleteTarget(row.source)}
            aria-label={`Delete ${row.source}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="min-h-screen bg-canvas-light dark:bg-canvas-dark text-ink-light dark:text-ink-dark transition-colors duration-200">
      <Navbar
        theme={theme}
        onToggleTheme={onToggleTheme}
        activeModel={model}
        onModelChange={setModel}
        onOpenIngestModal={() => setIngestModalOpen(true)}
      />

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        <HeroHeader
          sourceCount={sources.length}
          activeModel={model}
          backendOnline={backendOnline}
          onQuickFocusAsk={() => questionInputRef.current?.focus()}
          onOpenIngestModal={() => setIngestModalOpen(true)}
        />

        {/* Workspace Grid */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left 7 cols: Streaming Ask Console */}
          <div className="space-y-8 lg:col-span-7">
            <Card
              title="Streaming Q&A Console"
              subtitle="Stream answers word-by-word grounded in your MongoDB vector store."
              goldAccent
              action={
                <div className="flex items-center gap-2">
                  <Button
                    variant={useRag ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() => setUseRag((prev) => !prev)}
                  >
                    {useRag ? 'RAG Grounded' : 'Direct LLM'}
                  </Button>
                </div>
              }
            >
              <form onSubmit={handleAskSubmit} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Select
                    label="Model Speed"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    options={[
                      { value: 'Fast', label: 'Fast — Groq (gpt-oss-20b)' },
                      { value: 'Slow', label: 'Slow — Gemini (3.5 Flash)' },
                    ]}
                  />
                  <Select
                    label="Context Scope"
                    value={selectedSource}
                    onChange={(e) => setSelectedSource(e.target.value)}
                    options={sourceOptions}
                    disabled={!useRag}
                  />
                </div>

                <Textarea
                  ref={questionInputRef}
                  label="Your Question"
                  rows={3}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask anything about your uploaded documents..."
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="font-mono text-xs text-ink-light-muted dark:text-ink-dark-muted">
                    Endpoint: {useRag ? '/rag/ask' : '/ask'} · {model}
                  </span>
                  <div className="flex gap-2">
                    {isStreaming && (
                      <Button
                        variant="ghost"
                        size="md"
                        onClick={() => streamAbortRef.current?.abort()}
                      >
                        Stop
                      </Button>
                    )}
                    <Button type="submit" variant="primary" size="md" loading={isStreaming}>
                      <Send className="h-4 w-4" />
                      {isStreaming ? 'Streaming...' : 'Run Query'}
                    </Button>
                  </div>
                </div>
              </form>

              {/* Streamed Response Output */}
              <div className="mt-6 rounded-xl border border-stroke-light dark:border-stroke-dark bg-canvas-light dark:bg-canvas-dark p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-mono text-xs uppercase tracking-wider text-ink-light-muted dark:text-ink-dark-muted">
                    Stream Output
                  </span>
                  {answer && (
                    <Button variant="ghost" size="sm" onClick={() => setAnswer('')}>
                      Clear
                    </Button>
                  )}
                </div>
                <div className="min-h-[140px] whitespace-pre-wrap text-sm leading-relaxed text-ink-light dark:text-ink-dark">
                  {answer || (
                    <span className="text-ink-light-muted dark:text-ink-dark-muted">
                      Streamed tokens will appear here in real time.
                    </span>
                  )}
                </div>
              </div>
            </Card>

            {/* Semantic Vector Search Card */}
            <Card
              title="Vector Similarity Search"
              subtitle="Inspect top matching recursive chunks ranked by cosine similarity."
            >
              <form onSubmit={handleSearch} className="flex flex-col gap-3 sm:flex-row">
                <Input
                  className="flex-1"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search MongoDB vector embeddings..."
                  aria-label="Vector search query"
                />
                <Button type="submit" variant="secondary" loading={searching}>
                  <Search className="h-4 w-4" />
                  Search
                </Button>
              </form>

              {searchResults.length > 0 && (
                <div className="mt-4 space-y-3">
                  {searchResults.map((hit, idx) => (
                    <article
                      key={`${hit.source}-${hit.chunk_index}-${idx}`}
                      className="rounded-xl border border-stroke-light dark:border-stroke-dark bg-canvas-light dark:bg-canvas-dark p-4 transition-all duration-200 hover:border-accent-indigo/50"
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs text-accent-indigo">
                          {hit.source} · chunk #{hit.chunk_index}
                        </span>
                        <span className="rounded-full bg-accent-gold/15 px-2.5 py-0.5 font-mono text-xs text-amber-700 dark:text-accent-gold">
                          score {hit.score}
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed text-ink-light dark:text-ink-dark">
                        {hit.text}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Right 5 cols: Document Ingestion + MongoDB Sources Table */}
          <div className="space-y-8 lg:col-span-5">
            <Card
              title="Ingest Document"
              subtitle="Supports .pdf, .docx, .txt, .md, .csv, and .json files."
              hoverable
            >
              <form onSubmit={handleUploadFile} className="space-y-4">
                <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-stroke-light dark:border-stroke-dark bg-canvas-light dark:bg-canvas-dark p-6 text-center transition-all duration-200 hover:border-accent-indigo focus-within:ring-2 focus-within:ring-accent-indigo">
                  <Upload className="h-6 w-6 text-accent-indigo" />
                  <span className="text-sm font-medium text-ink-light dark:text-ink-dark">
                    {selectedFile ? selectedFile.name : 'Click to select a document'}
                  </span>
                  <span className="font-mono text-xs text-ink-light-muted dark:text-ink-dark-muted">
                    Recursive chunking + Google embeddings
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt,.md,.csv,.tsv,.json,.log,.yaml,.yml"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                    className="sr-only"
                  />
                </label>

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

                <div className="flex flex-wrap gap-3">
                  <Button type="submit" variant="primary" loading={uploading} className="flex-1">
                    Extract &amp; Store
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => setIngestModalOpen(true)}
                  >
                    Paste Text
                  </Button>
                </div>
              </form>
            </Card>

            <Card
              title="Knowledge Base Sources"
              subtitle="Documents persisted in MongoDB Atlas."
              action={
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={refreshData}
                  loading={loadingSources}
                  aria-label="Refresh sources"
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>
              }
            >
              <DataTable
                columns={sourceColumns}
                rows={sourceRows}
                getRowKey={(row) => row.source}
                emptyMessage="No documents stored yet. Upload a file or paste text to begin."
              />
            </Card>
          </div>
        </div>
      </main>

      <Footer apiUrl={API_BASE} />

      {/* Paste Raw Text Modal */}
      <Modal
        isOpen={ingestModalOpen}
        onClose={() => setIngestModalOpen(false)}
        title="Ingest Raw Text"
        subtitle="Recursively chunk, embed with Gemini, and store directly in MongoDB."
        footer={
          <>
            <Button variant="ghost" onClick={() => setIngestModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="ingest-text-form"
              variant="primary"
              loading={ingestingText}
            >
              Embed &amp; Save
            </Button>
          </>
        }
      >
        <form id="ingest-text-form" onSubmit={handleIngestRawText} className="space-y-4">
          <Input
            label="Source Identifier"
            value={rawSource}
            onChange={(e) => setRawSource(e.target.value)}
            placeholder="e.g. architecture-notes.md"
          />
          <Textarea
            label="Document Content"
            rows={6}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Paste text to split and index..."
          />
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Vector Source"
        subtitle={`Remove all chunks for "${deleteTarget}" from MongoDB?`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={confirmDelete}>
              Delete Source
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-ink-light-muted dark:text-ink-dark-muted">
          This removes all stored embeddings associated with{' '}
          <code className="text-ink-light dark:text-ink-dark">{deleteTarget}</code>. You can
          re-ingest the file anytime.
        </p>
      </Modal>
    </div>
  );
}
