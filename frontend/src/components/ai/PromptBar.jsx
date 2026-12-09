import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  AtSign,
  Database,
  Globe,
  Loader2,
  Mic,
  Plus,
  Sparkles,
  Square,
  Upload,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { transcribeAudio } from '../../services/ragApi';

const SLASH_COMMANDS = [
  { cmd: '/fast', label: 'Switch to Fast · Groq', action: 'fast' },
  { cmd: '/slow', label: 'Switch to Slow · Gemini', action: 'slow' },
  { cmd: '/web', label: 'Toggle Web Search (Tavily & KeenAble)', action: 'web' },
  { cmd: '/code', label: 'Toggle Multi-Language Code Tools', action: 'code' },
  { cmd: '/voice', label: 'Toggle auto-speak answers (TTS)', action: 'voice' },
  { cmd: '/json', label: 'Structured JSON output card', action: 'json' },
  { cmd: '/markdown', label: 'Structured Markdown stream', action: 'markdown' },
  { cmd: '/rag', label: 'Use MongoDB RAG context', action: 'rag' },
  { cmd: '/direct', label: 'Direct LLM without RAG', action: 'direct' },
  { cmd: '/search', label: 'Open Vector Similarity Inspector', action: 'search' },
  { cmd: '/container', label: 'Open interactive Code Container', action: 'container' },
  { cmd: '/connectors', label: 'Browse app connectors (Coming Soon)', action: 'connectors' },
];

/**
 * Compact ChatGPT-style pill Prompt Bar with `+` tools popover, @ source mentions,
 * / commands, Web Search toggle, Mic STT capture, and circular send/stop button.
 */
