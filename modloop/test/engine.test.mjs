import test from 'node:test';
import assert from 'node:assert/strict';
import { Looper } from '../engine.js';
import { groove, wav } from '../audio.js';

function setup(bpm = 137, rate = 44100) {
  const engine = new Looper(rate, 8, bpm);
  const bar = engine.clock.bar;
  const send = (type, data = {}) => engine.command({ type, index: 0, grid: 4, delay: 0, ...data });
  const run = (frames, dry = 0) => {
    const left = new Float32Array(frames), right = new Float32Array(frames);
    engine.render(typeof dry === 'number' ? new Float32Array(frames).fill(dry) : dry, left, right);
    return { left, right };
  };
  const rec = (bars = 1, data = {}) => send('record', { data: new Float32Array(bar * bars), ...data });
  return { engine, send, bar, run, rec, tracks: engine.tracks };
}
const nonzero = data => data.reduce((n, sample) => n + (sample !== 0), 0);

test('count-in can be skipped, recording begins at the first frame', () => {
  const { engine, bar, rec, run, tracks } = setup();
  rec(1, { countIn: false });
  assert.equal(engine.clock.position, 0);
  run(bar, .125);
  assert.ok(tracks[0].clip.samples.every(x => x === .125));
});

test('count-in, exact boundaries and phase across different lengths at 137 BPM', () => {
  const { engine, bar, run, rec, tracks } = setup();
  assert.equal(bar, 77255);
  rec();
  assert.equal(engine.state().tracks[0].state, 'armed');
  run(bar, .6);
  assert.equal(engine.state().tracks[0].state, 'record');
  assert.equal(nonzero(run(bar, .25).left), 0);
  assert.equal(tracks[0].clip.samples.length, bar);
  assert.equal(engine.state().tracks[0].recorded, true);
  assert.ok(tracks[0].clip.samples.every(x => x === .25));
  assert.equal(run(391).left[300].toFixed(2), '0.20');
  rec(4, { index: 1 });
  run(bar - 391, .6);
  run(4 * bar, .125);
  assert.ok(tracks[1].clip.samples.every(x => x === .125));
  run(12 * bar);
  assert.deepEqual(engine.state().tracks.slice(0, 2).map(t => t.fraction), [0, 0]);
  assert.equal(run(400).left[399].toFixed(2), '0.30');
});

test('overdub is a separate one-cycle take, cancel and undo restore every sample', () => {
  const { bar, run, rec, tracks, send } = setup();
  rec(2); run(bar); run(bar * 2, .25);
  const original = tracks[0].clip;
  run(33); rec(2); run(2 * bar, .5); send('cancel');
  assert.equal(tracks[0].clip, original);
  rec(2); run(bar - 33); run(bar, .5); run(bar, .25);
  assert.equal(tracks[0].clip.samples[0], .5);
  assert.equal(tracks[0].clip.samples[bar], .75);
  send('undo');
  assert.equal(tracks[0].clip, original);
  assert.ok(original.samples.every(x => x === .25));
  send('clear'); assert.equal(tracks[0].clip, null);
  send('undo'); assert.equal(tracks[0].clip, original);
});

test('input offset preserves the first transient on the very first wrap', () => {
  const { bar, run, rec, tracks } = setup();
  rec(1, { delay: 1000 }); run(bar + 1000);
  run(200, .5); run(bar - 1200);
  const { left } = run(1000);
  assert.ok(left[150] > .39);
  assert.equal(nonzero(tracks[0].clip.samples), 200);
});

test('click never enters captured PCM, other output or WAV at 48 kHz', () => {
  const { bar, run, rec, tracks, send } = setup(107, 48000);
  const settings = route => send('settings', { bpm: 107, route, click: true, clickLevel: 1 });
  settings('left'); rec(); run(bar);
  const { left, right } = run(bar);
  assert.ok(nonzero(left) > 8000);
  assert.equal(nonzero(right), 0);
  assert.equal(nonzero(tracks[0].clip.samples), 0);
  const file = wav([{ ...tracks[0], samples: tracks[0].clip.samples }], 48000);
  assert.equal(nonzero(new Int16Array(file, 44)), 0);
  assert.equal(new DataView(file).getUint32(24, true), 48000);
  settings('right'); rec(); run(bar, .25);
  const flipped = run(bar);
  assert.deepEqual(flipped.right, left);
  assert.ok(nonzero(flipped.left) > .99 * bar);
  send('mix', { level: 1, mute: true, solo: false });
  assert.equal(nonzero(run(bar).left.slice(200)), 0);
});

test('per-pad stop, restart and cancellation quantize to the selected grid', () => {
  const { bar, run, send, engine, rec, tracks } = setup();
  rec(); run(2 * bar, .25); run(77);
  send('launch'); send('launch');
  assert.equal(tracks[0].queued, null);
  send('launch', { grid: 1 });
  assert.equal(tracks[0].queued, bar + Math.round(bar / 4));
  run(bar); assert.equal(tracks[0].active, false);
  send('launch', { grid: 0 }); run(1);
  assert.equal(tracks[0].active, true);
  rec(); send('stop'); run(bar);
  assert.equal(engine.take, null);
  assert.equal(tracks[0].active, false);
  assert.equal(engine.clock.position, 0);
  send('play'); run(512);
  assert.equal(tracks[0].active, true);
});

test('a tempo change after clearing cannot restore an off-grid take', () => {
  const { engine, run, rec, bar, send, tracks } = setup();
  rec(); run(2 * bar, .25);
  send('stop'); send('clear');
  assert.ok(engine.past.length);
  send('settings', { bpm: 110, click: false, route: 'both', clickLevel: 1 });
  send('undo');
  assert.equal(tracks[0].clip, null);
  assert.equal(engine.clock.bpm, 110);
});

test('demo, solo and WAV repeat the short part without exporting muted parts', () => {
  const { bar, send, run, tracks, engine } = setup(112, 48000);
  const parts = groove(48000, bar);
  send('demo', { parts });
  assert.equal(engine.state().tracks.some(t => t.recorded), false);
  assert.deepEqual(parts.map(p => p.clip.samples.length / bar), [2, 4, 4, 1]);
  const { left, right } = run(bar * 4);
  assert.deepEqual(left, right);
  assert.ok(nonzero(left) > bar);
  assert.equal(left.filter(x => Math.abs(x) >= 1).length, 0);
  const mix = () => wav(tracks.map(t => ({ ...t, samples: t.clip?.samples })), 48000);
  assert.equal(mix().byteLength, 44 + bar * 8);
  send('mix', { index: 5, level: 1, solo: true, mute: false });
  assert.equal(mix().byteLength, 44 + bar * 2);
  send('mix', { index: 5, level: 1, solo: true, mute: true });
  assert.equal(mix(), null);
  assert.equal(nonzero(run(500).left.slice(200)), 0);
  send('reset'); assert.ok(tracks.every(t => !t.clip));
});
