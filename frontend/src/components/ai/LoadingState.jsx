import React, { useEffect, useState } from 'react';

/**
 * Beautiful UI 01 — Loading State: pixel-grid shimmer with live elapsed timer.
 */
export function LoadingState({ label = 'Thinking', variant = 'grid', elapsedMs = null }) {
  const [ticks, setTicks] = useState(0);

  useEffect(() => {
    if (elapsedMs !== null) return undefined;
    const id = window.setInterval(() => setTicks((t) => t + 1), 100);
    return () => window.clearInterval(id);
  }, [elapsedMs]);

  const seconds = elapsedMs !== null ? (elapsedMs / 1000).toFixed(1) : (ticks / 10).toFixed(1);

  return (
    <div className="inline-flex items-center gap-3 rounded-xl border border-stroke-light dark:border-stroke-dark bg-surface-light dark:bg-surface-dark px-3 py-2 text-xs">
      {variant === 'grid' ? (
        <span aria-hidden="true" className="grid grid-cols-3 gap-0.5">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((cell) => (
            <span
              key={cell}
              className={`h-1 w-1 rounded-[1px] ${
                cell % 2 === 0
                  ? 'animate-pulse bg-accent-indigo'
                  : 'animate-pulse bg-accent-gold/80'
              }`}
            />
          ))}
        </span>
      ) : (
        <span aria-hidden="true" className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent-indigo" />
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent-gold" />
          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent-indigo" />
        </span>
      )}

      <span className="font-medium text-ink-light dark:text-ink-dark">{label}</span>
      <span className="font-mono text-ink-light-muted dark:text-ink-dark-muted">{seconds}s</span>
    </div>
  );
}
