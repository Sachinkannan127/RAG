import React from 'react';
import { FileText } from 'lucide-react';

function getFileBadge(source = '') {
  const parts = source.split('.');
  if (parts.length < 2) return 'TXT';
  return parts.pop().toUpperCase().slice(0, 4);
}

/**
 * Beautiful UI 10 — Context Cards: retrieved MongoDB chunks with file badge, char count, and score.
 */
export function ContextCards({ matches = [] }) {
  if (!matches.length) return null;

  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
      {matches.map((chunk, idx) => (
        <article
          key={`${chunk.source}-${chunk.chunk_index}-${idx}`}
          className="animate-fade-in rounded-xl border border-stroke-light dark:border-stroke-dark bg-surface-light dark:bg-surface-dark p-3 transition-all duration-200 hover:border-accent-indigo/50"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="rounded-md bg-accent-indigo/15 px-1.5 py-0.5 font-mono text-xs font-medium text-accent-indigo">
                {getFileBadge(chunk.source)}
              </span>
              <span className="truncate font-mono text-xs font-medium text-ink-light dark:text-ink-dark">
                {chunk.source}
              </span>
            </div>
            <span className="shrink-0 rounded-full bg-accent-gold/15 px-2 py-0.5 font-mono text-xs text-amber-700 dark:text-accent-gold">
              {Number(chunk.score).toFixed(3)}
            </span>
          </div>

          <p className="line-clamp-3 text-xs leading-relaxed text-ink-light-muted dark:text-ink-dark-muted">
            {chunk.text}
          </p>

          <div className="mt-2 flex items-center justify-between border-t border-stroke-light/60 dark:border-stroke-dark/60 pt-1.5 font-mono text-xs text-ink-light-muted dark:text-ink-dark-muted">
            <span className="inline-flex items-center gap-1">
              <FileText className="h-3 w-3" />
              chunk #{chunk.chunk_index}
            </span>
            <span>{chunk.chars ?? chunk.text?.length ?? 0} chars</span>
          </div>
        </article>
      ))}
    </div>
  );
}
