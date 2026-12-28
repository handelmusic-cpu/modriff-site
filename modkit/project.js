// The project: everything but the audio itself. Pure, so node tests it.
import { KITS, ROLES, BANK_B, byFile } from './library.js';
import { emptyClip, T16, BAR, MAX_BARS } from './notes.js';

export const PADS = 32, CLIPS = 8, VERSION = 1;

export function blankPad() {
  return {
    name: '', src: null, c: 5, start: 0, end: null, root: 60, fine: 0, pitch: 0, reverse: false,
    gain: 0.8, pan: 0, attack: 0, release: 0.08, decay: 1, punch: 0, drive: 0,
    filter: 0, reso: 0.1, hold: false, choke: 0, delay: 0, reverb: 0, mute: false, solo: false,
  };
}
export function libraryPad(file, extra = {}) {
  const s = byFile(file);
  return { ...blankPad(), name: s.name, src: { lib: file }, root: s.root ?? 60, ...extra };
}

const entry = e => (Array.isArray(e) ? e : [e, {}]);
// Drums that have weight to bring up; cymbals and shakers have none, and would only get louder.
const PUNCHY = new Set([0, 1, 2, 3, 5, 8, 9, 10]);
export function kitPads(kit) {
  return kit.pads.map((e, i) => {
    const [file, extra] = entry(e), role = ROLES[i];
    return libraryPad(file, { name: byFile(file).cat === 'Notes' ? byFile(file).name : role.name, c: role.c, choke: role.choke || 0, punch: PUNCHY.has(i) ? 0.6 : 0, ...kit.all, ...extra });
  });
}
const VEL = { x: 1, o: 0.7, '.': 0.38 };
export function kitBeat(kit) {
  const notes = [];
  let steps = 16;
  for (const [pad, line] of Object.entries(kit.beat)) {
    steps = Math.max(steps, line.length);
    [...line].forEach((ch, s) => { if (VEL[ch]) notes.push({ pad: Number(pad), at: s * T16, note: 0, vel: VEL[ch], len: T16 }); });
  }
  return { bars: Math.ceil(steps / 16), notes };
}

export function newProject(kitId = 'analog', { beat = true } = {}) {
  const kit = KITS.find(k => k.id === kitId) || KITS[0];
  const clips = Array.from({ length: CLIPS }, () => emptyClip(1));
  if (beat) clips[0] = kitBeat(kit);
  return {
    version: VERSION, name: 'New beat', kit: kit.id, bpm: kit.bpm, swing: kit.swing, bank: 0, selected: 0, clip: 0, clips,
    song: [0], songMode: false,
    pads: [...kitPads(kit), ...BANK_B.map(e => { const [f, x] = entry(e); return libraryPad(f, { c: byFile(f).cat === 'Notes' ? 6 : 5, ...x }); })],
    mix: { delayTime: '1/8.', delayFeedback: 0.35, reverbSize: 0.4, glue: 0.35, volume: 0.85 },
  };
}

