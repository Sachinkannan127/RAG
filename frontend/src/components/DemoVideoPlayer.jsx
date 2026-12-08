import React, { useEffect, useRef, useState } from 'react';
import {
  Cpu,
  Database,
  FileText,
  Sparkles,
} from 'lucide-react';
import { drawVectorLattice } from '../utils/vectorLattice';

const TOTAL_SECONDS = 16;

const SCENES = [
  {
    id: 0,
    start: 0,
    end: 4,
    code: '01',
    title: 'Extract & Recursive Chunking',
    subtitle: 'Parsing PDFs & docs into overlapping 1000-char segments',
    badge: 'pypdf + LangChain',
  },
  {
    id: 1,
    start: 4,
    end: 8,
    code: '02',
    title: 'Google Embedding Pipeline',
    subtitle: 'Encoding text chunks into 3072-d semantic vectors',
    badge: 'gemini-embedding-001',
  },
  {
    id: 2,
    start: 8,
    end: 12,
    code: '03',
    title: 'MongoDB Atlas Vector Search',
    subtitle: 'Ranking Chatbot.documents by cosine similarity',
    badge: 'Atlas Cluster0',
  },
  {
    id: 3,
    start: 12,
    end: 16,
    code: '04',
    title: 'Word-by-Word Streaming & JSON',
    subtitle: 'Synthesizing grounded answers with Fast Groq or Slow Gemini',
    badge: 'Live Stream',
  },
];

const STREAM_DEMO_WORDS = [
  'Atlas',
  'Chatbot.documents',
  'stores',
  '3072-d',
  'Google',
  'vectors',
  'and',
  'streams',
  'grounded',
  'answers',
  'in',
  'real',
  'time.',
];

/**
 * Self-contained 60fps Vector Lattice Canvas + auto-playing 4-scene RAG showcase.
 */
