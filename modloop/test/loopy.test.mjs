// Open takes, layers, Catch, scenes, tempo and the whole-loop changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Looper, tempoFor } from '../engine.js';
import { stretch, resample, shapes } from '../dsp.js';
import { wav, cycle } from '../audio.js';
import { spanOf } from '../lanes.js';

const rate = 48000;
const starts = t => [...t.clip.samples.keys()].filter(i => t.clip.samples[i] > .1 && !(t.clip.samples[i - 1] > .1));
function setup(bpm = 120) {
  const e = new Looper(rate, 8, bpm);
  const send = (type, data = {}) => e.command({ type, index: 0, grid: 4, delay: 0, ...data });
  const run = (frames, dry = 0) => {
    const left = new Float32Array(frames), right = new Float32Array(frames);
    e.render(typeof dry === 'function' ? Float32Array.from({ length: frames }, (_, i) => dry(i)) : new Float32Array(frames).fill(dry), left, right);
    return left;
  };
  const open = (data = {}) => send('record', { data: new Float32Array(rate * 60), open: true, ...data });
  const layer = (data = {}) => send('record', { data: new Float32Array(e.tracks[data.index || 0].clip.samples.length), open: true, grid: 0, ...data });
  return { e, c: e.clock, send, run, open, layer, tracks: e.tracks };
}

test('a first loop played freely sets the tempo and is in time with itself', () => {
  for (const [bpm, bars] of [[92.3, 2], [141, 4], [84, 1], [120, 8]]) {
    const { e, c, send, run, open, tracks } = setup(108);
    open({ tempo: true });
    const played = Math.round(240 * rate / bpm * bars);
    run(1000, .25); assert.equal(e.state().loose > 0, true);
    run(played - 1000, .25);
    send('finish');
    assert.ok(Math.abs(c.bpm - bpm) < .05, bpm + ' came out as ' + c.bpm);
    assert.equal(tracks[0].clip.samples.length, bars * c.bar);
    assert.ok(played - bars * c.bar < 16 * bars);
    assert.equal(tracks[0].active, true);
    const now = run(400)[399];
    assert.ok(Math.abs(now - .2) < .01, 'playing at ' + now);   // plays at once, in the loop it just closed
    assert.equal(e.state().tracks[0].bars, bars);
  }
  assert.equal(tempoFor(rate * 2, rate).bpm, 120);
  const { send, run, open, tracks, c } = setup();
  open({ tempo: true }); run(rate * .5, .5); send('finish');
  assert.equal(tracks[0].clip, null); assert.equal(c.running, false);   // a slip of the finger
});

test('a late input still lands in a freely played loop', () => {
  const { send, run, open, tracks, c } = setup();
  open({ tempo: true, delay: 2000 });
  run(2000); run(500, .5); run(4 * rate - 2500); send('finish');
  assert.equal(tracks[0].clip, null);
  run(2100);
  assert.equal(c.bar, 2 * rate);
  const s = tracks[0].clip.samples;
  assert.equal(s[0], .5); assert.equal(s[499], .5); assert.equal(s[500], 0);
});

test('later open takes close on a whole bar, early or a little late', () => {
  const { e, c, send, run, open, tracks } = setup();
  send('settings', { bpm: 120, click: true, route: 'both', clickLevel: 0 });
  open({ countIn: false }); run(2.6 * c.bar, .1); send('finish');
  assert.equal(e.state().tracks[0].state, 'record');
  run(.4 * c.bar + 1, .1);
  assert.equal(tracks[0].clip.samples.length, 3 * c.bar);
  assert.ok(tracks[0].clip.samples.every(x => Math.abs(x - .1) < 1e-6));
  run(c.bar - 1);
  open({ index: 1 }); run(2.1 * c.bar, .1); send('finish');
  assert.equal(tracks[1].clip.samples.length, 2 * c.bar);
  assert.equal(tracks[1].origin % c.bar, 0);
  assert.equal(spanOf(e.state().tracks), 6);
  assert.equal(wav(tracks.map(t => ({ ...t, samples: t.clip?.samples })), rate).byteLength, 44 + 12 * c.bar);
  assert.equal(cycle([3, 5, 7], 64), 7);
});