export function PromptBar({
  value,
  onChange,
  onSubmit,
  onStop,
  isStreaming = false,
  uploading = false,
  model = 'Fast',
  onModelChange,
  useRag = false,
  onToggleRag,
  useWebSearch = true,
  onToggleWebSearch,
  useCodeTools = true,
  onToggleCodeTools,
  autoSpeak = false,
  onToggleAutoSpeak,
  onVoiceError,
  outputFormat = 'markdown',
  onOutputFormatChange,
  sources = [],
  selectedSource = '',
  onSelectSource,
  onUploadClick,
  onOpenSearch,
  onOpenCodeContainer,
  onOpenConnectors,
  composerRef,
}) {
  const [menuMode, setMenuMode] = useState(null); // 'tools' | 'sources' | 'commands' | null
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const valueRef = useRef(value);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const stopMediaTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      stopMediaTracks();
    };
  }, []);

  const handleToggleRecording = async () => {
    if (transcribing || isStreaming) return;

    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === 'undefined') {
      onVoiceError?.('Microphone recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = window.MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const recorder = mimeType ? new window.MediaRecorder(stream, { mimeType }) : new window.MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          chunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = async () => {
        setRecording(false);
        stopMediaTracks();
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        chunksRef.current = [];
        if (blob.size === 0) return;

        setTranscribing(true);
        try {
          const res = await transcribeAudio({ audioBlob: blob, filename: 'speech.webm' });
          const spoken = (res?.text || '').trim();
          if (spoken) {
            const current = (valueRef.current || '').trim();
            onChange(current ? `${current} ${spoken}` : spoken);
            composerRef?.current?.focus();
          } else {
            onVoiceError?.('No speech detected in the recording.');
          }
        } catch (err) {
          onVoiceError?.(err.message || 'Speech transcription failed.');
        } finally {
          setTranscribing(false);
        }
      };

      recorder.start();
      setRecording(true);
    } catch (err) {
      stopMediaTracks();
      setRecording(false);
      onVoiceError?.(err.message || 'Microphone access was denied.');
    }
  };

  const handleTextChange = (event) => {
    const next = event.target.value;
    onChange(next);
    if (next.endsWith('@')) {
      setMenuMode('sources');
    } else if (next.startsWith('/')) {
      setMenuMode('commands');
    } else if (menuMode) {
      setMenuMode(null);
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Escape' && menuMode) {
      setMenuMode(null);
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      setMenuMode(null);
      onSubmit();
    }
  };

  const runSlashAction = (action) => {
    setMenuMode(null);
    onChange('');
    if (action === 'fast') onModelChange?.('Fast');
    if (action === 'slow') onModelChange?.('Slow');
    if (action === 'web') onToggleWebSearch?.(!useWebSearch);
    if (action === 'code') onToggleCodeTools?.(!useCodeTools);
    if (action === 'voice') onToggleAutoSpeak?.(!autoSpeak);
    if (action === 'json') onOutputFormatChange?.('json');
    if (action === 'markdown') onOutputFormatChange?.('markdown');
    if (action === 'rag') onToggleRag?.(true);
    if (action === 'direct') onToggleRag?.(false);
    if (action === 'search') onOpenSearch?.();
    if (action === 'container') onOpenCodeContainer?.();
    if (action === 'connectors') onOpenConnectors?.();
  };

  const pickSource = (sourceName) => {
    onSelectSource?.(sourceName);
    if (sourceName) onToggleRag?.(true);
    if (value.endsWith('@')) {
      onChange(value.slice(0, -1));
    }
    setMenuMode(null);
    composerRef?.current?.focus();
  };

  const hasChips = Boolean(selectedSource || useRag || autoSpeak || outputFormat === 'json');

  return (
    <div className="relative">
      {/* + Tools Menu */}
      {menuMode === 'tools' && (
        <div className="animate-fade-in absolute bottom-full left-0 mb-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-stroke-light dark:border-stroke-dark bg-surface-light dark:bg-surface-dark p-1.5 shadow-glow-soft z-30">
          <button
            type="button"
            onClick={() => {
              setMenuMode(null);
              onUploadClick?.();
            }}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs text-ink-light dark:text-ink-dark hover:bg-canvas-light dark:hover:bg-canvas-dark"
          >
            <Upload className="h-3.5 w-3.5 text-accent-indigo" />
            <span>Upload document</span>
          </button>

          <button
            type="button"
            onClick={() => setMenuMode('sources')}
            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs text-ink-light dark:text-ink-dark hover:bg-canvas-light dark:hover:bg-canvas-dark"
          >
            <span className="inline-flex items-center gap-2.5">
              <AtSign className="h-3.5 w-3.5 text-accent-gold" />
              <span>Scope @ source</span>
            </span>
            <span className="font-mono text-ink-light-muted dark:text-ink-dark-muted">
              {sources.length}
            </span>
          </button>
        </div>
      )}

      {/* @ Sources Popover */}
      {menuMode === 'sources' && (
        <div className="animate-fade-in absolute bottom-full left-0 mb-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-stroke-light dark:border-stroke-dark bg-surface-light dark:bg-surface-dark p-2 shadow-glow-soft z-30">
          <div className="px-3 py-1 font-mono text-xs text-ink-light-muted dark:text-ink-dark-muted">
            Scope to MongoDB source
          </div>
          <div className="max-h-48 space-y-1 overflow-y-auto">
            <button
              type="button"
              onClick={() => pickSource('')}
              className="flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-left text-xs hover:bg-canvas-light dark:hover:bg-canvas-dark"
            >
              <span>All indexed sources</span>
              <span className="font-mono text-accent-indigo">@all</span>
            </button>
            {sources.map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => pickSource(src)}
                className="flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-left text-xs hover:bg-canvas-light dark:hover:bg-canvas-dark"
              >
                <span className="truncate font-mono">{src}</span>
                <span className="font-mono text-accent-gold">select</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* / Commands Popover */}
      {menuMode === 'commands' && (
        <div className="animate-fade-in absolute bottom-full left-0 mb-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-stroke-light dark:border-stroke-dark bg-surface-light dark:bg-surface-dark p-2 shadow-glow-soft z-30">
          <div className="px-3 py-1 font-mono text-xs text-ink-light-muted dark:text-ink-dark-muted">
            Quick commands
          </div>
          <div className="space-y-1">
            {SLASH_COMMANDS.map((item) => (
              <button
                key={item.cmd}
                type="button"
                onClick={() => runSlashAction(item.action)}
                className="flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-left text-xs hover:bg-canvas-light dark:hover:bg-canvas-dark"
              >
                <span className="font-mono font-medium text-accent-indigo">{item.cmd}</span>
                <span className="text-ink-light-muted dark:text-ink-dark-muted">{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Compact ChatGPT-style Single Pill Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setMenuMode(null);
          onSubmit();
        }}
        className="rounded-3xl border border-stroke-light dark:border-stroke-dark bg-surface-light/95 dark:bg-surface-dark/95 px-3 py-2 backdrop-blur-md shadow-glow-soft transition-all duration-200 focus-within:border-accent-indigo"
      >
        {hasChips && (
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5 px-1">
            {selectedSource && (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent-indigo/15 px-2 py-0.5 font-mono text-xs text-accent-indigo">
                @{selectedSource}
                <button
                  type="button"
                  onClick={() => onSelectSource?.('')}
                  aria-label="Clear source scope"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}
            {useRag && (
              <button
                type="button"
                onClick={() => onToggleRag?.(false)}
                className="inline-flex items-center gap-1 rounded-full bg-status-success/15 px-2 py-0.5 font-mono text-xs text-emerald-700 dark:text-status-success"
              >
                <Database className="h-3 w-3" />
                RAG Grounded ×
              </button>
            )}
            {autoSpeak && (
              <button
                type="button"
                onClick={() => onToggleAutoSpeak?.(false)}
                className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 font-mono text-xs text-sky-700 dark:text-sky-300"
              >
                <Volume2 className="h-3 w-3" />
                Auto-TTS ×
              </button>
            )}
            {outputFormat === 'json' && (
              <button
                type="button"
                onClick={() => onOutputFormatChange?.('markdown')}
                className="inline-flex items-center gap-1 rounded-full bg-accent-indigo/15 px-2 py-0.5 font-mono text-xs text-accent-indigo"
              >
                JSON Schema ×
              </button>
            )}
          </div>
        )}

        <div className="flex items-end gap-2">
          {/* + Tools trigger */}
          <button
            type="button"
            onClick={() => setMenuMode((m) => (m === 'tools' ? null : 'tools'))}
            disabled={uploading}
            aria-label="Tools and attachments"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-light-muted transition-colors hover:bg-canvas-light hover:text-ink-light dark:text-ink-dark-muted dark:hover:bg-canvas-dark dark:hover:text-ink-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo"
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin text-accent-indigo" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
          </button>

          {/* Compact single-line expandable input */}
          <textarea
            ref={composerRef}
            rows={1}
            value={value}
            onChange={handleTextChange}
            onKeyDown={handleKeyDown}
            placeholder="Ask anything..."
            aria-label="Chat message"
            className="max-h-36 min-h-[32px] flex-1 resize-none bg-transparent py-1.5 text-sm leading-5 text-ink-light dark:text-ink-dark placeholder:text-ink-light-muted/70 dark:placeholder:text-ink-dark-muted/70 focus:outline-none"
          />

          {/* Direct Web Search toggle button on the search bar */}
          <button
            type="button"
            onClick={() => onToggleWebSearch?.(!useWebSearch)}
            aria-pressed={useWebSearch}
            aria-label={useWebSearch ? 'Disable web search' : 'Enable web search'}
            title={useWebSearch ? 'Web search: On (Tavily + KeenAble)' : 'Web search: Off'}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 font-mono text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo ${useWebSearch
              ? 'border-sky-500/45 bg-sky-500/15 text-sky-700 dark:border-sky-400/40 dark:bg-sky-400/15 dark:text-sky-300'
              : 'border-stroke-light dark:border-stroke-dark bg-transparent text-ink-light-muted dark:text-ink-dark-muted hover:text-ink-light dark:hover:text-ink-dark'
              }`}
          >
            <Globe className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Search</span>
          </button>

          {/* Speech-to-Text Mic button (Groq Whisper Python backend) */}
          <button
            type="button"
            onClick={handleToggleRecording}
            disabled={transcribing || isStreaming}
            aria-pressed={recording}
            aria-label={recording ? 'Stop voice recording' : 'Voice input (STT)'}
            title={recording ? 'Recording... click to transcribe' : 'Voice input (Speech-to-Text)'}
            className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-2 font-mono text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo disabled:opacity-45 ${recording
              ? 'border-status-danger/60 bg-status-danger/20 text-red-700 dark:text-status-danger animate-pulse'
              : 'border-stroke-light dark:border-stroke-dark bg-transparent text-ink-light-muted dark:text-ink-dark-muted hover:text-ink-light dark:hover:text-ink-dark'
              }`}
          >
            {transcribing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent-indigo" />
            ) : recording ? (
              <Square className="h-3 w-3 fill-current" />
            ) : (
              <Mic className="h-3.5 w-3.5" />
            )}
            {recording && <span className="hidden sm:inline">Stop</span>}
          </button>

          {/* Compact Fast / Slow toggle pill */}
          <button
            type="button"
            onClick={() => onModelChange?.(model === 'Fast' ? 'Slow' : 'Fast')}
            aria-label="Toggle Fast or Slow model"
            className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 font-mono text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo ${model === 'Fast'
              ? 'border-accent-indigo/40 bg-accent-indigo/15 text-accent-indigo'
              : 'border-accent-gold/40 bg-accent-gold/15 text-amber-700 dark:text-accent-gold'
              }`}
          >
            {model === 'Fast' ? <Zap className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
            <span>{model}</span>
          </button>

          {/* Circular ChatGPT-style Send / Stop button */}
          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop generating"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-status-danger/20 text-red-700 dark:text-status-danger transition-colors hover:bg-status-danger/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!value.trim()}
              aria-label="Send message"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-accent-indigo to-indigo-500 text-white transition-all duration-150 hover:shadow-glow-indigo disabled:opacity-35 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
