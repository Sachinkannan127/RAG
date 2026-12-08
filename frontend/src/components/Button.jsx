import React from 'react';

/**
 * Reusable Button with primary (subtle indigo gradient), secondary, and ghost variants.
 * Uses Tailwind utility classes only with visible focus rings and smooth 200ms transitions.
 */
export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  type = 'button',
  className = '',
  onClick,
  ...props
}) {
  const baseClasses =
    'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all duration-200 ' +
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo focus-visible:ring-offset-2 ' +
    'focus-visible:ring-offset-canvas-light dark:focus-visible:ring-offset-canvas-dark ' +
    'disabled:opacity-50 disabled:pointer-events-none active:scale-[0.99]';

  const variantClasses = {
    primary:
      'bg-gradient-to-r from-accent-indigo to-indigo-500 text-white border border-indigo-400/30 ' +
      'hover:-translate-y-0.5 hover:shadow-glow-indigo',
    secondary:
      'bg-surface-light text-ink-light border border-stroke-light hover:border-accent-indigo/60 ' +
      'dark:bg-surface-dark dark:text-ink-dark dark:border-stroke-dark dark:hover:border-accent-indigo/60 ' +
      'hover:-translate-y-0.5 hover:shadow-glow-soft',
    ghost:
      'bg-transparent text-ink-light-muted hover:text-ink-light hover:bg-slate-200/60 ' +
      'dark:text-ink-dark-muted dark:hover:text-ink-dark dark:hover:bg-stroke-dark/60',
    danger:
      'bg-status-danger/15 text-red-700 dark:text-status-danger border border-status-danger/30 ' +
      'hover:bg-status-danger/25 hover:-translate-y-0.5',
  };

  const sizeClasses = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2.5 text-sm',
    lg: 'px-6 py-3 text-base',
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      onClick={onClick}
      className={`${baseClasses} ${variantClasses[variant] || variantClasses.primary} ${
        sizeClasses[size] || sizeClasses.md
      } ${className}`}
      {...props}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {children}
    </button>
  );
}
