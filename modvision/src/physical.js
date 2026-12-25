import { BANDS, WAVE } from './analysis.js?v=913a268c';
import { color, mix } from './colour.js?v=5a426882';
import { mulberry32 } from './random.js?v=2ff7d3c5';

// Styles that show sound the way it shows up in the world: meters, cones, water, strings,
// plates, scopes and lasers. Each reads only the table, looking back where it needs history,
// so a seek lands on exactly the picture playback would have reached.
const white = [255, 255, 255], black = [0, 0, 0];
const circle = Math.PI * 2;

// Hits in the last `span` frames, newest last.
function recent(table, index, span) {
  const { hits } = table;
  let lo = 0, hi = hits.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (hits[mid] <= index) lo = mid + 1; else hi = mid;
  }
  const out = [];
  for (let i = lo - 1; i >= 0 && hits[i] > index - span; i--) out.unshift(hits[i]);
  return out;
}

function screw(ctx, x, y, r, ink) {
  ctx.fillStyle = color(mix(ink.bg, white, 0.32));
  ctx.beginPath(); ctx.arc(x, y, r, 0, circle); ctx.fill();
  ctx.strokeStyle = color(mix(ink.bg, black, 0.4));
  ctx.lineWidth = r * 0.35;
  ctx.beginPath(); ctx.moveTo(x - r * 0.6, y - r * 0.2); ctx.lineTo(x + r * 0.6, y + r * 0.2); ctx.stroke();
}