test('an overdub goes round until the tap, and Undo takes off one layer at a time', () => {
  const { e, c, send, run, layer, tracks } = setup();
  send('record', { data: new Float32Array(c.bar), countIn: false }); run(c.bar, .1);
  const first = tracks[0].clip;
  run(5000); layer();
  assert.equal(e.state().tracks[0].state, 'overdub');
  const passes = [];
  for (let n = 0; n < 3; n++) {
    const { spare } = e.state(); passes.push(spare.pass);
    send('spare', { pass: spare.pass, data: new Float32Array(spare.frames) });
    run(c.bar, .1);
  }
  assert.equal(new Set(passes).size, 3);
  run(10000, .1);
  const origin = tracks[0].origin;
  send('finish'); run(200);
  assert.equal(e.take, null);
  const s = tracks[0].clip.samples, near = (i, v) => assert.ok(Math.abs(s[i] - v) < 1e-5, i + ': ' + s[i]);
  near(4999, .4); near(5000, .5); near(14900, .5); near(15200, .4); near(c.bar - 1, .4);
  assert.equal(tracks[0].origin, origin);
  for (const v of [.4, .3, .2]) { send('undo'); assert.ok(Math.abs(tracks[0].clip.samples[20000] - v) < 1e-5); }
  send('undo'); assert.equal(tracks[0].clip, first);
  for (let i = 0; i < 4; i++) send('redo');
  assert.equal(tracks[0].clip.samples, s);
  assert.equal(tracks[0].active, true);
});

test('a silent pass is not a layer', () => {
  const { e, c, send, run, layer, tracks } = setup();
  send('record', { data: new Float32Array(c.bar), countIn: false }); run(c.bar, .1);
  const first = tracks[0].clip;
  layer(); run(3.5 * c.bar); send('finish'); run(300);
  assert.equal(tracks[0].clip, first); assert.equal(e.past.length, 1); assert.equal(e.take, null);
});

test('Catch keeps the bars just played, to the sample, running or not', () => {
  for (const delay of [0, 1500]) {
    const { e, c, send, run, tracks } = setup();
    send('listen', { data: new Float32Array(rate * 20) });
    send('play');
    const at = []; let pos = 0;
    const play = frames => run(frames, i => { const p = pos + i - delay; return p >= 0 && p % c.bar >= 777 && p % c.bar < 1077 ? .5 : 0; }) && (pos += frames);
    play(Math.round(3.1 * c.bar));
    send('catch', { data: new Float32Array(2 * c.bar), bars: 2, delay }); play(1);
    assert.deepEqual(starts(tracks[0]), [777, c.bar + 777]);
    assert.equal(tracks[0].origin, 3 * c.bar);
    // Just before the line: that bar counts too, once it is over.
    play(Math.round(.75 * c.bar));
    send('catch', { index: 1, data: new Float32Array(c.bar), bars: 1, delay });
    assert.equal(tracks[1].clip, null);
    play(Math.round(.3 * c.bar));
    assert.deepEqual(starts(tracks[1]), [777]);
    assert.equal(tracks[1].origin, 4 * c.bar);
    assert.equal(e.caught, null);
  }
  const { c, send, run, tracks } = setup();
  send('listen', { data: new Float32Array(rate * 20) });
  run(3 * c.bar, i => i >= 2 * c.bar + 5 && i < 2 * c.bar + 305 ? .5 : 0);
  send('catch', { data: new Float32Array(c.bar), bars: 1 });
  assert.equal(tracks[0].clip.samples[5], .5); assert.equal(tracks[0].clip.samples[4], 0); assert.equal(c.running, true);
});

test('a scene changes every pad on the same bar', () => {
  const { e, c, send, run, tracks } = setup();
  for (let i = 0; i < 3; i++) Object.assign(tracks[i], { clip: { samples: new Float32Array(c.bar).fill(.1), peaks: new Float32Array(192) } });
  const active = () => tracks.slice(0, 3).map(t => +t.active).join('');
  const scene = on => send('scene', { on: [...on].map(x => x === '1').concat(Array(5).fill(false)) });
  scene('110'); assert.equal(active(), '110');
  run(100); scene('011'); assert.equal(active(), '110');
  run(c.bar - 100); assert.equal(active(), '110');
  run(1); assert.equal(active(), '011');
  assert.equal(tracks[2].origin, c.bar);
  scene('000'); run(c.bar); assert.equal(active(), '011');   // nothing in it: nothing happens
  assert.equal(e.state().tracks[0].state, 'stopped');
});

