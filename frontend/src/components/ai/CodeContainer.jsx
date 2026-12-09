import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Loader2,
  Play,
  RotateCcw,
  Terminal,
  X,
} from 'lucide-react';
import { runCode } from '../../services/ragApi';

export const LANGUAGE_OPTIONS = [
  { id: 'python', label: 'Python', ext: 'py', runnable: true },
  { id: 'javascript', label: 'JavaScript', ext: 'js', runnable: true },
  { id: 'typescript', label: 'TypeScript', ext: 'ts', runnable: true },
  { id: 'c', label: 'C', ext: 'c', runnable: true },
  { id: 'cpp', label: 'C++', ext: 'cpp', runnable: true },
  { id: 'java', label: 'Java', ext: 'java', runnable: true },
  { id: 'go', label: 'Go', ext: 'go', runnable: true },
  { id: 'rust', label: 'Rust', ext: 'rs', runnable: true },
  { id: 'csharp', label: 'C#', ext: 'cs', runnable: true },
  { id: 'sql', label: 'SQL (SQLite)', ext: 'sql', runnable: true },
  { id: 'php', label: 'PHP', ext: 'php', runnable: true },
  { id: 'ruby', label: 'Ruby', ext: 'rb', runnable: true },
  { id: 'bash', label: 'Bash / Shell', ext: 'sh', runnable: true },
  { id: 'powershell', label: 'PowerShell', ext: 'ps1', runnable: true },
  { id: 'swift', label: 'Swift', ext: 'swift', runnable: true },
  { id: 'kotlin', label: 'Kotlin', ext: 'kt', runnable: true },
  { id: 'scala', label: 'Scala', ext: 'scala', runnable: true },
  { id: 'lua', label: 'Lua', ext: 'lua', runnable: true },
  { id: 'r', label: 'R', ext: 'r', runnable: true },
  { id: 'perl', label: 'Perl', ext: 'pl', runnable: true },
  { id: 'haskell', label: 'Haskell', ext: 'hs', runnable: true },
  { id: 'elixir', label: 'Elixir', ext: 'ex', runnable: true },
  { id: 'zig', label: 'Zig', ext: 'zig', runnable: true },
  { id: 'julia', label: 'Julia', ext: 'jl', runnable: true },
  { id: 'nim', label: 'Nim', ext: 'nim', runnable: true },
  { id: 'ocaml', label: 'OCaml', ext: 'ml', runnable: true },
  { id: 'groovy', label: 'Groovy', ext: 'groovy', runnable: true },
  { id: 'pascal', label: 'Pascal', ext: 'pas', runnable: true },
  { id: 'd', label: 'D', ext: 'd', runnable: true },
  { id: 'crystal', label: 'Crystal', ext: 'cr', runnable: true },
  { id: 'erlang', label: 'Erlang', ext: 'erl', runnable: true },
  { id: 'json', label: 'JSON (Validate)', ext: 'json', runnable: true },
  { id: 'html', label: 'HTML / Preview', ext: 'html', runnable: false },
  { id: 'css', label: 'CSS', ext: 'css', runnable: false },
  { id: 'markdown', label: 'Markdown', ext: 'md', runnable: false },
];

const RUNNABLE_SET = new Set(LANGUAGE_OPTIONS.filter((l) => l.runnable).map((l) => l.id));

const ALIAS_MAP = {
  py: 'python',
  python3: 'python',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  'c++': 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  cs: 'csharp',
  'c#': 'csharp',
  dotnet: 'csharp',
  golang: 'go',
  rs: 'rust',
  rb: 'ruby',
  kt: 'kotlin',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  ps1: 'powershell',
  pwsh: 'powershell',
  pl: 'perl',
  hs: 'haskell',
  ex: 'elixir',
  exs: 'elixir',
  jl: 'julia',
  ml: 'ocaml',
  pas: 'pascal',
  sqlite: 'sql',
  sqlite3: 'sql',
  mysql: 'sql',
  postgres: 'sql',
  postgresql: 'sql',
  svg: 'html',
  htm: 'html',
  md: 'markdown',
};

export function normalizeCodeLanguage(raw = '') {
  const cleaned = String(raw).trim().toLowerCase();
  const mapped = ALIAS_MAP[cleaned] || cleaned;
  if (LANGUAGE_OPTIONS.some((l) => l.id === mapped)) return mapped;
  return 'python';
}

export function isRunnableLanguage(raw = '') {
  const cleaned = String(raw).trim().toLowerCase();
  const mapped = ALIAS_MAP[cleaned] || cleaned;
  return RUNNABLE_SET.has(mapped);
}

/**
 * Interactive split-pane / slide-over Code Container supporting multi-language
 * compile & execution (POST /tools/run-code), stdin input, and HTML preview.
 */
