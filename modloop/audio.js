import { audible, clipFor, limit, wrap } from './engine.js';

// Four original parts so the instrument can be played without mic permission.
// Synthesis runs once, outside the real-time thread. The demo uses exactly
// the same loop buffers, mixer and overdub path as a microphone take.
export function groove(rate, bar) {
  const parts = [];
  const tau = 2 * Math.PI;
  let seed = 151;
  function noise() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  }
  function part(index, bars, play) {
    const data = new Float32Array(bar * bars);
    play((step, seconds, fn) => {
      const start = Math.round(step * bar / 16);
      for (let i = 0; i < seconds * rate; i++) {
        const at = (start + i) % data.length;
        data[at] += fn(i / rate) * Math.min(1, i / (rate * .002), (seconds - i / rate) * 160);
      }
    });
    parts.push({ index, clip: clipFor(data) });
  }
  part(0, 2, hit => {
    for (const beat of [0, 6, 10, 16, 22, 27]) {
      hit(beat, .32, t => .68 * Math.sin(tau * (52 * t + 2.8 * (1 - Math.exp(-48 * t)))) * Math.exp(-14 * t));
    }
    for (const beat of [4, 12, 20, 28]) {
      hit(beat, .14, t => (.29 * noise() + .19 * Math.sin(tau * 191 * t)) * Math.exp(-31 * t));
    }
    for (const beat of [3, 7.1, 13, 14.5, 19, 24, 30]) {
      hit(beat, .18, t => .32 * Math.sin(tau * ((beat % 2 ? 245 : 175) * t + .38 * (1 - Math.exp(-90 * t)))) * Math.exp(-24 * t));
    }
  });
  part(1, 4, hit => {
    for (const [i, root] of [73.42, 65.41, 49, 55].entries()) {
      for (const [step, factor] of [[0, 1], [3, 2], [6, 1], [10, 1.5], [14, 2]]) {
        hit(i * 16 + step, .39, t => {
          const phase = tau * root * factor * t;
          return .29 * (Math.sin(phase) + .26 * Math.sin(phase * 2)) * Math.exp(-7 * t);
        });
      }
    }
  });
  part(2, 4, hit => {
    const chords = [[62, 65, 69, 72], [60, 64, 67, 74], [58, 62, 65, 69], [60, 64, 67, 69]];
    chords.forEach((chord, i) => {
      for (const step of [2, 8, 11]) for (const note of chord) {
        const frequency = 440 * Math.pow(2, (note - 69) / 12);
        hit(i * 16 + step, .75, t => .08 * Math.sin(tau * frequency * t + .7 * Math.sin(tau * frequency * 2 * t) * Math.exp(-9 * t)) * Math.exp(-5 * t));
      }
    });
  });
  part(5, 1, hit => {
    for (let beat = 0; beat < 16; beat++) {
      let prev = 0;
      hit(beat + (beat % 2 ? .09 : 0), .09, t => {
        const next = noise(), high = next - prev;
        prev = next;
        return (beat % 4 === 2 ? .18 : .07) * high * Math.exp(-44 * t);
      });
    }
  });
  return parts;
}

// The least length that holds whole repetitions of every part, or the longest
// part where that would run past `most`.
export function cycle(lengths, most) {
  const gcd = (a, b) => b ? gcd(b, a % b) : a;
  const all = lengths.reduce((a, b) => a / gcd(a, b) * b);
  return all <= most ? all : Math.max(...lengths);
}

// Mix the original takes here, so the headphone click cannot leak in.
export function wav(tracks, rate) {
  const solo = tracks.some(t => t.solo);
  const mix = tracks.filter(t => t.samples && t.level && audible(t, solo));
  if (!mix.length) return null;
  const frames = cycle(mix.map(t => t.samples.length), 180 * rate);
  const buffer = new ArrayBuffer(44 + frames * 2);
  const view = new DataView(buffer);
  const ascii = (at, str) => [...str].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  const u32 = (at, x) => view.setUint32(at, x, true);
  const u16 = (at, x) => view.setUint16(at, x, true);
  ascii(0, 'RIFF'); u32(4, buffer.byteLength - 8); ascii(8, 'WAVEfmt ');
  u32(16, 16); u16(20, 1); u16(22, 1); u32(24, rate);
  u32(28, rate * 2); u16(32, 2); u16(34, 16); ascii(36, 'data'); u32(40, frames * 2);
  for (let i = 0; i < frames; i++) {
    let value = 0;
    for (const t of mix) {
      const n = t.samples.length;
      const j = wrap(i - t.origin, n);
      value += t.samples[j] * t.level * Math.min(1, j / (.003 * rate), (n - 1 - j) / (.003 * rate));
    }
    view.setInt16(44 + i * 2, Math.round(limit(value) * 32767), true);
  }
  return buffer;
}