test('a new tempo keeps every loop where it was in the bar', () => {
  const { e, c, send, run, tracks } = setup();
  for (let i = 0; i < 2; i++) Object.assign(tracks[i], { clip: { samples: new Float32Array(c.bar * (i + 1)), peaks: new Float32Array(192) } });
  send('play'); run(2.5 * c.bar);
  const bar = Math.round(rate * 240 / 90), before = e.state();
  const clips = tracks.map(t => t.clip && { samples: new Float32Array(t.clip.samples.length / c.bar * bar), peaks: t.clip.peaks });
  send('retime', { was: before.rev - 1, bar, bpm: 90, clips }); assert.equal(c.bpm, 120);
  send('retime', { was: before.rev, bar, bpm: 90, clips }); assert.equal(c.bpm, 90);
  const after = e.state();
  after.tracks.slice(0, 2).forEach((t, i) => { assert.equal(t.bars, i + 1); assert.ok(Math.abs(t.fraction - before.tracks[i].fraction) < 1e-4); });
  send('regrid', { by: .5 }); assert.equal(c.bpm, 90);          // half a bar is not a loop
  send('regrid', { by: 2 }); assert.equal(c.bpm, 180); assert.equal(e.state().tracks[0].bars, 2);
  send('regrid', { by: 2 }); assert.equal(c.bpm, 180);          // 360 is past the fastest
});

test('the built-in sounds are recorded on the same frame as the microphone', () => {
  const { e, c, send, run, tracks } = setup();
  send('sounds', { sounds: [Float32Array.of(.5)] });
  send('record', { data: new Float32Array(c.bar), delay: 900, countIn: false });
  run(100); send('hit', { sound: 0 });
  assert.equal(run(900)[0], .5);                                // heard at once
  run(200, .25); run(c.bar);
  const s = tracks[0].clip.samples;
  assert.equal(s[100], .75);                                    // both: the mic heard it 900 later
  assert.equal(s[99], 0);
});

test('stretching keeps pitch, length and the beat; reversing and speed do what they say', () => {
  const n = rate * 2, tone = Float32Array.from({ length: n }, (_, i) => .5 * Math.sin(2 * Math.PI * 220 * i / rate));
  const hz = d => { let z = 0; for (let i = 1; i < d.length; i++) z += d[i - 1] < 0 && d[i] >= 0; return z * rate / d.length; };
  for (const by of [.8, .93, 1.1, 1.4]) {
    const out = stretch(tone, Math.round(n * by), rate);
    assert.equal(out.length, Math.round(n * by));
    assert.ok(Math.abs(hz(out) - 220) < 4, by + ': ' + hz(out));
    const rms = Math.sqrt(out.reduce((a, v) => a + v * v, 0) / out.length);
    assert.ok(Math.abs(rms - .3535) < .03, by + ' level ' + rms);
    let jump = 0; for (let i = 0; i < out.length; i++) jump = Math.max(jump, Math.abs(out[i] - out[(i + 1) % out.length]));
    assert.ok(jump < .05, by + ' jump ' + jump);                // the seam too
  }
  // Hits on four beats stay on the beat.
  const hits = new Float32Array(n);
  for (let b = 0; b < 4; b++) for (let i = 0; i < 2000; i++) hits[b * n / 4 + 200 + i] = Math.sin(i * .2) * Math.exp(-i / 300);
  const slow = stretch(hits, n * 1.25, rate);
  for (let b = 0; b < 4; b++) {
    const from = b * slow.length / 4;
    let first = slow.subarray(from, from + slow.length / 4).findIndex(v => Math.abs(v) > .2);
    assert.ok(Math.abs(first - 250) < rate * .012, 'beat ' + b + ' at ' + first);
  }
  const up = shapes.pitch(tone, rate, 12);
  assert.equal(up.length, n); assert.ok(Math.abs(hz(up) - 440) < 6);
  assert.ok(Math.abs(hz(resample(tone, n / 2)) - 440) < 2);
  assert.equal(shapes.reverse(hits)[n - 1 - 205], hits[205]);
});
