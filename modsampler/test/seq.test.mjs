import test from 'node:test';
import assert from 'node:assert/strict';
import * as seq from '../seq.js';

test('swing delays every second 16th', () => {
  assert.equal(seq.stepOffset(0, 120, 0.5), 0);
  assert.equal(seq.stepOffset(1, 120, 0.5), 0.125 + 0.0625);
  assert.equal(seq.stepOffset(2, 120, 0.5), 0.25);
});

test('toggle, write and clear', () => {
  let p = { bars: 1, notes: [] };
  p = seq.toggle(p, 3, 4);
  assert.ok(seq.has(p, 3, 4));
  p = seq.write(p, { pad: 3, step: 4, note: 7, vel: 0.5 });
  assert.equal(p.notes.length, 1);
  assert.equal(p.notes[0].note, 7);
  p = seq.toggle(p, 3, 4);
  assert.equal(p.notes.length, 0);
  p = seq.clearPad(seq.toggle(seq.toggle(p, 1, 0), 2, 0), 1);
  assert.deepEqual(p.notes.map(n => n.pad), [2]);
});

test('resize repeats a shorter pattern and drops notes past a shorter end', () => {
  const p = { bars: 1, notes: [{ pad: 0, step: 0, note: 0, vel: 1, len: 1 }, { pad: 1, step: 12, note: 0, vel: 1, len: 1 }] };
  const two = seq.resize(p, 2);
  assert.deepEqual(two.notes.map(n => n.step).sort((a, b) => a - b), [0, 12, 16, 28]);
  const back = seq.resize({ ...two, notes: [...two.notes, { pad: 2, step: 20, note: 0, vel: 1, len: 1 }] }, 1);
  assert.deepEqual(back.notes.map(n => n.step).sort((a, b) => a - b), [0, 12]);
});

test('quantize lands on the nearest step and wraps at the end', () => {
  const p = { bars: 1, notes: [] };
  assert.equal(seq.quantize(0.13, p, 120, 0), 1);
  assert.equal(seq.quantize(0.19, p, 120, 0.5), 1);
  assert.equal(seq.quantize(1.99, p, 120, 0), 0);
});

test('songEvents chain patterns in order with the right offsets', () => {
  const a = { bars: 1, notes: [{ pad: 0, step: 0, note: 0, vel: 1, len: 1 }] };
  const b = { bars: 2, notes: [{ pad: 1, step: 16, note: 2, vel: 0.5, len: 4 }] };
  const { events, seconds } = seq.songEvents([a, b], [0, 1, 0], { bpm: 120, swing: 0, rootOf: i => 60 + i });
  assert.equal(seconds, 2 + 4 + 2);
  assert.deepEqual(events.map(e => [e.time, e.index, e.note]), [[0, 0, 60], [4, 1, 63], [6, 0, 60]]);
  assert.equal(events[1].hold, 0.5);
});

test('sliceRun puts each slice where it began', () => {
  const p = seq.sliceRun([16, 17, 18, 19], [0, 0.25, 0.5, 0.75], 1);
  assert.deepEqual(p.notes.map(n => [n.pad, n.step, n.len]), [[16, 0, 4], [17, 4, 4], [18, 8, 4], [19, 12, 4]]);
});
