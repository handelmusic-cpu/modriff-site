import { BANDS, WAVE } from './analysis.js?v=913a268c';
import { color, mix } from './colour.js?v=5a426882';
import { BIRDS, flockAt } from './flock.js?v=befda665';
import { mulberry32 } from './random.js?v=2ff7d3c5';
import { deepStyles } from './deep.js?v=d6ddf28f';
import { glowStyles } from './glow.js?v=41c35fbf';
import { julia } from './julia.js?v=ef8cb815';
import { physicalStyles } from './physical.js?v=a40b7d67';
import { saverStyles } from './savers.js?v=aa5cb21d';

const white = [255, 255, 255];
const circle = Math.PI * 2;

function bloom(ctx, frame, t, { w, h, side, ink }) {
  const radius = side * 0.46, count = 420, goldenAngle = Math.PI * (3 - Math.sqrt(5));
  ctx.translate(w / 2, h / 2);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 1.35);
  light.addColorStop(0, color(mix(ink.c, ink.a, 0.2), 0.22));
  light.addColorStop(0.62, color(mix(ink.c, ink.a, 0.2), 0.055));
  light.addColorStop(1, color(ink.c, 0));
  ctx.fillStyle = light;
  ctx.fillRect(-radius * 1.35, -radius * 1.35, radius * 2.7, radius * 2.7);

  const open = 0.76 + 0.12 * Math.sqrt(frame.rms) + 0.07 * frame.hit;
  for (let i = count; i > 0; i--) {
    const u = i / count, angle = i * goldenAngle + t * 0.05;
    const band = frame.spec[Math.floor(u * (BANDS - 1))];
    const length = radius * (0.049 + band * 0.16 * (0.7 + frame.hit * 0.6));
    const width = radius * (0.013 + 0.013 * band);
    const r = Math.sqrt(u) * radius * open;
    ctx.save();
    ctx.rotate(angle);
    ctx.translate(r, 0);
    const petal = mix(ink.c, ink.a, u);
    ctx.fillStyle = color(petal, 0.54 + band * 0.46);
    ctx.beginPath();
    ctx.ellipse(length / 2, 0, length / 2, width * 0.5, 0, 0, circle);
    ctx.fill();
    ctx.fillStyle = color(mix(petal, mix(ink.a, white, 0.4), 0.55), 0.35 + band * 0.45);
    ctx.beginPath();
    ctx.ellipse(length * 0.65, -width * 0.12, length * 0.32, width * 0.16, 0, 0, circle);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = color(ink.b, 0.92);
  for (let i = 0; i < 90; i++) {
    const r = Math.sqrt(i / 90) * radius * 0.12, a = i * goldenAngle + t * 0.05;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r, Math.sin(a) * r, side * 0.0027, 0, circle);
    ctx.fill();
  }
}

function tide(ctx, frame, t, { w, h, ink }) {
  const { table, index } = frame;
  const layers = 46;
  for (let k = 0; k < layers; k++) {
    const row = Math.max(0, index - Math.round(k * table.fps * 0.08));
    const depth = k / (layers - 1);
    const y0 = h * (0.15 + depth * 0.76);
    const amplitude = h * (0.1 + depth * 0.27) * Math.sqrt(table.rms[row]);
    const ridge = new Path2D();
    for (let i = 0; i <= BANDS * 2; i++) {
      const u = i / (BANDS * 2);
      const band = Math.min(BANDS - 1, Math.abs(i - BANDS));
      const wave = Math.sin(u * 13 + k * 0.5 + t) * h * 0.009 * depth;
      const y = y0 - table.spectrum[row * BANDS + band] * amplitude - wave;
      if (i === 0) ridge.moveTo(0, y);
      else ridge.lineTo(u * w, y);
    }
    const sea = new Path2D(ridge);
    sea.lineTo(w, h);
    sea.lineTo(0, h);
    sea.closePath();
    ctx.fillStyle = color(mix(ink.bg, ink.b, depth * 0.07));
    ctx.fill(sea);
    ctx.strokeStyle = color(mix(ink.b, white, table.highs[row] * 0.8), 0.28 + depth * 0.63);
    ctx.lineWidth = h * (0.0011 + depth * 0.0016);
    ctx.stroke(ridge);
  }
}

