import React, { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Loader2,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import { ContextCards } from './ContextCards';
import { LoadingState } from './LoadingState';
import { MarkdownRenderer } from './MarkdownRenderer';
import { StructuredOutputCard } from './StructuredOutputCard';
import { ThinkingTrace } from './ThinkingTrace';

const DEFAULT_FOLLOWUPS = [
  'Summarize this in 3 bullet points',
  'Compare options in a table',
  'Cite the exact source details',
];

/**
 * Beautiful UI 03 — Streaming Text: real-time formatted Markdown or Structured JSON card,
 * thinking trace, source pills, actions, and follow-ups.
 */
export function StreamingAnswer({
  message,
  isStreaming = false,
  isLast = false,
  onCopy,
  copied = false,
  onSpeak,
  speakingState = 'idle',
  onOpenCodeBlock,
  onRegenerate,
  onFollowUp,
}) {
  const [showSources, setShowSources] = useState(false);

  const matches = message.matches || [];
  const steps = message.steps || [];
  const structured = message.structured || null;
  const hasOutput = Boolean(message.content || structured);
  const uniqueSources = [...new Set(matches.map((m) => m.source))];
  const followUps =
    structured?.follow_up_questions?.length > 0
      ? structured.follow_up_questions
      : DEFAULT_FOLLOWUPS;

  const copyPayload = structured ? JSON.stringify(structured, null, 2) : message.content;
  const speakPayload = structured
    ? [structured.title, structured.summary, ...(structured.key_points || [])].filter(Boolean).join('. ')
    : message.content;

  return (
    <div className="space-y-3">
      {/* 02 Thinking Trace */}
      {steps.length > 0 && (
        <ThinkingTrace
          steps={steps}
          isStreaming={isStreaming}
          totalMs={message.totalMs ?? null}
        />
      )}

      {/* 01 Loading State while waiting for first token or structured JSON */}
      {isStreaming && !hasOutput && (
        <LoadingState
          label={message.outputFormat === 'json' ? 'Structuring JSON output' : 'Generating response'}
          variant="grid"
        />
      )}

      {/* Structured JSON Output Card OR Formatted Markdown Stream */}
      {structured ? (
        <StructuredOutputCard data={structured} />
      ) : (
        message.content && (
          <div>
            <MarkdownRenderer content={message.content} onOpenCodeBlock={onOpenCodeBlock} />
            {isStreaming && (
              <span
                aria-hidden="true"
                className="mt-1 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-accent-indigo align-middle"
              />
            )}
          </div>
        )
      )}

      {/* Source Pill + Action Bar */}
      {!isStreaming && hasOutput && !message.isError && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stroke-light/60 dark:border-stroke-dark/60 pt-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {matches.length > 0 && (
              <button
                type="button"
                onClick={() => setShowSources((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-full border border-stroke-light dark:border-stroke-dark bg-surface-light dark:bg-surface-dark px-2.5 py-1 font-mono text-xs text-ink-light dark:text-ink-dark transition-colors hover:border-accent-indigo/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo"
              >
                <Database className="h-3 w-3 text-accent-gold" />
                <span>
                  {matches.length} chunks · {uniqueSources.length} source
                  {uniqueSources.length === 1 ? '' : 's'}
                </span>
                {showSources ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1">
            {onSpeak && speakPayload && (
              <button
                type="button"
                onClick={() => onSpeak(message.id, speakPayload)}
                aria-label={speakingState === 'playing' ? 'Stop speaking' : 'Listen to response (TTS)'}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition-colors ${
                  speakingState === 'playing'
                    ? 'bg-accent-indigo/15 text-accent-indigo'
                    : 'text-ink-light-muted hover:bg-surface-light hover:text-ink-light dark:text-ink-dark-muted dark:hover:bg-surface-dark dark:hover:text-ink-dark'
                }`}
              >
                {speakingState === 'loading' ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-accent-indigo" />
                    <span>Loading</span>
                  </>
                ) : speakingState === 'playing' ? (
                  <>
                    <Square className="h-3 w-3 fill-current" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>Listen</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => onCopy?.(message.id, copyPayload)}
              aria-label="Copy response"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-ink-light-muted hover:bg-surface-light hover:text-ink-light dark:text-ink-dark-muted dark:hover:bg-surface-dark dark:hover:text-ink-dark transition-colors"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-status-success" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy</span>
                </>
              )}
            </button>

            {isLast && onRegenerate && (
              <button
                type="button"
                onClick={onRegenerate}
                aria-label="Regenerate response"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-ink-light-muted hover:bg-surface-light hover:text-ink-light dark:text-ink-dark-muted dark:hover:bg-surface-dark dark:hover:text-ink-dark transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 10 Expandable Context Cards */}
      {showSources && matches.length > 0 && <ContextCards matches={matches} />}

      {/* Follow-up Suggestion Chips */}
      {isLast && !isStreaming && hasOutput && !message.isError && onFollowUp && (
        <div className="flex flex-wrap gap-2 pt-1">
          {followUps.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onFollowUp(chip)}
              className="inline-flex items-center gap-1 rounded-full border border-stroke-light dark:border-stroke-dark bg-surface-light dark:bg-surface-dark px-3 py-1 text-xs text-ink-light-muted transition-all duration-150 hover:-translate-y-0.5 hover:border-accent-indigo/60 hover:text-ink-light dark:text-ink-dark-muted dark:hover:text-ink-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo"
            >
              <span>{chip}</span>
              <ArrowUpRight className="h-3 w-3 text-accent-indigo" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
