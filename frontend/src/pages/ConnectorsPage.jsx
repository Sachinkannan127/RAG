import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { AmbientBackground, ConnectorsGrid, useToast } from '../components';

/**
 * Full-page Connectors directory matching the MCP-style 3-column dark/light
 * card layout with back navigation and Coming Soon badges.
 */
export function ConnectorsPage({ theme = 'dark', onBack }) {
  const { notify } = useToast();

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-canvas-light dark:bg-[#08090D] text-ink-light dark:text-white transition-colors duration-200">
      <AmbientBackground theme={theme} showDotGrid={false} showAurora />

      <div className="relative z-10 mx-auto max-w-5xl px-5 py-8 sm:px-8">
        {/* Top Back Header */}
        <header className="mb-8 flex items-start gap-4">
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stroke-light/80 dark:border-white/10 bg-surface-light/80 dark:bg-white/5 text-ink-light dark:text-white transition-colors hover:border-accent-indigo/50 hover:bg-accent-indigo/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div>
            <h1 className="font-heading text-xl sm:text-2xl font-bold tracking-tight text-ink-light dark:text-white">
              Connectors
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-ink-light-muted dark:text-slate-400">
              Connect your tools and data sources via MCP
            </p>
          </div>
        </header>

        {/* 3-Column Coming Soon Grid */}
        <ConnectorsGrid
          onSelect={(item) =>
            notify({
              variant: 'info',
              title: `${item.name} · Coming Soon`,
              description: `${item.category} integration via MCP is coming soon.`,
            })
          }
        />
      </div>
    </div>
  );
}
