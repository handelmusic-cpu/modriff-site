// Pads that go round on steps of their own (the Steps view). clip.lanes[pad] is { bars, rate, dir, swing, notes }: the
// same shape as a clip, so a hit there splits, flams and moves with the same functions (notes.js). Its notes count 24
// ticks to a step whatever the rate; `bars` is its steps over 16. A pad without a lane plays from the clip as always.
//   rate   how long a step is          dir  0 forward, 1 backward, 2 there and back, 3 the same from the end
//   swing  null: the song's. Otherwise its own, 0..0.6: how late every second step is played
// Hits past the last step are kept and not played, so a lane made shorter and longer again has lost nothing.
import { T16, BEAT, clipTicks, tickToBeat, beatToTick, tidyTick } from './notes.js';

export const RATES = { '1/2': 192, '1/4': 96, '1/8': 48, '1/8T': 32, '1/16': 24, '1/16T': 16, '1/32': 12, '1/64': 6 };
export const DIRS = ['Forward', 'Backward', 'There and back', 'Back and there'];
export const MAX_STEPS = 256;
export const stepsOf = c => Math.round(c.bars * 16);
export const laneOf = (clip, pad) => clip.lanes?.[pad] || null;
export const isPlain = l => l.rate === '1/16' && l.dir === 0 && l.swing == null;
const mod = (x, n) => ((x % n) + n) % n;
const warp = (t, swing) => tickToBeat(t, swing) * BEAT, unwarp = (t, swing) => beatToTick(t / BEAT, swing);

// Steps played before the lane is back where it began.
export const roundOf = l => { const n = stepsOf(l); return l.dir < 2 || n === 1 ? n : 2 * (n - 1); };
// Which step is played `k` steps in.
export function stepAt(l, k) {
  const n = stepsOf(l);
  if (n === 1) return 0;
  const x = l.dir < 2 ? mod(k, n) : n - 1 - Math.abs(mod(k, 2 * (n - 1)) - (n - 1));
  return l.dir % 2 ? n - 1 - x : x;
}
const backAt = (l, k) => l.dir === 1 || (l.dir > 1 && stepsOf(l) > 1 && (mod(k, roundOf(l)) < stepsOf(l)) === (l.dir === 3));

// One round of the lane in the song's ticks, as the player wants it: { period, straight, notes }.
export function playLane(l) {
  const n = stepsOf(l), end = n * T16, round = roundOf(l), slow = RATES[l.rate] / T16, own = l.swing != null, list = [];
  const inside = l.notes.filter(x => x.at < end);
  for (let k = 0; k < round; k += 1) {
    const s = stepAt(l, k), back = backAt(l, k);
    for (const x of inside) {
      // Backwards, a split is heard from its last hit to its first, each keeping its share of the time. Any other hit
      // stays as far into its step as it was.
      const slot = x.t ? x.t[1] * T16 / x.t[0] : 0;
      const at = back && x.t ? mirrored(x.at, slot, s) : Math.floor(x.at / T16 + 1e-6) === s ? x.at - s * T16 : null;
      if (at !== null) list.push({ ...x, at: (k * T16 + at) * slow, len: x.len * slow });
    }
  }
  // Swing goes by pairs, so an odd round is written out twice.
  const twice = own && l.swing > 0 && round % 2 ? 2 : 1, once = round * T16 * slow;
  if (own && l.swing > 0) {
    const all = [];
    for (let i = 0; i < twice; i++) for (const x of list) all.push({ ...x, at: warp(x.at / slow + i * round * T16, l.swing) * slow });
    return { period: once * 2 / (twice === 2 ? 1 : 2), straight: true, notes: all };
  }
  return { period: once, straight: own, notes: list };
}
// Where in step `s`, played backwards, a split's hit starts, or null when that is in another step.
function mirrored(at, slot, s) {
  const into = (s + 1) * T16 - (at + slot);
  return into > -1e-6 && into < T16 - 1e-6 ? Math.max(0, into) : null;
}

