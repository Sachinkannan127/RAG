import React from 'react';
import { AlertCircle, CheckCircle2, Circle, Loader2 } from 'lucide-react';

/**
 * Beautiful UI 06 — Task Rows: live 4-stage RAG ingestion status list.
 */
export function TaskRows({ tasks = [] }) {
  if (!tasks.length) return null;

  return (
    <div className="rounded-xl border border-stroke-light dark:border-stroke-dark bg-canvas-light dark:bg-canvas-dark p-3 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-heading font-semibold text-ink-light dark:text-ink-dark">
          Ingestion Pipeline
        </span>
        <span className="font-mono text-ink-light-muted dark:text-ink-dark-muted">
          {tasks.filter((t) => t.status === 'completed').length}/{tasks.length}
        </span>
      </div>

      <ul className="space-y-1.5">
        {tasks.map((task) => {
          const icon =
            task.status === 'completed' ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-status-success" />
            ) : task.status === 'running' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent-indigo" />
            ) : task.status === 'failed' ? (
              <AlertCircle className="h-3.5 w-3.5 text-status-danger" />
            ) : (
              <Circle className="h-3.5 w-3.5 text-ink-light-muted/50 dark:text-ink-dark-muted/50" />
            );

          return (
            <li
              key={task.id}
              className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0">
                {icon}
                <span className="truncate text-ink-light dark:text-ink-dark">{task.label}</span>
              </div>
              {task.meta && (
                <span className="shrink-0 font-mono text-ink-light-muted dark:text-ink-dark-muted">
                  {task.meta}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
