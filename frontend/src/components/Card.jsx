import React from 'react';

/**
 * Rounded-2xl Card surface with 1px hairline border and optional hover glow lift.
 */
export function Card({
  children,
  title,
  subtitle,
  action,
  hoverable = false,
  goldAccent = false,
  className = '',
}) {
  const borderAccent = goldAccent
    ? 'border-accent-gold/40 hover:shadow-glow-gold'
    : 'border-stroke-light dark:border-stroke-dark hover:border-accent-indigo/40 hover:shadow-glow-soft';

  const interactiveClasses = hoverable
    ? 'transition-all duration-200 hover:-translate-y-0.5'
    : 'transition-colors duration-200';

  return (
    <section
      className={`animate-fade-in rounded-2xl border bg-surface-light/80 dark:bg-surface-dark/70 backdrop-blur-xl p-6 ${borderAccent} ${interactiveClasses} ${className}`}
    >
      {(title || subtitle || action) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            {title && (
              <h2 className="font-heading text-xl font-bold tracking-tight text-ink-light dark:text-ink-dark">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-sm leading-relaxed text-ink-light-muted dark:text-ink-dark-muted">
                {subtitle}
              </p>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
