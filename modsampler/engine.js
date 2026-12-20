// The sound graph. The same class plays live (AudioContext) and renders WAVs (OfflineAudioContext),
// so an export sounds like the page.
//
//   voice: source -> envelope ┐
//   pad strip:               filter -> level -> pan ─┬─> master in
//                                                   ├─> delay send -> delay (feedback, tone) ─> master in
//                                                   └─> reverb send -> convolver ───────────> master in
//   master: in -> compressor -> makeup -> volume -> out (destination, plus a tap for resampling)

import { clamp, dbToGain } from './dsp.js';

export const cutoffHz = x => 40 * Math.pow(500, clamp(x, 0, 1));
export const NOTE_VALUES = { '16': 0.25, '8': 0.5, '8d': 0.75, '4': 1, '4d': 1.5, '2': 2 };
const MAX_VOICES = 48;

export function rateFor(pad, note) {
  const semis = note - pad.root + pad.pitch + pad.fine / 100;
  return Math.pow(2, semis / 12);
}

// The region of the buffer a pad plays, in frames.
export function regionOf(pad, length) {
  const start = clamp(Math.round(pad.start || 0), 0, length - 1);
  const end = clamp(Math.round(pad.end ?? length), start + 1, length);
  return [start, end];
}

export class Engine {
  constructor(ctx) {
    this.ctx = ctx;
    this.strips = [];
    this.voices = [];
    this.reversed = new WeakMap();
    const g = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    this.input = g();
    this.comp = ctx.createDynamicsCompressor();
    this.makeup = g();
    this.volume = g(0.8);
    this.out = g();
    this.input.connect(this.comp).connect(this.makeup).connect(this.volume).connect(this.out);
    this.out.connect(ctx.destination);

    this.delayIn = g();
    this.delay = ctx.createDelay(4);
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.feedback = g(0.35);
    this.delayIn.connect(this.delay).connect(this.tone).connect(this.feedback).connect(this.delay);
    this.tone.connect(this.input);

    this.reverbIn = g();
    this.convolver = ctx.createConvolver();
    this.reverbLevel = g(1);
    this.reverbIn.connect(this.convolver).connect(this.reverbLevel).connect(this.input);
    this.reverbSize = -1;
  }

  setMix(mix, bpm) {
    const t = this.ctx.currentTime;
    const beat = 60 / bpm;
    this.delay.delayTime.setTargetAtTime(clamp(beat * (NOTE_VALUES[mix.delayTime] ?? 0.75), 0.01, 3.9), t, 0.02);
    this.feedback.gain.setTargetAtTime(clamp(mix.delayFeedback, 0, 0.92), t, 0.02);
    this.tone.frequency.setTargetAtTime(cutoffHz(0.35 + 0.65 * mix.delayTone), t, 0.02);
    this.reverbLevel.gain.setTargetAtTime(mix.reverbLevel, t, 0.02);
    if (Math.abs(this.reverbSize - mix.reverbSize) > 0.02) {
      this.reverbSize = mix.reverbSize;
      this.convolver.buffer = this.impulse(mix.reverbSize);
    }
    const c = clamp(mix.comp, 0, 1);
    this.comp.threshold.value = -c * 30;
    this.comp.ratio.value = 1 + c * 7;
    this.comp.knee.value = 10;
    this.comp.attack.value = 0.005;
    this.comp.release.value = 0.15;
    this.makeup.gain.setTargetAtTime(dbToGain(c * 9), t, 0.02);
    this.volume.gain.setTargetAtTime(mix.volume, t, 0.02);
  }

