import React from 'react';
import {
  Download,
  MessageSquare,
  Moon,
  Plug,
  Sparkles,
  Sun,
} from 'lucide-react';
import { Button } from './Button';
import { ClerkAuthControls } from './ClerkAuthControls';
import { usePwaInstall } from '../utils/usePwaInstall';

/**
 * Glassmorphism top navigation bar with brand home link, page action, and dark/light toggle.
 */
export function Navbar({
  theme,
  onToggleTheme,
  currentPage = 'welcome',
  onNavigate,
  onOpenIngestModal,
  onOpenConnectors,
}) {
  const isWelcome = currentPage === 'welcome';
  const { canInstall, installApp } = usePwaInstall();

  return (
    <nav
      aria-label="Primary navigation"
      className="sticky top-0 z-40 border-b border-stroke-light/80 dark:border-stroke-dark/80 bg-canvas-light/80 dark:bg-canvas-dark/80 backdrop-blur-xl transition-colors duration-200"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:px-6 sm:py-3.5 lg:px-8">
        {/* Brand */}
        <button
          type="button"
          onClick={() => onNavigate?.('welcome')}
          className="flex items-center gap-2.5 sm:gap-3 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo"
        >
          <span className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-accent-indigo to-indigo-600 text-white shadow-glow-indigo">
            <Sparkles className="h-4 w-4 sm:h-5 sm:w-5" />
          </span>
          <div>
            <span className="font-heading text-lg sm:text-xl font-extrabold tracking-tight text-ink-light dark:text-ink-dark">
              Aether<span className="text-accent-gold">RAG</span>
            </span>
            <p className="hidden sm:block text-xs text-ink-light-muted dark:text-ink-dark-muted">
              Chatbot · MongoDB Atlas
            </p>
          </div>
        </button>

        {/* Actions */}
        <div className="flex items-center gap-1.5 sm:gap-3">
          {canInstall && (
            <Button variant="secondary" size="sm" onClick={installApp} aria-label="Install App">
              <Download className="h-3.5 w-3.5 text-accent-gold" />
              <span className="hidden sm:inline">Install App</span>
            </Button>
          )}
          {onOpenConnectors && (
            <Button variant="secondary" size="sm" onClick={onOpenConnectors}>
              <Plug className="h-3.5 w-3.5 text-accent-indigo" />
              <span className="hidden sm:inline">Connectors</span>
              <span className="rounded-full bg-accent-gold/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-700 dark:text-accent-gold">
                Soon
              </span>
            </Button>
          )}
          {isWelcome ? (
            <Button variant="primary" size="sm" onClick={() => onNavigate?.('chat')}>
              <MessageSquare className="h-4 w-4" />
              <span className="hidden xs:inline sm:inline">Open Chatbot</span>
              <span className="sm:hidden">Chat</span>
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
          <ClerkAuthControls />
        </div>
      </div>
    </nav>
  );
}