function canopy(ctx, frame, t, { w, h, camera, ink }, { seed }) {
  const angle = 0.31 + frame.centroid * 0.37;
  const growth = 7.5 + 4 * t / frame.table.duration + Math.log2(Math.max(1, camera.z)) * 0.6;
  const depth = Math.floor(growth);
  const branches = [], leaves = [];
  for (let d = 0; d <= depth; d++) {
    branches.push(new Path2D());
    leaves.push(new Path2D());
  }
  const phase = mulberry32(seed)() * circle;
  function branch(x, y, length, a, d) {
    const sway = Math.sin(t * 1.3 + d + phase) * 0.022 * frame.mids * d;
    const size = length * Math.min(1, growth - d);
    const tx = x + Math.cos(a + sway) * size, ty = y + Math.sin(a + sway) * size;
    branches[d].moveTo(x, y);
    branches[d].lineTo(tx, ty);
    if (d >= depth - 2) {
      const s = frame.spec[(d * 7 + Math.abs(Math.floor(tx * 880 / h))) % BANDS];
      const r = h * (0.0017 + s * 0.0035) * Math.min(1, growth - d);
      leaves[d].moveTo(tx + r, ty);
      leaves[d].arc(tx, ty, r, 0, circle);
    }
    if (d === depth) return;
    const k = 0.72 + 0.04 * Math.sin(d * 2.3);
    branch(tx, ty, length * k, a - angle * (1 + 0.15 * Math.sin(d)), d + 1);
    branch(tx, ty, length * k * 0.96, a + angle * (1 + 0.12 * Math.cos(d * 1.7)), d + 1);
  }
  branch(w / 2, h * 0.97, h * 0.21, -Math.PI / 2, 0);
  ctx.lineCap = 'round';
  for (let d = 0; d <= depth; d++) {
    // Opaque, or every joint shows as a darker disc once zoomed in.
    ctx.strokeStyle = color(mix(mix(mix(ink.a, ink.c, 0.35), ink.bg, 0.45), ink.b, d / growth));
    ctx.lineWidth = Math.max(0.00072, (growth - d) * 0.00152) * h;
    ctx.stroke(branches[d]);
    ctx.fillStyle = color(mix(ink.a, ink.c, (depth - d) / 3), 0.38 + frame.highs * 0.62);
    ctx.fill(leaves[d]);
  }
}

function fern(ctx, frame, t, { w, h, side, camera, ink }, { seed }) {
  const rnd = mulberry32(seed), curl = 0.04 + frame.mids * 0.03;
  const root = mix(ink.b, ink.bg, 0.5), tip = mix(ink.b, ink.a, frame.highs);
  // Project each point directly: putImageData ignores the canvas transform.
  const image = ctx.createImageData(w, h), data = image.data;
  const [red, green, blue] = ink.bg;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = red; data[i + 1] = green; data[i + 2] = blue; data[i + 3] = 255;
  }
  const scale = side * camera.z;
  const ox = w / 2 - camera.x * scale, oy = h / 2 + (0.48 - camera.y) * scale;
  const count = Math.ceil(0.39 * side * side * Math.max(1, camera.z));
  const extra = Math.ceil(count * frame.hit * 0.28);
  let x = 0, y = 0;
  for (let i = 0; i < count + extra; i++) {
    const r = rnd();
    if (r < 0.01) {
      x = 0;
      y *= 0.16;
    } else if (r < 0.86) {
      const nx = 0.85 * x + curl * y;
      y = -curl * x + 0.85 * y + 1.6;
      x = nx;
    } else if (r < 0.93) {
      const nx = 0.2 * x - 0.26 * y;
      y = 0.23 * x + 0.22 * y + 1.6;
      x = nx;
    } else {
      const nx = -0.15 * x + 0.28 * y;
      y = 0.26 * x + 0.24 * y + 0.44;
      x = nx;
    }
    const px = Math.floor(ox + x * scale * 0.085), py = Math.floor(oy - y * scale * 0.094);
    if (px < 0 || py < 0 || px >= w || py >= h) continue;
    const offset = 4 * (py * w + px), u = Math.min(1, y * y * 0.01);
    const gain = i >= count ? 0.94 : 0.38;
    data[offset] += (root[0] + (tip[0] - root[0]) * u - red * 0.5) * gain;
    data[offset + 1] += (root[1] + (tip[1] - root[1]) * u - green * 0.5) * gain;
    data[offset + 2] += (root[2] + (tip[2] - root[2]) * u - blue * 0.5) * gain;
  }
  ctx.putImageData(image, 0, 0);
}

