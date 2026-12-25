import { BANDS } from './analysis.js?v=913a268c';
import { palettes } from './colour.js?v=5a426882';
import { eras } from './eras.js?v=ba00ec36';
import { mulberry32 } from './random.js?v=2ff7d3c5';

// Styles grouped by how much they ask of the music. Quiet parts get the slow ones.
const moods = [
  ['Tide', 'Canopy', 'Fern', 'Field', 'Tape', 'Halo', 'Ribbon', 'Water', 'Strings', 'Chladni', 'Spectrogram', 'Ink', 'Oil Lamp', 'Starfield', 'Black Hole', 'Drift Lines'],
  ['Bloom', 'Murmuration', 'Pendulums', 'Ribbon', 'Orbit', 'Scope', 'Halo', 'Julia', 'VU meters', 'Lissajous', 'Chladni', 'Strings', 'Kaleido', 'Swarm', 'Chrome', 'Pipes', 'Night Drive'],
  ['Pulse', 'Prism', 'Meter bridge', 'Waveform', 'Bloom', 'Julia', 'Scope', 'Speaker', 'Laser', 'VU meters', 'Pendulums', 'Meltdown', 'Cathedral', 'Plasma', 'Chrome', 'Night Drive']
];
const C = [-0.745, 0.113];

// Where the music changes: the distance between the average sound of the few seconds
// before a frame and the few after. Peaks of that are where a listener hears a new part.
function novelty(table) {
  const { count, fps } = table, groups = 12, width = BANDS / groups, dims = groups + 1;
  const sums = new Float64Array((count + 1) * dims);
  for (let i = 0; i < count; i++) {
    for (let d = 0; d < dims; d++) {
      let v = 0;
      if (d < groups) for (let b = 0; b < width; b++) v += table.spectrum[i * BANDS + d * width + b] / width;
      else v = table.rms[i] * 3;
      sums[(i + 1) * dims + d] = sums[i * dims + d] + v;
    }
  }
  const mean = (a, b, d) => (sums[b * dims + d] - sums[a * dims + d]) / (b - a);
  const span = Math.round(4 * fps), out = new Float32Array(count);
  for (let i = span; i < count - span; i++) {
    let sum = 0;
    for (let d = 0; d < dims; d++) sum += (mean(i - span, i, d) - mean(i, i + span, d)) ** 2;
    out[i] = Math.sqrt(sum);
  }
  return out;
}

export function sections(table) {
  const { count, fps, hits } = table, curve = novelty(table);
  const gap = 8 * fps, edge = 6 * fps, most = Math.max(1, Math.min(14, Math.round(table.duration / 12)));
  const sorted = [...curve].filter(v => v > 0).sort((a, b) => a - b);
  const floor = (sorted[sorted.length >> 1] ?? 0) * 1.25;
  const peaks = [];
  for (let i = edge; i < count - edge; i++) {
    const v = curve[i];
    if (v <= floor) continue;
    let top = true;
    for (let j = Math.max(0, i - 2 * fps); j <= Math.min(count - 1, i + 2 * fps) && top; j++) if (curve[j] > v) top = false;
    if (top) peaks.push(i);
  }
  peaks.sort((a, b) => curve[b] - curve[a]);
  const cuts = [];
  for (const p of peaks) {
    if (cuts.length >= most - 1) break;
    if (cuts.every(c => Math.abs(c - p) >= gap)) cuts.push(p);
  }
  // A change lands on the beat nearest the boundary, if there is one close enough to hear.
  const snapped = cuts.sort((a, b) => a - b).map(c => {
    let best = c, distance = 0.4 * fps;
    for (const h of hits) if (Math.abs(h - c) < distance) { distance = Math.abs(h - c); best = h; }
    return best;
  });
  const starts = [0, ...snapped];
  return starts.map((start, i) => {
    const end = starts[i + 1] ?? count;
    let energy = 0;
    for (let j = start; j < end; j++) energy += table.rms[j];
    return { start, end, energy: energy / (end - start) };
  });
}

