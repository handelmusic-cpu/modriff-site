import { BANDS } from './analysis.js?v=913a268c';
import { color, mix } from './colour.js?v=5a426882';
import { mulberry32 } from './random.js?v=2ff7d3c5';

// What a screen did when nobody was using it. Both are worked out from the frame alone.
const white = [255, 255, 255], black = [0, 0, 0];

// Pipes grow through a box of cells. The whole run is planned once from its seed; a frame only
// decides how much of it has been laid.
const BOX = [13, 9, 9], RUNS = 6, LAID = 430;
const plans = new Map();
function plan(seed) {
  if (plans.has(seed)) return plans.get(seed);
  const random = mulberry32(seed), full = new Set(), at = c => c.join(), pick = n => Math.floor(random() * n);
  const free = c => c.every((v, i) => v >= 0 && v < BOX[i]) && !full.has(at(c));
  const heads = [], pieces = [];
  const begin = run => {
    for (let k = 0; k < 60; k++) {
      const cell = BOX.map(pick);
      if (!free(cell)) continue;
      full.add(at(cell));
      heads[run] = { cell, way: pick(6) };
      return;
    }
    heads[run] = null;
  };
  for (let run = 0; run < RUNS; run++) begin(run);
  for (let n = 0; n < LAID; n++) {
    const run = n % RUNS, head = heads[run];
    if (!head) continue;
    const next = way => head.cell.map((v, i) => i === way >> 1 ? v + (way & 1 ? 1 : -1) : v);
    let way = random() < 0.72 && free(next(head.way)) ? head.way : -1;
    for (let k = 0, first = pick(6); way < 0 && k < 6; k++) if (free(next((first + k) % 6))) way = (first + k) % 6;
    if (way < 0) { begin(run); continue; }
    const to = next(way);
    pieces.push({ from: head.cell, to, run, n, joint: way !== head.way });
    full.add(at(to));
    heads[run] = { cell: to, way };
  }
  if (plans.size > 6) plans.delete(plans.keys().next().value);
  plans.set(seed, pieces);
  return pieces;
}

