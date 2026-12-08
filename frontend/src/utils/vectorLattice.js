/**
 * Render an undulating 3D wireframe Vector Lattice mesh with glowing indigo/gold nodes.
 */
export function drawVectorLattice(
  ctx,
  width,
  height,
  tick,
  { isDark = true, cols = 16, rows = 9, intensity = 1 } = {}
) {
  const spacingX = width / (cols - 1);
  const spacingY = height / (rows - 1);
  const phase = tick * 0.022;

  // Build 2D grid of animated lattice coordinates
  const grid = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      const wave =
        Math.sin(c * 0.48 + phase) * Math.cos(r * 0.52 - phase * 0.85) +
        0.35 * Math.sin((c + r) * 0.35 - phase * 1.2);
      const x = c * spacingX + Math.sin(phase + r * 0.42) * 12;
      const y = r * spacingY + wave * 16;
      const isGold = (r + c) % 5 === 0;
      return { x, y, wave, isGold };
    })
  );

  // Draw connecting lattice edges (horizontal, vertical, and diagonal)
  ctx.lineWidth = 1;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const p = grid[r][c];
      const depthAlpha = (0.1 + Math.max(0, p.wave + 1) * 0.11) * intensity;
      const strokeBase = isDark
        ? `rgba(99, 102, 241, ${depthAlpha.toFixed(3)})`
        : `rgba(79, 70, 229, ${(depthAlpha * 0.85).toFixed(3)})`;
      const diagStroke = isDark
        ? `rgba(230, 182, 85, ${(depthAlpha * 0.45).toFixed(3)})`
        : `rgba(180, 120, 20, ${(depthAlpha * 0.4).toFixed(3)})`;

      if (c + 1 < cols) {
        ctx.strokeStyle = strokeBase;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(grid[r][c + 1].x, grid[r][c + 1].y);
        ctx.stroke();
      }
      if (r + 1 < rows) {
        ctx.strokeStyle = strokeBase;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(grid[r + 1][c].x, grid[r + 1][c].y);
        ctx.stroke();
      }
      if (c + 1 < cols && r + 1 < rows && (r + c) % 2 === 0) {
        ctx.strokeStyle = diagStroke;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(grid[r + 1][c + 1].x, grid[r + 1][c + 1].y);
        ctx.stroke();
      }
    }
  }

  // Draw glowing vertex nodes
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const p = grid[r][c];
      const norm = Math.max(0, Math.min(2, p.wave + 1));
      const radius = 1.4 + norm * 1.35;
      const alpha = Math.min(0.95, (0.28 + norm * 0.28) * intensity);

      if (p.isGold) {
        ctx.fillStyle = isDark
          ? `rgba(230, 182, 85, ${(alpha * 0.25).toFixed(3)})`
          : `rgba(217, 155, 38, ${(alpha * 0.2).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius * 2.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = isDark
          ? `rgba(230, 182, 85, ${alpha.toFixed(3)})`
          : `rgba(217, 155, 38, ${(alpha * 0.9).toFixed(3)})`;
      } else {
        ctx.fillStyle = isDark
          ? `rgba(99, 102, 241, ${alpha.toFixed(3)})`
          : `rgba(99, 102, 241, ${(alpha * 0.85).toFixed(3)})`;
      }

      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
