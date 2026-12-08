import React from 'react';
import { Sparkles, Zap } from 'lucide-react';

const EQ_BARS = [
  { anim: 'animate-eq-bar-0', height: 'h-9', color: 'from-accent-indigo to-sky-400' },
  { anim: 'animate-eq-bar-1', height: 'h-14', color: 'from-accent-indigo to-sky-400' },
  { anim: 'animate-eq-bar-2', height: 'h-16', color: 'from-sky-400 to-emerald-400' },
  { anim: 'animate-eq-bar-3', height: 'h-12', color: 'from-indigo-500 to-violet-400' },
  { anim: 'animate-eq-bar-4', height: 'h-20', color: 'from-accent-indigo via-sky-400 to-accent-gold' },
  { anim: 'animate-eq-bar-5', height: 'h-24', color: 'from-accent-gold via-amber-400 to-accent-indigo' },
  { anim: 'animate-eq-bar-6', height: 'h-20', color: 'from-accent-indigo via-sky-400 to-accent-gold' },
  { anim: 'animate-eq-bar-7', height: 'h-12', color: 'from-indigo-500 to-violet-400' },
  { anim: 'animate-eq-bar-8', height: 'h-16', color: 'from-sky-400 to-emerald-400' },
  { anim: 'animate-eq-bar-9', height: 'h-14', color: 'from-accent-indigo to-sky-400' },
  { anim: 'animate-eq-bar-10', height: 'h-9', color: 'from-accent-indigo to-sky-400' },
];

/**
 * Full-screen Equalizer Bars transition splash displayed when launching the
 * Chatbot workspace from the Welcome page.
 */
export function EqualizerLoadingScreen({
  exiting = false,
  model = 'Fast',
  onSkip,
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Launching Chatbot Workspace"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-canvas-light/95 dark:bg-canvas-dark/95 backdrop-blur-2xl transition-all duration-300 ${
        exiting ? 'pointer-events-none opacity-0 scale-[1.02]' : 'opacity-100 scale-100'
      }`}
    >
      {/* Subtle Aurora ambient glow behind bars */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-72 w-96 rounded-full bg-accent-indigo/15 dark:bg-accent-indigo/25 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-48 w-64 translate-x-10 translate-y-6 rounded-full bg-accent-gold/10 dark:bg-accent-gold/15 blur-3xl"
      />

      {/* Centered Equalizer Bars Stage */}
      <div className="relative z-10 flex flex-col items-center">
        <div
          aria-hidden="true"
          className="flex h-28 items-center justify-center gap-2 sm:gap-2.5"
        >
          {EQ_BARS.map((bar, idx) => (
            <span
              key={idx}
              className={`w-2 sm:w-2.5 origin-center rounded-full bg-gradient-to-t ${bar.color} ${bar.height} ${bar.anim} shadow-glow-soft motion-reduce:animate-none`}
            />
          ))}
        </div>

        {/* Status label + active engine chip */}
        <div className="mt-6 flex flex-col items-center gap-2.5 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-stroke-light dark:border-stroke-dark bg-surface-light/85 dark:bg-surface-dark/85 px-3.5 py-1 shadow-sm">
            {model === 'Fast' ? (
              <Zap className="h-3.5 w-3.5 text-accent-indigo" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-accent-gold" />
            )}
            <span className="font-mono text-xs font-medium text-ink-light dark:text-ink-dark">
              {model === 'Fast' ? 'Fast · Groq Engine' : 'Slow · Gemini Engine'}
            </span>
          </div>

          <p className="font-heading text-sm font-semibold tracking-tight text-ink-light dark:text-ink-dark">
            Launching Chatbot Workspace…
          </p>

          <div className="h-1 w-44 overflow-hidden rounded-full bg-stroke-light dark:bg-stroke-dark">
            <div className="h-full w-full origin-left rounded-full bg-gradient-to-r from-accent-indigo via-sky-400 to-accent-gold animate-eq-progress motion-reduce:animate-none" />
          </div>

          {onSkip && (
            <button
              type="button"
              onClick={onSkip}
              className="mt-1 font-mono text-[11px] uppercase tracking-wider text-ink-light-muted/80 dark:text-ink-dark-muted/80 hover:text-ink-light dark:hover:text-ink-dark transition-colors"
            >
              Enter now →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
