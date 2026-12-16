// Pure sound functions: no Web Audio here, so node --test can run them.
// A "sound" is { rate, channels: [Float32Array, ...] } (one or two channels of equal length).

export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export const dbToGain = db => Math.pow(10, db / 20);
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const noteName = n => NAMES[((n % 12) + 12) % 12] + (Math.floor(n / 12) - 1);

export function mono(sound) {
  const [a, b] = sound.channels;
  if (!b) return a;
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = (a[i] + b[i]) / 2;
  return out;
}

export function peak(sound, start = 0, end = sound.channels[0].length) {
  let p = 0;
  for (const ch of sound.channels) for (let i = start; i < end; i++) p = Math.max(p, Math.abs(ch[i]));
  return p;
}

// The first and last frames louder than `db` below the peak, with a little lead kept
// before the start (so an attack isn't clipped) and a short tail after the end.
export function audibleRange(sound, db = -45, lead = 0.003, tail = 0.05) {
  const n = sound.channels[0].length;
  const p = peak(sound);
  if (!p) return [0, n];
  const floor = p * dbToGain(db);
  const loud = i => sound.channels.some(ch => Math.abs(ch[i]) > floor);
  let s = 0, e = n - 1;
  while (s < n && !loud(s)) s++;
  while (e > s && !loud(e)) e--;
  return [Math.max(0, s - Math.round(lead * sound.rate)), Math.min(n, e + 1 + Math.round(tail * sound.rate))];
}

export function slice(sound, start, end) {
  return { rate: sound.rate, channels: sound.channels.map(ch => ch.slice(start, end)) };
}

// Scale so the peak sits at `db` (default -1 dBFS). Silence is left alone.
export function normalize(sound, db = -1) {
  const p = peak(sound);
  if (p < 1e-6) return sound;
  const g = dbToGain(db) / p;
  return { rate: sound.rate, channels: sound.channels.map(ch => ch.map(x => x * g)) };
}

// The gain that brings a sound's first 300 ms after its attack to `target` dB RMS, without
// pushing its peak past -0.5 dBFS. Used to even out the library's levels as they decode.
export function levelGain(sound, target = -16) {
  const x = mono(sound), p = peak(sound);
  if (p < 1e-4) return 1;
  let at = 0;
  while (at < x.length && Math.abs(x[at]) < p * 0.3) at++;
  const n = Math.min(x.length - at, Math.round(0.3 * sound.rate));
  let e = 0;
  for (let i = at; i < at + n; i++) e += x[i] * x[i];
  const rms = 20 * Math.log10(Math.sqrt(e / Math.max(1, n)) + 1e-9);
  return Math.min(dbToGain(target - rms), dbToGain(-0.5) / p);
}

// A short fade at both ends so a cut never clicks.
export function fadeEdges(sound, seconds = 0.004) {
  const n = Math.min(Math.round(seconds * sound.rate), sound.channels[0].length >> 1);
  const channels = sound.channels.map(ch => {
    const out = ch.slice();
    for (let i = 0; i < n; i++) {
      const g = i / n;
      out[i] *= g;
      out[out.length - 1 - i] *= g;
    }
    return out;
  });
  return { rate: sound.rate, channels };
}

// The clean-up after a recording: cut the silence, normalise, fade the edges.
export function tidy(sound) {
  if (peak(sound) < 0.001) return null;
  const [s, e] = audibleRange(sound);
  if (e - s < sound.rate * 0.02) return null;
  return fadeEdges(normalize(slice(sound, s, e)));
}

// Pitch by YIN (de Cheveigné and Kawahara) on the steadiest stretch after the attack.
// Returns { midi, cents, hz, clarity } or null when the sound has no clear pitch.
export function detectPitch(sound, { min = 40, max = 1800 } = {}) {
  const x = mono(sound), rate = sound.rate;
  const size = 2048, maxLag = Math.min(Math.floor(rate / min), size - 1), minLag = Math.max(2, Math.floor(rate / max));
  if (x.length < size * 2) return null;
  // Skip the attack: start where the level has settled after the loudest 10 ms.
  let loudest = 0, at = 0;
  const hop = Math.round(rate * 0.01);
  for (let i = 0; i + hop < x.length; i += hop) {
    let e = 0;
    for (let j = i; j < i + hop; j++) e += x[j] * x[j];
    if (e > loudest) { loudest = e; at = i; }
  }
  const results = [];
  for (let k = 0; k < 4; k++) {
    const start = at + Math.round(rate * (0.04 + 0.05 * k));
    if (start + size + maxLag >= x.length) break;
    const d = new Float32Array(maxLag + 1);
    for (let lag = 1; lag <= maxLag; lag++) {
      let s = 0;
      for (let i = 0; i < size; i++) {
        const diff = x[start + i] - x[start + i + lag];
        s += diff * diff;
      }
      d[lag] = s;
    }
    // Cumulative mean normalised difference.
    let sum = 0, best = -1;
    const cmnd = new Float32Array(maxLag + 1);
    cmnd[0] = 1;
    for (let lag = 1; lag <= maxLag; lag++) {
      sum += d[lag];
      cmnd[lag] = sum ? d[lag] * lag / sum : 1;
    }
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (cmnd[lag] < 0.15) {
        while (lag + 1 <= maxLag && cmnd[lag + 1] < cmnd[lag]) lag++;
        best = lag;
        break;
      }
    }
    if (best < 0) continue;
    // Parabolic interpolation around the dip.
    const a = cmnd[best - 1], b = cmnd[best], c = cmnd[best + 1] ?? b;
    const shift = (a - c) / (2 * (a - 2 * b + c)) || 0;
    results.push({ lag: best + clamp(shift, -1, 1), clarity: 1 - b });
  }
  if (results.length < 2) return null;
  results.sort((p, q) => p.lag - q.lag);
  const median = results[results.length >> 1];
  const agree = results.filter(r => Math.abs(r.lag / median.lag - 1) < 0.03);
  if (agree.length < Math.ceil(results.length / 2)) return null;
  const hz = rate / median.lag;
  const exact = 69 + 12 * Math.log2(hz / 440);
  const midi = Math.round(exact);
  return { midi, cents: Math.round((exact - midi) * 100), hz, clarity: median.clarity };
}

