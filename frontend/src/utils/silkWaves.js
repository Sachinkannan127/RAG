const SILK_BUNDLES = [
  {
    yFactor: 0.26,
    slope: 0.08,
    amp1: 58,
    amp2: 26,
    freq1: 0.0029,
    freq2: 0.0058,
    speed: 0.018,
    phase: 0.0,
    strands: 10,
    spread: 64,
    darkFill: ['rgba(99, 102, 241, 0.28)', 'rgba(56, 189, 248, 0.14)', 'rgba(99, 102, 241, 0)'],
    lightFill: ['rgba(99, 102, 241, 0.18)', 'rgba(56, 189, 248, 0.08)', 'rgba(99, 102, 241, 0)'],
    darkRgb: '129, 140, 248',
    lightRgb: '79, 70, 229',
  },
  {
    yFactor: 0.48,
    slope: -0.06,
    amp1: 68,
    amp2: 32,
    freq1: 0.0024,
    freq2: 0.0049,
    speed: -0.015,
    phase: 1.7,
    strands: 12,
    spread: 78,
    darkFill: ['rgba(56, 189, 248, 0.24)', 'rgba(139, 92, 246, 0.16)', 'rgba(56, 189, 248, 0)'],
    lightFill: ['rgba(14, 165, 233, 0.16)', 'rgba(139, 92, 246, 0.09)', 'rgba(14, 165, 233, 0)'],
    darkRgb: '103, 232, 249',
    lightRgb: '14, 165, 233',
  },
  {
    yFactor: 0.67,
    slope: 0.05,
    amp1: 62,
    amp2: 24,
    freq1: 0.0031,
    freq2: 0.0061,
    speed: 0.014,
    phase: 3.2,
    strands: 10,
    spread: 68,
    darkFill: ['rgba(230, 182, 85, 0.22)', 'rgba(99, 102, 241, 0.12)', 'rgba(230, 182, 85, 0)'],
    lightFill: ['rgba(217, 155, 38, 0.16)', 'rgba(99, 102, 241, 0.07)', 'rgba(217, 155, 38, 0)'],
    darkRgb: '230, 182, 85',
    lightRgb: '202, 138, 4',
  },
  {
    yFactor: 0.82,
    slope: -0.04,
    amp1: 48,
    amp2: 20,
    freq1: 0.0035,
    freq2: 0.0068,
    speed: -0.012,
    phase: 4.8,
    strands: 8,
    spread: 52,
    darkFill: ['rgba(167, 139, 250, 0.22)', 'rgba(52, 211, 153, 0.10)', 'rgba(167, 139, 250, 0)'],
    lightFill: ['rgba(139, 92, 246, 0.14)', 'rgba(16, 185, 129, 0.06)', 'rgba(139, 92, 246, 0)'],
    darkRgb: '167, 139, 250',
    lightRgb: '124, 58, 237',
  },
];

/**
 * Render a 60fps shimmering Silk Waves canvas with layered translucent satin
 * ribbon fills and undulating bundled silk thread splines across the viewport.
 */
export function drawSilkWaves(ctx, width, height, tick, { isDark = true } = {}) {
  const stepX = 16;

  for (let b = 0; b < SILK_BUNDLES.length; b += 1) {
    const bundle = SILK_BUNDLES[b];
    const t = tick * bundle.speed + bundle.phase;
    const centerY = height * bundle.yFactor;
    const topPts = [];
    const botPts = [];

    for (let x = -stepX; x <= width + stepX; x += stepX) {
      const progress = x / width;
      const slant = (progress - 0.5) * height * bundle.slope;
      const carrier =
        Math.sin(x * bundle.freq1 + t) * bundle.amp1 +
        Math.cos(x * bundle.freq2 - t * 0.78) * bundle.amp2;
      const pinch = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(x * 0.0021 - t * 1.15 + b * 1.1));
      const halfThick = bundle.spread * pinch;
      topPts.push([x, centerY + slant + carrier - halfThick * 0.5]);
      botPts.push([x, centerY + slant + carrier + halfThick]);
    }

    // Soft glowing silk body fill underneath the strand bundle
    const fillGrad = ctx.createLinearGradient(0, centerY - 120, width, centerY + 140);
    const stops = isDark ? bundle.darkFill : bundle.lightFill;
    fillGrad.addColorStop(0, stops[0]);
    fillGrad.addColorStop(0.55, stops[1]);
    fillGrad.addColorStop(1, stops[2]);

    ctx.beginPath();
    ctx.moveTo(topPts[0][0], topPts[0][1]);
    for (let p = 1; p < topPts.length; p += 1) {
      ctx.lineTo(topPts[p][0], topPts[p][1]);
    }
    for (let p = botPts.length - 1; p >= 0; p -= 1) {
      ctx.lineTo(botPts[p][0], botPts[p][1]);
    }
    ctx.closePath();
    ctx.fillStyle = fillGrad;
    ctx.fill();

    // Bundled fine luminous silk strands twisting smoothly along the ribbon
    const rgb = isDark ? bundle.darkRgb : bundle.lightRgb;
    for (let s = 0; s < bundle.strands; s += 1) {
      const frac = s / Math.max(1, bundle.strands - 1); // 0..1 across ribbon
      const strandShift = (frac - 0.5) * bundle.spread;
      const phaseLag = s * 0.14;
      const crest = 1 - Math.abs(frac - 0.32) * 1.25;
      const alpha = Math.max(0.08, (isDark ? 0.36 : 0.26) * crest);

      ctx.beginPath();
      for (let x = -stepX; x <= width + stepX; x += stepX) {
        const progress = x / width;
        const slant = (progress - 0.5) * height * bundle.slope;
        const carrier =
          Math.sin(x * bundle.freq1 + t + phaseLag) * bundle.amp1 +
          Math.cos(x * bundle.freq2 - t * 0.78 + phaseLag * 0.6) * bundle.amp2;
        const twist = Math.sin(x * 0.0022 - t * 1.15 + b * 1.1 + frac * 1.6);
        const y = centerY + slant + carrier + strandShift * (0.45 + 0.55 * twist);
        if (x === -stepX) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = frac < 0.25 ? 1.45 : 0.9;
      ctx.stroke();
    }
  }
}
