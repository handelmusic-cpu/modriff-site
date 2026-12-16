// Patterns and songs, as plain data. A pattern is { bars, notes: [{ pad, step, note, vel, len }] }:
// `pad` is the pad's index (0-31), `step` a 16th note from the pattern's start, `note` semitones
// above the pad's root (0 plays it as it is), `vel` 0-1, `len` the steps a hold-mode pad sounds.

export const STEPS_PER_BAR = 16;
export const stepsOf = pattern => pattern.bars * STEPS_PER_BAR;
export const sixteenth = bpm => 15 / bpm;
export const patternSeconds = (pattern, bpm) => stepsOf(pattern) * sixteenth(bpm);

// Swing (0-0.6) pushes every second 16th later by that fraction of a 16th.
export function stepOffset(step, bpm, swing) {
  return step * sixteenth(bpm) + (step % 2 ? swing * sixteenth(bpm) : 0);
}

export const notesAt = (pattern, step) => pattern.notes.filter(n => n.step === step);

export function has(pattern, pad, step) {
  return pattern.notes.some(n => n.pad === pad && n.step === step);
}

// Turn a step on (at the pad's own pitch) or off. Returns a new pattern.
export function toggle(pattern, pad, step, vel = 0.9) {
  if (has(pattern, pad, step)) return { ...pattern, notes: pattern.notes.filter(n => !(n.pad === pad && n.step === step)) };
  return { ...pattern, notes: [...pattern.notes, { pad, step, note: 0, vel, len: 1 }] };
}

// Write a note, replacing whatever that pad had on that step.
export function write(pattern, { pad, step, note = 0, vel = 0.9, len = 1 }) {
  const notes = pattern.notes.filter(n => !(n.pad === pad && n.step === step));
  return { ...pattern, notes: [...notes, { pad, step, note, vel, len }] };
}

export const clearPad = (pattern, pad) => ({ ...pattern, notes: pattern.notes.filter(n => n.pad !== pad) });

// Change a pattern's length. Notes past the new end are dropped; a longer pattern repeats the old one.
export function resize(pattern, bars) {
  const old = stepsOf(pattern), steps = bars * STEPS_PER_BAR;
  let notes = pattern.notes.filter(n => n.step < steps);
  if (steps > old) {
    for (let k = 1; k * old < steps; k++) notes = notes.concat(pattern.notes.map(n => ({ ...n, step: n.step + k * old })).filter(n => n.step < steps));
  }
  return { ...pattern, bars, notes };
}

// The step nearest to `seconds` into a pattern, allowing for swing. Wraps to 0 at the end.
export function quantize(seconds, pattern, bpm, swing) {
  const steps = stepsOf(pattern);
  let best = 0, gap = Infinity;
  for (let s = 0; s <= steps; s++) {
    const d = Math.abs(stepOffset(s, bpm, swing) - seconds);
    if (d < gap) { gap = d; best = s; }
  }
  return best % steps;
}

// Every note a pattern plays from `offset` seconds, as render events.
export function patternEvents(pattern, { bpm, swing, offset = 0, rootOf }) {
  return pattern.notes.map(n => ({
    time: offset + stepOffset(n.step, bpm, swing),
    index: n.pad,
    note: rootOf(n.pad) + n.note,
    vel: n.vel,
    hold: (n.len || 1) * sixteenth(bpm),
  })).sort((a, b) => a.time - b.time);
}

// A song: the chain of pattern numbers, played in order.
export function songEvents(patterns, chain, { bpm, swing, rootOf }) {
  let offset = 0;
  const events = [];
  for (const i of chain) {
    const p = patterns[i];
    if (!p) continue;
    events.push(...patternEvents(p, { bpm, swing, offset, rootOf }));
    offset += patternSeconds(p, bpm);
  }
  return { events, seconds: offset };
}

// The pattern that rebuilds a chopped loop: each slice on the step where it began.
// `starts` are the slices' positions as fractions (0-1) of the loop's length.
export function sliceRun(pads, starts, bars) {
  const steps = bars * STEPS_PER_BAR;
  const notes = [];
  pads.forEach((pad, i) => {
    const step = Math.min(steps - 1, Math.round(starts[i] * steps));
    const next = i + 1 < starts.length ? Math.round(starts[i + 1] * steps) : steps;
    if (!notes.some(n => n.step === step)) notes.push({ pad, step, note: 0, vel: 0.9, len: Math.max(1, next - step) });
  });
  return { bars, notes };
}