// Onsets by spectral-free energy flux: rises in a smoothed envelope, at least `gap` apart.
// sensitivity 0..1 (higher finds more). Returns frame positions, the first always 0.
export function onsets(sound, sensitivity = 0.5, gap = 0.06) {
  const x = mono(sound), rate = sound.rate;
  const hop = Math.round(rate * 0.005), n = Math.floor(x.length / hop);
  if (n < 2) return [0];
  const env = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let e = 0;
    for (let i = f * hop; i < (f + 1) * hop; i++) e += x[i] * x[i];
    env[f] = Math.sqrt(e / hop);
  }
  const flux = new Float32Array(n);
  for (let f = 1; f < n; f++) {
    const prev = Math.max(env[f - 1], f > 1 ? env[f - 2] : 0);
    flux[f] = Math.max(0, env[f] - prev);
  }
  const top = Math.max(...flux);
  if (!top) return [0];
  const threshold = top * (0.5 - 0.45 * clamp(sensitivity, 0, 1));
  const minGap = Math.round(gap * rate / hop);
  const found = [0];
  let last = -minGap;
  for (let f = 1; f < n - 1; f++) {
    if (flux[f] > threshold && flux[f] >= flux[f - 1] && flux[f] >= flux[f + 1] && f - last >= minGap) {
      // Step back to where the rise began, so the slice keeps its attack.
      let s = f;
      while (s > 0 && env[s - 1] < env[s] && env[s - 1] > env[f] * 0.15) s--;
      const frame = s * hop;
      if (frame - found[found.length - 1] >= gap * rate) found.push(frame);
      last = f;
    }
  }
  return found;
}

// `count` equal slices between start and end.
export function evenCuts(start, end, count) {
  return Array.from({ length: count }, (_, i) => Math.round(start + (end - start) * i / count));
}

// Cut points (sorted, inside [start, end)) to [start, end] pairs, at most `max` of them.
export function regions(cuts, start, end, max = 16) {
  const points = [...new Set(cuts.filter(c => c >= start && c < end).concat(start))].sort((a, b) => a - b).slice(0, max);
  return points.map((p, i) => [p, i + 1 < points.length ? points[i + 1] : end]);
}

// The tempo that makes `seconds` last a whole number of bars (1, 2 or 4) between 70 and 160 BPM.
export function fitTempo(seconds) {
  let best = null;
  for (const bars of [1, 2, 4, 8]) {
    const bpm = 240 * bars / seconds;
    if (bpm >= 70 && bpm <= 160) {
      const score = Math.abs(bpm - 110);
      if (!best || score < best.score) best = { bpm: Math.round(bpm * 10) / 10, bars, score };
    }
  }
  return best && { bpm: best.bpm, bars: best.bars };
}

export function reverse(sound) {
  return { rate: sound.rate, channels: sound.channels.map(ch => ch.slice().reverse()) };
}

// 16-bit PCM WAV. `channels` are Float32Arrays of equal length (1 or 2).
export function encodeWav(channels, rate) {
  const n = channels[0].length, c = channels.length;
  const buffer = new ArrayBuffer(44 + n * c * 2);
  const view = new DataView(buffer);
  const ascii = (at, str) => [...str].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
  ascii(0, 'RIFF'); view.setUint32(4, buffer.byteLength - 8, true); ascii(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, c, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * c * 2, true);
  view.setUint16(32, c * 2, true); view.setUint16(34, 16, true);
  ascii(36, 'data'); view.setUint32(40, n * c * 2, true);
  let at = 44;
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++, at += 2) {
    const v = clamp(channels[k][i], -1, 1);
    view.setInt16(at, Math.round(v < 0 ? v * 32768 : v * 32767), true);
  }
  return buffer;
}

// Peaks for drawing: `bins` maxima of |x| between start and end.
export function peaks(sound, bins, start = 0, end = sound.channels[0].length) {
  const out = new Float32Array(bins);
  const x = sound.channels;
  const span = Math.max(1, end - start);
  for (let b = 0; b < bins; b++) {
    const s = start + Math.floor(span * b / bins), e = start + Math.max(Math.floor(span * (b + 1) / bins), Math.floor(span * b / bins) + 1);
    let p = 0;
    for (const ch of x) for (let i = s; i < e && i < ch.length; i += 1 + ((e - s) >> 7)) p = Math.max(p, Math.abs(ch[i]));
    out[b] = p;
  }
  return out;
}

// The last frame above -60 dB of the peak, for trimming a rendered tail.
export function tailEnd(channels, rate, minFrames) {
  let p = 0;
  for (const ch of channels) for (const v of ch) p = Math.max(p, Math.abs(v));
  const floor = p * dbToGain(-60);
  let e = channels[0].length - 1;
  while (e > minFrames && channels.every(ch => Math.abs(ch[e]) <= floor)) e--;
  return Math.min(channels[0].length, e + Math.round(rate * 0.05));
}
