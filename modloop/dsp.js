// Changes to a whole loop, made off the audio thread (shape.js runs these in a worker).
// A loop has no ends: every read wraps, so what comes out still joins up.
const wrap = (i, n) => ((i % n) + n) % n;

// Read at another speed: shorter and higher, or longer and lower.
export function resample(data, frames) {
  const n = data.length, out = new Float32Array(frames), step = n / frames;
  // Going faster folds what is above the new top back down as noise: average it away first.
  const wide = Math.max(1, Math.round(step));
  for (let i = 0; i < frames; i++) {
    const at = i * step, k = Math.floor(at), f = at - k;
    let v = 0;
    for (let j = 0; j < wide; j++) {
      const a = data[wrap(k + j - 1, n)], b = data[wrap(k + j, n)], c = data[wrap(k + j + 1, n)], d = data[wrap(k + j + 2, n)];
      v += b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
    }
    out[i] = v / wide;
  }
  return out;
}

// Another length at the same pitch: overlapping windows, each slid to where it
// fits the one before it best (WSOLA).
export function stretch(data, frames, rate) {
  const n = data.length;
  if (n === frames) return data.slice();
  const hops = Math.max(4, Math.round(frames / (rate * .022))), hop = frames / hops;
  const size = Math.ceil(hop), reach = Math.round(rate * .009);
  const out = new Float32Array(frames);
  let from = 0;
  for (let h = 0; h < hops; h++) {
    const put = Math.round(h * hop), next = Math.round((h + 1) * hop), want = Math.round(h * hop * n / frames);
    let best = want;
    if (h) {
      // `carry` is how the last window would have gone on.
      const carry = from;
      let top = -Infinity;
      const score = (at, by) => {
        let dot = 0, sum = 1e-9;
        for (let j = 0; j < size; j += by) {
          const a = data[wrap(carry + j, n)], b = data[wrap(at + j, n)];
          dot += a * b; sum += b * b;
        }
        return dot / Math.sqrt(sum);
      };
      const look = (a, b, step, by) => {
        for (let at = a; at <= b; at += step) { const s = score(at, by); if (s > top) { top = s; best = at; } }
      };
      // The last window has to meet the first one again, so the slides close to nothing.
      const room = Math.round(Math.min(1, (hops - h) / 4) * reach);
      look(want - room, want + room, 12, 6);
      const mid = best; top = -Infinity;
      look(Math.max(want - room, mid - 11), Math.min(want + room, mid + 11), 1, 3);
    }
    // Half-window fades: this one in over [put, next), and out over the same again.
    const fade = next - put;
    for (let j = 0; j < fade; j++) {
      const w = .5 - .5 * Math.cos(Math.PI * (j + .5) / fade);
      out[put + j] += data[wrap(best + j, n)] * w;
    }
    const last = Math.round((h + 2) * hop) - next;
    for (let j = 0; j < last; j++) {
      const w = .5 + .5 * Math.cos(Math.PI * (j + .5) / last);
      out[(next + j) % frames] += data[wrap(best + fade + j, n)] * w;
    }
    from = best + fade;
  }
  return out;
}

export const shapes = {
  reverse: data => data.slice().reverse(),
  half: data => resample(data, data.length * 2),
  double: data => resample(data, data.length / 2),
  // Up or down by semitones, as long as before.
  pitch: (data, rate, by) => {
    const frames = Math.round(data.length / 2 ** (by / 12));
    return stretch(resample(data, frames), data.length, rate);
  },
  fit: (data, rate, frames) => stretch(data, frames, rate)
};
