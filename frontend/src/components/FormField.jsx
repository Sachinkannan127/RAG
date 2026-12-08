import React, { useId } from 'react';

const sharedFieldClasses =
  'w-full rounded-xl border bg-canvas-light dark:bg-canvas-dark px-4 py-2.5 text-sm ' +
  'text-ink-light dark:text-ink-dark placeholder:text-ink-light-muted/70 dark:placeholder:text-ink-dark-muted/70 ' +
  'border-stroke-light dark:border-stroke-dark transition-all duration-200 ' +
  'focus:outline-none focus:border-accent-indigo focus:ring-2 focus:ring-accent-indigo/30 focus:shadow-glow-soft ' +
  'disabled:opacity-50';

/**
 * Accessible text input with label, helper text, and error state.
 */
export function Input({ label, hint, error, className = '', id, ...props }) {
  const generatedId = useId();
  const fieldId = id || generatedId;

  return (
    <div className={`space-y-2 ${className}`}>
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-sm font-medium text-ink-light dark:text-ink-dark"
        >
          {label}
        </label>
      )}
      <input
        id={fieldId}
        className={`${sharedFieldClasses} ${error ? 'border-status-danger focus:border-status-danger focus:ring-status-danger/30' : ''}`}
        {...props}
      />
      {(error || hint) && (
        <p className={`text-xs ${error ? 'text-status-danger' : 'text-ink-light-muted dark:text-ink-dark-muted'}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

/**
 * Accessible multiline textarea for prompts and document ingestion.
 */
export function Textarea({ label, hint, error, rows = 4, className = '', id, ref, ...props }) {
  const generatedId = useId();
  const fieldId = id || generatedId;

  return (
    <div className={`space-y-2 ${className}`}>
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-sm font-medium text-ink-light dark:text-ink-dark"
        >
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        id={fieldId}
        rows={rows}
        className={`${sharedFieldClasses} resize-y leading-relaxed ${
          error ? 'border-status-danger focus:border-status-danger focus:ring-status-danger/30' : ''
        }`}
        {...props}
      />
      {(error || hint) && (
        <p className={`text-xs ${error ? 'text-status-danger' : 'text-ink-light-muted dark:text-ink-dark-muted'}`}>
          {error || hint}
        </p>
      )}
    </div>
  );
}

/**
 * Accessible select dropdown styled consistently with form inputs.
 */
export function Select({ label, options = [], className = '', id, ...props }) {
  const generatedId = useId();
  const fieldId = id || generatedId;

  return (
    <div className={`space-y-2 ${className}`}>
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-sm font-medium text-ink-light dark:text-ink-dark"
        >
          {label}
        </label>
      )}
      <select id={fieldId} className={sharedFieldClasses} {...props}>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