const num = (v, lo, hi, d) => (typeof v === 'number' && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
// A stored or opened project, made safe to play: missing fields filled in, everything else held in range.
export function upgrade(p) {
  const base = newProject();
  if (!p || typeof p !== 'object' || !Array.isArray(p.pads)) return base;
  const pads = Array.from({ length: PADS }, (_, i) => {
    const q = p.pads[i];
    if (!q || typeof q !== 'object') return blankPad();
    const d = blankPad(), src = q.src?.lib && byFile(q.src.lib) ? { lib: q.src.lib } : typeof q.src?.user === 'string' ? { user: q.src.user } : null;
    return {
      name: String(q.name ?? '').slice(0, 24), src, c: num(q.c, 0, 6, d.c) | 0, start: num(q.start, 0, 1e9, 0), end: q.end == null ? null : num(q.end, 1, 1e9, null),
      root: num(q.root, 0, 127, 60), fine: num(q.fine, -100, 100, 0), pitch: num(q.pitch, -24, 24, 0), reverse: !!q.reverse,
      gain: num(q.gain, 0, 1, d.gain), pan: num(q.pan, -1, 1, 0), attack: num(q.attack, 0, 1, 0), release: num(q.release, 0.005, 2, d.release),
      decay: num(q.decay, 0, 1, 1), punch: num(q.punch, 0, 1, 0), drive: num(q.drive, 0, 1, 0), filter: num(q.filter, -1, 1, 0), reso: num(q.reso, 0, 1, d.reso),
      hold: !!q.hold, choke: num(q.choke, 0, 4, 0) | 0, delay: num(q.delay, 0, 1, 0), reverb: num(q.reverb, 0, 1, 0), mute: !!q.mute, solo: !!q.solo,
    };
  });
  const clips = Array.from({ length: CLIPS }, (_, i) => {
    const c = p.clips?.[i];
    if (!c || !Array.isArray(c.notes)) return emptyClip(1);
    const bars = Math.round(num(c.bars, 1, MAX_BARS, 1));
    return { bars, notes: c.notes.filter(n => n && n.pad >= 0 && n.pad < PADS && n.at >= 0 && n.at < bars * BAR)
      .map(n => ({ pad: n.pad | 0, at: Math.round(n.at), note: num(n.note, -48, 48, 0), vel: num(n.vel, 0.02, 1, 0.9), len: Math.round(num(n.len, 1, MAX_BARS * BAR, T16)) })) };
  });
  const song = (Array.isArray(p.song) ? p.song : []).filter(i => Number.isInteger(i) && i >= 0 && i < CLIPS).slice(0, 64);
  const m = p.mix || {};
  return {
    version: VERSION, name: String(p.name || 'New beat').slice(0, 40), kit: KITS.some(k => k.id === p.kit) ? p.kit : base.kit,
    bpm: num(p.bpm, 40, 240, 90), swing: num(p.swing, 0, 0.6, 0), bank: p.bank ? 1 : 0, selected: num(p.selected, 0, PADS - 1, 0) | 0,
    clip: num(p.clip, 0, CLIPS - 1, 0) | 0, clips, song: song.length ? song : [0], songMode: !!p.songMode, pads,
    mix: { delayTime: typeof m.delayTime === 'string' ? m.delayTime : '1/8.', delayFeedback: num(m.delayFeedback, 0, 0.9, 0.35), reverbSize: num(m.reverbSize, 0, 1, 0.4), glue: num(m.glue, 0, 1, 0.35), volume: num(m.volume, 0, 1.2, 0.85) },
  };
}

export const userAudio = p => [...new Set(p.pads.map(pad => pad.src?.user).filter(Boolean))];

// .modkit file: "MODKIT01", a u32 length, the JSON (the project and its list of audio), then each recording's
// channels as little-endian Float32, in list order. The same shape as mõdSämpler's.
const MAGIC = 'MODKIT01';
export function pack(project, audio) {
  const list = userAudio(project).filter(id => audio[id]).map(id => ({ id, rate: audio[id].rate, frames: audio[id].channels[0].length, channels: audio[id].channels.length }));
  const json = new TextEncoder().encode(JSON.stringify({ project, audio: list }));
  const buf = new ArrayBuffer(12 + json.length + list.reduce((n, a) => n + a.frames * a.channels * 4, 0));
  const bytes = new Uint8Array(buf), view = new DataView(buf);
  for (let i = 0; i < 8; i++) bytes[i] = MAGIC.charCodeAt(i);
  view.setUint32(8, json.length, true);
  bytes.set(json, 12);
  let at = 12 + json.length;
  for (const a of list) for (const ch of audio[a.id].channels) for (let i = 0; i < a.frames; i++, at += 4) view.setFloat32(at, ch[i], true);
  return buf;
}
export function unpack(buf) {
  const bytes = new Uint8Array(buf), view = new DataView(buf), bad = () => new Error('This is not a mõdKït project file.');
  if (bytes.length < 12 || String.fromCharCode(...bytes.slice(0, 8)) !== MAGIC) throw bad();
  const length = view.getUint32(8, true);
  if (12 + length > bytes.length) throw bad();
  const head = JSON.parse(new TextDecoder().decode(bytes.slice(12, 12 + length)));
  let at = 12 + length;
  const audio = {};
  for (const a of head.audio || []) {
    if (!(a.channels === 1 || a.channels === 2) || !(a.frames > 0) || at + a.frames * a.channels * 4 > bytes.length) throw bad();
    audio[a.id] = { rate: a.rate, channels: Array.from({ length: a.channels }, () => {
      const ch = new Float32Array(a.frames);
      for (let i = 0; i < a.frames; i++, at += 4) ch[i] = view.getFloat32(at, true);
      return ch;
    }) };
  }
  return { project: upgrade(head.project), audio };
}
