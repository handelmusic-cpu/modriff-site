import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { defaultProject, upgrade, pack, unpack, userAudio, PADS } from '../project.js';
import { LIBRARY, FACTORY } from '../library.js';

const here = new URL('..', import.meta.url);

test('the default project opens with 16 sounds on bank A and a demo pattern', () => {
  const p = defaultProject();
  assert.equal(p.pads.length, PADS);
  assert.equal(p.pads.slice(0, 16).filter(x => x.src).length, 16);
  assert.equal(p.pads.slice(16).filter(x => x.src).length, 0);
  assert.ok(p.patterns[0].notes.length > 20);
  assert.ok(p.patterns[0].notes.every(n => p.pads[n.pad].src));
});

test('every library sound is shipped and has its licence row', () => {
  const csv = readFileSync(new URL('sounds/SOURCES.csv', here), 'utf8');
  for (const s of LIBRARY) {
    assert.ok(existsSync(new URL('sounds/' + s.file, here)), s.file);
    const row = csv.split('\n').find(l => l.startsWith('samples/' + s.file + ','));
    assert.ok(row, 'row for ' + s.file);
    assert.match(row, /CC0 1\.0|original work of the project owner/);
    assert.match(row, /VERIFIED/);
  }
  for (const [file] of FACTORY) assert.ok(LIBRARY.some(s => s.file === file), file);
});

test('upgrade fills in a partial save', () => {
  const p = upgrade({ bpm: 120, pads: [{ name: 'X', src: { user: 'a' } }], patterns: [{ bars: 3, notes: [] }] });
  assert.equal(p.bpm, 120);
  assert.equal(p.pads[0].name, 'X');
  assert.equal(p.pads[0].release, 0.08);
  assert.equal(p.pads[1].src, null);
  assert.equal(p.patterns[0].bars, 1, 'a bad pattern becomes an empty one');
  assert.equal(p.mix.volume, 0.8);
  assert.deepEqual(userAudio(p), ['a']);
});

test('a project file carries the project and its recordings', () => {
  const p = defaultProject();
  p.pads[20] = { ...p.pads[20], name: 'Voice', src: { user: 'v1' } };
  p.pads[21] = { ...p.pads[21], name: 'Voice 2', src: { user: 'v1' }, start: 100 };
  const audio = { v1: { rate: 48000, channels: [Float32Array.from([0, 0.25, -0.5]), Float32Array.from([1, 0, -1])] }, unused: { rate: 1, channels: [new Float32Array(1)] } };
  const back = unpack(pack(p, audio));
  assert.deepEqual(back.project.pads[21], p.pads[21]);
  assert.deepEqual(Object.keys(back.audio), ['v1']);
  assert.deepEqual([...back.audio.v1.channels[1]], [1, 0, -1]);
  assert.equal(back.audio.v1.rate, 48000);
  assert.throws(() => unpack(new ArrayBuffer(20)), /not a mõdSämpler project/);
});
