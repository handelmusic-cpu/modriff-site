'use strict';
const $ = (id) => document.getElementById(id);
const rate = 48000;
const tau = 2 * Math.PI;
function randomStream(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

// An original loop gives the controls something musical to respond to before import.
function demoTrack() {
  const buffer = new AudioBuffer({ sampleRate: rate, length: rate * 32, numberOfChannels: 2 });
  const noise = randomStream(453);
  const notes = [45, 52, 60, 64, 43, 50, 59, 62, 41, 48, 57, 60, 48, 55, 62, 64].map(
    (n) => tau * 440 * 2 ** ((n - 69) / 12),
  );
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const t = i / rate,
        beat = t % 0.5,
        bar = t % 4,
        step = t % 0.25;
      const base = (Math.floor(t / 4) % 4) * 4;
      const bass = notes[base];
      let sample = 0.43 * Math.sin(315 * beat + 12 * (1 - Math.exp(-42 * beat))) * Math.exp(-11 * beat);
      sample += 0.22 * Math.sin((bass * bar) / 2) * Math.exp(-2 * beat);
      for (let j = 0; j < 4; j++) {
        sample +=
          0.068 * Math.sin(notes[base + j] * bar * (1 + ch * 0.001)) * Math.sin((Math.PI * bar) / 4);
      }
      sample += 0.16 * Math.sin(notes[base + (Math.floor(t * 4) % 4)] * 2 * step) * Math.exp(-12 * step);
      sample += (noise() - 0.5) * Math.exp(-80 * step) * 0.105;
      data[i] = sample * Math.min(1, bar * 40, (4 - bar) * 40, (32 - t) * 1.5);
    }
  }
  return buffer;
}

// Some browsers omit AIFF from decodeAudioData. Read uncompressed PCM there.
function readAIFF(bytes) {
  const v = new DataView(bytes);
  const tag = (i) => String.fromCharCode(...new Uint8Array(bytes, i, 4));
  if (tag(0) !== 'FORM' || !['AIFF', 'AIFC'].includes(tag(8))) throw Error('Unsupported audio');
  let channels, length, bits, sampleRate, start, end, little;
  for (let i = 12; i + 8 <= v.byteLength; ) {
    const n = v.getUint32(i + 4),
      p = i + 8;
    if (tag(i) === 'COMM') {
      channels = v.getUint16(p);
      length = v.getUint32(p + 2);
      bits = v.getUint16(p + 6);
      sampleRate = Math.round(v.getUint32(p + 10) * 2 ** (v.getUint16(p + 8) - 16383 - 31));
      const encoding = tag(8) === 'AIFC' ? tag(p + 18) : 'NONE';
      little = encoding === 'sowt';
      if (!little && !['NONE', 'twos'].includes(encoding)) throw Error('Compressed AIFF');
    }
    if (tag(i) === 'SSND') {
      start = p + 8 + v.getUint32(p);
      end = p + n;
    }
    i = p + n + (n % 2);
  }
  if (
    !start ||
    ![8, 16, 24, 32].includes(bits) ||
    start + (length * channels * bits) / 8 > Math.min(end, bytes.byteLength)
  )
    throw Error('Invalid AIFF');
  const buffer = new AudioBuffer({ numberOfChannels: channels, length, sampleRate });
  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) {
      const pos = start + ((i * channels + c) * bits) / 8;
      let value = 0;
      for (let j = 0; j < bits / 8; j++)
        value = (value << 8) | v.getUint8(pos + (little ? bits / 8 - 1 - j : j));
      data[i] = (value << (32 - bits)) / 2147483648;
    }
  }
  return buffer;
}
async function decode(file) {
  const bytes = await file.arrayBuffer();
  const ctx = new OfflineAudioContext(2, 1, rate);
  let buffer;
  try {
    buffer = await ctx.decodeAudioData(bytes.slice(0));
  } catch {
    buffer = readAIFF(bytes);
  }
  if (buffer.sampleRate === rate && buffer.numberOfChannels <= 2) return buffer;
  const mix = new OfflineAudioContext(
    Math.min(2, buffer.numberOfChannels),
    Math.ceil(buffer.duration * rate),
    rate,
  );
  const player = mix.createBufferSource();
  player.buffer = buffer;
  player.connect(mix.destination);
  player.start();
  return mix.startRendering();
}

