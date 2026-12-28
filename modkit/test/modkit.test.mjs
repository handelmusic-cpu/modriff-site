// node --test modkit/test/modkit.test.mjs : clips, the tempo guess, kits and the project file.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as N from '../notes.js';
import { KITS, BANK_B, LIBRARY, byFile } from '../library.js';
import { newProject, upgrade, pack, unpack, kitBeat, PADS } from '../project.js';
import { packPads, packSeq, PAD_FIELDS } from '../wire.js';

test('swing maps ticks to beats and back', () => {
  for (const s of [0, 0.2, 0.55]) for (let t = 0; t < 400; t += 5) assert.ok(Math.abs(N.beatToTick(N.tickToBeat(t, s), s) - t) < 1e-9);
});
test('a hit just ahead of the loop lands on beat 1 of the next time round', () => {
  assert.deepEqual(N.placeHit(3.98, N.emptyClip(1), 0, 24), { at: 0, pass: 1 });
  assert.deepEqual(N.placeHit(-0.01, N.emptyClip(1), 0, 0), { at: 383, pass: -1 });
});
test('a block of notes stops at the edge and keeps its shape', () => {
  const c = N.emptyClip(1), a = N.add(c, { pad: 0, at: 24 }), b = N.add(c, { pad: 1, at: 96 });
  N.moveBy(c, [a, b], -200);
  assert.deepEqual([a.at, b.at], [0, 72]);
});
test('repeat grows the clip', () => {
  const c = N.emptyClip(1);
  for (let i = 0; i < 4; i++) N.add(c, { pad: 0, at: i * 96 });
  assert.equal(N.duplicate(c, [...c.notes]).length, 4);
  assert.equal(c.bars, 2);
});
test('the tempo of loose playing is found', () => {
  for (const bpm of [78, 96, 124]) {
    const jitter = [0.004, -0.006, 0.003, -0.002, 0.005, -0.004, 0.002, 0];
    const hits = [0, 2, 4, 6, 8, 10, 12, 14].map((s, i) => ({ pad: i % 2 ? 2 : 0, note: 0, vel: 1, len: 0.1, time: s * 15 / bpm + jitter[i] }));
    const r = N.clipFromHits(hits, { prefer: 95, grid: 24 });
    assert.ok(Math.abs(r.bpm - bpm) <= 1.5, bpm + ' heard as ' + r.bpm);
    assert.deepEqual(r.clip.notes.map(n => n.at), hits.map((_, i) => i * 48));
  }
});
test('every kit is whole and its files are here', () => {
  const file = e => (Array.isArray(e) ? e[0] : e);
  for (const k of KITS) { assert.equal(k.pads.length, 16, k.id); for (const e of k.pads) assert.ok(byFile(file(e)), k.id + ' ' + file(e)); assert.ok(kitBeat(k).notes.length > 10); }
  for (const e of BANK_B) assert.ok(byFile(file(e)));
  for (const s of LIBRARY) assert.ok(fs.existsSync(new URL('../sounds/' + s.file, import.meta.url)), s.file);
});
test('a project survives its file, and a damaged one is made safe', () => {
  const p = newProject('dust');
  p.pads[3].src = { user: 'x' };
  const got = unpack(pack(p, { x: { rate: 44100, channels: [Float32Array.of(0.5, -0.5)] } }));
  assert.deepEqual(got.project, upgrade(p));
  assert.deepEqual([...got.audio.x.channels[0]], [0.5, -0.5]);
  assert.throws(() => unpack(new ArrayBuffer(40)));
  const bad = upgrade({ pads: [{ gain: 'x', pitch: 900 }], clips: [{ bars: 99, notes: [{ pad: 99, at: 0 }, null] }] });
  assert.equal(bad.pads.length, PADS); assert.equal(bad.pads[0].pitch, 24); assert.equal(bad.clips[0].notes.length, 0);
  assert.equal(packPads(bad.pads, () => 1).length, PADS * PAD_FIELDS);
  assert.ok(packSeq({ ...bad, click: false }).every(Number.isFinite));
});