function waveform(ctx, frame, t, { w, h, camera, ink: { a: amber, b: teal } }) {
  const { table, index } = frame;
  const progress = index / Math.max(1, table.count - 1);
  const length = w * 0.9;
  const columns = Math.min(table.count, Math.round(length * camera.z));
  const head = progress * length;
  ctx.translate(w * 0.05, h / 2);
  const trace = new Path2D();
  const body = new Path2D();
  for (let col = 0; col < columns; col++) {
    const from = Math.floor(col * table.count / columns);
    const to = Math.floor((col + 1) * table.count / columns);
    let peak = 0, rms = 0;
    for (let row = from; row < to; row++) {
      peak = Math.max(peak, table.peak[row]);
      rms = Math.max(rms, table.rms[row]);
    }
    const x = (col + 0.5) * length / columns;
    const a = Math.max(0.001, peak * 0.34) * h, b = Math.min(a, rms * 0.58 * h);
    trace.moveTo(x, -a);
    trace.lineTo(x, a);
    body.moveTo(x, -b);
    body.lineTo(x, b);
  }
  const ink = ctx.createLinearGradient(0, 0, length, 0);
  ink.addColorStop(0, color(amber));
  ink.addColorStop(progress, color(amber));
  ink.addColorStop(progress, color(teal));
  ink.addColorStop(1, color(teal));
  ctx.strokeStyle = ink;
  ctx.lineWidth = length / columns * 0.82;
  ctx.globalAlpha = 0.46;
  ctx.stroke(trace);
  ctx.globalAlpha = 0.9;
  ctx.stroke(body);
  ctx.fillStyle = ink;
  ctx.fillRect(0, -h * 0.0015, length, h * 0.003);
  ctx.shadowColor = color(teal);
  ctx.shadowBlur = h * 0.018;
  ctx.stroke(body);
  ctx.globalAlpha = 1;
  ctx.fillStyle = color(mix(amber, white, 0.8));
  ctx.shadowColor = color(amber);
  const radius = h * (0.31 + frame.hit * 0.07);
  ctx.fillRect(head - h * 0.0015, -radius, h * 0.003, radius * 2);
  ctx.beginPath();
  ctx.arc(head, 0, h * (0.008 + 0.007 * frame.hit), 0, circle);
  ctx.fill();
  // The overview alone hardly moves, so the sound playing now is drawn live across the
  // playhead, magnified, as on a scope laid over the song.
  const { wave } = frame, span = length * 0.16, lift = h * 0.3;
  ctx.beginPath();
  for (let k = 0; k < wave.length; k++) {
    const x = head - span / 2 + span * k / (wave.length - 1);
    const y = -wave[k] * lift * Math.sin(Math.PI * k / (wave.length - 1));
    if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  ctx.strokeStyle = color(mix(amber, white, 0.5));
  ctx.lineWidth = h * 0.003;
  ctx.shadowBlur = h * (0.01 + 0.03 * frame.rms);
  ctx.stroke();
}

// The wave runs out and back around the ring, so its two ends always meet.
function halo(ctx, frame, t, { w, h, side, ink }) {
  const { table, index } = frame;
  ctx.translate(w / 2, h / 2);
  const radius = side * (0.25 + 0.045 * frame.hit + 0.03 * frame.rms);
  const glow = ctx.createRadialGradient(0, 0, radius * 0.2, 0, 0, side * 0.6);
  glow.addColorStop(0, color(ink.c, 0.05 + 0.3 * frame.hit));
  glow.addColorStop(1, color(ink.c, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(-side * 0.6, -side * 0.6, side * 1.2, side * 1.2);

  ctx.lineCap = 'round';
  ctx.lineWidth = side * 0.0055;
  const spokes = BANDS * 2;
  for (let i = 0; i < spokes; i++) {
    const band = i < BANDS ? i : spokes - 1 - i, v = frame.spec[band];
    const angle = (i + 0.5) / spokes * circle + Math.PI / 2, r = radius + side * 0.075;
    ctx.strokeStyle = color(mix(ink.c, ink.a, band / BANDS), 0.25 + 0.75 * v);
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
    ctx.lineTo(Math.cos(angle) * (r + side * (0.004 + 0.14 * v)), Math.sin(angle) * (r + side * (0.004 + 0.14 * v)));
    ctx.stroke();
  }
  ctx.lineJoin = 'round';
  for (let k = 5; k >= 0; k--) {
    const row = Math.max(0, index - Math.round(k * table.fps / 15));
    ctx.beginPath();
    for (let i = 0; i < WAVE * 2; i++) {
      const n = i < WAVE ? i : WAVE * 2 - 1 - i;
      const r = radius * (1 - k * 0.09) + table.wave[row * WAVE + n] * side * 0.13;
      const angle = i / (WAVE * 2) * circle - Math.PI / 2;
      ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
    ctx.closePath();
    ctx.strokeStyle = color(k ? ink.b : mix(ink.b, white, 0.45), k ? 0.5 - k * 0.08 : 1);
    ctx.lineWidth = side * (k ? 0.0022 : 0.005);
    ctx.stroke();
  }
}

function scope(ctx, frame, t, { w, h, ink }) {
  const { table, index } = frame, left = w * 0.06, span = w * 0.88, top = h * 0.12, tall = h * 0.76;
  const grid = new Path2D();
  for (let i = 0; i <= 10; i++) { grid.moveTo(left + span * i / 10, top); grid.lineTo(left + span * i / 10, top + tall); }
  for (let i = 0; i <= 8; i++) { grid.moveTo(left, top + tall * i / 8); grid.lineTo(left + span, top + tall * i / 8); }
  for (let i = 0; i <= 50; i++) { grid.moveTo(left + span * i / 50, h / 2 - h * 0.007); grid.lineTo(left + span * i / 50, h / 2 + h * 0.007); }
  ctx.strokeStyle = color(ink.b, 0.15);
  ctx.lineWidth = h * 0.0014;
  ctx.stroke(grid);
  ctx.lineJoin = 'round';
  // Older sweeps fade behind the live one, as phosphor does.
  for (let k = 6; k >= 0; k--) {
    const row = Math.max(0, index - Math.round(k * table.fps / 30));
    for (const flip of [1, -1]) {
      const sweep = new Path2D();
      for (let i = 0; i < WAVE; i++) {
        sweep.lineTo(left + span * i / (WAVE - 1), h / 2 - flip * Math.tanh(table.wave[row * WAVE + i] * 1.5) * tall * 0.46);
      }
      const hue = flip > 0 ? ink.b : ink.a, fade = k ? 0.24 * (1 - k / 7) : 1;
      if (!k) {
        ctx.strokeStyle = color(hue, 0.2 + 0.2 * frame.hit);
        ctx.lineWidth = h * 0.02;
        ctx.stroke(sweep);
      }
      ctx.strokeStyle = color(k ? hue : mix(hue, white, 0.35), fade);
      ctx.lineWidth = h * (k ? 0.003 : 0.0048);
      ctx.stroke(sweep);
    }
  }
}

function meterBridge(ctx, frame, t, { w, h, ink }) {
  const { table, index } = frame, columns = 24, segments = 30;
  const left = w * 0.07, pitch = w * 0.86 / columns, bottom = h * 0.79, step = h * 0.69 / segments;
  const lit = [new Path2D(), new Path2D(), new Path2D()], dark = new Path2D(), held = new Path2D();
  const level = (row, c) => Math.max(table.spectrum[row * BANDS + c * 2], table.spectrum[row * BANDS + c * 2 + 1]);
  for (let c = 0; c < columns; c++) {
    const now = level(index, c);
    let hold = now;
    // The peak light falls slowly. Reading it from history keeps seeking exact.
    for (let k = 1; k <= table.fps * 1.5 && k <= index; k++) hold = Math.max(hold, level(index - k, c) - Math.max(0, k / table.fps - 0.5) * 0.6);
    const x = left + pitch * (c + 0.14), wide = pitch * 0.72, on = Math.round(now * segments), top = Math.round(hold * segments) - 1;
    for (let s = 0; s < segments; s++) {
      const path = s === top && s >= on ? held : s < on ? lit[s < segments * 0.62 ? 0 : s < segments * 0.84 ? 1 : 2] : dark;
      path.rect(x, bottom - (s + 1) * step, wide, step * 0.68);
    }
  }
  ctx.fillStyle = color(mix(ink.bg, white, 0.085));
  ctx.fill(dark);
  [ink.b, ink.a, ink.c].forEach((hue, i) => {
    ctx.fillStyle = color(mix(hue, white, 0.12 * frame.hit));
    ctx.fill(lit[i]);
  });
  ctx.fillStyle = color(mix(ink.a, white, 0.5));
  ctx.fill(held);
}

function tape(ctx, frame, t, { w, h, ink }) {
  const { table, index } = frame, shell = mix(ink.bg, white, 0.12), song = index / Math.max(1, table.count - 1);
  const reelY = h * 0.29, bandY = h * 0.64, gap = Math.min(w * 0.25, h * 0.42), size = h * 0.21;
  for (const side of [-1, 1]) {
    // Tape winds from one reel to the other as the song plays, and a fuller reel turns slower.
    const full = side < 0 ? 1 - song : song, pack = size * Math.sqrt(0.16 + 0.68 * full);
    ctx.save();
    ctx.translate(w / 2 + side * gap, reelY);
    ctx.fillStyle = color(mix(ink.bg, ink.c, 0.38));
    ctx.beginPath(); ctx.arc(0, 0, pack, 0, circle); ctx.fill();
    ctx.strokeStyle = color(mix(shell, white, 0.25));
    ctx.lineWidth = h * 0.005;
    ctx.beginPath(); ctx.arc(0, 0, size, 0, circle); ctx.stroke();
    // Angle is the integral of tape speed over pack radius, so it is exact on a seek.
    const packed = u => Math.sqrt(side < 0 ? 0.84 - 0.68 * u : 0.16 + 0.68 * u);
    ctx.rotate(-Math.abs(packed(song) - packed(0)) * 5 * table.duration);
    ctx.lineWidth = h * 0.024;
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(i * circle / 3) * size * 0.97, Math.sin(i * circle / 3) * size * 0.97);
    }
    ctx.stroke();
    ctx.fillStyle = color(ink.a);
    ctx.beginPath(); ctx.arc(0, 0, size * (0.2 + 0.03 * frame.hit), 0, circle); ctx.fill();
    ctx.fillStyle = color(ink.bg);
    ctx.beginPath(); ctx.arc(0, 0, size * 0.07, 0, circle); ctx.fill();
    ctx.restore();
  }
  const tall = h * 0.13;
  ctx.fillStyle = color(mix(ink.bg, ink.c, 0.16));
  ctx.fillRect(0, bandY - tall, w, tall * 2);
  const reach = Math.round(table.fps * 3), pitch = w / 2 / reach;
  const parts = [[new Path2D(), new Path2D()], [new Path2D(), new Path2D()]];
  for (let d = -reach; d <= reach; d++) {
    const row = index + d;
    if (row < 0 || row >= table.count) continue;
    const [edge, core] = parts[d <= 0 ? 0 : 1], x = w / 2 + (d - 0.4) * pitch;
    const a = Math.max(0.01, Math.min(1, table.peak[row])) * tall * 0.92, b = Math.min(a, table.rms[row] * tall * 1.7);
    edge.rect(x, bandY - a, pitch * 0.8, a * 2);
    core.rect(x, bandY - b, pitch * 0.8, b * 2);
  }
  parts.forEach((pair, i) => pair.forEach((path, j) => {
    ctx.fillStyle = color(i ? ink.b : ink.a, j ? 0.95 : 0.42);
    ctx.fill(path);
  }));
  ctx.fillStyle = color(mix(shell, white, 0.3));
  ctx.fillRect(w / 2 - h * 0.03, bandY + tall, h * 0.06, h * 0.035);
  ctx.fillStyle = color(mix(ink.a, white, 0.7), 0.85 + 0.15 * frame.hit);
  ctx.fillRect(w / 2 - h * 0.002, bandY - tall * 1.1, h * 0.004, tall * 2.2);
}

function field(ctx, frame, t, { w, h, side, ink }, { seed }) {
  const random = mulberry32(seed), reach = Math.hypot(w, h) / 2;
  ctx.translate(w / 2, h / 2);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, side * 0.5);
  glow.addColorStop(0, color(ink.c, 0.12 + 0.4 * frame.hit));
  glow.addColorStop(1, color(ink.c, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(-side / 2, -side / 2, side, side);
  ctx.lineCap = 'round';
  for (let i = 0; i < 1500; i++) {
    const angle = random() * circle, start = random(), near = random(), band = Math.floor(random() * BANDS);
    // Position comes from the running total of bass, so particles surge on each push.
    const life = (start + frame.drive * (0.1 + 0.22 * near)) % 1;
    const r = life ** 1.5 * reach, turn = angle + 0.5 * Math.sin(t * 0.13 + near * 6) + life * 0.7;
    const v = frame.spec[band], tail = side * (0.003 + 0.05 * life * (0.25 * frame.bass + frame.hit) * near);
    const x = Math.cos(turn), y = Math.sin(turn);
    const hue = band < 16 ? ink.c : band < 32 ? ink.a : ink.b;
    ctx.strokeStyle = color(mix(hue, white, 0.6 * frame.highs * v), Math.min(1, life * 6) * (0.16 + 0.84 * v));
    ctx.lineWidth = side * (0.0014 + 0.0055 * near * (0.35 + life));
    ctx.beginPath();
    ctx.moveTo(x * r, y * r);
    ctx.lineTo(x * (r + tail), y * (r + tail));
    ctx.stroke();
  }
}

function murmuration(ctx, frame, t, { w, h, side, ink }) {
  const birds = flockAt(frame.table, frame.index);
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, color(mix(ink.bg, ink.b, 0.2)));
  sky.addColorStop(0.55, color(mix(ink.bg, ink.c, 0.5)));
  sky.addColorStop(0.9, color(mix(ink.c, ink.a, 0.75)));
  ctx.fillStyle = sky;
  // Wider than the frame, so zooming out finds more sky instead of an edge.
  ctx.fillRect(-2 * w, -2 * h, 5 * w, 5 * h);
  const flock = [new Path2D(), new Path2D(), new Path2D()], glint = new Path2D();
  // The flight path is the song's slow shape; the beat is on top of it. Each hit
  // startles the flock outwards from its centre and the wings beat with the level.
  let mx = 0, my = 0;
  for (let i = 0; i < BIRDS; i++) { mx += birds[i * 4]; my += birds[i * 4 + 1]; }
  mx /= BIRDS; my /= BIRDS;
  const burst = 1 + 0.45 * frame.hit + 0.15 * frame.rms;
  for (let i = 0; i < BIRDS; i++) {
    const [x0, y0, vx, vy] = birds.subarray(i * 4, i * 4 + 4), speed = Math.hypot(vx, vy);
    const depth = i % 3, size = side * (0.0032 + depth * 0.0011) * (1 + 0.5 * frame.rms);
    const x = w / 2 + (mx + (x0 - mx) * burst) * side, y = h / 2 + (my + (y0 - my) * burst) * side;
    const dx = vx / speed * size, dy = vy / speed * size;
    const flap = 0.5 + (0.3 + 0.5 * frame.rms) * Math.sin(t * (12 + 14 * frame.rms) + i * 2.4);
    const path = flock[depth];
    path.moveTo(x - dx - dy * 1.5, y - dy + dx * 1.5 - size * flap);
    path.lineTo(x + dx * 0.6, y + dy * 0.6);
    path.lineTo(x - dx + dy * 1.5, y - dy - dx * 1.5 - size * flap);
    if ((i * 7919) % 97 < frame.highs * 18 + frame.hit * 40) glint.rect(x - size * 0.3, y - size * 0.3, size * 0.6, size * 0.6);
  }
  ctx.lineJoin = ctx.lineCap = 'round';
  flock.forEach((path, i) => {
    ctx.strokeStyle = color(mix(ink.bg, ink.c, 0.16 - i * 0.07), 0.8 + i * 0.1);
    ctx.lineWidth = side * (0.0017 + i * 0.0005);
    ctx.stroke(path);
  });
  ctx.fillStyle = color(mix(ink.a, white, 0.55), 0.9);
  ctx.fill(glint);
  ctx.fillStyle = color(mix(ink.bg, [0, 0, 0], 0.4));
  ctx.beginPath();
  ctx.moveTo(-2 * w, 3 * h);
  for (let x = -2 * w; x <= 3 * w; x += w / 100) {
    const u = x / h;
    ctx.lineTo(x, h * (0.91 - 0.012 * Math.sin(u * 7) - 0.018 * Math.sin(u * 2.3 + 1) - 0.004 * Math.sin(u * 31)));
  }
  ctx.lineTo(3 * w, 3 * h);
  ctx.fill();
}

const all = {
  Bloom: bloom, Tide: tide, Murmuration: murmuration, Canopy: canopy, Fern: fern, Julia: julia,
  Waveform: waveform, Halo: halo, Scope: scope, 'Meter bridge': meterBridge, Tape: tape, Field: field,
  ...glowStyles, ...physicalStyles, ...deepStyles, ...saverStyles
};

// The order here is the order of the tiles, so each group sits together under "All".
export const categories = {
  Deep: ['Black Hole', 'Cathedral', 'Chrome', 'Swarm', 'Ink', 'Kaleido', 'Oil Lamp'],
  Classic: ['Meltdown', 'Starfield', 'Pipes', 'Drift Lines', 'Plasma', 'Night Drive'],
  Nature: ['Bloom', 'Tide', 'Murmuration', 'Canopy', 'Fern', 'Field'],
  Physical: ['Speaker', 'Pendulums', 'Chladni', 'Water', 'Strings'],
  Light: ['Julia', 'Ribbon', 'Pulse', 'Prism', 'Orbit', 'Halo', 'Laser'],
  Gear: ['VU meters', 'Meter bridge', 'Waveform', 'Scope', 'Lissajous', 'Spectrogram', 'Tape']
};
export const styles = Object.fromEntries(Object.values(categories).flat().map(name => [name, all[name]]));
