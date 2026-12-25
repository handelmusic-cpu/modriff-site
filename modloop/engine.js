// The clock speaks in audio frames. Rounding once per bar keeps an eight-bar
// loop exactly eight times the length of a one-bar loop at awkward tempos.
export class BarClock {
  constructor(rate, bpm) {
    this.rate = rate;
    this.bpm = bpm;
    this.bar = Math.round(rate * 240 / bpm);
    this.position = 0;
    this.running = false;
  }
  next(beats) {
    if (this.position <= 0) return 0;
    if (!beats) return this.position;
    return Math.round(Math.ceil(this.position * 4 / (beats * this.bar)) * beats * this.bar / 4);
  }
}

export const bins = 192;   // as the app's engine keeps: 48 a bar on a four-bar loop
export const limit = x => Math.max(-1, Math.min(1, x));
export const audible = (t, solo) => !t.mute && (!solo || t.solo);
export const wrap = (i, n) => ((i % n) + n) % n;

export function clipFor(samples) {
  const peaks = new Float32Array(bins);
  for (let i = 0; i < samples.length; i++) {
    const bin = Math.floor(i * bins / samples.length);
    peaks[bin] = Math.max(peaks[bin], Math.abs(samples[i]));
  }
  return { samples, peaks };
}

function tick(rate, frequency) {
  const sound = new Float32Array(Math.ceil(rate * .045));
  for (let i = 0; i < sound.length; i++) {
    sound[i] = .38 * Math.sin(2 * Math.PI * frequency * i / rate) * Math.exp(-135 * i / rate);
  }
  return sound;
}

export class Looper {
  constructor(rate, count, bpm) {
    this.clock = new BarClock(rate, bpm);
    this.tracks = Array.from({ length: count }, () => ({
      clip: null, active: false, origin: 0, queued: null,
      mute: false, solo: false, level: .8, gain: 0
    }));
    this.clicks = [tick(rate, 1450), tick(rate, 960)];
    this.click = false;
    this.clickLevel = .7;
    this.route = 'both';
    this.slew = 1 / (.003 * rate);
    this.take = this.undo = null;
  }

  start(countIn) {
    const clock = this.clock;
    clock.position = countIn ? -clock.bar : 0;
    clock.running = true;
  }

  stop() {
    this.clock.running = false;
    this.clock.position = 0;
    this.take = null;
    for (const t of this.tracks) {
      t.active = false;
      t.queued = null;
      t.gain = 0;
    }
  }

  // Only the dry input can enter a take. A pass writes into its own buffer
  // so cancelling an overdub never changes even one sample of the old loop.
  record(t, data, grid, delay, countIn = true) {
    if (this.take || t.queued !== null || (t.clip && !t.active)) return;
    const clock = this.clock;
    if (!data.length || data.length % clock.bar || (t.clip && data.length !== t.clip.samples.length)) return;
    if (!clock.running) this.start(countIn);
    const start = clock.next(grid);
    this.take = { t, start, delay, origin: t.clip ? t.origin : start,
      clip: { samples: data, peaks: new Float32Array(bins), recorded: true } };
  }

  save(t) {
    this.undo = { t, clip: t.clip, origin: t.origin, active: t.active };
  }

  command(msg) {
    const t = this.tracks[msg.index];
    const c = this.clock;
    switch (msg.type) {
      case 'settings':
        if (msg.bpm !== c.bpm && !c.running && !this.tracks.some(x => x.clip)) {
          // The last cleared loop may be in undo. Its old bar length
          // would drift against any takes made at the new tempo.
          this.undo = null;
          this.clock = new BarClock(c.rate, msg.bpm);
        }
        this.click = msg.click;
        this.route = msg.route;
        this.clickLevel = msg.clickLevel;
        break;
      case 'mix':
        Object.assign(t, { level: msg.level, solo: msg.solo, mute: msg.mute });
        break;
      case 'play':
        if (!c.running) {
          this.start(false);
          for (const x of this.tracks) if (x.clip) x.active = true;
        }
        break;
      case 'stop': this.stop(); break;
      case 'launch':
        if (!t.clip || this.take?.t === t) break;
        if (!c.running) this.start(false);
        t.queued = t.queued === null ? c.next(msg.grid) : null;
        break;
      case 'record':
        this.record(t, msg.data, msg.grid, msg.delay, msg.countIn);
        break;
      case 'cancel':
        if (this.take && (!t || t === this.take.t)) {
          this.take = null;
          if (c.position < 0) this.stop();
        }
        break;
      case 'clear':
        if (this.take || !t.clip) break;
        this.save(t);
        t.clip = t.queued = null;
        t.active = false;
        t.gain = 0;
        break;
      case 'undo':
        if (!this.undo || this.take) break;
        this.undo.t.clip = this.undo.clip;
        this.undo.t.origin = this.undo.origin;
        this.undo.t.active = c.running && this.undo.active;
        this.undo.t.queued = null;
        this.undo = null;
        break;
      case 'demo':
        if (this.take || this.tracks.some(x => x.clip)) break;
        this.stop();
        this.undo = null;
        this.start(false);
        for (const { index, clip } of msg.parts) {
          Object.assign(this.tracks[index], { clip, active: true, origin: 0 });
        }
        break;
      case 'reset':
        this.stop();
        this.undo = null;
        for (const x of this.tracks) Object.assign(x, { clip: null, mute: false, solo: false, level: .8 });
        break;
    }
  }