function envelope(buffer) {
  const peaks = new Float32Array(Math.min(4096, buffer.length));
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const samples = buffer.getChannelData(c);
    let i = 0;
    for (let j = 0; j < peaks.length; j++) {
      const end = Math.floor(((j + 1) * samples.length) / peaks.length);
      let peak = peaks[j];
      while (i < end) peak = Math.max(peak, Math.abs(samples[i++]));
      peaks[j] = peak;
    }
  }
  return peaks;
}

function spectrumReader() {
  const n = 2048,
    real = new Float32Array(n),
    imag = new Float32Array(n);
  const window = [],
    cos = [],
    sin = [],
    reverse = [],
    bands = [];
  for (let i = 0; i < n; i++) {
    window[i] = 0.5 - 0.5 * Math.cos((tau * i) / n);
    cos[i] = Math.cos((-tau * i) / n);
    sin[i] = Math.sin((-tau * i) / n);
    reverse[i] = parseInt(i.toString(2).padStart(11, '0').split('').reverse().join(''), 2);
    bands[i] = Math.min(47, Math.floor((48 * Math.log(1 + i / 4)) / Math.log(1 + n / 8)));
  }
  return (a, b, center) => {
    imag.fill(0);
    for (let i = 0; i < n; i++) {
      const k = center + i - n / 2;
      real[reverse[i]] = ((a[k] || 0) + (b[k] || 0)) * 0.5 * window[i];
    }
    for (let half = 1; half < n; half *= 2) {
      for (let start = 0; start < n; start += half * 2) {
        for (let i = start; i < start + half; i++) {
          const j = i + half,
            k = ((i - start) * n) / (2 * half);
          const x = real[j] * cos[k] - imag[j] * sin[k],
            y = real[j] * sin[k] + imag[j] * cos[k];
          real[j] = real[i] - x;
          imag[j] = imag[i] - y;
          real[i] += x;
          imag[i] += y;
        }
      }
    }
    const out = new Float32Array(48);
    for (let i = 1; i < n / 2; i++) {
      const mag = real[i] ** 2 + imag[i] ** 2;
      out[bands[i]] = Math.max(out[bands[i]], mag);
    }
    for (let i = 0; i < 48; i++) out[i] = Math.min(1, Math.log1p(Math.sqrt(out[i])) / 5);
    return out;
  };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
async function analyse(buffer, fps, active) {
  const stride = rate / fps,
    frames = [],
    spectrum = spectrumReader();
  const a = buffer.getChannelData(0),
    b = buffer.getChannelData(buffer.numberOfChannels - 1);
  let hit = 0,
    bass = 0,
    low = 0;
  for (let start = 0; start < buffer.length; start += stride) {
    const end = Math.min(buffer.length, start + stride);
    let peak = 0,
      sum = 0,
      power = 0;
    const trace = new Float32Array(320);
    for (let i = start; i < end; i++) {
      peak = Math.max(peak, Math.abs(a[i]), Math.abs(b[i]));
      sum += (a[i] ** 2 + b[i] ** 2) / 2;
      low += 0.021 * ((a[i] + b[i]) / 2 - low);
      power += low * low;
    }
    for (let i = 0; i < trace.length; i++)
      trace[i] = a[start + Math.floor((i * (end - start)) / trace.length)];
    const energy = Math.sqrt(power / (end - start));
    hit = Math.min(1, Math.max(hit * Math.exp(-10 / fps), (energy - bass) * 9));
    bass = energy + (bass - energy) * Math.exp(-15 / fps);
    frames.push({
      peak,
      rms: Math.sqrt(sum / (end - start)),
      hit,
      trace,
      bands: spectrum(a, b, start + stride / 2),
    });
    if (frames.length % 250 === 0) {
      await tick();
      if (!active()) return null;
    }
  }
  return { frames, fps, duration: buffer.duration, peaks: envelope(buffer) };
}