function escape(x, y, limit) {
  let n = 0;
  while (n < limit && x * x + y * y < 16) {
    [x, y] = [x * x - y * y + C[0], 2 * x * y + C[1]];
    n++;
  }
  return n;
}

// A point on the edge of the Julia set, found by narrowing in on the slowest escape.
// Off the edge a deep zoom shows one flat colour; on it, detail continues all the way.
export function edgePoint(random, depth) {
  const limit = 700;
  let best = null, score = -1;
  for (let k = 0; k < 900; k++) {
    const x = (random() - 0.5) * 3, y = (random() - 0.5) * 2.4, n = escape(x, y, limit);
    if (n < limit && n > score) { score = n; best = [x, y]; }
  }
  let r = 0.05;
  while (r > 0.6 / depth) {
    let next = best, top = -1;
    for (let k = 0; k < 140; k++) {
      const x = best[0] + (random() - 0.5) * 2 * r, y = best[1] + (random() - 0.5) * 2 * r;
      const n = escape(x, y, limit);
      if (n < limit && n > top) { top = n; next = [x, y]; }
    }
    best = next;
    r *= 0.35;
  }
  return { x: best[0] / 3, y: best[1] / 3 };
}

// Pictures of objects look wrong raised by their own brightness, so they only turn.
const solid = new Set(['VU meters', 'Meter bridge', 'Speaker', 'Strings', 'Tape', 'Waveform', 'Scope', 'Lissajous',
  'Black Hole', 'Cathedral', 'Chrome', 'Swarm', 'Pipes', 'Starfield', 'Night Drive']);

// One press: parts, styles, morphs, camera moves and colours, all from the song itself.
// The seed changes on every press, so pressing again offers a different cut.
export function direct(table, seed, era) {
  const pools = eras[era]?.moods ?? moods;
  const random = mulberry32(seed), { fps } = table, parts = sections(table);
  const energies = parts.map(p => p.energy).sort((a, b) => a - b);
  const rank = e => energies.length < 2 ? 1 : Math.min(2, Math.floor(3 * energies.indexOf(e) / energies.length));
  const scenes = [], keys = [];
  let previous = null, dived = false;
  for (const [i, part] of parts.entries()) {
    const pool = pools[rank(part.energy)].filter(s => s !== previous && (s !== 'Julia' || !dived));
    const style = pool[Math.floor(random() * pool.length)];
    const jump = previous && part.energy > parts[i - 1].energy * 1.35;
    scenes.push({ index: part.start, style, morph: i === 0 ? 0 : jump || random() < 0.2 ? 0 : +(1 + 2 * random()).toFixed(1) });
    previous = style;
    const length = part.end - part.start, last = Math.max(part.start + 1, part.end - 1);
    if (style === 'Julia') {
      dived = true;
      const depth = Math.min(60000, 40 * 2 ** (length / fps / 2.2));
      const target = edgePoint(random, depth);
      keys.push({ index: part.start, z: 1, x: 0, y: 0, ease: 'in' });
      keys.push({ index: last, z: depth, ...target, ease: 'hold' });
    } else if (length > 2 * fps) {
      const push = 1.15 + 0.5 * random() + 0.3 * rank(part.energy) / 2;
      const out = random() < 0.3;
      const drift = () => +((random() - 0.5) * 0.16).toFixed(3);
      // About half the parts also swing round in 3D: a slow turn and tilt, and for styles
      // made of light and texture, the picture rising into a landscape on loud parts.
      const swing = random() < 0.5, side = random() < 0.5 ? -1 : 1;
      const lift = swing && !solid.has(style) ? +(0.25 + 0.25 * rank(part.energy) * random()).toFixed(2) : 0;
      // Objects are spun in place; landscapes are flown over by the camera.
      const spinning = swing && !lift && random() < 0.7;
      const pose = u => !swing ? {} : spinning
        ? { spin: Math.round(side * (u ? 40 : -15) * (0.6 + random())), lean: Math.round((u ? 12 : -6) * (0.5 + random())) }
        : { yaw: Math.round(side * (u ? 28 : -12) * (0.6 + random())), pitch: Math.round((lift ? 38 : 14) * (0.6 + 0.6 * random())), depth: u ? lift : lift / 2 };
      keys.push({ index: part.start, z: out ? push : 1, x: 0, y: 0, ...pose(0), ease: 'in/out' });
      keys.push({ index: last, z: out ? 1 : push, x: drift(), y: drift(), ...pose(1), ease: 'hold' });
    }
  }
  const names = eras[era]?.palettes ?? Object.keys(palettes);
  return { scenes, keys, palette: [...palettes[names[Math.floor(random() * names.length)]]], punch: true };
}

