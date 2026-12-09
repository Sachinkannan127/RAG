import React, { useState } from 'react';
import { Check, ChevronDown, ChevronRight, Cpu, Database, Globe, Sparkles, Terminal } from 'lucide-react';

const STEP_ICONS = {
  embed: Cpu,
  search: Database,
  tools_check: Globe,
  generate: Sparkles,
};

/**
 * Beautiful UI 02 — Thinking Trace: expandable agent/RAG step trace with per-step timing.
 */
export function ThinkingTrace({ steps = [], isStreaming = false, totalMs = null }) {
  const [expanded, setExpanded] = useState(false);

  if (!steps.length) return null;

  const activeStep = steps.find((s) => s.status === 'running');
  const completedCount = steps.filter((s) => s.status === 'completed').length;
  const headerLabel = activeStep
    ? activeStep.label
    : totalMs !== null
      ? `Thought for ${(totalMs / 1000).toFixed(2)}s · ${completedCount} steps`
      : `${completedCount} pipeline steps`;

  return (
    <div className="rounded-xl border border-stroke-light dark:border-stroke-dark bg-surface-light/70 dark:bg-surface-dark/70 text-xs">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-canvas-light/60 dark:hover:bg-canvas-dark/60 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo"
      >
        <div className="flex items-center gap-2 min-w-0">
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-light-muted dark:text-ink-dark-muted" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-light-muted dark:text-ink-dark-muted" />
          )}
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${isStreaming && activeStep ? 'animate-pulse bg-accent-indigo' : 'bg-status-success'
              }`}
          />
          <span className="truncate font-medium text-ink-light dark:text-ink-dark">
            {headerLabel}
          </span>
        </div>

        <span className="shrink-0 font-mono text-ink-light-muted dark:text-ink-dark-muted">
          {expanded ? 'Hide trace' : 'Show trace'}
        </span>
      </button>

      {expanded && (
        <ul className="space-y-1.5 border-t border-stroke-light dark:border-stroke-dark px-3 py-2.5">
          {steps.map((step) => {
            const isCodeStep =
              step.label?.includes('run_code') ||
              step.label?.includes('run_python_code') ||
              step.label?.includes('search_workspace_code') ||
              step.label?.includes('read_workspace_file');
            const Icon =
              STEP_ICONS[step.step] || (isCodeStep ? Terminal : step.step?.startsWith('tool') ? Globe : Sparkles);
            const running = step.status === 'running';
            return (
              <li key={step.step} className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${running
                      ? 'border-accent-indigo/50 bg-accent-indigo/15 text-accent-indigo'
                      : 'border-status-success/40 bg-status-success/15 text-emerald-700 dark:text-status-success'
                      }`}
                  >
                    {running ? <Icon className="h-3 w-3 animate-pulse" /> : <Check className="h-3 w-3" />}
                  </span>
                  <span className="truncate text-ink-light-muted dark:text-ink-dark-muted">
                    {step.label}
                  </span>
                </div>
                {typeof step.ms === 'number' && (
                  <span className="shrink-0 font-mono text-ink-light-muted dark:text-ink-dark-muted">
                    {step.ms}ms
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
