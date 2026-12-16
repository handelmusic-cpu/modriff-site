import test from 'node:test';
import assert from 'node:assert/strict';
import * as dsp from '../dsp.js';

const rate = 44100;
const tone = (hz, seconds, { lead = 0, amp = 0.5, decay = 0 } = {}) => {
  const n = Math.round((lead + seconds) * rate), x = new Float32Array(n), start = Math.round(lead * rate);
  for (let i = start; i < n; i++) { const t = (i - start) / rate; x[i] = amp * Math.sin(2 * Math.PI * hz * t) * Math.exp(-decay * t); }
  return { rate, channels: [x] };
};

test('audibleRange cuts leading and trailing silence, keeping a short lead', () => {
  const s = tone(220, 0.5, { lead: 0.3 });
  const padded = { rate, channels: [Float32Array.from([...s.channels[0], ...new Float32Array(rate / 2)])] };
  const [a, b] = dsp.audibleRange(padded);
  assert.ok(Math.abs(a - 0.3 * rate) < 0.004 * rate + 2, 'start ' + a);
  assert.ok(Math.abs(b - 0.85 * rate) < 0.06 * rate, 'end ' + b);
});

test('tidy normalises to -1 dBFS and returns null for silence', () => {
  const out = dsp.tidy(tone(330, 0.4, { lead: 0.1, amp: 0.1 }));
  assert.ok(Math.abs(dsp.peak(out) - dsp.dbToGain(-1)) < 0.01);
  assert.equal(out.channels[0][0], 0, 'faded in');
  assert.equal(dsp.tidy({ rate, channels: [new Float32Array(rate)] }), null);
});

test('detectPitch names the note of a pitched sound and refuses noise', () => {
  for (const [hz, midi] of [[110, 45], [261.63, 60], [440, 69], [880, 81]]) {
    const p = dsp.detectPitch(tone(hz, 1, { decay: 1.5 }));
    assert.equal(p?.midi, midi, hz + ' Hz');
    assert.ok(Math.abs(p.cents) <= 3);
  }
  const sharp = dsp.detectPitch(tone(440 * Math.pow(2, 0.3 / 12), 1));
  assert.equal(sharp.midi, 69);
  assert.ok(Math.abs(sharp.cents - 30) <= 3, 'cents ' + sharp.cents);
  let seed = 1;
  const noise = new Float32Array(rate);
  for (let i = 0; i < noise.length; i++) { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; noise[i] = seed / 2 ** 32 - 0.5; }
  assert.equal(dsp.detectPitch({ rate, channels: [noise] }), null);
});

test('onsets find each hit of a beat', () => {
  const x = new Float32Array(rate * 2);
  const hits = [0, 0.25, 0.5, 0.875, 1.25, 1.5];
  for (const h of hits) for (let i = 0; i < rate * 0.12; i++) x[Math.round(h * rate) + i] += 0.8 * Math.sin(2 * Math.PI * 150 * i / rate) * Math.exp(-30 * i / rate);
  const found = dsp.onsets({ rate, channels: [x] }, 0.5);
  assert.equal(found.length, hits.length, JSON.stringify(found));
  found.forEach((f, k) => assert.ok(Math.abs(f / rate - hits[k]) < 0.012, `hit ${k} at ${f / rate}`));
});

test('evenCuts and regions split a range', () => {
  assert.deepEqual(dsp.evenCuts(100, 900, 4), [100, 300, 500, 700]);
  assert.deepEqual(dsp.regions([300, 100, 700, 950], 100, 900), [[100, 300], [300, 700], [700, 900]]);
  assert.equal(dsp.regions(dsp.evenCuts(0, 32, 32), 0, 32).length, 16);
});

test('fitTempo picks whole bars at a usable tempo', () => {
  assert.deepEqual(dsp.fitTempo(2), { bpm: 120, bars: 1 });
  assert.deepEqual(dsp.fitTempo(4.8), { bpm: 100, bars: 2 });
  assert.equal(dsp.fitTempo(0.2), null);
});

test('encodeWav writes a stereo 16-bit file', () => {
  const l = Float32Array.from([0, 0.5, -1, 1]), r = Float32Array.from([1, -0.5, 0, 0]);
  const buf = dsp.encodeWav([l, r], 48000);
  const v = new DataView(buf);
  assert.equal(String.fromCharCode(...new Uint8Array(buf, 0, 4)), 'RIFF');
  assert.equal(v.getUint16(22, true), 2);
  assert.equal(v.getUint32(24, true), 48000);
  assert.equal(v.getUint32(40, true), 16);
  assert.equal(v.getInt16(44 + 4 * 2, true), -32768);
  assert.equal(v.getInt16(44 + 4 * 3, true), 32767);
  assert.equal(v.getInt16(46, true), 32767);
});

test('reverse and tailEnd', () => {
  assert.deepEqual([...dsp.reverse({ rate, channels: [Float32Array.from([1, 2, 3])] }).channels[0]], [3, 2, 1]);
  const x = new Float32Array(rate);
  x[100] = 1;
  assert.ok(dsp.tailEnd([x], rate, 0) < 0.06 * rate + 200);
});

test('levelGain evens out quiet and loud sounds without clipping', () => {
  const quiet = tone(440, 1, { amp: 0.05 }), loud = tone(440, 1, { amp: 0.9 });
  const gq = dsp.levelGain(quiet), gl = dsp.levelGain(loud);
  assert.ok(Math.abs(20 * Math.log10(0.05 / Math.SQRT2 * gq) + 16) < 0.5, 'quiet raised to -16 dB');
  assert.ok(0.9 * gl <= dsp.dbToGain(-0.5) + 1e-6);
  assert.ok(gl < 1);
  const spike = new Float32Array(rate); spike[10] = 0.5;
  assert.ok(0.5 * dsp.levelGain({ rate, channels: [spike] }) <= dsp.dbToGain(-0.5) + 1e-6, 'a lone spike is not pushed past full scale');
});
