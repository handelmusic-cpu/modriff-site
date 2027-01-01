// The page's state as arrays of doubles, the way the player reads them. The other half is
// native/modsynth/kitapi.h in the modriff repo: a field's place here is its place there, so change both together.
import { T16, BEAT, clipTicks } from './notes.js';
import { playLane } from './lanes.js';

export const OP = { PADS: 1, MIX: 2, SEQ: 3, EVENT: 4 };
export const EV = { ON: 1, OFF: 2, ALL_OFF: 3, PLAY: 4, STOP: 5, SKIP: 6, REPEAT: 7 };
export const PAD_FIELDS = 24, POS_FIELDS = 15, HIT_FIELDS = 9, POSITION_SIZE = POS_FIELDS + HIT_FIELDS * 64;
export const DELAY_BEATS = { '1/16': 0.25, '1/8': 0.5, '1/8.': 0.75, '1/4': 1, '1/4.': 1.5 };
const B = v => (v ? 1 : 0);

// One knob for the filter: left of the middle closes from the top, right of it from the bottom.
export function filterOf(x) {
  if (Math.abs(x) < 0.03) return [0, 0.7];
  return x < 0 ? [1, 1 + x * 0.88] : [2, 0.12 + x * 0.72];
}

// With `band` on, the same knob slides a band from the bottom to the top.
const padFilter = p => (p.band ? [3, (p.filter + 1) / 2] : filterOf(p.filter));

// The decay knob, 1 (the whole sound) down to 0 (20 ms), in seconds; 0 seconds tells the player "whole".
export const decaySeconds = x => (x >= 0.995 ? 0 : 0.02 * Math.pow(200, x));

// A kit's level, pan, Mute and Solo are folded into its pads here, so the player needs to know nothing of kits.
// Choke numbers count inside one kit: two kits at once each cut off only their own open hat.
export function packPads({ pads, kits }, idOf) {
  const solo = kits.some(k => k.solo);
  const out = new Float64Array(pads.length * PAD_FIELDS);
  pads.forEach((p, i) => {
    const [type, cutoff] = padFilter(p), k = kits[i >> 4] || { vol: 0.8, pan: 0 }, off = k.mute || (solo && !k.solo);
    out.set([idOf(p), p.start, p.end ?? -1, p.root, p.fine, p.pitch, B(p.reverse), p.gain * p.gain * 1.25 * k.vol * k.vol / 0.64, Math.max(-1, Math.min(1, p.pan + k.pan)), p.attack * p.attack,
      p.release, type, cutoff, p.reso, B(p.hold), B(p.hold || p.mono), p.delay, p.reverb, B(p.mute || off), B(p.solo && !off),
      decaySeconds(p.decay), p.punch, p.drive, p.choke ? (i >> 4) * 8 + p.choke : 0], i * PAD_FIELDS);
  });
  return out;
}
export const packMix = m => Float64Array.of(DELAY_BEATS[m.delayTime] ?? 0.75, m.delayFeedback, 0.5, m.reverbSize, 0.9, m.glue, m.volume);

// The player counts five steps to a tick, so that triplets and fives land exactly.
export const FINE = 5;
export const stepOf = tick => Math.round(tick * FINE);
// The soft hits just ahead of a flam or a ruff: [ms before, how hard beside the hit itself].
const GRACE = [[], [[30, 0.45]], [[60, 0.35], [40, 0.5], [20, 0.65]]];

export function packSeq({ clips, song, songMode, clip, bpm, swing, click }) {
  const out = [T16 * FINE, 1, B(songMode), clip, bpm, swing, B(click), song.length, ...song];
  const ms = bpm / 60000 * BEAT * FINE;
  const hits = (notes, end, pad, first) => {
    const list = [];
    notes.forEach((n, i) => {
      const at = Math.min(end - 1, stepOf(n.at)), put = (step, vel, len) => list.push(pad ?? n.pad, step, n.note, vel, Math.max(1, len), n.chance ?? 1, first + i);
      // Grace hits share the main hit's dice, so chance plays all of them or none.
      for (const [before, soft] of GRACE[n.orn || 0]) put((((at - Math.round(before * ms)) % end) + end) % end, n.vel * soft, Math.round(20 * ms));
      put(at, n.vel, Math.round(n.len * FINE));
    });
    return list;
  };
  const add = list => { out.push(list.length / 7); for (const x of list) out.push(x); };
  for (const c of clips) {
    out.push(c.bars);
    add(hits(c.notes, clipTicks(c) * FINE, null, 0));
    const lanes = Object.entries(c.lanes || {});
    out.push(lanes.length);
    for (const [pad, l] of lanes) {
      const { period, straight, notes } = playLane(l), end = Math.max(1, stepOf(period));
      out.push(end, B(straight));
      add(hits(notes, end, Number(pad), 1e6 + pad * 10000));
    }
  }
  return Float64Array.from(out);
}
export const packEvent = (kind, a = 0, b = 0, c = 0, d = 0) => Float64Array.of(kind, a, b, c, d);

export function unpackPosition(d) {
  const hits = [];
  for (let k = 0, at = POS_FIELDS; k < d[13]; k++, at += HIT_FIELDS) {
    hits.push({ on: !!d[at], playing: !!d[at + 1], pad: d[at + 2], clip: d[at + 3], note: d[at + 4], vel: d[at + 5], beat: d[at + 6], clock: d[at + 7], lane: d[at + 8] });
  }
  return { playing: !!d[0], clip: d[1], songPos: d[2], beat: d[3], tempo: d[4], linkEnabled: !!d[5], linkPeers: d[6], voices: d[7], peak: d[8], notes: d[9], lastPad: d[10], rate: d[11], latency: d[12], lane: d[14], hits };
}