export function CodeContainer({
  isOpen,
  code,
  language = 'python',
  title = 'workspace.py',
  autoRunTick = 0,
  onChangeCode,
  onChangeLanguage,
  onClose,
}) {
  const [viewTab, setViewTab] = useState('code'); // 'code' | 'preview'
  const [stdinText, setStdinText] = useState('');
  const [showStdin, setShowStdin] = useState(false);
  const [copied, setCopied] = useState(false);
  const [running, setRunning] = useState(false);
  const [execResult, setExecResult] = useState(null);
  const [execError, setExecError] = useState('');
  const gutterRef = useRef(null);
  const textareaRef = useRef(null);
  const lastAutoRunTickRef = useRef(0);

  const normalizedLang = normalizeCodeLanguage(language);
  const canRun = RUNNABLE_SET.has(normalizedLang);
  const canPreviewHtml = normalizedLang === 'html';

  useEffect(() => {
    if (!canPreviewHtml && viewTab === 'preview') {
      setViewTab('code');
    }
  }, [canPreviewHtml, viewTab]);

  const handleRunCode = useCallback(async () => {
    const trimmed = (code || '').trim();
    if (!trimmed || running || !canRun) return;
    setRunning(true);
    setExecError('');
    try {
      const res = await runCode({
        code: trimmed,
        language: normalizedLang,
        stdin: stdinText,
      });
      setExecResult(res);
    } catch (err) {
      setExecError(err.message || 'Execution failed');
    } finally {
      setRunning(false);
    }
  }, [code, running, canRun, normalizedLang, stdinText]);

  useEffect(() => {
    if (isOpen && autoRunTick > 0 && autoRunTick !== lastAutoRunTickRef.current && canRun) {
      lastAutoRunTickRef.current = autoRunTick;
      handleRunCode();
    }
  }, [autoRunTick, isOpen, canRun, handleRunCode]);

  if (!isOpen) return null;

  const lines = (code || '').split('\n');
  const lineCount = Math.max(1, lines.length);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code || '');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownload = () => {
    const langMeta = LANGUAGE_OPTIONS.find((l) => l.id === normalizedLang);
    const ext = langMeta?.ext || 'txt';
    const filename = `aetherrag-snippet.${ext}`;
    const blob = new Blob([code || ''], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleEditorKeyDown = (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = `${code.slice(0, start)}  ${code.slice(end)}`;
      onChangeCode?.(next);
      window.requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 2;
          textareaRef.current.selectionEnd = start + 2;
        }
      });
    }
  };

  const handleScrollSync = () => {
    if (gutterRef.current && textareaRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  return (
    <aside
      aria-label="Code Container"
      className="fixed inset-y-0 right-0 z-30 flex w-full flex-col border-l border-stroke-light dark:border-stroke-dark bg-surface-light/95 dark:bg-[#0D1017]/95 backdrop-blur-2xl shadow-2xl lg:static lg:z-10 lg:w-[46%] lg:max-w-2xl lg:shrink-0"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stroke-light/80 dark:border-stroke-dark px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-indigo/15 text-accent-indigo">
            <Code2 className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-heading text-sm font-semibold text-ink-light dark:text-ink-dark">
              Code Container
            </p>
            <p className="truncate font-mono text-[10px] text-ink-light-muted dark:text-ink-dark-muted">
              {title} · {lineCount} {lineCount === 1 ? 'line' : 'lines'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={normalizedLang}
            onChange={(e) => onChangeLanguage?.(e.target.value)}
            aria-label="Code language"
            className="h-7 rounded-lg border border-stroke-light dark:border-stroke-dark bg-canvas-light dark:bg-canvas-dark px-2 font-mono text-xs text-ink-light dark:text-ink-dark focus:outline-none focus:ring-2 focus:ring-accent-indigo"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          {canPreviewHtml && (
            <div className="flex rounded-lg border border-stroke-light dark:border-stroke-dark bg-canvas-light dark:bg-canvas-dark p-0.5 font-mono text-[11px]">
              <button
                type="button"
                onClick={() => setViewTab('code')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                  viewTab === 'code'
                    ? 'bg-accent-indigo text-white'
                    : 'text-ink-light-muted dark:text-ink-dark-muted'
                }`}
              >
                <Code2 className="h-3 w-3" />
                Code
              </button>
              <button
                type="button"
                onClick={() => setViewTab('preview')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                  viewTab === 'preview'
                    ? 'bg-accent-indigo text-white'
                    : 'text-ink-light-muted dark:text-ink-dark-muted'
                }`}
              >
                <Eye className="h-3 w-3" />
                Preview
              </button>
            </div>
          )}

          {canRun && (
            <>
              <button
                type="button"
                onClick={() => setShowStdin((prev) => !prev)}
                className={`h-7 rounded-lg border px-2 font-mono text-[11px] transition-colors ${
                  showStdin || stdinText
                    ? 'border-accent-indigo/50 bg-accent-indigo/15 text-accent-indigo'
                    : 'border-stroke-light dark:border-stroke-dark text-ink-light-muted dark:text-ink-dark-muted hover:text-ink-light dark:hover:text-ink-dark'
                }`}
              >
                stdin
              </button>
              <button
                type="button"
                onClick={handleRunCode}
                disabled={running || !(code || '').trim()}
                className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 font-mono text-xs font-medium text-white transition-colors hover:bg-emerald-500 disabled:opacity-45"
              >
                {running ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3 fill-current" />}
                <span>{running ? 'Running' : 'Run'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleCopy}
            title="Copy code"
            aria-label="Copy code"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-stroke-light dark:border-stroke-dark text-ink-light-muted hover:text-ink-light dark:text-ink-dark-muted dark:hover:text-ink-dark"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-status-success" /> : <Copy className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            title="Download file"
            aria-label="Download file"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-stroke-light dark:border-stroke-dark text-ink-light-muted hover:text-ink-light dark:text-ink-dark-muted dark:hover:text-ink-dark"
          >
            <Download className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setExecResult(null);
              setExecError('');
            }}
            title="Clear console output"
            aria-label="Clear console output"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-stroke-light dark:border-stroke-dark text-ink-light-muted hover:text-ink-light dark:text-ink-dark-muted dark:hover:text-ink-dark"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Code Container"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-stroke-light dark:border-stroke-dark text-ink-light-muted hover:text-ink-light dark:text-ink-dark-muted dark:hover:text-ink-dark"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Editor OR HTML Preview Body */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden bg-canvas-light dark:bg-[#080A0F]">
        {viewTab === 'preview' && canPreviewHtml ? (
          <iframe
            title="HTML live preview"
            sandbox="allow-scripts"
            srcDoc={code}
            className="h-full w-full bg-white"
          />
        ) : (
          <div className="flex flex-1 min-h-0 overflow-hidden">
            {/* Synchronized Line Numbers */}
            <div
              ref={gutterRef}
              aria-hidden="true"
              className="select-none overflow-hidden border-r border-stroke-light/60 dark:border-stroke-dark/60 bg-surface-light/40 dark:bg-surface-dark/40 px-2.5 py-3 text-right font-mono text-xs leading-6 text-ink-light-muted/60 dark:text-ink-dark-muted/50"
            >
              {lines.map((_, idx) => (
                <div key={idx}>{idx + 1}</div>
              ))}
            </div>

            {/* Monospace Code Editor */}
            <textarea
              ref={textareaRef}
              value={code}
              onChange={(e) => onChangeCode?.(e.target.value)}
              onKeyDown={handleEditorKeyDown}
              onScroll={handleScrollSync}
              spellCheck={false}
              aria-label="Code editor"
              placeholder="Write code in any supported language or click Run on a chat snippet..."
              className="sidebar-scroll flex-1 resize-none overflow-auto bg-transparent p-3 font-mono text-xs leading-6 text-ink-light dark:text-ink-dark focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Optional stdin drawer */}
      {showStdin && canRun && (
        <div className="shrink-0 border-t border-stroke-light dark:border-stroke-dark bg-surface-light/70 dark:bg-[#0B0E15] px-3 py-2">
          <textarea
            rows={2}
            value={stdinText}
            onChange={(e) => setStdinText(e.target.value)}
            placeholder="Optional standard input (stdin)..."
            aria-label="Program standard input"
            className="w-full resize-none rounded-lg border border-stroke-light dark:border-stroke-dark bg-canvas-light dark:bg-canvas-dark px-2.5 py-1.5 font-mono text-xs text-ink-light dark:text-ink-dark focus:outline-none focus:ring-1 focus:ring-accent-indigo"
          />
        </div>
      )}

      {/* Multi-Language Output Console */}
      {(execResult || execError) && (
        <div className="max-h-56 shrink-0 overflow-y-auto border-t border-stroke-light dark:border-stroke-dark bg-surface-light/90 dark:bg-[#0B0E15] p-3 sidebar-scroll">
          <div className="mb-1.5 flex items-center justify-between font-mono text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-ink-light dark:text-ink-dark">
              <Terminal className="h-3.5 w-3.5 text-accent-indigo" />
              <span>Console Output</span>
              {execResult?.engine && (
                <span className="text-[10px] text-ink-light-muted dark:text-ink-dark-muted">
                  · {execResult.engine}
                </span>
              )}
            </span>
            {execResult && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] ${
                  execResult.returncode === 0
                    ? 'bg-status-success/15 text-emerald-700 dark:text-status-success'
                    : 'bg-status-danger/15 text-red-700 dark:text-status-danger'
                }`}
              >
                exit {execResult.returncode}
              </span>
            )}
          </div>

          {execError && (
            <pre className="whitespace-pre-wrap font-mono text-xs text-red-700 dark:text-status-danger">
              {execError}
            </pre>
          )}
          {execResult?.stdout && (
            <pre className="whitespace-pre-wrap font-mono text-xs text-ink-light dark:text-ink-dark">
              {execResult.stdout}
            </pre>
          )}
          {execResult?.stderr && (
            <pre className="mt-1 whitespace-pre-wrap font-mono text-xs text-red-700 dark:text-status-danger">
              {execResult.stderr}
            </pre>
          )}
          {execResult && !execResult.stdout && !execResult.stderr && !execError && (
            <p className="font-mono text-xs text-ink-light-muted dark:text-ink-dark-muted">
              (Completed with no stdout output)
            </p>
          )}
        </div>
      )}
    </aside>
  );
}
