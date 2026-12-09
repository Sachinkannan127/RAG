import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy, PanelRightOpen, Play } from 'lucide-react';
import { isRunnableLanguage } from './CodeContainer';

function CodeBlock({ className = '', children, onOpenCodeBlock }) {
  const [copied, setCopied] = useState(false);
  const lang = className.replace('language-', '') || 'code';
  const canRun = isRunnableLanguage(lang);
  const text = String(children).replace(/\n$/, '');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-stroke-light dark:border-stroke-dark bg-canvas-light dark:bg-canvas-dark">
      <div className="flex items-center justify-between border-b border-stroke-light dark:border-stroke-dark px-3 py-1.5 font-mono text-xs text-ink-light-muted dark:text-ink-dark-muted">
        <span>{lang}</span>
        <div className="flex items-center gap-2">
          {onOpenCodeBlock && canRun && (
            <button
              type="button"
              onClick={() => onOpenCodeBlock({ code: text, language: lang, autoRun: true })}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-emerald-600 dark:text-status-success hover:bg-status-success/10"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>Run</span>
            </button>
          )}
          {onOpenCodeBlock && (
            <button
              type="button"
              onClick={() => onOpenCodeBlock({ code: text, language: lang, autoRun: false })}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:text-accent-indigo"
            >
              <PanelRightOpen className="h-3 w-3" />
              <span>Container</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:text-ink-light dark:hover:text-ink-dark"
          >
            {copied ? <Check className="h-3 w-3 text-status-success" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-ink-light dark:text-ink-dark">
        <code>{text}</code>
      </pre>
    </div>
  );
}

/**
 * Renders structured LLM Markdown (headings, lists, GFM tables, blockquotes, and code blocks)
 * using Tailwind utility classes only.
 */
export function MarkdownRenderer({ content = '', onOpenCodeBlock }) {
  return (
    <div className="space-y-3 text-sm leading-relaxed text-ink-light dark:text-ink-dark">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="font-heading text-xl font-bold tracking-tight text-ink-light dark:text-ink-dark pt-1">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="font-heading text-base font-bold tracking-tight text-ink-light dark:text-ink-dark pt-2">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="font-heading text-sm font-semibold tracking-tight text-accent-indigo pt-1">
              {children}
            </h3>
          ),
          p: ({ children }) => <p className="leading-relaxed">{children}</p>,
          ul: ({ children }) => <ul className="list-disc space-y-1.5 pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal space-y-1.5 pl-5">{children}</ol>,
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-accent-gold pl-3 text-ink-light-muted dark:text-ink-dark-muted italic">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-xl border border-stroke-light dark:border-stroke-dark">
              <table className="w-full border-collapse text-left text-xs">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-stroke-light dark:border-stroke-dark bg-surface-light dark:bg-surface-dark">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="px-3 py-2 font-mono font-semibold text-ink-light-muted dark:text-ink-dark-muted">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-t border-stroke-light/60 dark:border-stroke-dark/60 px-3 py-2">
              {children}
            </td>
          ),
          code: ({ inline, className, children, ...props }) => {
            const isBlock = !inline && (className || String(children).includes('\n'));
            if (isBlock) {
              return (
                <CodeBlock className={className} onOpenCodeBlock={onOpenCodeBlock}>
                  {children}
                </CodeBlock>
              );
            }
            return (
              <code
                className="rounded-md bg-surface-light dark:bg-surface-dark border border-stroke-light dark:border-stroke-dark px-1.5 py-0.5 font-mono text-xs text-accent-gold"
                {...props}
              >
                {children}
              </code>
            );
          },
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-accent-indigo underline underline-offset-2 hover:opacity-80"
            >
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