// The beat: the spacing that best lines the hits up with a shifted copy of themselves,
// between 60 and 190 beats a minute, then the offset that puts the grid on the hits.
export function beatGrid(table) {
  const { count, fps, hit } = table;
  let period = fps / 2, best = -1;
  for (let lag = Math.round(fps * 60 / 190); lag <= Math.round(fps); lag++) {
    let sum = 0;
    for (let i = lag; i < count; i++) sum += hit[i] * hit[i - lag];
    // A slight lean towards the 120 region keeps half and double tempo from winning by a hair.
    const score = sum / (count - lag) * (1 - 0.15 * Math.abs(Math.log2(lag / (fps / 2))));
    if (score > best) { best = score; period = lag; }
  }
  // Refine to a fraction of a frame, so the grid does not drift over a whole song.
  let fine = period, offset = 0, top = -1;
  for (let p = period - 0.5; p <= period + 0.5; p += 0.02) {
    for (let phase = 0; phase < p; phase++) {
      let sum = 0;
      for (let t = phase; t < count; t += p) sum += hit[Math.round(t)] ?? 0;
      if (sum > top) { top = sum; fine = p; offset = phase; }
    }
  }
  const beats = [];
  for (let t = offset; t < count; t += fine) beats.push(Math.round(t));
  return { period: fine, beats };
}

// Auto cut: hard cuts between styles, on the beat. Calm parts change every two bars,
// busier parts every bar, loud parts every two beats, and a drop (a part much louder
// than the one before) opens with a cut on every beat of its first bar.
export function autoCut(table, seed, era) {
  const pools = eras[era]?.moods ?? moods;
  const random = mulberry32(seed), { fps, hits } = table, parts = sections(table);
  const { beats } = beatGrid(table);
  const energies = parts.map(p => p.energy).sort((a, b) => a - b);
  const rank = e => energies.length < 2 ? 1 : Math.min(2, Math.floor(3 * energies.indexOf(e) / energies.length));
  const snap = i => {
    let best = i, distance = 0.08 * fps;
    for (const h of hits) if (Math.abs(h - i) < distance) { distance = Math.abs(h - i); best = h; }
    return best;
  };
  const scenes = [];
  let previous = null;
  const add = (index, pool) => {
    const choices = pool.filter(s => s !== previous && s !== 'Julia');
    const style = choices[Math.floor(random() * choices.length)];
    if (scenes.length && index <= scenes.at(-1).index) return;
    scenes.push({ index, style, morph: 0 });
    previous = style;
  };
  for (const [i, part] of parts.entries()) {
    const level = rank(part.energy), drop = i > 0 && part.energy > parts[i - 1].energy * 1.35;
    const every = [8, 4, 2][level];
    add(part.start, pools[drop ? 2 : level]);
    const inside = beats.filter(b => b > part.start + 2 && b < part.end - 2);
    inside.forEach((b, n) => {
      if ((drop && n < 4) || (n + 1) % every === 0) add(snap(b), pools[drop && n < 4 ? 2 : level]);
    });
  }
  scenes[0].index = 0;
  return { scenes };
}
