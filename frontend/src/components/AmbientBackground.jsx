import React, { useEffect, useRef } from 'react';
import { drawDotGridWaves } from '../utils/dotGridWaves';
import { drawSilkWaves } from '../utils/silkWaves';

/**
 * Animated ambient backdrop supporting 60fps Dot Grid Waves, flowing Silk
 * Waves canvas ribbons, or sweeping Aurora Beams gradient curtains.
 * Respects prefers-reduced-motion.
 */
export function AmbientBackground({
  theme = 'dark',
  showDotGrid = true,
  showSilkWaves = false,
  showAurora = false,
}) {
  const canvasRef = useRef(null);
  const canvasMode = showSilkWaves ? 'silk' : showDotGrid ? 'dots' : null;

  useEffect(() => {
    if (!canvasMode) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let animId = 0;
    let tick = 0;

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!reducedMotion) tick += 1;
      if (canvasMode === 'silk') {
        drawSilkWaves(ctx, canvas.width, canvas.height, tick, {
          isDark: theme === 'dark',
        });
      } else {
        drawDotGridWaves(ctx, canvas.width, canvas.height, tick, {
          isDark: theme === 'dark',
          cols: 42,
          rows: 24,
        });
      }
      if (!reducedMotion) {
        animId = window.requestAnimationFrame(render);
      }
    };

    render();
    return () => window.cancelAnimationFrame(animId);
  }, [theme, canvasMode]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* 60fps Dot Grid Waves or Silk Waves canvas */}
      {canvasMode && (
        <canvas
          ref={canvasRef}
          width={1440}
          height={810}
          className={`absolute inset-0 h-full w-full ${
            canvasMode === 'silk'
              ? 'opacity-100'
              : 'opacity-90 [mask-image:radial-gradient(ellipse_at_center,black_38%,transparent_92%)]'
          }`}
        />
      )}

      {/* Sweeping Aurora Beams gradient ribbons */}
      {showAurora && (
        <div className="absolute inset-0 [mask-image:radial-gradient(ellipse_85%_75%_at_55%_22%,black_32%,transparent_92%)]">
          <div className="aurora-beam-primary motion-reduce:animate-none absolute -left-[18%] -top-[28%] h-[78%] w-[136%] rounded-full blur-3xl" />
          <div className="aurora-beam-secondary motion-reduce:animate-none absolute -right-[16%] top-[4%] h-[72%] w-[124%] rounded-full blur-3xl" />
          <div className="aurora-beam-rays motion-reduce:animate-none absolute -top-[18%] left-[6%] h-[82%] w-[96%] opacity-80 blur-2xl" />
        </div>
      )}

      {/* Top-left floating indigo orb */}
      <div className="animate-ambient-float motion-reduce:animate-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-accent-indigo/15 dark:bg-accent-indigo/20 blur-3xl" />

      {/* Bottom-right drifting gold orb */}
      <div className="animate-ambient-drift motion-reduce:animate-none absolute -bottom-28 -right-24 h-[28rem] w-[28rem] rounded-full bg-accent-gold/15 dark:bg-accent-gold/15 blur-3xl" />

      {/* Center soft accent pulse */}
      <div className="animate-ambient-glow motion-reduce:animate-none absolute left-1/2 top-1/3 h-80 w-80 -translate-x-1/2 rounded-full bg-accent-indigo/10 dark:bg-accent-indigo/15 blur-3xl" />
    </div>
  );
}