  // A decaying stereo noise tail. Seeded, so a render is the same every time.
  impulse(size) {
    const rate = this.ctx.sampleRate, seconds = 0.4 + 3.6 * size;
    const buf = this.ctx.createBuffer(2, Math.round(rate * seconds), rate);
    let seed = 7;
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < d.length; i++) {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        const t = i / rate;
        d[i] = (seed / 2147483648 - 1) * Math.exp(-6.9 * t / seconds) * Math.min(1, t / 0.01) * 0.5;
      }
    }
    return buf;
  }

  strip(index, pad, solo = false) {
    let s = this.strips[index];
    const ctx = this.ctx;
    if (!s) {
      s = this.strips[index] = {
        filter: ctx.createBiquadFilter(), level: ctx.createGain(), pan: ctx.createStereoPanner(),
        delay: ctx.createGain(), reverb: ctx.createGain()
      };
      s.filter.connect(s.level).connect(s.pan).connect(this.input);
      s.pan.connect(s.delay).connect(this.delayIn);
      s.pan.connect(s.reverb).connect(this.reverbIn);
    }
    const t = ctx.currentTime;
    const off = pad.filter === 'off';
    s.filter.type = off ? 'lowpass' : pad.filter;
    s.filter.frequency.setTargetAtTime(off ? 20000 : cutoffHz(pad.cutoff), t, 0.01);
    s.filter.Q.setTargetAtTime(off ? 0.7 : 0.5 + 17.5 * pad.reso * pad.reso, t, 0.01);
    const audible = !pad.mute && (!solo || pad.solo);
    s.level.gain.setTargetAtTime(audible ? pad.gain : 0, t, 0.01);
    s.pan.pan.setTargetAtTime(clamp(pad.pan, -1, 1), t, 0.01);
    s.delay.gain.setTargetAtTime(pad.delay, t, 0.01);
    s.reverb.gain.setTargetAtTime(pad.reverb, t, 0.01);
    return s;
  }

  reverseOf(buffer) {
    let r = this.reversed.get(buffer);
    if (!r) {
      r = this.ctx.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate);
      for (let c = 0; c < buffer.numberOfChannels; c++) r.getChannelData(c).set(buffer.getChannelData(c).slice().reverse());
      this.reversed.set(buffer, r);
    }
    return r;
  }

  // Start a voice. `hold` (seconds) ends a hold-mode note at a known time (sequencer, render);
  // without it a hold-mode note waits for release(). Returns the voice.
  play(index, pad, buffer, { when = this.ctx.currentTime, note = pad.root, vel = 1, hold } = {}) {
    if (!buffer) return null;
    const ctx = this.ctx;
    const strip = this.strips[index];
    if (!strip) return null;
    when = Math.max(when, ctx.currentTime);
    if (pad.mono) this.voices.filter(v => v.index === index).forEach(v => this.release(v, when, 0.006));
    // Voices leave the list when they end, which is later than now for scheduled notes and
    // for a render; forget the ones that will have finished by `when`, then steal the oldest.
    this.voices = this.voices.filter(v => v.end > when);
    while (this.voices.length >= MAX_VOICES) this.release(this.voices.shift(), when, 0.006);
    const [start, end] = regionOf(pad, buffer.length);
    const src = ctx.createBufferSource();
    src.buffer = pad.reverse ? this.reverseOf(buffer) : buffer;
    src.playbackRate.value = rateFor(pad, note);
    const offset = (pad.reverse ? buffer.length - end : start) / buffer.sampleRate;
    const duration = (end - start) / buffer.sampleRate;
    const length = duration / src.playbackRate.value;
    const env = ctx.createGain();
    const peak = clamp(vel, 0, 1);
    const attack = Math.max(0.0015, pad.attack);
    env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(peak, when + Math.min(attack, length * 0.9));
    const fade = Math.min(0.004, length / 4);
    env.gain.setValueAtTime(peak, Math.max(when + Math.min(attack, length * 0.9), when + length - fade));
    env.gain.linearRampToValueAtTime(0, when + length);
    src.connect(env).connect(strip.filter);
    src.start(when, offset, duration);
    src.stop(when + length + 0.01);
    const voice = { index, src, env, when, end: when + length, pad };
    src.onended = () => {
      env.disconnect();
      const i = this.voices.indexOf(voice);
      if (i >= 0) this.voices.splice(i, 1);
    };
    this.voices.push(voice);
    if (pad.mode === 'hold' && hold !== undefined) this.release(voice, when + hold, pad.release);
    return voice;
  }

  release(voice, when = this.ctx.currentTime, time = voice.pad.release) {
    if (!voice || voice.released) return;
    voice.released = true;
    const g = voice.env.gain;
    when = Math.max(when, voice.when);
    if (when >= voice.end) return;
    time = Math.max(0.004, time);
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(when);
    else {
      g.cancelScheduledValues(when);
      g.setValueAtTime(g.value, when);
    }
    g.linearRampToValueAtTime(0, when + time);
    try { voice.src.stop(when + time + 0.01); } catch {}
  }

  stopPad(index, when, time = 0.01) {
    this.voices.filter(v => v.index === index).forEach(v => this.release(v, when, time));
  }

  allOff() {
    for (const v of [...this.voices]) this.release(v, this.ctx.currentTime, 0.01);
  }
}

// Render a list of events offline. events: [{ time, index, note, vel, hold }] in seconds.
// Returns [left, right] Float32Arrays of `seconds` (plus up to `tail` seconds if given).
export async function render({ pads, buffers, mix, bpm, events, seconds, tail = 0, rate = 44100 }) {
  const frames = Math.ceil((seconds + tail) * rate);
  const ctx = new OfflineAudioContext(2, frames, rate);
  const engine = new Engine(ctx);
  engine.setMix(mix, bpm);
  const solo = pads.some(p => p.solo);
  pads.forEach((pad, i) => engine.strip(i, pad, solo));
  for (const e of events) {
    const pad = pads[e.index];
    engine.play(e.index, pad, buffers[e.index], { when: e.time, note: e.note, vel: e.vel, hold: e.hold });
  }
  const out = await ctx.startRendering();
  return [out.getChannelData(0), out.getChannelData(1)];
}
