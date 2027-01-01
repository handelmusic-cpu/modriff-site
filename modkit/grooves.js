// Grooves: a clip kept under a name, to put in any clip of any project. It keeps what the drum kits and percussion
// kits play and which kits they were, not levels or sounds. Pure but for `shelf`, where a person's own are kept.
import { BAR, clipTicks } from './notes.js';
import { flat, movedLanes } from './lanes.js';
import { kitById } from './packs.js';
import { tidyNotes, MAX_KITS } from './project.js';

// The families mõdRïff's Groove list is sorted by.
export const STYLES = ['Rock & Pop', 'Funk & Hip Hop', 'Electronic', 'Latin & World', 'Jazz', 'Waltz & 6/8'];

// What the clip plays as a groove, or null when no kit from the list has a hit in it. Pads you filled yourself and the
// Keys & extras kit are left out: their sixteen pads mean nothing in another project.
export function grooveFrom(p, name, style) {
  const clip = flat(p.clips[p.clip], p.swing), parts = [];
  p.kits.forEach((k, at) => {
    const notes = clip.notes.filter(n => n.pad >> 4 === at).map(n => ({ ...n, pad: n.pad & 15 }));
    if (kitById(k.id) && notes.length) parts.push({ kit: k.id, notes: notes.sort((a, b) => a.at - b.at || a.pad - b.pad) });
  });
  return parts.length ? { name, style, bpm: p.bpm, swing: p.swing, bars: clip.bars, parts } : null;
}

// A stored groove made safe to play, or null.
export function tidyGroove(g) {
  if (!g || typeof g.name !== 'string' || !Array.isArray(g.parts)) return null;
  const num = (v, lo, hi, d) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  const bars = Math.round(num(g.bars, 1, 16, 1));
  const parts = g.parts.filter(q => q && kitById(q.kit) && Array.isArray(q.notes)).slice(0, MAX_KITS)
    .map(q => ({ kit: q.kit, notes: tidyNotes(q.notes, bars, 16) })).filter(q => q.notes.length);
  if (!parts.length) return null;
  return { name: g.name.slice(0, 28), style: STYLES.includes(g.style) ? g.style : STYLES[0], bpm: num(g.bpm, 40, 240, 100), swing: num(g.swing, 0, 0.6, 0), bars, parts };
}

// Which of the project's kits plays each part: a drum part goes on the drum kit in view (or the first one), so a groove
// is heard on the sounds you chose. Percussion kits have different drums on their pads, so that part needs its own kit:
// { at, load } says to put it there. `at` is -1 when there is no room.
export function seats(p, g) {
  const taken = new Set(), drum = at => { const k = kitById(p.kits[at]?.id); return !!k && !k.aux; };
  let size = p.kits.length;
  return g.parts.map(({ kit }) => {
    const all = p.kits.map((_, i) => i), aux = kitById(kit).aux;
    const fits = i => !taken.has(i) && (p.kits[i].id === kit || (!aux && drum(i)));
    let at = [p.bank, ...all].find(fits), load = null;
    if (at === undefined) { at = size < MAX_KITS ? size++ : -1; load = kit; }
    taken.add(at);
    return { at, load };
  });
}

// The clip with the groove in it: its kits' own hits are replaced, the others stay, and the groove goes round as many
// times as the clip is long.
export function layGroove(clip, g, places) {
  const rest = clip.notes.filter(n => !places.includes(n.pad >> 4)), loop = g.bars * BAR;
  const lanes = movedLanes(clip, pad => (places.includes(pad >> 4) ? -1 : pad));
  const bars = rest.length || Object.keys(lanes).length ? Math.max(clip.bars, g.bars) : g.bars, end = clipTicks({ bars }), notes = [...rest];
  g.parts.forEach((q, i) => {
    if (places[i] < 0) return;
    for (let from = 0; from < end; from += loop) for (const n of q.notes) if (from + n.at < end) notes.push({ ...n, pad: places[i] * 16 + n.pad, at: from + n.at });
  });
  return { bars, notes, lanes };
}

// Your own, on this device.
const KEY = 'modkit-grooves';
export const shelf = {
  async load() { return JSON.parse(localStorage.getItem(KEY) || '[]').map(tidyGroove).filter(Boolean); },
  async save(g) { localStorage.setItem(KEY, JSON.stringify([g, ...(await this.load()).filter(x => x.name !== g.name)])); },
  async remove(name) { localStorage.setItem(KEY, JSON.stringify((await this.load()).filter(x => x.name !== name))); },
};
