import React, { useState } from 'react';
import {
  Bot,
  Briefcase,
  Database,
  Github,
  Linkedin,
  Mail,
  MessageCircle,
  Slack,
  Sparkles,
  Twitter,
} from 'lucide-react';
import { Button } from './Button';
import { Input } from './FormField';
import { Modal } from './Modal';

export const CONNECTORS = [
  {
    id: 'github',
    name: 'GitHub',
    category: 'Code & Repos',
    description: 'Access repositories, issues, and pull requests',
    icon: Github,
    iconBg: 'bg-indigo-500/15',
    iconColor: 'text-indigo-500 dark:text-indigo-300',
    badge: 'Coming Soon',
  },
  {
    id: 'gmail',
    name: 'Gmail',
    category: 'Email',
    description: 'Connect your email for context-aware responses',
    icon: Mail,
    iconBg: 'bg-red-500/15',
    iconColor: 'text-red-500 dark:text-red-400',
    badge: 'Coming Soon',
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    category: 'Network',
    description: 'Sync profile updates, company insights, and outreach drafts',
    icon: Linkedin,
    iconBg: 'bg-sky-500/15',
    iconColor: 'text-sky-600 dark:text-sky-400',
    badge: 'Coming Soon',
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    category: 'Messaging',
    description: 'Connect WhatsApp chats, business updates, and digests',
    icon: MessageCircle,
    iconBg: 'bg-emerald-500/15',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    badge: 'Coming Soon',
  },
  {
    id: 'slack',
    name: 'Slack',
    category: 'Team Chat',
    description: 'Search through your Slack workspace messages',
    icon: Slack,
    iconBg: 'bg-rose-500/15',
    iconColor: 'text-rose-500 dark:text-rose-400',
    badge: 'Coming Soon',
  },
  {
    id: 'apify',
    name: 'Apify',
    category: 'Automation',
    description: 'Run web scraping Actors and pipe datasets to RAG',
    icon: Bot,
    iconBg: 'bg-violet-500/15',
    iconColor: 'text-violet-500 dark:text-violet-300',
    badge: 'Coming Soon',
  },
  {
    id: 'mongodb',
    name: 'MongoDB',
    category: 'Database',
    description: 'Query external MongoDB collections with natural language',
    icon: Database,
    iconBg: 'bg-emerald-500/15',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    badge: 'Coming Soon',
  },
  {
    id: 'higgfied',
    name: 'Higgfied',
    category: 'AI Media',
    description: 'Generate visual scenes and media workflows inside prompts',
    icon: Sparkles,
    iconBg: 'bg-amber-500/15',
    iconColor: 'text-amber-600 dark:text-accent-gold',
    badge: 'Coming Soon',
  },
  {
    id: 'twitter',
    name: 'Twitter',
    category: 'Social',
    description: 'Monitor real-time posts, threads, and topic trends',
    icon: Twitter,
    iconBg: 'bg-sky-500/15',
    iconColor: 'text-sky-500 dark:text-sky-400',
    badge: 'Coming Soon',
  },
  {
    id: 'naukri',
    name: 'Naukri',
    category: 'Careers',
    description: 'Search job openings, role requirements, and career insights',
    icon: Briefcase,
    iconBg: 'bg-blue-500/15',
    iconColor: 'text-blue-500 dark:text-blue-400',
    badge: 'Coming Soon',
  },
];

/**
 * 3-column MCP-style Connectors card grid featuring tinted icon squares
 * and dark indigo Coming Soon pills.
 */
export function ConnectorsGrid({ items = CONNECTORS, compact = false, onSelect }) {
  return (
    <div
      className={`grid gap-5 ${
        compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
      }`}
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect?.(item)}
            className="group flex flex-col items-start justify-between rounded-2xl border border-stroke-light dark:border-white/10 bg-surface-light/90 dark:bg-[#101218]/95 p-6 text-left backdrop-blur-md transition-all duration-150 hover:-translate-y-0.5 hover:border-accent-indigo/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-indigo"
          >
            <div className="w-full">
              <span
                className={`flex h-10 w-10 items-center justify-center rounded-xl ${item.iconBg}`}
              >
                <Icon className={`h-5 w-5 ${item.iconColor}`} />
              </span>

              <h3 className="mt-5 font-heading text-base font-semibold tracking-tight text-ink-light dark:text-white">
                {item.name}
              </h3>

              <p className="mt-1.5 text-xs leading-relaxed text-ink-light-muted dark:text-slate-400">
                {item.description}
              </p>
            </div>

            <span className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-accent-indigo/25 bg-accent-indigo/15 px-3 py-1 font-mono text-[10.5px] font-medium uppercase tracking-wider text-accent-indigo dark:text-indigo-300">
              <span className="h-1.5 w-1.5 rounded-full bg-accent-indigo" />
              {item.badge}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Filterable Connectors catalog Modal displaying upcoming app integrations.
 */
export function ConnectorsModal({ isOpen, onClose, onSelectConnector }) {
  const [query, setQuery] = useState('');
  const filtered = CONNECTORS.filter((item) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q)
    );
  });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Connectors"
      subtitle="Connect your tools and data sources via MCP"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Filter connectors (GitHub, Gmail, Slack, Apify...)"
        aria-label="Filter connectors"
      />
      <div className="sidebar-scroll max-h-80 overflow-y-auto pr-1 pt-1">
        {filtered.length > 0 ? (
          <ConnectorsGrid items={filtered} compact onSelect={onSelectConnector} />
        ) : (
          <p className="rounded-xl border border-dashed border-stroke-light dark:border-stroke-dark px-4 py-6 text-center text-xs text-ink-light-muted dark:text-ink-dark-muted">
            No matching connectors found.
          </p>
        )}
      </div>
    </Modal>
  );
}
