import type { OrbPlasmaPalette } from '../types/calendar';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

export function drawVolumetricOrb(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  flashBoost: number,
  palette: OrbPlasmaPalette,
  isDark: boolean,
  alphaScale = 1
): void {
  if (alphaScale <= 0.005) return;

  const cx = w / 2;
  const cy = h / 2;
  // Keep geometry well inside the generous canvas padding so blur/aura always fades to 0 before any edge
  const maxSafeR = Math.min(w, h) * 0.5;
  const R = Math.min(31 + flashBoost * 3.0, maxSafeR * 0.52);
  const auraR = Math.min(R + 22 + flashBoost * 8, maxSafeR - 4);

  const [r1, g1, b1] = palette.rgb1;
  const [r2, g2, b2] = palette.rgb2;
  const [r3, g3, b3] = palette.rgb3;
  const [ri, gi, bi] = palette.rgbIce;

  ctx.save();
  ctx.globalAlpha = clamp01(alphaScale);

  if (!isDark) {
    // Soft wide ambient halo using active palette (fades to pure 0 well before canvas edge)
    const outerAura = ctx.createRadialGradient(cx, cy, R * 0.35, cx, cy, auraR);
    outerAura.addColorStop(0, `rgba(${r1}, ${g1}, ${b1}, ${0.28 + flashBoost * 0.22})`);
    outerAura.addColorStop(0.5, `rgba(${r3}, ${g3}, ${b3}, ${0.15 + flashBoost * 0.14})`);
    outerAura.addColorStop(1, `rgba(${r3}, ${g3}, ${b3}, 0)`);
    ctx.fillStyle = outerAura;
    ctx.beginPath();
    ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
    ctx.fill();

    // Soft internal pulse ring strictly inside canvas when in 2s tap window
    if (flashBoost > 0.02) {
      const pulseRingR = R + 6 + flashBoost * 11;
      const pulseRing = ctx.createRadialGradient(
        cx,
        cy,
        Math.max(0, pulseRingR - 14),
        cx,
        cy,
        Math.min(pulseRingR + 10, maxSafeR - 2)
      );
      pulseRing.addColorStop(0, `rgba(${r1}, ${g1}, ${b1}, 0)`);
      pulseRing.addColorStop(0.55, `rgba(${r2}, ${g2}, ${b2}, ${flashBoost * 0.22})`);
      pulseRing.addColorStop(1, `rgba(${r3}, ${g3}, ${b3}, 0)`);
      ctx.fillStyle = pulseRing;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(pulseRingR + 10, maxSafeR - 2), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.filter = 'blur(5px)';

    const a1 = t * 0.85;
    const a2 = t * 0.65 + 2.1;
    const a3 = t * 0.95 + 4.2;

    const baseWash = ctx.createRadialGradient(
      cx - R * 0.15 + Math.cos(a1) * 3,
      cy + R * 0.12 + Math.sin(a1) * 3,
      2,
      cx,
      cy,
      R * 0.98
    );
    baseWash.addColorStop(0, `rgba(${ri}, ${gi}, ${bi}, ${0.9 + flashBoost * 0.08})`);
    baseWash.addColorStop(0.55, `rgba(${r1}, ${g1}, ${b1}, ${0.68 + flashBoost * 0.12})`);
    baseWash.addColorStop(0.88, `rgba(${r2}, ${g2}, ${b2}, 0.3)`);
    baseWash.addColorStop(1, `rgba(${r2}, ${g2}, ${b2}, 0)`);
    ctx.fillStyle = baseWash;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();

    const vx = cx + R * 0.28 + Math.cos(a2) * 4.5;
    const vy = cy - R * 0.34 + Math.sin(a2) * 4.0;
    const violetLobe = ctx.createRadialGradient(vx, vy, 1, vx, vy, R * 0.68);
    violetLobe.addColorStop(0, `rgba(${r3}, ${g3}, ${b3}, ${0.8 + flashBoost * 0.15})`);
    violetLobe.addColorStop(0.42, `rgba(${r2}, ${g2}, ${b2}, ${0.56 + flashBoost * 0.12})`);
    violetLobe.addColorStop(1, `rgba(${r3}, ${g3}, ${b3}, 0)`);
    ctx.fillStyle = violetLobe;
    ctx.beginPath();
    ctx.arc(vx, vy, R * 0.68, 0, Math.PI * 2);
    ctx.fill();

    const bx1 = cx + R * 0.36 + Math.sin(a1) * 4.5;
    const by1 = cy - R * 0.16 + Math.cos(a1) * 4.0;
    const bx2 = cx - R * 0.32 + Math.cos(a3) * 4.5;
    const by2 = cy + R * 0.36 + Math.sin(a3) * 4.0;
    const riverGrad = ctx.createLinearGradient(bx1, by1, bx2, by2);
    riverGrad.addColorStop(0, `rgba(${r3}, ${g3}, ${b3}, 0.72)`);
    riverGrad.addColorStop(0.5, `rgba(${r2}, ${g2}, ${b2}, 0.82)`);
    riverGrad.addColorStop(1, `rgba(${r1}, ${g1}, ${b1}, 0.68)`);
    ctx.strokeStyle = riverGrad;
    ctx.lineWidth = 14 + flashBoost * 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + R * 0.34, cy - R * 0.24);
    ctx.bezierCurveTo(
      cx + R * 0.05 + Math.sin(t * 1.1) * 4.5,
      cy + R * 0.08 + Math.cos(t * 0.9) * 4.5,
      cx - R * 0.08 + Math.cos(t * 1.0) * 4.5,
      cy + R * 0.22 + Math.sin(t * 1.2) * 4.5,
      cx - R * 0.34,
      cy + R * 0.38
    );
    ctx.stroke();

    const lx = cx - R * 0.28 + Math.sin(a3) * 4.0;
    const ly = cy - R * 0.02 + Math.cos(a3) * 4.0;
    const iceLobe = ctx.createRadialGradient(lx, ly, 1, lx, ly, R * 0.56);
    iceLobe.addColorStop(0, `rgba(${ri}, ${gi}, ${bi}, 0.95)`);
    iceLobe.addColorStop(0.5, `rgba(${r1}, ${g1}, ${b1}, 0.74)`);
    iceLobe.addColorStop(1, `rgba(${r1}, ${g1}, ${b1}, 0)`);
    ctx.fillStyle = iceLobe;
    ctx.beginPath();
    ctx.arc(lx, ly, R * 0.56, 0, Math.PI * 2);
    ctx.fill();

    const ax = cx + R * 0.14 + Math.cos(a1 * 1.2) * 4.0;
    const ay = cy + R * 0.38 + Math.sin(a1 * 1.2) * 3.5;
    const aquaLobe = ctx.createRadialGradient(ax, ay, 1, ax, ay, R * 0.54);
    aquaLobe.addColorStop(0, `rgba(${r1}, ${g1}, ${b1}, ${0.84 + flashBoost * 0.1})`);
    aquaLobe.addColorStop(0.6, `rgba(${r2}, ${g2}, ${b2}, 0.42)`);
    aquaLobe.addColorStop(1, `rgba(${r1}, ${g1}, ${b1}, 0)`);
    ctx.fillStyle = aquaLobe;
    ctx.beginPath();
    ctx.arc(ax, ay, R * 0.54, 0, Math.PI * 2);
    ctx.fill();

    ctx.filter = 'none';

    if (flashBoost > 0.05) {
      const pulseGlow = ctx.createRadialGradient(cx, cy, 2, cx, cy, R * 0.72);
      pulseGlow.addColorStop(0, `rgba(255, 255, 255, ${flashBoost * 0.52})`);
      pulseGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = pulseGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // DARK MODE: Deep luminous core with screen-blended 3-hue ribbons
    const outerGlow = ctx.createRadialGradient(cx, cy, R * 0.4, cx, cy, auraR);
    outerGlow.addColorStop(0, `rgba(${r3}, ${g3}, ${b3}, ${0.42 + flashBoost * 0.22})`);
    outerGlow.addColorStop(0.55, `rgba(${r1}, ${g1}, ${b1}, ${0.22 + flashBoost * 0.14})`);
    outerGlow.addColorStop(1, `rgba(${r1}, ${g1}, ${b1}, 0)`);
    ctx.fillStyle = outerGlow;
    ctx.beginPath();
    ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
    ctx.fill();

    ctx.filter = 'blur(4.5px)';
    ctx.globalCompositeOperation = 'screen';

    const d1x = cx - R * 0.22 + Math.cos(t * 0.9) * 5;
    const d1y = cy + R * 0.12 + Math.sin(t * 0.9) * 5;
    const g1d = ctx.createRadialGradient(d1x, d1y, 2, d1x, d1y, R * 0.78);
    g1d.addColorStop(0, `rgba(${r1}, ${g1}, ${b1}, 0.92)`);
    g1d.addColorStop(0.6, `rgba(${r2}, ${g2}, ${b2}, 0.5)`);
    g1d.addColorStop(1, `rgba(${r2}, ${g2}, ${b2}, 0)`);
    ctx.fillStyle = g1d;
    ctx.beginPath();
    ctx.arc(d1x, d1y, R * 0.78, 0, Math.PI * 2);
    ctx.fill();

    const d2x = cx + R * 0.24 + Math.sin(t * 0.8) * 5;
    const d2y = cy - R * 0.24 + Math.cos(t * 0.8) * 5;
    const g2d = ctx.createRadialGradient(d2x, d2y, 2, d2x, d2y, R * 0.74);
    g2d.addColorStop(0, `rgba(${r3}, ${g3}, ${b3}, 0.92)`);
    g2d.addColorStop(0.6, `rgba(${r2}, ${g2}, ${b2}, 0.45)`);
    g2d.addColorStop(1, `rgba(${r2}, ${g2}, ${b2}, 0)`);
    ctx.fillStyle = g2d;
    ctx.beginPath();
    ctx.arc(d2x, d2y, R * 0.74, 0, Math.PI * 2);
    ctx.fill();

    const d3x = cx + Math.sin(t * 1.1) * 4;
    const d3y = cy + Math.cos(t * 1.0) * 4;
    const g3d = ctx.createRadialGradient(d3x, d3y, 1, d3x, d3y, R * 0.46);
    g3d.addColorStop(0, `rgba(${ri}, ${gi}, ${bi}, ${0.75 + flashBoost * 0.18})`);
    g3d.addColorStop(1, `rgba(${r1}, ${g1}, ${b1}, 0)`);
    ctx.fillStyle = g3d;
    ctx.beginPath();
    ctx.arc(d3x, d3y, R * 0.46, 0, Math.PI * 2);
    ctx.fill();

    ctx.filter = 'none';
  }

  ctx.restore();
}

export function drawDotMatrix(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  progress: number,
  energyTime: number,
  pointerPadX: number,
  pointerPadY: number,
  palette: OrbPlasmaPalette
): void {
  if (progress <= 0.004) return;

  const originX = w * 0.5;
  const originY = h - 60;
  const ease = 1 - Math.pow(1 - progress, 3);

  // Soft circular energy halo wave during expand/retract (no harsh square core)
  if (progress > 0.02 && progress < 0.96) {
    const [r1, g1, b1] = palette.rgb1;
    const [r2, g2, b2] = palette.rgb2;
    const [r3, g3, b3] = palette.rgb3;
    const waveR = 16 + ease * 185;
    const waveAlpha = Math.sin(progress * Math.PI) * 0.36;
    const waveGrad = ctx.createRadialGradient(
      originX,
      originY,
      Math.max(0, waveR - 36),
      originX,
      originY,
      waveR + 22
    );
    waveGrad.addColorStop(0, `rgba(${r1}, ${g1}, ${b1}, 0)`);
    waveGrad.addColorStop(0.5, `rgba(${r2}, ${g2}, ${b2}, ${waveAlpha.toFixed(3)})`);
    waveGrad.addColorStop(0.8, `rgba(${r3}, ${g3}, ${b3}, ${(waveAlpha * 0.72).toFixed(3)})`);
    waveGrad.addColorStop(1, `rgba(${r3}, ${g3}, ${b3}, 0)`);
    ctx.fillStyle = waveGrad;
    ctx.beginPath();
    ctx.arc(originX, originY, waveR + 22, 0, Math.PI * 2);
    ctx.fill();
  }

  const px = pointerPadX * w;
  const py = pointerPadY * h;

  const spacing = 18;
  const cols = Math.floor(w / spacing);
  const rows = Math.floor(h / spacing);
  const offsetX = (w - (cols - 1) * spacing) / 2;
  const offsetY = (h - (rows - 1) * spacing) / 2;
  const maxRadius = 135;

  // Circular field radius eliminates rectangular silhouette when scaling/swirling
  const maxFieldDist = Math.hypot(w * 0.5, h * 0.65);
  const revealRadius = ease * maxFieldDist * 1.15;
  const globalDotFade = smoothstep(0.08, 0.72, progress);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const targetX = offsetX + c * spacing;
      const targetY = offsetY + r * spacing;

      const dx0 = targetX - originX;
      const dy0 = targetY - originY;
      const baseDist = Math.hypot(dx0, dy0);

      // Smoothly pull dots slightly inward with gentle swirl, masked by a circular boundary
      const radialMask = 1 - smoothstep(revealRadius - 56, revealRadius + 16, baseDist);
      if (radialMask <= 0.01) continue;

      const pullScale = 0.28 + 0.72 * ease;
      const swirlAngle = (1 - ease) * 0.85 * Math.min(1, baseDist / 160);
      const cosA = Math.cos(swirlAngle);
      const sinA = Math.sin(swirlAngle);
      const x = originX + (dx0 * cosA - dy0 * sinA) * pullScale;
      const y = originY + (dx0 * sinA + dy0 * cosA) * pullScale;

      // Also dissolve dots gently right at the orb core as energy absorbs so dots never fuse into a block
      const coreClear =
        progress < 0.85 ? smoothstep(10, 44, baseDist * pullScale) : 1;

      const dist = Math.hypot(x - px, y - py);
      const t = Math.max(0, 1 - dist / maxRadius);
      const easedPointer = t * t;

      const wave =
        0.5 +
        0.5 * Math.sin((x / w) * 2.2 - (y / h) * 1.8 + energyTime * 1.2);
      const hue = (palette.hueStart + wave * palette.hueSpan + 360) % 360;

      const edgeFadeX = Math.sin((c / Math.max(1, cols - 1)) * Math.PI);
      const edgeFadeY = Math.sin((r / Math.max(1, rows - 1)) * Math.PI);
      const edgeAlpha = Math.pow(Math.max(0, edgeFadeX * edgeFadeY), 0.55);

      const dotMask = radialMask * globalDotFade * coreClear;
      if (dotMask <= 0.01) continue;

      const radius = (1.5 + easedPointer * 4.8) * (0.25 + 0.75 * dotMask);
      const alpha = Math.min(
        1,
        (0.18 + easedPointer * 0.82) * edgeAlpha * dotMask
      );
      const lightness = 60 + easedPointer * 20;

      ctx.fillStyle = `hsla(${hue.toFixed(1)}, 90%, ${lightness.toFixed(1)}%, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