const PACE = 26, REST = 70;
function pipes(ctx, frame, t, { w, h, side, ink }, { seed, chaos = 0 }) {
  // A few pipes are already up when a song starts, so its first frame isn't an empty room.
  const run = LAID * 0.12 + frame.drive * PACE, round = Math.floor(run / (LAID + REST)), laid = run - round * (LAID + REST);
  const turn = 0.5 * Math.sin(t * 0.09) + round * 1.1 + chaos * 0.5 * Math.sin(frame.drive), tip = 0.32 + 0.12 * Math.sin(t * 0.13);
  const [cy, sy, cx, sx] = [Math.cos(turn), Math.sin(turn), Math.cos(tip), Math.sin(tip)];
  const put = c => {
    const x = c[0] - (BOX[0] - 1) / 2, y = c[1] - (BOX[1] - 1) / 2, z = c[2] - (BOX[2] - 1) / 2;
    const X = x * cy + z * sy, Z = z * cy - x * sy, Y = y * cx - Z * sx, depth = Z * cx + y * sx + 17, k = 1.42 * side / depth;
    return { x: w / 2 + X * k, y: h / 2 + Y * k, depth, k };
  };
  // At the end the finished tangle dissolves before the next one starts.
  ctx.globalAlpha = Math.min(1, Math.max(0, (LAID + REST - laid) / REST * 1.6));
  // Flat ends: a round end's dark rim drew a ring across every straight pipe, cell by cell.
  ctx.lineCap = 'butt';
  const inksOf = [ink.a, ink.b, ink.c, mix(ink.a, white, 0.35), mix(ink.b, ink.c, 0.5), mix(ink.c, white, 0.3)];
  const shapes = [];
  for (const piece of plan(seed * 131 + round)) {
    const grown = Math.min(1, (laid - piece.n) / RUNS);
    if (grown <= 0) break;
    const a = put(piece.from), b = put(piece.from.map((v, i) => v + (piece.to[i] - v) * grown));
    shapes.push({ depth: (a.depth + b.depth) / 2, a, b, piece });
    if (laid - piece.n < RUNS * 2) shapes.push({ depth: b.depth - 0.1, a: b, piece, tip: true });
    if (piece.joint) shapes.push({ depth: a.depth - 0.25, a, piece });
  }
  shapes.sort((p, q) => q.depth - p.depth);
  for (const { depth, a, b, piece, tip: end } of shapes) {
    const pulse = frame.spec[Math.floor((piece.run + 0.5) / RUNS * BANDS * 0.8)];
    const fog = Math.min(1, Math.max(0, (depth - 10) / 16)), base = mix(mix(inksOf[piece.run], black, 0.12 * (1 - pulse)), ink.bg, fog * 0.75);
    const k = b ? (a.k + b.k) / 2 : a.k, wide = k * (0.40 + 0.18 * pulse);
    if (!b) {
      const r = wide * (end ? 0.5 : 0.72), ball = ctx.createRadialGradient(a.x - r * 0.35, a.y - r * 0.4, 0, a.x, a.y, r);
      ball.addColorStop(0, color(mix(base, white, 0.75)));
      ball.addColorStop(0.35, color(base));
      ball.addColorStop(1, color(mix(base, black, 0.65)));
      ctx.fillStyle = ball;
      ctx.beginPath();
      ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    // Four strokes, each narrower and lighter and moved towards the lamp, read as a round pipe.
    const long = Math.hypot(b.x - a.x, b.y - a.y) || 1, ex = (b.x - a.x) / long * 0.6, ey = (b.y - a.y) / long * 0.6;
    for (const [part, dark, light, lift] of [[1, 0.62, 0, 0], [0.76, 0.25, 0, 0.06], [0.48, 0, 0.12, 0.13], [0.14, 0, 0.7, 0.2]]) {
      ctx.strokeStyle = color(mix(mix(base, black, dark), white, light));
      ctx.lineWidth = wide * part;
      ctx.beginPath();
      ctx.moveTo(a.x - ex - wide * lift * 0.7, a.y - ey - wide * lift);
      ctx.lineTo(b.x + ex - wide * lift * 0.7, b.y + ey - wide * lift);
      ctx.stroke();
    }
  }
}

// Corners bounce off the edges of the screen and drag their figure behind them. A bounce is a
// triangle wave, so any earlier position is known without having played up to it.
const bounce = v => { const u = ((v % 2) + 2) % 2; return u < 1 ? u : 2 - u; };
function driftLines(ctx, frame, t, { w, h, side, ink }, { seed, chaos = 0 }) {
  const { table, index } = frame, trail = 26, random = mulberry32(seed);
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round';
  for (let figure = 0; figure < 3; figure++) {
    const corners = Array.from({ length: 4 }, () => [random() * 2, random() * 2, 0.10 + 0.13 * random(), 0.10 + 0.13 * random()]);
    const tint = [ink.a, ink.b, ink.c][figure], other = [ink.b, ink.c, ink.a][figure];
    for (let k = trail - 1; k >= 0; k--) {
      const i = Math.max(0, index - Math.round(k * table.fps * 0.055)), run = i / table.fps * 0.75 + table.drive[i] * 0.9;
      const swell = [table.bass, table.mids, table.highs][figure][i], fade = (1 - k / trail) ** 1.5;
      const points = corners.map(([x, y, vx, vy], n) => [
        w * (0.02 + 0.96 * bounce(x + run * vx)) + side * chaos * 0.10 * table.hit[i] * Math.sin(n * 9 + i),
        h * (0.02 + 0.96 * bounce(y + run * vy)) + side * chaos * 0.10 * table.hit[i] * Math.cos(n * 7 + i)
      ]);
      ctx.beginPath();
      points.forEach(([x, y], n) => {
        const [nx, ny] = points[(n + 1) % 4], [px, py] = points[(n + 3) % 4];
        if (!n) ctx.moveTo((px + x) / 2, (py + y) / 2);
        ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
      });
      ctx.closePath();
      ctx.strokeStyle = color(mix(tint, other, k / trail), fade * (0.55 + 0.45 * swell));
      ctx.lineWidth = side * (0.0024 + 0.0055 * swell * (k ? 0.5 : 1.3));
      ctx.stroke();
    }
  }
}

export const saverStyles = { Pipes: pipes, 'Drift Lines': driftLines };
