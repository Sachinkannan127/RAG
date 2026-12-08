import React, { useEffect, useId, useRef } from 'react';

const RADII = [775, 700, 625, 550, 475, 400, 325, 250];
const BASE_LENGTHS = [300, 280, 240, 260, 290, 200, 210, 190];
const MAX_LENGTHS = [4600, 3500, 3450, 3000, 2800, 2000, 1800, 1250];
const BASE_OFFSETS = [30, 31, 33, 32, 30, 31, 33, 32];
const DEFAULT_WORDS = [
  'AetherRAG',
  'LangChain',
  'MongoDB',
  'VectorDB',
  'KeenAble',
  'GroqFast',
  'GeminiAI',
  'Retrieval',
];

function buildOrbitPath(r) {
  const top = 500 - r;
  const bottom = 500 + r;
  return `M 500,${top} A ${r},${r} 0 0,1 500,${bottom} A ${r},${r} 0 0,1 500,${top} A ${r},${r} 0 0,1 500,${bottom} A ${r},${r} 0 0,1 500,${top} A ${r},${r} 0 0,1 499.99,${top}`;
}

function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
}

function easeOutQuad(t) {
  return 1 - (1 - t) ** 2;
}

/**
 * Concentric SVG textPath Orbit Loader matching the Framer Orbit Loader
 * geometry: 8 concentric rings whose uppercase words breathe outward in a
 * staggered wave (`textLength` + centered `startOffset` yoyo) while the full
 * ring stack gently sways around a centered `tabular-nums` percentage readout.
 */
export function OrbitingLoadingScreen({
  progress = 0,
  exiting = false,
  words = DEFAULT_WORDS,
  onSkip,
}) {
  const uid = useId().replace(/:/g, '');
  const groupRef = useRef(null);
  const textRefs = useRef([]);
  const textPathRefs = useRef([]);
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));

  useEffect(() => {
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      textRefs.current.forEach((el) => {
        if (el) el.setAttribute('opacity', '1');
      });
      return undefined;
    }

    const startMs = performance.now();
    let frameId = 0;

    // Gentle staggered random +/-25deg rotation sway every 2 seconds
    let swaySegmentStartMs = startMs;
    let fromAngle = 0;
    let toAngle = 25 * (Math.random() < 0.5 ? 1 : -1);

    const animate = (now) => {
      const elapsedSec = (now - startMs) / 1000;

      // 1. Staggered inner-to-outer opacity fade-in (7 -> 0, 0.125s stagger, 0.75s each)
      for (let idx = 0; idx < RADII.length; idx += 1) {
        const textEl = textRefs.current[idx];
        if (!textEl) continue;
        const reverseIdx = RADII.length - 1 - idx;
        const fadeDelay = reverseIdx * 0.125;
        const fadeU = Math.max(0, Math.min(1, (elapsedSec - fadeDelay) / 0.75));
        textEl.setAttribute('opacity', easeOutQuad(fadeU).toFixed(3));
      }

      // 2. Elastic yoyo textLength + centered startOffset wave per ring
      for (let idx = 0; idx < RADII.length; idx += 1) {
        const tpEl = textPathRefs.current[idx];
        if (!tpEl) continue;

        const r = RADII[idx];
        const waveDelay = (RADII.length - 1 - idx) * 0.1;
        const duration = 1.0 + (r / RADII[0]) * 0.25;
        const activeSec = Math.max(0, elapsedSec - waveDelay);
        const cycle = (activeSec / duration) % 2;
        const raw = cycle <= 1 ? cycle : 2 - cycle;
        const eased = easeInOutQuad(raw);

        const baseLen = BASE_LENGTHS[idx];
        const maxLen = MAX_LENGTHS[idx];
        const currentLen = baseLen + (maxLen - baseLen) * eased;

        const circumference3 = 2 * Math.PI * r * 3;
        const shiftPct = (((currentLen - baseLen) / 2) / circumference3) * 100;
        const currentOffset = BASE_OFFSETS[idx] - shiftPct;

        tpEl.setAttribute('textLength', currentLen.toFixed(1));
        tpEl.setAttribute('startOffset', `${currentOffset.toFixed(3)}%`);
      }

      // 3. Continuous +/-25deg orbital sway of the full SVG ring stack
      const segElapsed = (now - swaySegmentStartMs) / 2000;
      if (segElapsed >= 1) {
        swaySegmentStartMs = now;
        fromAngle = toAngle;
        toAngle = fromAngle + 25 * (Math.random() < 0.5 ? 1 : -1);
      }
      const swayT = Math.min(1, (now - swaySegmentStartMs) / 2000);
      const angle = fromAngle + (toAngle - fromAngle) * easeInOutQuad(swayT);
      if (groupRef.current) {
        groupRef.current.setAttribute('transform', `rotate(${angle.toFixed(2)} 500 500)`);
      }

      frameId = window.requestAnimationFrame(animate);
    };

    frameId = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(frameId);
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Loading AetherRAG ${clamped}%`}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#F6F6F3] dark:bg-[#050505] transition-opacity duration-500 ${
        exiting ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Subtle atmospheric backdrop tint matching dark/light surface */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-ambient-grid opacity-40 dark:opacity-25 [mask-image:radial-gradient(ellipse_at_center,black_25%,transparent_80%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-[32rem] w-[32rem] rounded-full bg-accent-indigo/10 dark:bg-accent-indigo/15 blur-3xl"
      />

      {/* Concentric SVG Orbit Rings */}
      <svg
        viewBox="-425 -425 1850 1850"
        xmlns="http://www.w3.org/2000/svg"
        className="relative z-10 h-[92%] w-[92%] md:h-[88%] md:w-[88%] lg:h-[85%] lg:w-[85%] max-h-[100vw] max-w-[100vh] select-none"
        aria-hidden="true"
      >
        <defs>
          {RADII.map((r, idx) => (
            <path key={r} id={`${uid}-orbit-${idx}`} d={buildOrbitPath(r)} fill="none" />
          ))}
        </defs>

        <g ref={groupRef}>
          {RADII.map((r, idx) => {
            const label = words[idx] || '';
            if (!label) return null;
            return (
              <text
                key={r}
                ref={(el) => {
                  textRefs.current[idx] = el;
                }}
                opacity="0"
                className="orbit-text fill-ink-light dark:fill-white font-sans text-[30px] md:text-[38px] lg:text-[44px] font-medium uppercase"
              >
                <textPath
                  ref={(el) => {
                    textPathRefs.current[idx] = el;
                  }}
                  href={`#${uid}-orbit-${idx}`}
                  startOffset={`${BASE_OFFSETS[idx]}%`}
                  textLength={BASE_LENGTHS[idx]}
                >
                  {label}
                </textPath>
              </text>
            );
          })}
        </g>
      </svg>

      {/* Centered Tabular Percentage Readout */}
      <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
        <p className="m-0 font-sans text-4xl sm:text-5xl font-normal uppercase leading-none tracking-[-0.02em] tabular-nums text-ink-light dark:text-white">
          {clamped}%
        </p>
      </div>

      {/* Subtle unobtrusive Skip trigger at bottom */}
      {onSkip && (
        <button
          type="button"
          onClick={onSkip}
          className="absolute bottom-6 z-30 font-mono text-[11px] uppercase tracking-[0.2em] text-ink-light-muted/70 dark:text-white/50 hover:text-ink-light dark:hover:text-white transition-colors"
        >
          Skip →
        </button>
      )}
    </div>
  );
}
