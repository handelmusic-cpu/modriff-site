// Clips as plain data, and everything the roll and the recorder do to them. Pure, so node tests it.
// A clip is { bars, notes: [{ pad, at, note, vel, len }] }: `at` and `len` in ticks, 24 to a 16th (96 to a
// quarter note), so triplets land exactly and a hit can sit anywhere, between ticks too (five and seven to a beat
// need that); `note` in semitones above the pad's own pitch. A note may also have
//   t       [hits, sixteenths, which]: it is one hit of a split (below)
//   chance  0..1, how often it plays; absent is always
//   orn     1 a flam, 2 a ruff: the player adds the grace hits (wire.js)

export const T16 = 24, BEAT = 96, BAR = 384, MAX_BARS = 16;
export const GRIDS = { '1/4': 96, '1/4T': 64, '1/8': 48, '1/8T': 32, '1/16': 24, '1/16T': 16, '1/32': 12, '1/32T': 8, '5 a beat': 96 / 5, '7 a beat': 96 / 7 };
export const clipTicks = clip => clip.bars * BAR;
export const emptyClip = (bars = 1) => ({ bars, notes: [] });
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const mod = (x, n) => ((x % n) + n) % n;
export const tidyTick = x => Math.round(x * 1000) / 1000;

// Swing as the player does it (native/modsynth/sampler.h stepBeat): ticks to quarter notes, and back.
export function tickToBeat(t, swing) {
  const pair = Math.floor(t / 48), x = (t - pair * 48) / 24;
  return pair * 0.5 + 0.25 * (x < 1 ? x * (1 + swing) : 1 + swing + (x - 1) * (1 - swing));
}
export function beatToTick(b, swing) {
  const pair = Math.floor(b / 0.5), y = (b - pair * 0.5) / 0.25;
  const x = y < 1 + swing ? y / (1 + swing) : 1 + (y - 1 - swing) / (1 - swing);
  return pair * 48 + x * 24;
}

const same = (a, b) => a.pad === b.pad && Math.abs(a.at - b.at) < 0.5 && a.note === b.note;
export const noteAt = (clip, pad, at, note = 0) => clip.notes.find(n => same(n, { pad, at, note }));

// Puts a note in, replacing one of the same pad and pitch on the same tick.
export function add(clip, n) {
  const full = { note: 0, vel: 0.9, len: T16, ...n };
  full.at = clamp(tidyTick(full.at), 0, clipTicks(clip) - 1);
  clip.notes = clip.notes.filter(x => !same(x, full));
  clip.notes.push(full);
  return full;
}
export const remove = (clip, list) => { const s = new Set(list); clip.notes = clip.notes.filter(n => !s.has(n)); };

// ── Splits: one hit played as several (ratchets inside a 16th, tuplets over more) ──
// [hits, sixteenths they fill]. Every hit is a note of its own, so it can be moved, tuned or taken out.
export const SPLITS = [[1, 1], [2, 1], [3, 1], [4, 1], [3, 2], [3, 4], [3, 8], [5, 4], [5, 8], [6, 4], [7, 4], [7, 8], [2, 3], [4, 3], [4, 5], [5, 6]];
export const baseOf = n => (n.t ? n.at - n.t[2] * n.t[1] * T16 / n.t[0] : n.at);
// The hits a note was split into, itself among them.
export function groupOf(clip, n) {
  if (!n.t) return [n];
  const base = baseOf(n);
  return clip.notes.filter(x => x.t && x.pad === n.pad && x.t[0] === n.t[0] && x.t[1] === n.t[1] && Math.abs(baseOf(x) - base) < 0.5);
}
// Splits a note (or splits its group again) and returns the hits; null when they would run past the clip's end.
// The first keeps the note's weight and the rest lean back a little, as a hand does.
export function split(clip, note, hits, sixteenths) {
  const old = groupOf(clip, note), base = tidyTick(baseOf(note)), span = sixteenths * T16;
  const first = old.find(n => !n.t || n.t[2] === 0) || note, vel = Math.max(...old.map(n => n.vel));
  if (base + span > clipTicks(clip) + 0.01) return null;
  const { t, ...plain } = first;
  if (hits === 1) { remove(clip, old); return [add(clip, { ...plain, at: base, vel, len: T16 })]; }
  remove(clip, clip.notes.filter(n => old.includes(n) || (!n.t && n.pad === note.pad && n.note === first.note && n.at > base - 0.5 && n.at < base + span - 0.5)));
  return Array.from({ length: hits }, (_, i) => add(clip, { ...plain, at: base + i * span / hits, vel: i ? vel * 0.75 : vel, len: tidyTick(span / hits), t: [hits, sixteenths, i] }));
}

