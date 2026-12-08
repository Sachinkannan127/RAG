import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

const TONE_STYLES = {
  success: {
    icon: CheckCircle2,
    border: 'border-status-success/40',
    accent: 'text-status-success',
  },
  danger: {
    icon: AlertCircle,
    border: 'border-status-danger/40',
    accent: 'text-status-danger',
  },
  info: {
    icon: Info,
    border: 'border-accent-indigo/40',
    accent: 'text-accent-indigo',
  },
};

/**
 * Provides toast notification state and renders non-blocking feedback cards.
 */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    ({ title, description, variant = 'info', duration = 4000 }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, title, description, variant }]);
      if (duration > 0) {
        window.setTimeout(() => dismiss(id), duration);
      }
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ notify, dismiss }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-3 px-4 sm:px-0"
      >
        {toasts.map((toast) => {
          const tone = TONE_STYLES[toast.variant] || TONE_STYLES.info;
          const Icon = tone.icon;
          return (
            <div
              key={toast.id}
              role="status"
              className={`animate-fade-in flex items-start gap-3 rounded-2xl border bg-surface-light dark:bg-surface-dark p-4 shadow-glow-soft ${tone.border}`}
            >
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${tone.accent}`} />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-medium text-ink-light dark:text-ink-dark">
                  {toast.title}
                </p>
                {toast.description && (
                  <p className="text-xs leading-relaxed text-ink-light-muted dark:text-ink-dark-muted">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Dismiss notification"
                className="rounded-lg p-1 text-ink-light-muted hover:text-ink-light dark:text-ink-dark-muted dark:hover:text-ink-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
