import { WAVE } from './analysis.js?v=913a268c';
import { color, mix } from './colour.js?v=5a426882';
import { mulberry32 } from './random.js?v=2ff7d3c5';

// Ribbon, Pulse, Prism and Orbit come from the first mõdVision (now mõdVïd) on modriff.com. They
// draw in light: everything adds up, so overlaps glow brighter. Sizes are in a
// 720-unit frame so they read the same at 1080p and 4K.
const tau = Math.PI * 2;

function setup(ctx, frame, t, { w, h, side, ink, tall }, seed) {
  const k = side / 720, W = w / k, H = h / k;
  ctx.scale(k, k);
  ctx.lineJoin = ctx.lineCap = 'round';
  const hex = c => color(c);
  const a = hex(ink.a), b = hex(ink.b);
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, a);
  grad.addColorStop(1, b);
  const g = {
    W, H, a, b, grad, rand: mulberry32(seed), tau,
    x: W * (tall ? 0.46 : 0.5), y: H * (tall ? 0.42 : 0.48), u: Math.min(W * (tall ? 0.86 : 1), H),
    kick: frame.hit, level: frame.rms, strength: 0.75 + frame.rms * 0.8 + frame.hit * 0.21,
    glow(cx, cy, rx, ry, c, alpha) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(rx, ry);
      const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      fill.addColorStop(0, c);
      fill.addColorStop(1, c.replace(/,[\d.]+\)$/, ',0)'));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fill;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    },
    line(c, size, opacity = 1) {
      ctx.strokeStyle = c;
      ctx.lineWidth = size;
      ctx.globalAlpha = Math.min(1, opacity);
      ctx.stroke();
      ctx.globalAlpha = 1;
    },
    path(n, point) {
      ctx.beginPath();
      for (let j = 0; j <= n; j++) ctx.lineTo(...point(j / n, j));
    },
    dot(px, py, r, c, alpha) {
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, tau);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  };
  ctx.globalCompositeOperation = 'lighter';
  g.glow(W * 0.22, g.y, W * 0.62, H * 0.61, a, 0.17);
  g.glow(W * 0.82, g.y, W * 0.6, H * 0.58, b, 0.13);
  // Drifting dust, the same specks every time thanks to the seed.
  for (let j = 0; j < 620; j++) {
    const px = g.rand() * W, py = (g.rand() * H + H - (t * (1 + g.rand() * 3)) % H) % H;
    g.dot(px, py, 0.25 + g.rand() ** 4 * 1.55, g.rand() < 0.65 ? '#ffffff' : px < W / 2 ? a : b, g.rand() ** 2 * (0.45 + g.level));
  }
  return g;
}

function ribbon(ctx, frame, t, layout, { seed }) {
  const g = setup(ctx, frame, t, layout, seed), { table, index } = frame;
  const { W, y, u, a, b, grad, rand, glow, line, path, dot, strength } = g;
  const progress = index / Math.max(1, table.count - 1), pos = progress * W, amp = u * 0.19 * strength;
  const peak = p => table.peak[Math.min(table.count - 1, Math.floor(p * table.count))];
  // Interleaved strands describe a twisting surface around the song envelope.
  const wave = (p, d) => {
    const q = tau * p, phase = t * 0.55;
    return y + amp * (Math.sin(q * 1.62 + phase + d * 0.92) * 0.7 + Math.sin(q * 3.15 - phase * 0.72 + d * 1.28) * 0.46
      + Math.sin(5 * q + phase * 0.53 + d * 2) * 0.17 + d * 0.3);
  };
  for (let j = 0; j < 17; j++) glow(j / 16 * W, wave(j / 16, 0), W * 0.18, amp * 1.38, j < 8 ? a : b, 0.105);
  for (let j = -24; j <= 24; j++) {
    const d = j / 24;
    path(260, p => [p * W, wave(p, d)]);
    line(grad, j % 8 === 0 ? 1.8 : 0.95, 0.14 + 0.22 * (1 - Math.abs(d)));
  }
  for (let j = 0; j < 2300; j++) {
    const p = rand(), d = (rand() - 0.5) * 2;
    dot(p * W, wave(p, d) + (rand() - 0.5) * u * 0.28, 0.25 + rand() ** 3 * 1.65, p < 0.48 ? a : b, rand() * 0.85);
  }
  ctx.beginPath();
  for (let j = 0; j < 850; j++) {
    const p = j / 850, cy = wave(p, 0), size = peak(p) * u * 0.075 * strength;
    ctx.moveTo(p * W, cy - size);
    ctx.lineTo(p * W, cy + size);
  }
  line(grad, 1, 0.62);
  path(480, p => [p * W, wave(p, 0)]);
  line(grad, 16, 0.09);
  line(grad, 6, 0.47);
  line('#ffffff', 1.8, 0.93);
  const cy = wave(progress, 0);
  glow(pos, cy, 42, u * 0.38, 'rgba(218,234,255,1)', 0.38);
  glow(pos, cy, 27, 27, 'rgba(255,255,255,1)', 0.92);
  path(1, p => [pos, cy + (p - 0.5) * u * 0.47]);
  line('#ffffff', 1.7, 0.9);
  dot(pos, cy, 5, '#ffffff', 1);
}

function pulse(ctx, frame, t, layout, { seed, art }) {
  const g = setup(ctx, frame, t, layout, seed), { W, H, x, y, u, a, b, grad, glow, line, path, kick, level } = g;
  const r = u * (0.232 + kick * 0.045 + level * 0.083);
  // Over a picture, the picture itself does the pulsing; rings would hide it.
  if (art) {
    glow(x, y, W * 0.7, H * 0.68, b, 0.18 * kick);
    return;
  }
  glow(x - r, y, r * 1.6, r * 1.6, a, 0.38);
  glow(x + r, y, r * 1.6, r * 1.6, b, 0.36);
  for (let j = 0; j < 7; j++) {
    path(480, p => {
      const q = tau * p, radius = r + u * 0.02 * Math.sin(6 * q + t + j * 0.6) + u * 0.032 * j * (1 + kick * 0.5);
      return [x + radius * Math.sin(q), y + radius * Math.cos(q)];
    });
    line(grad, j === 0 ? 4 : 1.35, 0.68 - j * 0.08);
  }
}

function spin(prism) {
  return (ctx, frame, t, layout, { seed }) => {
    const g = setup(ctx, frame, t, layout, seed), { x, y, u, b, grad, glow, line, path, kick, level } = g;
    for (let j = 0; j < 56; j++) {
      const d = j / 56, angle = t * 0.26 + d * 2.8 + kick * 0.22;
      const r = u * (0.055 + 0.33 * d) * (0.86 + level * 0.65 + frame.spec[j % 48] * 0.14);
      path(prism ? 3 : 128, p => {
        const q = p * tau, dx = r * Math.cos(q), dy = r * Math.sin(q) * (prism ? 1 : 0.42);
        return [x + dx * Math.cos(angle) - dy * Math.sin(angle), y + dy * Math.cos(angle) + dx * Math.sin(angle)];
      });
      line(grad, 1.65, 0.75 - d * 0.45);
    }
    glow(x, y, u * 0.32, u * 0.32, b, 0.3 + kick * 0.16);
  };
}

export const glowStyles = { Ribbon: ribbon, Pulse: pulse, Prism: spin(true), Orbit: spin(false) };
