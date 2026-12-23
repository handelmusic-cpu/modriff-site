import { mulberry32 } from './random.js?v=2ff7d3c5';

// A short instrumental loop gives the style chooser real audio to draw from
// before the first file is opened. It goes through exactly the same analysis.
export function demoTrack(context) {
  const rate = 32000, beat = 0.625;
  const buffer = context.createBuffer(1, rate * 20, rate);
  const pcm = buffer.getChannelData(0), random = mulberry32(17);
  const chords = [
    [38, 53, 57, 60, 64], [34, 53, 57, 60, 62],
    [41, 53, 57, 60, 67], [36, 52, 55, 59, 62]
  ];
  function voice(start, length, synth) {
    const offset = Math.round(start * beat * rate);
    for (let i = 0; i < length * rate && i + offset < pcm.length; i++) {
      pcm[i + offset] += synth(i / rate) * Math.min(1, i / 32, (length * rate - i) / 320);
    }
  }
  function note(start, key, gain, decay) {
    const omega = 2 * Math.PI * 440 * 2 ** ((key - 69) / 12);
    voice(start, decay * 4, t => {
      const p = omega * t;
      const tone = Math.sin(p + 1.3 * Math.sin(2 * p) * Math.exp(-9 * t)) + 0.16 * Math.sin(p * 2.005);
      return tone * gain * Math.exp(-t / decay);
    });
  }

  let noise = 0;
  for (let bar = 0; bar < 8; bar++) {
    const start = 4 * bar, chord = chords[bar % 4];
    for (const offset of [0, 1.5, 2.5]) {
      voice(start + offset, 0.4, t =>
        0.49 * Math.exp(-13 * t) * Math.sin(2 * Math.PI * 50 * t - 19 * Math.exp(-35 * t)));
      note(start + offset, chord[0] + (offset === 2.5 ? 12 : 0), 0.2, 0.32);
    }
    for (let i = 1; i <= 4; i++) note(start + i * 0.016, chord[i], 0.074, 1);
    for (const [i, step] of [3, 2, 4, 1, 3].entries()) {
      note(start + [0, 0.75, 1.5, 2.5, 3.25][i], chord[step] + (bar > 3 ? 12 : 0), 0.1, 0.24);
    }
    for (let i = 0; i < 8; i++) {
      const snare = i % 4 === 2;
      voice(start + i * 0.5, 0.22, t => {
        const sample = random() - 0.5;
        const hat = sample - noise;
        noise = sample;
        return (snare ? sample * 0.21 : hat * (i % 2 ? 0.085 : 0.045)) * Math.exp(-t * (snare ? 18 : 42));
      });
    }
  }
  for (let i = 0; i < pcm.length; i++) {
    if (i >= 15000) pcm[i] += 0.17 * pcm[i - 15000];
    pcm[i] = Math.tanh(pcm[i] * 1.4) * Math.min(1, (pcm.length - i) / (rate * 0.4));
  }
  return buffer;
}