// The clip with its lanes written out for as long as it is: for pictures, grooves and "is there anything in it".
export function flat(clip, swing = 0) {
  const lanes = Object.entries(clip.lanes || {});
  if (!lanes.length) return clip;
  const end = clipTicks(clip), notes = [...clip.notes];
  for (const [pad, l] of lanes) notes.push(...writeOut(l, Number(pad), end, swing));
  return { bars: clip.bars, notes };
}
function writeOut(l, pad, end, swing) {
  const { period, straight, notes } = playLane(l), out = [];
  const keep = isPlain(l);   // only there is a split still a split in the clip's own sixteenths
  for (let from = 0; from < end; from += period) for (const x of notes) {
    const at = straight ? unwarp(from + x.at, swing) : from + x.at;
    if (at >= end - 0.01) continue;
    const n = { ...x, pad, at: tidyTick(at), len: tidyTick(x.len) };
    if (n.t && (!keep || from + x.at - x.t[2] * x.t[1] * T16 / x.t[0] + x.t[1] * T16 > end + 0.01)) delete n.t;
    out.push(n);
  }
  return out;
}
export const hasHits = clip => clip.notes.length > 0 || Object.values(clip.lanes || {}).some(l => l.notes.some(n => n.at < stepsOf(l) * T16));

// Gives a pad steps of its own, starting from what it plays now.
export function makeLane(clip, pad) {
  const had = laneOf(clip, pad);
  if (had) return had;
  const l = { bars: clip.bars, rate: '1/16', dir: 0, swing: null, notes: clip.notes.filter(n => n.pad === pad) };
  clip.notes = clip.notes.filter(n => n.pad !== pad);
  (clip.lanes ||= {})[pad] = l;
  return l;
}
// And back: what it was heard to play in the clip's length becomes ordinary hits.
export function dropLane(clip, pad, swing) {
  const l = laneOf(clip, pad);
  if (!l) return;
  delete clip.lanes[pad];
  clip.notes = [...clip.notes.filter(n => n.pad !== pad), ...writeOut(l, pad, clipTicks(clip), swing)];
}
// The clip without the lanes of some kits, or with every lane renumbered: `to(pad)` gives the new number, or -1 to leave it out.
export function movedLanes(clip, to) {
  const out = {};
  for (const [pad, l] of Object.entries(clip.lanes || {})) { const p = to(Number(pad)); if (p >= 0) out[p] = { ...l, notes: l.notes.map(n => ({ ...n, pad: p })) }; }
  return out;
}
// Hits moved in the roll onto a pad that has its own steps join them, at the step they would fall on.
export function settle(clip) {
  const stray = clip.notes.filter(n => laneOf(clip, n.pad));
  if (!stray.length) return;
  clip.notes = clip.notes.filter(n => !stray.includes(n));
  for (const { t, ...n } of stray) { const l = laneOf(clip, n.pad); l.notes.push({ ...n, at: mod(n.at, clipTicks(l)) }); }
}

// Where the lane is `beats` quarter notes after the clip was started: { k, step, at }, `k` in steps played, `at` in its own ticks.
export function placeIn(l, beats, swing, snap = false) {
  const slow = RATES[l.rate] / T16, own = l.swing != null;
  let t = own ? beats * BEAT / slow : beatToTick(beats, swing) / slow;
  if (own && l.swing > 0) t = unwarp(t, l.swing);
  const x = t / T16, k = snap ? Math.round(x) : Math.floor(x), into = snap ? 0 : t - k * T16, step = stepAt(l, k);
  return { k, step, back: backAt(l, k), at: tidyTick(step * T16 + into), into, ahead: snap && k > x };
}
// The player's own number for the hit `k` steps in, to pass over it once when it was written just ahead of the playhead.
export function timeOf(l, k) {
  const p = playLane(l), slow = RATES[l.rate] / T16, t = k * T16;
  return mod((l.swing > 0 ? warp(t, l.swing) : t) * slow, p.period);
}
