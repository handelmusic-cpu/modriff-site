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
const chunk = 64;          // an open take's envelope, until its length is known
const heard = .008;        // quieter than this all the way round, a pass added nothing
export const shortest = .8;   // seconds: one bar at the fastest tempo there is
export const steps = 40;   // how many changes Undo reaches back

// `quick` looks at some of the samples: what the audio thread has time for.
export function clipFor(samples, quick = false) {
  const peaks = new Float32Array(bins);
  const by = quick ? Math.max(1, Math.floor(samples.length / bins / 128)) : 1;
  for (let i = 0; i < samples.length; i += by) {
    const bin = Math.floor(i * bins / samples.length);
    peaks[bin] = Math.max(peaks[bin], Math.abs(samples[i]));
  }
  return { samples, peaks };
}

// The tempo a first loop was played at: whole bars of 4/4, as near 110 BPM as
// they come. A wrong guess is off by two, which `regrid` puts right. A bar is
// kept to a multiple of 16 frames so that it can be halved.
export function tempoFor(frames, rate, maxBars = 16) {
  let best = null;
  for (let bars = 1; bars <= maxBars; bars *= 2) {
    const bar = Math.floor(frames / bars / 16) * 16, bpm = 240 * rate / bar;
    const off = Math.abs(Math.log2(bpm / 110));
    if (bpm >= 30 && bpm <= 300 && (!best || off < best.off)) best = { bars, bar, bpm, off };
  }
  return best;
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
    this.take = this.caught = null;
    this.past = [];        // what Undo puts back, newest last, and what Redo does
    this.future = [];
    this.rev = 0;          // moves with every change to a loop, so the page can tell its copy is old
    this.passes = 0;       // numbers the passes, so the page sends one buffer for each
    this.ring = null;      // the last seconds of the input, for Catch
    this.missed = 0;       // times it found only silence
    this.count = this.since = 0;
    this.sounds = [];      // the built-in sounds, and the ones ringing now
    this.voices = [];
    this.late = new Float32Array(Math.ceil(rate * .3) + 1);
    this.lateAt = this.lag = 0;
  }

  start(countIn) {
    const clock = this.clock;
    clock.position = countIn ? -clock.bar : 0;
    clock.running = true;
  }

  stop() {
    this.clock.running = false;
    this.clock.position = 0;
    this.take = this.caught = null;
    for (const t of this.tracks) {
      t.active = false;
      t.queued = null;
      t.gain = 0;
    }
  }

  // Only the dry input can enter a take. A pass writes into its own buffer
  // so cancelling an overdub never changes even one sample of the old loop.
  //
  // `open`: the length is not known yet. A first take runs until `finish`; an
  // overdub goes round until then, each pass a layer that Undo takes off alone.
  // `tempo`: nothing is recorded and no click is on, so the take starts at once
  // and its length sets the tempo.
  record(t, { data, grid, delay, countIn = true, open = false, tempo = false, maxBars = 16 }) {
    if (this.take || this.caught || t.queued !== null || (t.clip && !t.active)) return;
    const clock = this.clock;
    tempo = open && tempo && !this.tracks.some(x => x.clip);
    if (!data.length || (t.clip && data.length !== t.clip.samples.length)) return;
    if (!open && data.length % clock.bar) return;
    if (tempo) {
      this.stop();
      this.forget();   // takes at another tempo
      this.start(false);
    } else if (!clock.running) this.start(countIn);
    const start = clock.next(grid);
    this.lag = delay;
    this.take = { t, start, delay, tempo, maxBars, open, n: open && !t.clip ? Infinity : data.length,
      origin: t.clip ? t.origin : start, pass: ++this.passes, written: 0, loud: 0, stop: null, spare: null,
      marks: open && !t.clip ? new Float32Array(Math.ceil(data.length / chunk)) : null,
      clip: { samples: data, peaks: new Float32Array(bins), recorded: true } };
  }

  // The tap that ends an open take.
  finish() {
    const take = this.take, c = this.clock;
    if (!take?.open || take.stop !== null) return;
    if (c.position <= take.start) { this.cancel(); return; }
    if (take.t.clip) {
      // What was played up to the tap may still be on its way in.
      take.stop = c.position + take.delay + Math.ceil(1 / this.slew);
      return;
    }
    const played = Math.min(c.position - take.start, take.clip.samples.length);
    let n;
    if (take.tempo) {
      const found = played >= shortest * c.rate && tempoFor(played, c.rate, take.maxBars);
      if (!found) { this.cancel(); return; }
      c.bar = found.bar;
      c.bpm = found.bpm;
      n = found.bars * found.bar;
    } else {
      // To a whole bar: the next one, or the last if the tap was only a little late.
      const bars = played / c.bar, whole = Math.floor(bars);
      n = Math.min(take.maxBars, Math.max(1, bars - whole < .25 ? whole : whole + 1)) * c.bar;
    }
    take.n = n;
    take.ended = true;
    take.open = false;
    take.clip.samples = take.clip.samples.subarray(0, n);
    const all = take.marks, wrote = Math.min(take.written, n);
    for (let k = 0; k * chunk < wrote; k++) {
      const from = Math.floor(k * chunk * bins / n), to = Math.floor(Math.min(n - 1, k * chunk + chunk - 1) * bins / n);
      for (let b = from; b <= to; b++) take.clip.peaks[b] = Math.max(take.clip.peaks[b], all[k]);
    }
    take.marks = null;
    if (take.written >= n) this.close();
  }

  cancel() {
    const tempo = this.take?.tempo;
    this.take = this.caught = null;
    if (this.clock.position < 0 || tempo) this.stop();
  }

  forget() {
    this.rev++;
    this.past = [];
    this.future = [];
  }

  save(t) {
    this.rev++;
    this.past.push({ t, clip: t.clip, origin: t.origin, active: t.active });
    if (this.past.length > steps) this.past.shift();
    this.future = [];
  }

  step(from, to) {
    const was = from.pop();
    if (!was) return;
    const { t } = was, still = was.clip && t.clip;   // an overdub: the loop plays on where it is
    this.rev++;
    to.push({ t, clip: t.clip, origin: t.origin, active: t.active });
    Object.assign(t, { clip: was.clip, origin: still ? t.origin : was.origin, queued: still ? t.queued : null,
      active: this.clock.running && !!was.clip && (still ? t : was).active });
  }

  // A take, or one pass of an overdub, becomes the pad's loop.
  close() {
    const { t, clip, origin } = this.take;
    this.save(t);
    Object.assign(t, { clip, origin, active: true });
    this.take = null;
  }

  command(msg) {
    const t = this.tracks[msg.index];
    const c = this.clock;
    switch (msg.type) {
      case 'settings':
        if (msg.bpm !== c.bpm && !this.take && !this.tracks.some(x => x.clip)) {
          // The last cleared loop may be in undo. Its old bar length
          // would drift against any takes made at the new tempo.
          this.forget();
          const { running } = c;
          this.clock = new BarClock(c.rate, msg.bpm);
          this.clock.running = running;
        }
        this.click = msg.click;
        this.route = msg.route;
        this.clickLevel = msg.clickLevel;
        if (msg.delay !== undefined && !this.take) this.lag = msg.delay;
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
      case 'scene': {
        // Every change lands on the same line, so a verse turns into a chorus.
        const idle = !c.running;
        if (!msg.on.some((on, i) => on && this.tracks[i].clip)) break;
        if (idle) this.start(false);
        const at = c.next(msg.grid);
        this.tracks.forEach((x, i) => {
          if (x === this.take?.t) return;
          const want = msg.on[i] && !!x.clip;
          if (idle) { x.active = want; x.origin = 0; x.queued = null; }
          else x.queued = want === x.active ? null : at;
        });
        break;
      }
      case 'record': this.record(t, msg); break;
      case 'finish': this.finish(); break;
      case 'spare':
        if (this.take?.pass === msg.pass && msg.data.length === this.take.n) this.take.spare = msg.data;
        break;
      case 'cancel':
        if (this.take && (!t || t === this.take.t) || (!t && this.caught)) this.cancel();
        break;
      case 'listen':
        this.ring = msg.data;
        this.since = this.count;
        break;
      case 'deaf': this.since = this.count; break;   // the mic went off: what it heard is not kept for later
      case 'catch': this.catch(t, msg); break;
      case 'clear':
        if (this.take || !t.clip) break;
        this.save(t);
        t.clip = t.queued = null;
        t.active = false;
        t.gain = 0;
        break;
      case 'undo': if (!this.take) this.step(this.past, this.future); break;
      case 'redo': if (!this.take) this.step(this.future, this.past); break;
      case 'replace': {
        // A loop the page has changed (reversed, resampled) or read from a file.
        if (this.take || this.caught || msg.was !== undefined && msg.was !== this.rev) break;
        const bars = msg.clip.samples.length / c.bar;
        if (msg.bar && !this.tracks.some(x => x.clip)) {
          this.stop();
          this.forget();
          c.bar = msg.bar;
          c.bpm = 240 * c.rate / msg.bar;
        } else if (bars % 1 || !bars) break;
        const fresh = !t.clip;
        this.save(t);
        t.clip = { ...msg.clip, recorded: true };
        if (fresh) {
          t.origin = c.running ? Math.floor(Math.max(0, c.position) / c.bar) * c.bar : 0;
          t.active = c.running;
        }
        break;
      }
      case 'retime': {
        // New lengths for every loop at a new tempo, with each where it was in its bar.
        if (this.take || this.caught || msg.was !== this.rev ||
            this.tracks.some((x, i) => !!x.clip !== !!msg.clips[i])) break;
        const by = msg.bar / c.bar, to = x => Math.round(x * by);
        this.forget();
        c.bar = msg.bar;
        c.bpm = msg.bpm;
        c.position = to(c.position);
        this.tracks.forEach((x, i) => {
          if (!x.clip) return;
          x.clip = { ...msg.clips[i], recorded: x.clip.recorded };
          x.origin = to(x.origin);
          x.queued = x.queued === null ? null : Math.max(c.position, to(x.queued));
          x.gain = 0;
        });
        break;
      }
      case 'regrid': {
        // The same sound counted as half or twice as many bars.
        const bar = c.bar / msg.by, bpm = c.bpm * msg.by;
        if (this.take || this.caught || bar % 1 || bpm < 30 || bpm > 300 ||
            this.tracks.some(x => x.clip && (x.clip.samples.length / bar % 1 || x.clip.samples.length > 32 * bar))) break;
        c.bar = bar;
        c.bpm = bpm;
        this.forget();
        break;
      }
      case 'sounds': this.sounds = msg.sounds; break;
      case 'hit':
        if (this.sounds[msg.sound]) {
          if (this.voices.length > 15) this.voices.shift();
          this.voices.push({ data: this.sounds[msg.sound], at: 0, gain: msg.gain ?? 1 });
        }
        break;
      case 'demo':
        if (this.take || this.tracks.some(x => x.clip)) break;
        this.stop();
        this.forget();
        this.start(false);
        for (const { index, clip } of msg.parts) {
          Object.assign(this.tracks[index], { clip, active: true, origin: 0 });
        }
        break;
      case 'reset':
        this.stop();
        this.forget();
        for (const x of this.tracks) Object.assign(x, { clip: null, mute: false, solo: false, level: .8 });
        break;
    }
  }

  // The last bars of the input, whether or not anything was recording. With the
  // clock running they end on the nearest bar line, which can still be ahead.
  // With it stopped they end now, and the loop comes straight round.
  catch(t, { data, delay, bars }) {
    const c = this.clock;
    if (!this.ring || this.take || this.caught || t.clip) return;
    const n = bars * c.bar;
    if (data.length !== n || n + delay > this.ring.length) return;
    if (!c.running) {
      this.start(false);
      this.lift(t, data, this.count, 0);
      return;
    }
    const end = Math.round(c.position / c.bar) * c.bar;
    this.caught = { t, data, n, due: Math.max(end + delay, c.position), end, delay };
  }
  // `to` counts input frames, which go on through a stopped clock.
  lift(t, data, to, origin) {
    const ring = this.ring, n = data.length, from = Math.max(to - n, this.since, this.count - ring.length, 0);
    for (let k = from; k < to;) {
      const at = k % ring.length, run = Math.min(to - k, ring.length - at);
      data.set(ring.subarray(at, at + run), k - to + n);
      k += run;
    }
    const clip = clipFor(data, true);
    this.caught = null;
    if (clip.peaks.every(p => p < heard)) { this.missed++; return; }
    this.save(t);
    Object.assign(t, { clip: { ...clip, recorded: true }, active: true, origin, gain: 0 });
  }

  capture(pos, input) {
    const take = this.take, { t, origin, start, delay, clip } = take;
    // Offset the input for the measured round trip. At wrap the head is
    // already available to play while we finish filling in the delayed tail.
    const elapsed = pos - start - delay;
    if (elapsed < 0) return;
    if (take.open && take.marks) {
      if (elapsed >= clip.samples.length) return this.finish();
      clip.samples[elapsed] = limit(input);
      const k = Math.floor(elapsed / chunk);
      take.marks[k] = Math.max(take.marks[k], Math.abs(input));
      take.written = elapsed + 1;
      return;
    }
    const n = take.n;
    const i = wrap(pos - delay - origin, n);
    if (take.stop !== null) input *= Math.min(1, (take.stop - pos) * this.slew);
    const v = limit((t.clip ? t.clip.samples[i] : 0) + input);
    clip.samples[i] = v;
    const bin = Math.floor(i * bins / n);
    clip.peaks[bin] = Math.max(clip.peaks[bin], Math.abs(v));
    take.loud = Math.max(take.loud, Math.abs(input));
    take.written = elapsed + 1;
    const stopped = take.stop !== null && pos >= take.stop;
    if (elapsed + 1 < n && !stopped) return;
    if (!take.open) return this.close();
    // An overdub until it is tapped: this pass is a layer, if it holds anything.
    if (take.loud < heard) {
      if (stopped) { this.take = null; return; }
      clip.peaks.fill(0);
    } else {
      if (elapsed + 1 < n) {
        // Ended part of the way round: the rest is the loop as it was.
        const old = t.clip, first = wrap(start - origin, n), next = i + 1;
        if (next <= first) clip.samples.set(old.samples.subarray(next, first), next);
        else {
          clip.samples.set(old.samples.subarray(next), next);
          clip.samples.set(old.samples.subarray(0, first), 0);
        }
        for (let b = 0; b < bins; b++) {
          const at = wrap(Math.floor(b * n / bins) - first, n);
          if (at + n / bins > elapsed) clip.peaks[b] = Math.max(clip.peaks[b], old.peaks[b]);
        }
      }
      this.close();
      if (stopped) return;
      this.take = take;
      take.clip = { samples: take.spare || new Float32Array(n), peaks: new Float32Array(bins), recorded: true };
      take.spare = null;
      take.pass = ++this.passes;
    }
    take.start += n;
    take.loud = take.written = 0;
  }

  // The built-in sounds: heard at once, and passed on to the recorder as late as
  // the microphone is, so that one offset is right for both.
  play() {
    let sum = 0;
    for (let i = this.voices.length; i--;) {
      const v = this.voices[i];
      sum += v.data[v.at++] * v.gain;
      if (v.at >= v.data.length) this.voices.splice(i, 1);
    }
    return sum;
  }

  render(input, left, right) {
    const c = this.clock;
    const solo = this.tracks.some(t => t.solo);
    let peak = 0;
    for (let k = 0; k < left.length; k++) {
      const played = this.voices.length ? this.play() : 0;
      this.late[this.lateAt] = played;
      const dry = (input ? input[k] : 0) + this.late[wrap(this.lateAt - this.lag, this.late.length)];
      this.lateAt = (this.lateAt + 1) % this.late.length;
      if (this.ring) this.ring[this.count % this.ring.length] = dry;
      this.count++;
      peak = Math.max(peak, Math.abs(dry));
      if (!c.running) {
        left[k] = right[k] = limit(played);
        if (this.route !== 'both') (this.route === 'left' ? left : right)[k] = 0;
        continue;
      }
      const pos = c.position++;
      if (this.caught && pos >= this.caught.due) {
        const { t, data, end, delay } = this.caught;
        this.lift(t, data, this.count - (pos + 1 - end - delay), end);
      }
      let music = played;
      const take = this.take;
      for (const t of this.tracks) {
        if (t.queued === pos) {
          t.queued = null;
          t.active = !t.active;
          if (t.active) t.origin = pos;
        }
        const tail = take?.t === t && pos >= take.start + take.n;
        if (!t.active && !tail && !t.gain) continue;
        const target = (t.active || tail) && audible(t, solo) ? t.level : 0;
        t.gain += Math.max(-this.slew, Math.min(this.slew, target - t.gain));
        const clip = tail ? take.clip : t.clip;
        if (clip && t.gain) {
          const n = clip.samples.length;
          const i = wrap(pos - (tail ? take.origin : t.origin), n);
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

  // An open take's envelope so far, spread over the bars it has reached.
  sketch(take, bars) {
    const out = new Float32Array(bins), span = take.tempo ? take.written : bars * this.clock.bar;
    for (let k = 0; k * chunk < take.written; k++) {
      const b = Math.min(bins - 1, Math.floor(k * chunk * bins / span));
      out[b] = Math.max(out[b], take.marks[k]);
    }
    return out;
  }

  state() {
    const c = this.clock;
    return {
      position: c.position, running: c.running, bar: c.bar, bpm: c.bpm,
      undo: this.past.length ? this.tracks.indexOf(this.past.at(-1).t) : -1,
      redo: this.future.length ? this.tracks.indexOf(this.future.at(-1).t) : -1,
      steps: this.past.length, rev: this.rev, catching: this.caught ? this.tracks.indexOf(this.caught.t) : -1,
      // Seconds of a take that is setting the tempo; there are no bars to count yet.
      loose: this.take?.tempo && this.take.open ? c.position / c.rate : null,
      missed: this.missed, heard: this.ring ? Math.min(this.ring.length, this.count - this.since) : 0,
      spare: this.take?.t.clip && this.take.open && !this.take.spare ? { pass: this.take.pass, frames: this.take.n } : null,
      tracks: this.tracks.map(t => {
        const pass = this.take?.t === t ? this.take : null;
        const clip = pass ? pass.clip : t.clip;
        const growing = !!pass?.marks;
        const reached = growing ? Math.max(1, Math.ceil((c.position - pass.start) / c.bar)) : 0;
        const length = growing ? reached * c.bar : clip?.samples.length || 0;
        const state = pass ? c.position < pass.start ? 'armed' : t.clip ? 'overdub' : 'record'
          : t.queued !== null ? t.active ? 'stopping' : 'queued'
          : !t.clip ? 'empty' : t.active ? 'playing' : 'stopped';
        // Round an overdub that goes on and on, the ring shows the loop; a fixed take, the take.
        const around = pass && !(pass.open && t.clip);
        return { state, active: t.active, hasClip: !!t.clip, recorded: !!t.clip?.recorded, bars: length / c.bar,
          open: !!pass?.open, closing: !!pass && (pass.stop !== null || !!pass.ended),
          origin: (pass ? pass.origin : t.origin) / c.bar,
          peaks: growing ? pass.written ? this.sketch(pass, reached) : null
            : pass?.open && t.clip ? t.clip.peaks.map((p, b) => Math.max(p, clip.peaks[b]))
            : pass && c.position < pass.start ? t.clip?.peaks : clip?.peaks,
          wait: pass ? pass.open && t.clip && t.active ? 0 : Math.max(0, pass.start - c.position) : 0,
          fraction: growing && pass.tempo ? c.position / c.rate / 8 % 1
            : around ? Math.max(0, Math.min(1, (c.position - pass.start) / length))
            : t.active ? wrap(c.position - t.origin, length) / length : 0 };
      })
    };
  }
}