// Pulls notes to the grid by `strength` (0..1). Two that meet become one, the louder. A split moves whole, by where it starts.
export function quantize(clip, list, grid, strength = 1) {
  const end = clipTicks(clip), whole = new Set(list.flatMap(n => groupOf(clip, n)));
  for (const [n, d] of [...whole].map(n => { const b = baseOf(n); return [n, (Math.round(b / grid) * grid - b) * strength]; })) n.at = tidyTick(mod(tidyTick(n.at + d), end));
  dedupe(clip);
}
export function dedupe(clip) {
  const best = new Map();
  for (const n of clip.notes) {
    const id = n.pad + ':' + n.at + ':' + n.note, was = best.get(id);
    if (!was || n.vel > was.vel) best.set(id, n);
  }
  clip.notes = clip.notes.filter(n => best.get(n.pad + ':' + n.at + ':' + n.note) === n);
}

// Moves notes as one block: the block stops at the clip's edges, so its shape is kept.
export function moveBy(clip, list, ticks) {
  if (!list.length) return 0;
  const lo = Math.min(...list.map(n => n.at)), hi = Math.max(...list.map(n => n.at));
  const d = clamp(ticks, -lo, clipTicks(clip) - 1 - hi);
  for (const n of list) n.at += d;
  return d;
}

// Copies notes straight after themselves, a whole number of beats on; the clip grows (to 16 bars) to hold them.
export function duplicate(clip, list) {
  if (!list.length) return [];
  const lo = Math.min(...list.map(n => n.at)), hi = Math.max(...list.map(n => n.at + 1));
  const first = Math.floor(lo / BEAT) * BEAT;
  let span = Math.ceil((hi - first) / BEAT) * BEAT;
  if (span > BAR / 2) span = Math.ceil(span / BAR) * BAR; else if (span === 3 * BEAT) span = BAR;
  const need = Math.ceil((hi + span) / BAR);
  if (need > MAX_BARS) return [];
  clip.bars = Math.max(clip.bars, need);
  return list.map(n => ({ ...n, at: n.at + span })).map(n => add(clip, n));
}

// A new length. Shorter hides what is past the end only until the next edit saves it, so it is cut; longer is empty.
export function setBars(clip, bars) {
  clip.bars = clamp(Math.round(bars), 1, MAX_BARS);
  clip.notes = clip.notes.filter(n => n.at < clipTicks(clip));
}
export function double(clip) {
  if (clip.bars * 2 > MAX_BARS) return false;
  const old = clipTicks(clip);
  clip.bars *= 2;
  clip.notes = clip.notes.concat(clip.notes.map(n => ({ ...n, at: n.at + old })));
  return true;
}

// Where a hit heard at `beat` (quarter notes into the clip) belongs. `next` says it belongs to the
// next time round (just ahead of the loop point, pulled onto beat 1).
export function placeHit(beat, clip, swing, grid) {
  const end = clipTicks(clip);
  let t = beatToTick(beat, swing);
  t = grid ? Math.round(t / grid) * grid : Math.round(t);
  return { at: tidyTick(mod(t, end)), pass: Math.floor(t / end) };
}

// Hits played with nothing running, as a clip. `hits` are { pad, note, vel, time, len } in seconds. The tempo is
// kept when `bpm` is given; else the one between 70 and 160 whose 16ths lie closest to the hits, near-ties going
// to the middle. The clip is as many bars as the playing filled, rounded up to 1, 2, 4, 8 or 16.
export function clipFromHits(hits, { bpm = 0, grid = 0, prefer = 100 } = {}) {
  if (!hits.length) return null;
  const t0 = hits[0].time, times = hits.map(h => h.time - t0);
  if (!bpm) {
    let best = Infinity;
    for (let b = 70; b <= 160; b += 0.5) {
      const s = 15 / b;
      let e = 0;
      for (const t of times) { const x = t / s; e += Math.abs(x - Math.round(x)) * (Math.round(x) % 2 ? 1.25 : 1) + (Math.round(x) % 2 ? 0.06 : 0) + (Math.round(x) % 4 ? 0.03 : 0); }
      e = e / times.length + Math.abs(Math.log2(b / prefer)) * 0.12;
      if (e < best) { best = e; bpm = b; }
    }
    if (hits.length < 3) bpm = prefer;
  }
  const ticks = times.map(t => t * bpm / 60 * BEAT);
  const last = Math.max(...ticks);
  const bars = [1, 2, 4, 8, 16].find(b => last < b * BAR - T16 / 2) || 16;
  const clip = emptyClip(bars);
  hits.forEach((h, i) => {
    const at = grid ? Math.round(ticks[i] / grid) * grid : Math.round(ticks[i]);
    if (at < clipTicks(clip)) add(clip, { pad: h.pad, note: h.note, vel: h.vel, at, len: Math.max(6, Math.round((h.len || 0) * bpm / 60 * BEAT) || T16) });
  });
  return { bpm, clip };
}
