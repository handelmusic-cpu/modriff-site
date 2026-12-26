import { flockCheckpoints } from './flock.js?v=befda665';

export const BANDS = 48;
export const WAVE = 256;
export const FPS = 30;

export function frameAt(table, seconds) {
  return Math.max(0, Math.min(table.count - 1, Math.floor(seconds * table.fps + 1e-8)));
}

// One immutable row for any renderer. Tide also needs random access to earlier rows.
export function readFrame(table, index) {
  const offset = index * BANDS;
  return {
    table, index,
    peak: table.peak[index],
    rms: table.rms[index],
    hit: table.hit[index],
    bass: table.bass[index],
    mids: table.mids[index],
    highs: table.highs[index],
    centroid: table.centroid[index],
    drive: table.drive[index],
    wave: table.wave.subarray(index * WAVE, (index + 1) * WAVE),
    spec: table.spectrum.subarray(offset, offset + BANDS)
  };
}

function fftPlan(sampleRate) {
  // A Hann window of about 90 ms resolves the lower octaves even at 60 fps.
  const size = 2 ** Math.round(Math.log2(sampleRate * 0.09));
  const real = new Float64Array(size), imag = new Float64Array(size);
  const window = new Float32Array(size), reversed = new Uint32Array(size);
  const cos = new Float64Array(size / 2), sin = new Float64Array(size / 2);
  for (let i = 0; i < size; i++) {
    const angle = i * 2 * Math.PI / size;
    window[i] = (1 - Math.cos(angle)) * 0.5;
    reversed[i] = (reversed[i >> 1] >>> 1) | ((i & 1) * (size >> 1));
    if (i < size / 2) {
      cos[i] = Math.cos(angle);
      sin[i] = -Math.sin(angle);
    }
  }

  function accumulate(samples, centre, power) {
    imag.fill(0);
    const start = centre - size / 2;
    for (let i = 0; i < size; i++) {
      const n = start + i;
      real[reversed[i]] = n >= 0 && n < samples.length ? samples[n] * window[i] : 0;
    }
    for (let half = 1; half < size; half *= 2) {
      const stride = size / (2 * half);
      for (let base = 0; base < size; base += 2 * half) {
        for (let j = 0; j < half; j++) {
          const a = base + j, b = a + half, k = j * stride;
          const r = real[b] * cos[k] - imag[b] * sin[k];
          const i = real[b] * sin[k] + imag[b] * cos[k];
          real[b] = real[a] - r;
          imag[b] = imag[a] - i;
          real[a] += r;
          imag[a] += i;
        }
      }
    }
    for (let i = 1; i < size / 2; i++) {
      power[i] += real[i] ** 2 + imag[i] ** 2;
    }
  }

  // Keep a fractional centre for bands narrower than one FFT bin.
  const edge = b => 35 * (Math.min(16_000, sampleRate / 2) / 35) ** (b / BANDS);
  const bands = Array.from({ length: BANDS }, (_, b) => {
    const hz = edge(b + 0.5);
    const bin = Math.min(size / 2 - 1, hz * size / sampleRate);
    return { hz, bin, from: Math.ceil(edge(b) * size / sampleRate), to: edge(b + 1) * size / sampleRate };
  });
  return { size, accumulate, bands };
}

// A short stretch of the waveform for each frame. It starts at a rising zero crossing
// after the deepest dip, like a scope's trigger, or the trace would jitter sideways.
function traceReader(channels, sampleRate) {
  const step = Math.max(1, Math.round(sampleRate / 12000)), search = Math.round(sampleRate / 45);
  const at = n => {
    let sum = 0;
    for (const samples of channels) sum += samples[n] ?? 0;
    return sum / channels.length;
  };
  return (from, out) => {
    let start = from, dip = 0;
    for (let n = from; n < from + search; n++) {
      const v = at(n);
      if (v < dip) { dip = v; start = n; }
    }
    for (let n = 0; n < search && at(start) < 0; n++) start++;
    for (let i = 0; i < WAVE; i++) {
      let sum = 0;
      for (let j = 0; j < step; j++) sum += at(start + i * step + j);
      out[i] = sum / step;
    }
  };
}