export function DemoVideoPlayer({ theme = 'dark' }) {
  const canvasRef = useRef(null);
  const [elapsed, setElapsed] = useState(0);
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (reducedMotion) return undefined;
    const id = window.setInterval(() => {
      setElapsed((prev) => {
        const next = prev + 0.1;
        return next >= TOTAL_SECONDS ? 0 : Number(next.toFixed(1));
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [reducedMotion]);

  const activeSceneIdx = Math.min(
    SCENES.length - 1,
    Math.floor((elapsed / TOTAL_SECONDS) * SCENES.length)
  );
  const activeScene = SCENES[activeSceneIdx];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let animId = 0;
    let tick = 0;

    const render = () => {
      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      if (!reducedMotion) tick += 1;
      drawVectorLattice(ctx, width, height, tick, {
        isDark: theme === 'dark',
        cols: 16,
        rows: 8,
        intensity: 1,
      });

      animId = window.requestAnimationFrame(render);
    };

    animId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(animId);
  }, [reducedMotion, theme]);

  const sceneLocalProgress = (elapsed - activeScene.start) / (activeScene.end - activeScene.start);
  const visibleWordCount = Math.max(
    1,
    Math.min(STREAM_DEMO_WORDS.length, Math.ceil(sceneLocalProgress * STREAM_DEMO_WORDS.length))
  );

  return (
    <section className="animate-fade-in overflow-hidden rounded-2xl border border-stroke-light dark:border-stroke-dark bg-surface-light/90 dark:bg-surface-dark/90 backdrop-blur-md shadow-glow-soft">
      {/* Video Stage */}
      <div className="relative aspect-[16/9] sm:aspect-[21/9] w-full overflow-hidden bg-canvas-light dark:bg-canvas-dark">
        <canvas
          ref={canvasRef}
          width={960}
          height={460}
          className="absolute inset-0 h-full w-full"
        />

        {/* Synchronized Animated Scene Visual */}
        <div className="relative z-10 flex h-full flex-col justify-between p-5 sm:p-8">
          <div className="max-w-xl space-y-1">
            <p className="font-mono text-xs uppercase tracking-wider text-accent-gold">
              {activeScene.code} / 04 · Live Pipeline Walkthrough
            </p>
            <h3 className="font-heading text-xl sm:text-2xl font-bold tracking-tight text-ink-light dark:text-ink-dark">
              {activeScene.title}
            </h3>
            <p className="text-xs sm:text-sm text-ink-light-muted dark:text-ink-dark-muted">
              {activeScene.subtitle}
            </p>
          </div>

          {/* Animated Scene Stage Cards */}
          <div className="my-auto py-3">
            {activeSceneIdx === 0 && (
              <div className="animate-fade-in grid grid-cols-1 gap-3 sm:grid-cols-3">
                {['Chunk #0 · 980 chars', 'Chunk #1 · 964 chars', 'Chunk #2 · 740 chars'].map(
                  (label, i) => (
                    <div
                      key={label}
                      className="rounded-xl border border-accent-indigo/40 bg-surface-light/90 dark:bg-surface-dark/90 p-3.5 backdrop-blur-md transition-transform duration-300"
                    >
                      <div className="flex items-center justify-between font-mono text-xs">
                        <span className="inline-flex items-center gap-1.5 text-accent-indigo">
                          <FileText className="h-3.5 w-3.5" />
                          architecture.pdf
                        </span>
                        <span className="text-status-success">#{i}</span>
                      </div>
                      <p className="mt-2 font-mono text-xs text-ink-light-muted dark:text-ink-dark-muted">
                        {label}
                      </p>
                    </div>
                  )
                )}
              </div>
            )}

            {activeSceneIdx === 1 && (
              <div className="animate-fade-in flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="flex-1 rounded-xl border border-accent-gold/40 bg-surface-light/90 dark:bg-surface-dark/90 p-4 backdrop-blur-md">
                  <div className="flex items-center gap-2 font-mono text-xs text-accent-gold">
                    <Cpu className="h-4 w-4 animate-spin" />
                    <span>Encoding with gemini-embedding-001...</span>
                  </div>
                  <p className="mt-2 truncate font-mono text-xs text-ink-light dark:text-ink-dark">
                    [-0.0241, 0.0098, 0.0748, -0.0412, 0.0156, ... 3072 floats]
                  </p>
                </div>
              </div>
            )}

            {activeSceneIdx === 2 && (
              <div className="animate-fade-in grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  { src: 'architecture.pdf', score: '0.918' },
                  { src: 'mongodb-guide.md', score: '0.874' },
                ].map((hit) => (
                  <div
                    key={hit.src}
                    className="flex items-center justify-between rounded-xl border border-status-success/40 bg-surface-light/90 dark:bg-surface-dark/90 p-3.5 backdrop-blur-md"
                  >
                    <span className="inline-flex items-center gap-2 font-mono text-xs text-ink-light dark:text-ink-dark">
                      <Database className="h-4 w-4 text-accent-indigo" />
                      {hit.src}
                    </span>
                    <span className="rounded-full bg-status-success/15 px-2.5 py-0.5 font-mono text-xs text-emerald-700 dark:text-status-success">
                      score {hit.score}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {activeSceneIdx === 3 && (
              <div className="animate-fade-in rounded-xl border border-accent-indigo/40 bg-surface-light/90 dark:bg-surface-dark/90 p-4 backdrop-blur-md">
                <div className="mb-2 flex items-center gap-2 font-mono text-xs text-accent-gold">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Streaming word-by-word response</span>
                </div>
                <p className="font-sans text-sm leading-relaxed text-ink-light dark:text-ink-dark">
                  {STREAM_DEMO_WORDS.slice(0, visibleWordCount).join(' ')}
                  <span
                    aria-hidden="true"
                    className="ml-1 inline-block h-4 w-1.5 animate-pulse rounded-sm bg-accent-indigo align-middle"
                  />
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