// ---- VU meters ---------------------------------------------------------------------------
const scale = [[-20, 0], [-10, 0.24], [-7, 0.34], [-5, 0.43], [-3, 0.53], [-2, 0.59], [-1, 0.65], [0, 0.72], [1, 0.79], [2, 0.87], [3, 1]];
function vuPosition(db) {
  if (db <= scale[0][0]) return Math.max(-0.04, (db + 30) / 10 * 0.0 - 0.04 * (scale[0][0] - db) / 10);
  for (let i = 1; i < scale.length; i++) {
    const [d1, u1] = scale[i], [d0, u0] = scale[i - 1];
    if (db <= d1) return u0 + (u1 - u0) * (db - d0) / (d1 - d0);
  }
  return Math.min(1.07, 1 + (db - 3) * 0.04);
}
// A real VU needle is a damped spring that takes 300 ms to rise and overshoots a little.
// Running that spring over the last second and a half gives the same needle on any seek.
function needle(table, column, index) {
  const { fps } = table, start = Math.max(0, index - Math.round(fps * 1.5)), steps = 4, dt = 1 / fps / steps;
  // Levels arrive measured against the song's own loud parts (0.85 there), so loud
  // passages push into the red and quieter ones fall back down the scale.
  const target = i => vuPosition(20 * Math.log10(column[i] + 1e-6) + 6);
  const omega = circle * 2.6, zeta = 0.72;
  let pos = target(start), vel = 0;
  for (let i = start + 1; i <= index; i++) {
    const goal = target(i);
    for (let s = 0; s < steps; s++) {
      vel += (omega * omega * (goal - pos) - 2 * zeta * omega * vel) * dt;
      pos += vel * dt;
    }
  }
  return pos;
}
function meterFace(ctx, x, y, fw, fh, u, lamp, label, ink) {
  const face = mix(mix(white, ink.a, 0.28), [255, 238, 200], 0.4);
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color(mix(ink.bg, white, 0.05));
  ctx.fillRect(-fw * 0.56, -fh * 0.58, fw * 1.12, fh * 1.16);
  const glow = ctx.createRadialGradient(0, fh * 0.1, fh * 0.1, 0, fh * 0.1, fw * 0.7);
  glow.addColorStop(0, color(face));
  glow.addColorStop(1, color(mix(face, [120, 90, 40], 0.35)));
  ctx.fillStyle = glow;
  ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
  const px = 0, py = fh * 0.62, R = fh * 0.84, spread = 0.8;
  const angle = v => -Math.PI / 2 - spread + v * spread * 2;
  ctx.strokeStyle = color([40, 30, 20]);
  ctx.lineWidth = fh * 0.012;
  ctx.beginPath(); ctx.arc(px, py, R * 0.86, angle(0), angle(0.72)); ctx.stroke();
  ctx.strokeStyle = color(ink.c);
  ctx.lineWidth = fh * 0.045;
  ctx.beginPath(); ctx.arc(px, py, R * 0.875, angle(0.72), angle(1)); ctx.stroke();
  ctx.fillStyle = color([40, 30, 20]);
  ctx.font = `600 ${fh * 0.075}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  for (const [db, v] of scale) {
    const a = angle(v), long = [-20, -10, -5, 0, 3].includes(db);
    ctx.strokeStyle = color(db > 0 ? ink.c : [40, 30, 20]);
    ctx.lineWidth = fh * 0.012;
    ctx.beginPath();
    ctx.moveTo(px + Math.cos(a) * R * 0.86, py + Math.sin(a) * R * 0.86);
    ctx.lineTo(px + Math.cos(a) * R * (long ? 0.95 : 0.92), py + Math.sin(a) * R * (long ? 0.95 : 0.92));
    ctx.stroke();
    if (long || db === -7 || db === -3) {
      ctx.fillStyle = color(db > 0 ? ink.c : [40, 30, 20]);
      ctx.fillText((db > 0 ? '+' : '') + db, px + Math.cos(a) * R * 1.03, py + Math.sin(a) * R * 1.03);
    }
  }
  ctx.fillStyle = color([40, 30, 20]);
  ctx.font = `700 ${fh * 0.12}px system-ui, sans-serif`;
  ctx.fillText('VU', 0, fh * 0.12);
  ctx.font = `500 ${fh * 0.07}px system-ui, sans-serif`;
  ctx.fillText(label, 0, fh * 0.27);
  ctx.fillStyle = color(lamp ? ink.c : mix(ink.c, black, 0.6));
  ctx.beginPath(); ctx.arc(fw * 0.4, -fh * 0.34, fh * 0.04, 0, circle); ctx.fill();
  const a = angle(Math.max(-0.05, Math.min(1.08, u)));
  ctx.strokeStyle = color([25, 20, 16]);
  ctx.lineWidth = fh * 0.014;
  ctx.beginPath();
  ctx.moveTo(px + Math.cos(a) * R * 0.2, py + Math.sin(a) * R * 0.2);
  ctx.lineTo(px + Math.cos(a) * R * 0.97, py + Math.sin(a) * R * 0.97);
  ctx.stroke();
  ctx.fillStyle = color(mix(ink.bg, black, 0.2));
  ctx.fillRect(-fw / 2, fh * 0.36, fw, fh * 0.14);
  // Glass: one soft reflection across the top of the window.
  const shine = ctx.createLinearGradient(0, -fh / 2, 0, 0);
  shine.addColorStop(0, 'rgba(255,255,255,0.22)');
  shine.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = shine;
  ctx.fillRect(-fw / 2, -fh / 2, fw, fh / 2);
  ctx.strokeStyle = color(mix(ink.bg, white, 0.2));
  ctx.lineWidth = fh * 0.02;
  ctx.strokeRect(-fw / 2, -fh / 2, fw, fh);
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) screw(ctx, sx * fw * 0.53, sy * fh * 0.55, fh * 0.025, ink);
  ctx.restore();
}
function vuMeters(ctx, frame, t, { w, h, ink, tall }) {
  const { table, index } = frame;
  const fw = tall ? Math.min(w * 0.78, h * 0.36 * 1.5) : Math.min(w * 0.4, h * 0.6 * 1.5), fh = fw / 1.5;
  const spots = tall ? [[w / 2, h * 0.3], [w / 2, h * 0.3 + fh * 1.3]] : [[w / 2 - fw * 0.6, h * 0.45], [w / 2 + fw * 0.6, h * 0.45]];
  [[table.left, 'LEFT'], [table.right, 'RIGHT']].forEach(([column, label], i) => {
    let lamp = false;
    for (let k = 0; k < table.fps * 0.25 && k <= index; k++) if (table.peak[index - k] > 0.89) lamp = true;
    meterFace(ctx, spots[i][0], spots[i][1], fw, fh, needle(table, column, index), lamp, label, ink);
  });
}

// ---- Sand on a speaker cone --------------------------------------------------------------
function speaker(ctx, frame, t, { w, h, side, ink }, { seed }) {
  const { table, index } = frame, { fps } = table, R = side * 0.4;
  ctx.translate(w / 2, h / 2);
  ctx.fillStyle = color(mix(ink.bg, white, 0.05));
  ctx.fillRect(-R * 1.18, -R * 1.18, R * 2.36, R * 2.36);
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) screw(ctx, sx * R * 1.05, sy * R * 1.05, R * 0.035, ink);
  const surround = ctx.createRadialGradient(0, 0, R * 0.9, 0, 0, R * 1.06);
  surround.addColorStop(0, color(mix(ink.bg, white, 0.06)));
  surround.addColorStop(0.5, color(mix(ink.bg, white, 0.18)));
  surround.addColorStop(1, color(mix(ink.bg, black, 0.3)));
  ctx.fillStyle = surround;
  ctx.beginPath(); ctx.arc(0, 0, R * 1.06, 0, circle); ctx.fill();
  // The kick pushes the cone out: the light on it slides towards the middle.
  const push = Math.min(1, frame.hit * 0.8 + frame.bass ** 3 * 0.4);
  const cone = ctx.createRadialGradient(-R * 0.15 * (1 - push), -R * 0.2 * (1 - push), R * 0.05, 0, 0, R * 0.92);
  cone.addColorStop(0, color(mix(ink.bg, white, 0.22 + 0.12 * push)));
  cone.addColorStop(1, color(mix(ink.bg, white, 0.04)));
  ctx.fillStyle = cone;
  ctx.beginPath(); ctx.arc(0, 0, R * 0.92, 0, circle); ctx.fill();
  ctx.strokeStyle = color(mix(ink.bg, black, 0.25), 0.6);
  ctx.lineWidth = R * 0.006;
  for (let k = 1; k <= 6; k++) { ctx.beginPath(); ctx.arc(0, 0, R * (0.3 + k * 0.1), 0, circle); ctx.stroke(); }
  const cap = ctx.createRadialGradient(-R * 0.05, -R * 0.06, 0, 0, 0, R * 0.24);
  cap.addColorStop(0, color(mix(ink.bg, white, 0.35 + 0.2 * push)));
  cap.addColorStop(1, color(mix(ink.bg, white, 0.08)));
  ctx.fillStyle = cap;
  ctx.beginPath(); ctx.arc(0, 0, R * 0.24, 0, circle); ctx.fill();

  // Each kick throws every grain up; it flies on a parabola and lands. Grains near the middle
  // move most, as a cone's centre does. The tallest of the overlapping throws wins.
  const kicks = recent(table, index, Math.round(fps * 0.9)).map(k => [k, table.hit[k]]);
  const random = mulberry32(seed * 17 + 5), grains = 760, g = 7;
  const shadows = new Path2D(), sand = [new Path2D(), new Path2D()];
  const jitter = frame.highs * 0.004 * R;
  for (let i = 0; i < grains; i++) {
    const r0 = R * (0.27 + 0.62 * Math.sqrt(random())), a0 = random() * circle, pick = random(), lift = 0.6 + 0.8 * random();
    const a = a0 + 0.03 * Math.sin(t * 0.13 + pick * 9);
    let height = 0;
    for (const [k, strength] of kicks) {
      const dt = (index - k) / fps, v = strength * lift * (1.25 - r0 / R);
      height = Math.max(height, v * dt - 0.5 * g * dt * dt);
    }
    const x = Math.cos(a) * r0, y = Math.sin(a) * r0, size = R * 0.008 * (1 + height * 2.2);
    shadows.moveTo(x + size, y);
    shadows.arc(x, y, size * 0.9, 0, circle);
    const up = height * R * 0.6;
    const gx = x + Math.cos(a) * up * 0.25 + jitter * Math.sin(i * 7.1 + t * 40), gy = y - up;
    sand[pick < 0.7 ? 0 : 1].moveTo(gx + size, gy);
    sand[pick < 0.7 ? 0 : 1].arc(gx, gy, size, 0, circle);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fill(shadows);
  ctx.fillStyle = color(mix(ink.a, white, 0.55));
  ctx.fill(sand[0]);
  ctx.fillStyle = color(mix(ink.a, [120, 90, 50], 0.3));
  ctx.fill(sand[1]);
}

// ---- Water in a dish ---------------------------------------------------------------------
function water(ctx, frame, t, { w, h, side, ink }, { seed }) {
  const { table, index } = frame, { fps } = table, R = side * 0.44;
  ctx.translate(w / 2, h / 2);
  const pool = ctx.createRadialGradient(-R * 0.2, -R * 0.25, R * 0.1, 0, 0, R);
  pool.addColorStop(0, color(mix(ink.bg, ink.b, 0.32)));
  pool.addColorStop(1, color(mix(ink.bg, ink.b, 0.1)));
  ctx.fillStyle = pool;
  ctx.beginPath(); ctx.arc(0, 0, R, 0, circle); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, R, 0, circle); ctx.clip();
  // Standing waves from the low end: the rings a speaker under a bowl of water makes.
  const stand = frame.bass ** 2 * 0.5;
  if (stand > 0.01) {
    ctx.lineWidth = R * 0.012;
    for (let k = 1; k <= 10; k++) {
      ctx.strokeStyle = color(mix(ink.b, white, 0.4), stand * Math.abs(Math.sin(t * 9 + k * 1.7)) * 0.6);
      ctx.beginPath(); ctx.arc(0, 0, R * k / 10.5, 0, circle); ctx.stroke();
    }
  }
  // Each hit is a drop. Its rings spread at a steady speed and fade, and bounce once off the rim.
  const speed = R * 0.42;
  for (const k of recent(table, index, Math.round(fps * 4))) {
    const r = mulberry32(seed * 131 + k * 7), x = (r() - 0.5) * R * 1.1, y = (r() - 0.5) * R * 1.1;
    const dt = (index - k) / fps, strength = table.hit[k] * Math.exp(-dt * 0.8);
    for (let ring = 0; ring < 4; ring++) {
      const radius = speed * dt - ring * R * 0.045;
      if (radius <= 0) continue;
      const alpha = strength * (1 - ring * 0.22) * Math.min(1, R * 0.3 / radius + 0.2);
      ctx.lineWidth = R * (0.014 - ring * 0.002);
      ctx.strokeStyle = color(mix(ink.b, white, 0.55), alpha * 0.75);
      ctx.beginPath(); ctx.arc(x, y, radius, 0, circle); ctx.stroke();
      ctx.strokeStyle = color(black, alpha * 0.35);
      ctx.beginPath(); ctx.arc(x, y, radius + R * 0.018, 0, circle); ctx.stroke();
    }
    if (dt < 0.25) {
      ctx.fillStyle = color(white, (0.25 - dt) * 3 * table.hit[k]);
      ctx.beginPath(); ctx.arc(x, y, R * 0.02, 0, circle); ctx.fill();
    }
  }
  const shine = ctx.createRadialGradient(-R * 0.35, -R * 0.4, 0, -R * 0.35, -R * 0.4, R * 0.5);
  shine.addColorStop(0, color(white, 0.12 + 0.08 * frame.highs));
  shine.addColorStop(1, color(white, 0));
  ctx.fillStyle = shine;
  ctx.fillRect(-R, -R, R * 2, R * 2);
  ctx.restore();
  ctx.lineWidth = R * 0.06;
  ctx.strokeStyle = color(mix(ink.bg, white, 0.2));
  ctx.beginPath(); ctx.arc(0, 0, R * 1.03, 0, circle); ctx.stroke();
  ctx.lineWidth = R * 0.012;
  ctx.strokeStyle = color(mix(ink.bg, white, 0.4));
  ctx.beginPath(); ctx.arc(0, 0, R * 1.06, 0, circle); ctx.stroke();
}

// ---- Vibrating strings -------------------------------------------------------------------
function strings(ctx, frame, t, { w, h, ink, tall }) {
  const count = 6, across = tall ? h : w, span = tall ? w : h;
  if (tall) { ctx.translate(w, 0); ctx.rotate(Math.PI / 2); }
  const left = across * 0.08, right = across * 0.92, gap = span * 0.11, top = span / 2 - gap * (count - 1) / 2;
  ctx.fillStyle = color(mix(ink.bg, ink.c, 0.12));
  ctx.fillRect(left, top - gap * 0.8, right - left, gap * (count + 0.6));
  ctx.fillStyle = color(mix(ink.bg, white, 0.12));
  ctx.fillRect(across * 0.58, top - gap * 0.7, across * 0.07, gap * (count + 0.4));
  ctx.fillStyle = color(mix(ink.bg, white, 0.5));
  ctx.fillRect(left - across * 0.008, top - gap * 0.9, across * 0.012, gap * (count + 0.8));
  ctx.fillRect(right - across * 0.004, top - gap * 0.9, across * 0.012, gap * (count + 0.8));
  ctx.globalCompositeOperation = 'lighter';
  for (let s = 0; s < count; s++) {
    // Thick strings answer the low bands, thin ones the high bands.
    const from = Math.floor((count - 1 - s) * BANDS / count), to = from + BANDS / count;
    let level = 0;
    for (let b = from; b < to; b++) level = Math.max(level, frame.spec[b]);
    const lift = Math.max(0, Math.min(1, (level - 0.25) / 0.5)), amp = gap * 0.5 * lift ** 1.5 * (1 + frame.hit * 0.3), y0 = top + s * gap, thick = span * (0.006 - s * 0.0007);
    const hue = mix(mix(ink.a, white, 0.35), ink.b, s / (count - 1));
    // A camera sees a fast string as a blurred lens of positions, so draw several at once.
    for (let p = 0; p < 6; p++) {
      const phase = Math.cos(t * (60 + s * 17) + p * Math.PI / 5);
      ctx.strokeStyle = color(hue, p ? 0.16 : 0.85);
      ctx.lineWidth = p ? thick * 0.8 : thick;
      ctx.beginPath();
      for (let i = 0; i <= 60; i++) {
        const u = i / 60, x = left + (right - left) * u;
        const y = y0 + amp * phase * Math.sin(Math.PI * u) + amp * 0.3 * frame.highs * Math.sin(2 * Math.PI * u) * Math.cos(t * 97 + p);
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = 'source-over';
}

// ---- Chladni plate -----------------------------------------------------------------------
const modes = [[1, 2], [1, 3], [2, 3], [1, 4], [2, 5], [3, 4], [1, 5], [3, 5], [2, 7], [4, 5], [3, 7], [5, 6], [4, 7], [5, 8]];
const chladniField = ([n, m], x, y) => Math.cos(n * Math.PI * x) * Math.cos(m * Math.PI * y) - Math.cos(m * Math.PI * x) * Math.cos(n * Math.PI * y);
const settled = new Map();
// Sand ends up where the plate doesn't move: the zero lines of the vibration pattern.
// Where each grain comes to rest is found once per pattern and kept.
function restingPlaces(mode, seed) {
  const key = mode + ':' + seed;
  if (settled.has(key)) return settled.get(key);
  const random = mulberry32(seed), count = 2600, out = new Float32Array(count * 2), m = modes[mode];
  for (let i = 0; i < count; i++) {
    let x = random() * 2 - 1, y = random() * 2 - 1;
    for (let k = 0; k < 14; k++) {
      const f = chladniField(m, x, y), e = 1e-3;
      const gx = (chladniField(m, x + e, y) - f) / e, gy = (chladniField(m, x, y + e) - f) / e, g2 = gx * gx + gy * gy + 1e-6;
      x = Math.max(-1, Math.min(1, x - f * gx / g2 * 0.8));
      y = Math.max(-1, Math.min(1, y - f * gy / g2 * 0.8));
    }
    out[i * 2] = x; out[i * 2 + 1] = y;
  }
  settled.set(key, out);
  return out;
}
// The pattern holds for three seconds at a time, set by how bright the sound was over that
// stretch, so the sand has time to gather before the plate changes note.
function chladniMode(table, i) {
  const block = Math.round(table.fps * 3), start = Math.floor(i / block) * block;
  let sum = 0, n = 0;
  for (let k = start; k < Math.min(table.count, start + block); k++) { sum += table.centroid[k] * (table.rms[k] + 0.01); n += table.rms[k] + 0.01; }
  return Math.min(modes.length - 1, Math.max(0, Math.floor((sum / n - 0.15) * modes.length * 2.2)));
}
function chladni(ctx, frame, t, { w, h, side, ink }, { seed }) {
  const { table, index } = frame, half = side * 0.42;
  ctx.translate(w / 2, h / 2);
  const plate = ctx.createLinearGradient(-half, -half, half, half);
  plate.addColorStop(0, color(mix(ink.bg, white, 0.2)));
  plate.addColorStop(1, color(mix(ink.bg, white, 0.07)));
  ctx.fillStyle = plate;
  ctx.fillRect(-half, -half, half * 2, half * 2);
  const mode = chladniMode(table, index), block = Math.round(table.fps * 3), start = Math.floor(index / block) * block;
  const previous = start ? chladniMode(table, start - 1) : mode, changed = previous !== mode;
  const since = changed ? index - start : table.fps * 9, before = changed ? previous : mode;
  const from = restingPlaces(before, seed), to = restingPlaces(mode, seed);
  const u = 1 - Math.exp(-since / table.fps * 2.6), shake = (1 - u) * 0.1 + frame.hit * 0.018;
  const random = mulberry32(seed + index * 7919), sand = new Path2D(), r = side * 0.0028;
  for (let i = 0; i < to.length / 2; i++) {
    const x = (from[i * 2] + (to[i * 2] - from[i * 2]) * u + (random() - 0.5) * shake) * half;
    const y = (from[i * 2 + 1] + (to[i * 2 + 1] - from[i * 2 + 1]) * u + (random() - 0.5) * shake) * half;
    sand.rect(x - r, y - r, r * 2, r * 2);
  }
  ctx.fillStyle = color(mix(ink.a, white, 0.6));
  ctx.fill(sand);
  ctx.fillStyle = color(mix(ink.bg, white, 0.4));
  ctx.beginPath(); ctx.arc(0, 0, side * 0.012, 0, circle); ctx.fill();
}

// ---- Spectrogram -------------------------------------------------------------------------
const strip = { canvas: null };
function spectrogram(ctx, frame, t, { w, h, ink }) {
  const { table, index } = frame, columns = Math.round(table.fps * 8);
  if (!strip.canvas) strip.canvas = new OffscreenCanvas(columns, BANDS);
  if (strip.canvas.width !== columns) strip.canvas.width = columns;
  const s = strip.canvas.getContext('2d'), image = s.createImageData(columns, BANDS);
  const stops = [ink.bg, mix(ink.bg, ink.b, 0.8), ink.a, mix(ink.a, white, 0.8)];
  const ramp = v => {
    const p = Math.max(0, Math.min(0.999, v)) * 3, i = Math.floor(p);
    return mix(stops[i], stops[i + 1], p - i);
  };
  for (let c = 0; c < columns; c++) {
    const row = index - columns + 1 + c;
    for (let b = 0; b < BANDS; b++) {
      const v = row >= 0 ? table.spectrum[row * BANDS + b] : 0, [r, g, bl] = ramp(v ** 1.6), p = ((BANDS - 1 - b) * columns + c) * 4;
      image.data[p] = r; image.data[p + 1] = g; image.data[p + 2] = bl; image.data[p + 3] = 255;
    }
  }
  s.putImageData(image, 0, 0);
  const x0 = w * 0.06, y0 = h * 0.1, width = w * 0.82, height = h * 0.66;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(strip.canvas, x0, y0, width, height);
  ctx.strokeStyle = color(mix(ink.bg, white, 0.25));
  ctx.lineWidth = h * 0.003;
  ctx.strokeRect(x0, y0, width, height);
  // The live spectrum stands at the right edge, like an analyser beside the waterfall.
  ctx.fillStyle = color(mix(ink.a, white, 0.3));
  const bar = height / BANDS;
  for (let b = 0; b < BANDS; b++) {
    const v = frame.spec[b];
    ctx.fillRect(x0 + width + w * 0.01, y0 + height - (b + 1) * bar, w * 0.07 * v, bar * 0.8);
  }
}

// ---- Oscilloscope XY ---------------------------------------------------------------------
function lissajous(ctx, frame, t, { w, h, side, ink }) {
  const { table, index } = frame, R = side * 0.4, lag = 9;
  ctx.translate(w / 2, h / 2);
  ctx.strokeStyle = color(mix(ink.bg, ink.b, 0.3));
  ctx.lineWidth = side * 0.0015;
  for (let k = -4; k <= 4; k++) {
    ctx.beginPath(); ctx.moveTo(k * R / 4, -R); ctx.lineTo(k * R / 4, R); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-R, k * R / 4); ctx.lineTo(R, k * R / 4); ctx.stroke();
  }
  // The trace against itself a moment later: the figure a scope draws in XY mode.
  // Phosphor keeps the last few frames glowing a while.
  ctx.globalCompositeOperation = 'lighter';
  for (let back = 3; back >= 0; back--) {
    const row = index - back;
    if (row < 0) continue;
    const wave = table.wave.subarray(row * WAVE, (row + 1) * WAVE);
    let peak = 0.05;
    for (const v of wave) peak = Math.max(peak, Math.abs(v));
    const gain = R * 0.95 / Math.max(peak, 0.25);
    for (const [width, alpha] of [[side * 0.012, 0.12], [side * 0.003, 0.9]]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color(mix(ink.b, white, back ? 0 : 0.35), alpha * (1 - back * 0.28));
      ctx.beginPath();
      for (let n = 0; n + lag < WAVE; n++) {
        const x = wave[n] * gain, y = -wave[n + lag] * gain;
        if (n) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = 'source-over';
}

// ---- Laser show --------------------------------------------------------------------------
function laser(ctx, frame, t, { w, h, side, ink }, { seed }) {
  const fog = ctx.createLinearGradient(0, h, 0, 0);
  fog.addColorStop(0, color(mix(ink.bg, ink.b, 0.12 + 0.1 * frame.rms)));
  fog.addColorStop(1, color(ink.bg));
  ctx.fillStyle = fog;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  const random = mulberry32(seed), beams = 18, ox = w / 2, oy = h * 0.96, reach = Math.hypot(w, h);
  const hues = [ink.a, ink.b, ink.c];
  for (let i = 0; i < beams; i++) {
    const band = frame.spec[Math.floor(i * BANDS / beams)], wobble = random() * 9;
    if (band < 0.3) continue;
    const a = -Math.PI / 2 + (i - (beams - 1) / 2) * 0.09 * (1 + 0.6 * Math.sin(t * 0.7 + wobble)) + 0.2 * Math.sin(t * 0.5);
    const x = ox + Math.cos(a) * reach, y = oy + Math.sin(a) * reach, hue = hues[i % 3];
    const power = Math.min(1, (band - 0.3) / 0.45) * (0.75 + frame.hit * 0.9);
    for (const [width, alpha] of [[side * 0.03, 0.07], [side * 0.009, 0.25], [side * 0.0025, 1]]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color(mix(hue, white, 0.2), alpha * power);
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(x, y); ctx.stroke();
    }
  }
  // A drawn figure on the far wall, traced by the same scanner from the waveform.
  const R = side * 0.2, cx = w / 2, cy = h * 0.32;
  ctx.lineWidth = side * 0.003;
  ctx.strokeStyle = color(mix(ink.c, white, 0.3), 0.5 + 0.5 * frame.rms);
  ctx.beginPath();
  for (let n = 0; n < WAVE; n++) {
    const u = n / WAVE * circle, r = R * (0.7 + 0.5 * frame.wave[n]);
    const x = cx + Math.cos(u * 2 + t * 0.6) * r, y = cy + Math.sin(u * 3) * r * 0.6;
    if (n) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = color(white, 0.8);
  ctx.beginPath(); ctx.arc(ox, oy, side * 0.008 * (1 + frame.hit), 0, circle); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
}


// ---- Pendulums -----------------------------------------------------------------------------
// Chains of three rods, each hung from a rail that the music shakes. Joined pendulums are
// chaotic: a small push sends the end of the chain somewhere new, so the same song gives
// wild, never-repeating figures. Chaos also means the motion can't be worked out at an
// arbitrary frame, so each song is simulated once from the start, frame by frame, and
// every frame's joints are kept; playback, seeking and export all read the same record.
const CHAINS = 4, LINKS = 3, JOINTS = CHAINS * (LINKS + 1);
const rods = [[0.2, 0.15, 0.12], [0.16, 0.16, 0.12], [0.21, 0.12, 0.14], [0.15, 0.15, 0.15]];
const swings = new WeakMap();

function pendulumRecord(table, upTo) {
  let rec = swings.get(table);
  if (!rec) {
    const random = mulberry32(911), p = new Float64Array(JOINTS * 2), q = new Float64Array(JOINTS * 2);
    for (let c = 0; c < CHAINS; c++) {
      let x = (c - (CHAINS - 1) / 2) * 0.28, y = -0.3, angle = 0.6 + random() * 1.6;
      for (let k = 0; k <= LINKS; k++) {
        const j = (c * (LINKS + 1) + k) * 2;
        if (k) { x += Math.sin(angle) * rods[c][k - 1]; y += Math.cos(angle) * rods[c][k - 1]; angle += (random() - 0.5) * 2; }
        p[j] = q[j] = x; p[j + 1] = q[j + 1] = y;
      }
    }
    rec = { done: 0, p, q, frames: new Float32Array(table.count * JOINTS * 2), random };
    rec.frames.set(Float32Array.from(p), 0);
    swings.set(table, rec);
  }
  const { fps } = table, steps = 8, dt = 1 / fps / steps, gravity = 5;
  for (let i = rec.done + 1; i <= upTo; i++) {
    const bass = table.bass[i], hit = table.hit[i], drive = table.drive[i];
    for (let s = 0; s < steps; s++) {
      const time = (i + s / steps) / fps;
      for (let c = 0; c < CHAINS; c++) {
        // The rail sways with the bass and jolts upward on each hit.
        const base = (c * (LINKS + 1)) * 2;
        rec.p[base] = (c - (CHAINS - 1) / 2) * 0.28 + 0.06 * bass * Math.sin(drive * 2.1 + c * 1.7 + time * 0.8);
        rec.p[base + 1] = -0.3 - 0.035 * hit * Math.abs(Math.sin(c * 2.3 + i));
        for (let k = 1; k <= LINKS; k++) {
          const j = base + k * 2;
          let vx = (rec.p[j] - rec.q[j]) * 0.99985, vy = (rec.p[j + 1] - rec.q[j + 1]) * 0.99985;
          // Each hit flicks the ends of the chains, the last rod hardest.
          if (s === 0 && hit > 0.6 && k === LINKS) {
            const a = rec.random() * circle;
            vx += Math.cos(a) * hit * 0.006; vy += Math.sin(a) * hit * 0.006;
          }
          const speed = Math.hypot(vx, vy), cap = 0.02;
          if (speed > cap) { vx *= cap / speed; vy *= cap / speed; }
          rec.q[j] = rec.p[j]; rec.q[j + 1] = rec.p[j + 1];
          rec.p[j] += vx; rec.p[j + 1] += vy + gravity * dt * dt;
        }
        // Keep every rod its own length; the rail end is fixed, so pull only the lower joint
        // for the first rod and share the correction further down.
        for (let pass = 0; pass < 6; pass++) {
          for (let k = 1; k <= LINKS; k++) {
            const a = base + (k - 1) * 2, b = base + k * 2;
            const dx = rec.p[b] - rec.p[a], dy = rec.p[b + 1] - rec.p[a + 1];
            const length = Math.hypot(dx, dy) || 1e-9, error = (length - rods[c][k - 1]) / length;
            if (k === 1) { rec.p[b] -= dx * error; rec.p[b + 1] -= dy * error; }
            else {
              rec.p[a] += dx * error * 0.5; rec.p[a + 1] += dy * error * 0.5;
              rec.p[b] -= dx * error * 0.5; rec.p[b + 1] -= dy * error * 0.5;
            }
          }
        }
      }
    }
    for (let j = 0; j < JOINTS * 2; j++) rec.frames[i * JOINTS * 2 + j] = rec.p[j];
    rec.done = i;
  }
  return rec.frames;
}

function pendulums(ctx, frame, t, { w, h, side, ink }) {
  const { table, index } = frame, frames = pendulumRecord(table, index);
  const at = (i, c, k) => {
    const j = (Math.max(0, i) * JOINTS + c * (LINKS + 1) + k) * 2;
    return [w / 2 + frames[j] * side, h / 2 + (frames[j + 1] - 0.05) * side];
  };
  const inks = [ink.a, ink.b, ink.c, mix(ink.a, ink.b, 0.5)];
  ctx.fillStyle = color(mix(ink.bg, white, 0.03));
  ctx.fillRect(0, 0, w, h);
  // Trails: where the chain ends have been over the last few seconds, newest brightest.
  const span = Math.round(table.fps * 3.5);
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = ctx.lineJoin = 'round';
  for (let c = 0; c < CHAINS; c++) {
    for (let k = 2; k <= LINKS; k++) {
      const strength = k === LINKS ? 1 : 0.3;
      for (let n = 1; n <= span; n++) {
        const i = index - span + n;
        if (i < 1) continue;
        const [x0, y0] = at(i - 1, c, k), [x1, y1] = at(i, c, k), fade = n / span;
        ctx.strokeStyle = color(mix(inks[c], white, 0.15 * fade), fade * fade * 0.9 * strength);
        ctx.lineWidth = side * (0.0015 + 0.004 * fade * strength) * (1 + frame.rms * 0.6);
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  // The rail, then the rods and brass joints.
  const rail = h / 2 + (-0.3 - 0.05) * side;
  ctx.fillStyle = color(mix(ink.bg, white, 0.25));
  ctx.fillRect(w / 2 - side * 0.56, rail - side * 0.006, side * 1.12, side * 0.012);
  for (let c = 0; c < CHAINS; c++) {
    ctx.strokeStyle = color(mix(ink.bg, white, 0.55));
    ctx.lineWidth = side * 0.004;
    ctx.beginPath();
    for (let k = 0; k <= LINKS; k++) { const [x, y] = at(index, c, k); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.stroke();
    for (let k = 0; k <= LINKS; k++) {
      const [x, y] = at(index, c, k), r = side * (k === LINKS ? 0.014 + 0.008 * frame.hit : 0.008);
      ctx.fillStyle = color(k === LINKS ? mix(inks[c], white, 0.3) : mix(ink.a, white, 0.2));
      ctx.beginPath(); ctx.arc(x, y, r, 0, circle); ctx.fill();
    }
  }
}

export const physicalStyles = {
  'VU meters': vuMeters, Speaker: speaker, Water: water, Strings: strings, Chladni: chladni,
  Spectrogram: spectrogram, Lissajous: lissajous, Laser: laser, Pendulums: pendulums
};