export function analyze(channels, sampleRate, fps = FPS, progress = () => {}) {
  const duration = channels[0].length / sampleRate;
  const count = Math.ceil(channels[0].length * fps / sampleRate);
  const column = () => new Float32Array(count);
  const table = {
    duration, count, fps, sampleRate, peak: column(), rms: column(), hit: column(),
    bass: column(), mids: column(), highs: column(), centroid: column(), left: column(), right: column(),
    spectrum: new Float32Array(count * BANDS), hits: [],
    drive: column(), wave: new Float32Array(count * WAVE)
  };
  const trace = traceReader(channels, sampleRate);
  const { size, accumulate, bands } = fftPlan(sampleRate);
  const power = new Float64Array(size / 2 + 1);
  const low = new Float64Array(channels.length);
  const lowCoeff = 1 - Math.exp(-2 * Math.PI * 160 / sampleRate);
  const release = Math.exp(-1 / (fps * 0.14));
  let floor = 0, lastHit = -Infinity, envelope = 0, drive = 0;

  for (let i = 0; i < count; i++) {
    const from = Math.ceil(i * sampleRate / fps);
    const to = Math.min(channels[0].length, Math.ceil((i + 1) * sampleRate / fps));
    let peak = 0, sum = 0, lowSum = 0;
    const sides = [0, 0];
    power.fill(0);
    // Sum power, not samples. A wide stereo sound can cancel completely in a mono mix.
    for (let ch = 0; ch < channels.length; ch++) {
      const samples = channels[ch];
      let lp = low[ch];
      for (let j = from; j < to; j++) {
        const v = samples[j];
        peak = Math.max(peak, Math.abs(v));
        sum += v * v;
        sides[Math.min(ch, 1)] += v * v;
        lp += lowCoeff * (v - lp);
        lowSum += lp * lp;
      }
      low[ch] = lp;
      accumulate(samples, (from + to) >>> 1, power);
    }
    const samples = (to - from) * channels.length;
    table.peak[i] = peak;
    table.rms[i] = Math.sqrt(sum / samples);
    // Each side for the stereo meters. Mono plays the same level on both.
    table.left[i] = Math.sqrt(sides[0] / (to - from));
    table.right[i] = channels.length > 1 ? Math.sqrt(sides[1] / (to - from)) : table.left[i];

    // A causal detector keeps attacks on their audio frame. Centred FFT windows
    // would anticipate the beat. A short refractory period rejects kick tails.
    const level = Math.sqrt(lowSum / samples);
    const rise = level - floor;
    envelope *= release;
    if (i - lastHit >= fps * 0.11 && rise > Math.max(0.0008, floor * 0.42)) {
      lastHit = i;
      table.hits.push(i);
      envelope = Math.min(1, 1.6 * rise / (level + 0.0001));
    }
    table.hit[i] = envelope;
    floor = Math.max(level, floor * Math.exp(-1 / (fps * 0.105)));

    let weight = 0, moment = 0;
    for (let b = 0; b < BANDS; b++) {
      const { hz, bin, from: left, to: right } = bands[b];
      const k = Math.floor(bin);
      let energy = power[k] + (power[k + 1] - power[k]) * (bin - k);
      for (let j = left; j < right && j < size / 2; j++) energy = Math.max(energy, power[j]);
      const mag = 4 * Math.sqrt(energy / channels.length) / size;
      const value = Math.max(0, Math.min(1, 1 + Math.log10(mag + 1e-9) / 3.5));
      table.spectrum[i * BANDS + b] = value;
      const region = hz < 180 ? table.bass : hz < 2500 ? table.mids : table.highs;
      region[i] = Math.max(region[i], value);
      weight += mag;
      moment += mag * b;
    }
    // A running total, so motion pushed by the bass can be read at any frame.
    drive += (0.12 + table.bass[i] ** 2 + 0.6 * envelope) / fps;
    table.drive[i] = drive;
    trace(from, table.wave.subarray(i * WAVE, (i + 1) * WAVE));
    table.centroid[i] = weight ? moment / weight / (BANDS - 1) : 0;
    if (i % 64 === 0) progress(i / count);
  }
  fit(table);
  table.flock = flockCheckpoints(table);
  return table;
}

// Finished masters sit in a narrow, loud band, so raw levels barely change through a
// song and every style looks half asleep. Each song is measured against itself: its
// loud moments reach the top of every scale and its ordinary moments sit well below.
function fit(table) {
  const quantile = (values, p) => {
    const sorted = Float32Array.from(values).sort();
    return sorted[Math.floor(p * (sorted.length - 1))] ?? 0;
  };
  const scale = (column, gain) => { for (let i = 0; i < column.length; i++) column[i] = Math.min(1, column[i] * gain); };
  const stretch = (column, lo, hi) => {
    const span = Math.max(1e-4, hi - lo);
    for (let i = 0; i < column.length; i++) column[i] = Math.max(0, Math.min(1, (column[i] - lo) / span));
  };
  // Gains are capped so a near-silent file isn't blown up into noise.
  const level = Math.min(12, 0.85 / Math.max(1e-4, quantile(table.rms, 0.98)));
  for (const column of [table.rms, table.left, table.right]) scale(column, level);
  scale(table.peak, Math.min(12, 0.95 / Math.max(1e-4, quantile(table.peak, 0.99))));
  for (const name of ['bass', 'mids', 'highs']) {
    const column = table[name];
    stretch(column, quantile(column, 0.3), quantile(column, 0.995));
  }
  stretch(table.spectrum, quantile(table.spectrum, 0.4), quantile(table.spectrum, 0.997));
  const wave = table.wave.map(Math.abs);
  const gain = Math.min(8, 0.9 / Math.max(1e-4, quantile(wave, 0.995)));
  for (let i = 0; i < table.wave.length; i++) table.wave[i] = Math.max(-1, Math.min(1, table.wave[i] * gain));
  let drive = 0;
  for (let i = 0; i < table.count; i++) {
    drive += (0.12 + table.bass[i] ** 2 + 0.6 * table.hit[i]) / table.fps;
    table.drive[i] = drive;
  }
}
