// The project: everything but the audio itself. Pure, so it is tested in node.
import { FACTORY, byFile } from './library.js';

export const PADS = 32;          // two banks of 16
export const PATTERNS = 8;
export const VERSION = 1;

export function blankPad() {
  return {
    name: '', src: null, start: 0, end: null, root: 60, fine: 0, pitch: 0, reverse: false,
    gain: 0.8, pan: 0, attack: 0, release: 0.08, filter: 'off', cutoff: 0.7, reso: 0.1,
    mode: 'oneshot', mono: false, delay: 0, reverb: 0, mute: false, solo: false,
  };
}

export function libraryPad(file, extra = {}) {
  const s = byFile(file);
  return { ...blankPad(), name: s.name, src: { lib: file }, root: s.root ?? 60, ...extra };
}

// Pattern 1 as the page opens: a beat on bank A, with a kalimba figure, so Play does something.
function demo() {
  const notes = [];
  const add = (pad, steps, note = 0, vel = 0.9, len = 1) => steps.forEach(step => notes.push({ pad, step, note, vel, len }));
  add(0, [0, 7, 10, 16, 23, 26]);
  add(1, [4, 12, 20, 28]);
  add(2, [0, 2, 4, 6, 8, 10, 12, 16, 18, 20, 22, 24, 26, 28], 0, 0.55);
  add(3, [14, 30], 0, 0.6);
  add(7, [3, 11, 19, 27], 0, 0.5);
  [[0, 0], [3, 3], [6, 7], [10, 10], [16, 5], [19, 3], [22, 0], [26, -2]].forEach(([step, note]) => add(8, [step], note, 0.75));
  add(13, [0, 6], 0, 0.85, 3);
  add(13, [16, 22], -4, 0.85, 3);
  return { bars: 2, notes };
}

export function defaultProject() {
  const pads = Array.from({ length: PADS }, blankPad);
  FACTORY.forEach(([file, extra], i) => { pads[i] = libraryPad(file, extra); });
  const patterns = Array.from({ length: PATTERNS }, () => ({ bars: 1, notes: [] }));
  patterns[0] = demo();
  return {
    version: VERSION, bpm: 96, swing: 0.12, bank: 0, selected: 0, pattern: 0,
    patterns, song: [0], songMode: false, pads,
    mix: { delayTime: '8d', delayFeedback: 0.35, delayTone: 0.5, reverbSize: 0.45, reverbLevel: 0.9, comp: 0.3, volume: 0.8 },
  };
}

// Fill in anything a stored project lacks (a newer page reading an older save), and drop what it doesn't know.
export function upgrade(p) {
  const base = defaultProject();
  if (!p || typeof p !== 'object') return base;
  const pads = Array.from({ length: PADS }, (_, i) => ({ ...blankPad(), ...(p.pads?.[i] || (p.pads ? {} : base.pads[i])) }));
  const patterns = Array.from({ length: PATTERNS }, (_, i) => {
    const q = p.patterns?.[i];
    return q && [1, 2, 4].includes(q.bars) && Array.isArray(q.notes) ? { bars: q.bars, notes: q.notes.filter(n => n.pad < PADS) } : { bars: 1, notes: [] };
  });
  return {
    ...base, ...p, version: VERSION, pads, patterns,
    mix: { ...base.mix, ...(p.mix || {}) },
    song: Array.isArray(p.song) && p.song.length ? p.song.filter(i => i >= 0 && i < PATTERNS) : [0],
  };
}

// The audio ids a project refers to (its own recordings, not library sounds).
export const userAudio = p => [...new Set(p.pads.map(pad => pad.src?.user).filter(Boolean))];

// .modsampler file: "MODSMPL1", a u32 length, the JSON (the project plus the list of audio), then
// each recording's channels as little-endian Float32, in list order.
const MAGIC = 'MODSMPL1';

export function pack(project, audio) {
  const list = userAudio(project).filter(id => audio[id]).map(id => ({
    id, rate: audio[id].rate, frames: audio[id].channels[0].length, channels: audio[id].channels.length,
  }));
  const json = new TextEncoder().encode(JSON.stringify({ project, audio: list }));
  const body = list.reduce((n, a) => n + a.frames * a.channels * 4, 0);
  const buf = new ArrayBuffer(12 + json.length + body);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < 8; i++) bytes[i] = MAGIC.charCodeAt(i);
  new DataView(buf).setUint32(8, json.length, true);
  bytes.set(json, 12);
  let at = 12 + json.length;
  for (const a of list) for (const ch of audio[a.id].channels) {
    const view = new DataView(buf, at, a.frames * 4);
    for (let i = 0; i < a.frames; i++) view.setFloat32(i * 4, ch[i], true);
    at += a.frames * 4;
  }
  return buf;
}

export function unpack(buf) {
  const bytes = new Uint8Array(buf);
  if (bytes.length < 12 || String.fromCharCode(...bytes.slice(0, 8)) !== MAGIC) throw new Error('This is not a mõdSämpler project file.');
  const length = new DataView(buf).getUint32(8, true);
  const head = JSON.parse(new TextDecoder().decode(bytes.slice(12, 12 + length)));
  let at = 12 + length;
  const audio = {};
  for (const a of head.audio) {
    const channels = [];
    for (let c = 0; c < a.channels; c++) {
      const view = new DataView(buf, at, a.frames * 4);
      const ch = new Float32Array(a.frames);
      for (let i = 0; i < a.frames; i++) ch[i] = view.getFloat32(i * 4, true);
      channels.push(ch);
      at += a.frames * 4;
    }
    audio[a.id] = { rate: a.rate, channels };
  }
  return { project: upgrade(head.project), audio };
}
