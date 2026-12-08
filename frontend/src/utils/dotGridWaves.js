/**
 * Render a 60fps 3D-undulating Dot Grid Waves field across the canvas.
 */
export function drawDotGridWaves(
  ctx,
  width,
  height,
  tick,
  { isDark = true, cols = 42, rows = 24 } = {}
) {
  const padX = width * 0.04;
  const padY = height * 0.06;
  const stepX = (width - padX * 2) / (cols - 1);
  const stepY = (height - padY * 2) / (rows - 1);
  const phase = tick * 0.032;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const baseX = padX + c * stepX;
      const baseY = padY + r * stepY;

      // Combine travelling diagonal wave + gentle cross-ripple
      const waveA = Math.sin(c * 0.28 + phase) * Math.cos(r * 0.34 - phase * 0.7);
      const waveB = Math.sin((c - r) * 0.22 + phase * 1.15) * 0.5;
      const combined = (waveA + waveB) / 1.5; // roughly -1..1
      const crest = Math.max(0, Math.min(1, (combined + 1) * 0.5)); // 0..1

      const y = baseY + combined * 12;
      const radius = 0.9 + crest * 2.1;
      const alpha = isDark ? 0.14 + crest * 0.56 : 0.1 + crest * 0.42;

      // Blend from indigo base dots to warm gold on wave crests
      if (crest > 0.74) {
        ctx.fillStyle = isDark
          ? `rgba(230, 182, 85, ${alpha.toFixed(3)})`
          : `rgba(217, 155, 38, ${alpha.toFixed(3)})`;
      } else {
        ctx.fillStyle = isDark
          ? `rgba(99, 102, 241, ${alpha.toFixed(3)})`
          : `rgba(79, 70, 229, ${alpha.toFixed(3)})`;
      }

      ctx.beginPath();
      ctx.arc(baseX, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
