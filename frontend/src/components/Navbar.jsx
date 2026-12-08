import React from 'react';
import { MessageSquare, Moon, Sparkles, Sun } from 'lucide-react';
import { Button } from './Button';

/**
 * Glassmorphism top navigation bar with brand home link, page action, and dark/light toggle.
 */
export function Navbar({
  theme,
  onToggleTheme,
  currentPage = 'welcome',
  onNavigate,
  onOpenIngestModal,
}) {
  const isWelcome = currentPage === 'welcome';

  return (
    <nav
      aria-label="Primary navigation"
      className="sticky top-0 z-40 border-b border-stroke-light/80 dark:border-stroke-dark/80 bg-canvas-light/80 dark:bg-canvas-dark/80 backdrop-blur-xl transition-colors duration-200"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Brand */}
        <button
          type="button"
          onClick={() => onNavigate?.('welcome')}
          className="flex items-center gap-3 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-accent-indigo to-indigo-600 text-white shadow-glow-indigo">
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            <span className="font-heading text-xl font-extrabold tracking-tight text-ink-light dark:text-ink-dark">
              Aether<span className="text-accent-gold">RAG</span>
            </span>
            <p className="text-xs text-ink-light-muted dark:text-ink-dark-muted">
              Chatbot · MongoDB Atlas
            </p>
          </div>
        </button>

        {/* Actions */}
        <div className="flex items-center gap-2 sm:gap-3">
          {isWelcome ? (
            <Button variant="primary" size="sm" onClick={() => onNavigate?.('chat')}>
              <MessageSquare className="h-4 w-4" />
              Open Chatbot
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={onOpenIngestModal}>
              Add Text
            </Button>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-accent-gold" />
            ) : (
              <Moon className="h-4 w-4 text-accent-indigo" />
            )}
          </Button>
        </div>
      </div>
    </nav>
  );
}
