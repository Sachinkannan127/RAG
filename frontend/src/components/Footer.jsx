import React from 'react';

/**
 * Minimal footer displaying architecture credits and API documentation link.
 */
export function Footer({ apiUrl = 'http://127.0.0.1:8080' }) {
  return (
    <footer className="relative z-10 mt-16 border-t border-stroke-light dark:border-stroke-dark bg-surface-light/50 dark:bg-surface-dark/40 transition-colors duration-200">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-8 text-xs text-ink-light-muted dark:text-ink-dark-muted sm:flex-row sm:items-center sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-heading font-semibold text-ink-light dark:text-ink-dark">
            AetherRAG
          </span>
          <span>·</span>
          <span>Recursive Chunking · Google Embeddings · MongoDB Atlas Vector Store</span>
        </div>
        <div className="flex items-center gap-4 font-mono">
          <a
            href={`${apiUrl}/docs`}
            target="_blank"
            rel="noreferrer"
            className="rounded-md px-2 py-1 transition-colors duration-150 hover:text-accent-indigo focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo"
          >
            Swagger Docs
          </a>
          <span className="text-accent-gold">v1.0.0</span>
        </div>
      </div>
    </footer>
  );
}