  capture(pos, input) {
    const { t, origin, start, delay, clip } = this.take;
    const n = clip.samples.length;
    // Offset the input for the measured round trip. At wrap the head is
    // already available to play while we finish filling in the delayed tail.
    const elapsed = pos - start - delay;
    if (elapsed < 0) return;
    const i = wrap(pos - delay - origin, n);
    const v = limit((t.clip ? t.clip.samples[i] : 0) + input);
    clip.samples[i] = v;
    const bin = Math.floor(i * bins / n);
    clip.peaks[bin] = Math.max(clip.peaks[bin], Math.abs(v));
    if (elapsed + 1 === n) {
      this.save(t);
      t.clip = clip;
      t.origin = origin;
      t.active = true;
      this.take = null;
    }
  }

  render(input, left, right) {
    const c = this.clock;
    const solo = this.tracks.some(t => t.solo);
    let peak = 0;
    for (let k = 0; k < left.length; k++) {
      const dry = input ? input[k] : 0;
      peak = Math.max(peak, Math.abs(dry));
      if (!c.running) {
        left[k] = right[k] = 0;
        continue;
      }
      const pos = c.position++;
      let music = 0;
      for (const t of this.tracks) {
        if (t.queued === pos) {
          t.queued = null;
          t.active = !t.active;
          if (t.active) t.origin = pos;
        }
        const tail = this.take?.t === t && pos >= this.take.start + this.take.clip.samples.length;
        if (!t.active && !tail && !t.gain) continue;
        const target = (t.active || tail) && audible(t, solo) ? t.level : 0;
        t.gain += Math.max(-this.slew, Math.min(this.slew, target - t.gain));
        const clip = tail ? this.take.clip : t.clip;
        if (clip && t.gain) {
          const n = clip.samples.length;
          const i = wrap(pos - (tail ? this.take.origin : t.origin), n);
          // A short ramp at each splice avoids a discontinuity on sustained notes.
          music += clip.samples[i] * t.gain * Math.min(1, i * this.slew, (n - 1 - i) * this.slew);
        }
      }
      if (this.take) this.capture(pos, dry);
      let click = 0;
      if (this.click) {
        const barPos = wrap(pos, c.bar);
        const beat = Math.floor(barPos * 4 / c.bar);
        const offset = barPos - Math.round(beat * c.bar / 4);
        click = (this.clicks[beat ? 1 : 0][offset] || 0) * this.clickLevel;
      }
      if (this.route === 'both') left[k] = right[k] = limit(music + click);
      else {
        left[k] = this.route === 'left' ? click : limit(music);
        right[k] = this.route === 'left' ? limit(music) : click;
      }
    }
    return peak;
  }

  state() {
    const c = this.clock;
    return {
      position: c.position, running: c.running, bar: c.bar, bpm: c.bpm,
      undo: this.undo ? this.tracks.indexOf(this.undo.t) : -1,
      tracks: this.tracks.map(t => {
        const pass = this.take?.t === t ? this.take : null;
        const clip = pass ? pass.clip : t.clip;
        const length = clip?.samples.length || 0;
        const state = pass ? c.position < pass.start ? 'armed' : t.clip ? 'overdub' : 'record'
          : t.queued !== null ? t.active ? 'stopping' : 'queued'
          : !t.clip ? 'empty' : t.active ? 'playing' : 'stopped';
        return { state, active: t.active, hasClip: !!t.clip, recorded: !!t.clip?.recorded, bars: length / c.bar,
          origin: (pass ? pass.origin : t.origin) / c.bar,
          peaks: pass && c.position < pass.start ? t.clip?.peaks : clip?.peaks,
          wait: pass ? Math.max(0, pass.start - c.position) : 0,
          fraction: pass ? Math.max(0, Math.min(1, (c.position - pass.start) / length))
            : t.active ? wrap(c.position - t.origin, length) / length : 0 };
      })
    };
  }
}
