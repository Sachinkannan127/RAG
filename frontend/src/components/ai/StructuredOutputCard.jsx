import React, { useState } from 'react';
import { CheckCircle2, Code2, FileText, Layers } from 'lucide-react';

const CONFIDENCE_STYLES = {
  high: 'bg-status-success/15 text-emerald-700 dark:text-status-success',
  medium: 'bg-accent-gold/15 text-amber-700 dark:text-accent-gold',
  low: 'bg-status-danger/15 text-red-700 dark:text-status-danger',
};

/**
 * Renders a Pydantic-validated StructuredAnswer JSON payload with toggleable raw JSON view.
 */
export function StructuredOutputCard({ data }) {
  const [showRawJson, setShowRawJson] = useState(false);

  if (!data) return null;

  const badgeTone = CONFIDENCE_STYLES[data.confidence] || CONFIDENCE_STYLES.medium;

  return (
    <div className="rounded-2xl border border-stroke-light dark:border-stroke-dark bg-surface-light dark:bg-surface-dark p-4 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stroke-light/60 dark:border-stroke-dark/60 pb-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-accent-indigo" />
            <h3 className="font-heading text-base font-bold tracking-tight text-ink-light dark:text-ink-dark">
              {data.title}
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className={`rounded-full px-2.5 py-0.5 font-mono text-xs ${badgeTone}`}>
            confidence: {data.confidence}
          </span>
          <button
            type="button"
            onClick={() => setShowRawJson((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-stroke-light dark:border-stroke-dark bg-canvas-light dark:bg-canvas-dark px-2.5 py-1 font-mono text-xs text-ink-light-muted hover:text-ink-light dark:text-ink-dark-muted dark:hover:text-ink-dark transition-colors"
          >
            <Code2 className="h-3.5 w-3.5 text-accent-gold" />
            {showRawJson ? 'Formatted' : 'Raw JSON'}
          </button>
        </div>
      </div>

      {showRawJson ? (
        <pre className="overflow-x-auto rounded-xl border border-stroke-light dark:border-stroke-dark bg-canvas-light dark:bg-canvas-dark p-3 font-mono text-xs leading-relaxed text-ink-light dark:text-ink-dark">
          {JSON.stringify(data, null, 2)}
        </pre>
      ) : (
        <div className="space-y-4 text-sm">
          {/* Summary */}
          <p className="leading-relaxed text-ink-light dark:text-ink-dark">{data.summary}</p>

          {/* Key Points */}
          {data.key_points?.length > 0 && (
            <div className="space-y-2">
              <p className="font-mono text-xs uppercase tracking-wider text-ink-light-muted dark:text-ink-dark-muted">
                Key Points
              </p>
              <ul className="space-y-2">
                {data.key_points.map((point, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 rounded-xl border border-stroke-light/60 dark:border-stroke-dark/60 bg-canvas-light dark:bg-canvas-dark px-3 py-2"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-status-success" />
                    <span className="leading-relaxed text-ink-light dark:text-ink-dark">{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Citations */}
          {data.citations?.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="font-mono text-xs text-ink-light-muted dark:text-ink-dark-muted">
                Citations:
              </span>
              {data.citations.map((cite, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1 rounded-full bg-accent-indigo/15 px-2.5 py-0.5 font-mono text-xs text-accent-indigo"
                >
                  <FileText className="h-3 w-3" />
                  {cite}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
