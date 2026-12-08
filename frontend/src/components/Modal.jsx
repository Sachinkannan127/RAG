import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { Button } from './Button';

/**
 * Accessible Modal dialog with backdrop blur, Escape key handling, and smooth entry.
 */
export function Modal({ isOpen, onClose, title, subtitle, children, footer }) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      {/* Backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-canvas-dark/70 backdrop-blur-sm transition-opacity duration-200"
      />

      {/* Panel */}
      <div className="animate-fade-in relative z-10 w-full max-w-xl rounded-2xl border border-stroke-light dark:border-stroke-dark bg-surface-light dark:bg-surface-dark p-6 shadow-glow-soft">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h3
              id="modal-title"
              className="font-heading text-xl font-bold tracking-tight text-ink-light dark:text-ink-dark"
            >
              {title}
            </h3>
            {subtitle && (
              <p className="text-sm text-ink-light-muted dark:text-ink-dark-muted">{subtitle}</p>
            )}
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close modal">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="space-y-4">{children}</div>

        {footer && (
          <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-stroke-light dark:border-stroke-dark pt-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
