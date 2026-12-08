import React from 'react';
import { Database, Layers, Zap } from 'lucide-react';
import { Button } from './Button';

/**
 * Dashboard hero header displaying application identity, pipeline status, and key metrics.
 */
export function HeroHeader({
  sourceCount = 0,
  activeModel = 'Fast',
  backendOnline = true,
  onQuickFocusAsk,
  onOpenIngestModal,
}) {
  const stats = [
    {
      label: 'Indexed Sources',
      value: String(sourceCount).padStart(2, '0'),
      icon: Database,
      tone: 'text-accent-indigo',
    },
    {
      label: 'Embedding Model',
      value: 'gemini-embedding-001',
      icon: Layers,
      tone: 'text-accent-gold',
    },
    {
      label: 'Active Engine',
      value: activeModel === 'Fast' ? 'Groq · Fast' : 'Gemini · Slow',
      icon: Zap,
      tone: 'text-status-success',
    },
  ];

  return (
    <header
      id="top"
      className="animate-fade-in relative overflow-hidden rounded-2xl border border-stroke-light dark:border-stroke-dark bg-surface-light dark:bg-surface-dark p-6 sm:p-8"
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-stroke-light dark:border-stroke-dark bg-canvas-light dark:bg-canvas-dark px-3 py-1">
            <span
              className={`h-2 w-2 rounded-full ${
                backendOnline ? 'bg-status-success animate-pulse' : 'bg-status-danger'
              }`}
            />
            <span className="font-mono text-xs text-ink-light-muted dark:text-ink-dark-muted">
              {backendOnline ? 'MongoDB Atlas + Streaming Ready' : 'Backend Offline · Reconnecting'}
            </span>
          </div>

          <h1 className="font-heading text-3xl sm:text-4xl font-extrabold tracking-tight text-ink-light dark:text-ink-dark">
            Ask your knowledge base with{' '}
            <span className="bg-gradient-to-r from-accent-indigo to-accent-gold bg-clip-text text-transparent">
              streaming precision.
            </span>
          </h1>

          <p className="text-base leading-relaxed text-ink-light-muted dark:text-ink-dark-muted">
            Extract text from PDFs, DOCX, and Markdown, split recursively with LangChain, embed with
            Google <code className="text-sm text-accent-gold">gemini-embedding-001</code>, and stream
            grounded answers from MongoDB Atlas.
          </p>

          <div className="flex flex-wrap gap-3 pt-2">
            <Button variant="primary" size="md" onClick={onQuickFocusAsk}>
              Ask a Question
            </Button>
            <Button variant="secondary" size="md" onClick={onOpenIngestModal}>
              Ingest Text Snippet
            </Button>
          </div>
        </div>

        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:w-[460px]">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.label}
                className="rounded-xl border border-stroke-light dark:border-stroke-dark bg-canvas-light dark:bg-canvas-dark p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-accent-indigo/40"
              >
                <div className="flex items-center justify-between">
                  <dt className="text-xs text-ink-light-muted dark:text-ink-dark-muted">
                    {stat.label}
                  </dt>
                  <Icon className={`h-4 w-4 ${stat.tone}`} />
                </div>
                <dd className="mt-2 truncate font-mono text-sm font-medium text-ink-light dark:text-ink-dark">
                  {stat.value}
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
    </header>
  );
}
