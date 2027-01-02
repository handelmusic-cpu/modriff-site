// Three small instruments to loop without a microphone: drums, keys and a bass.
// Each sound is made once, here, and played by the audio thread, which hands it
// to the recorder as it would the microphone. Keys and bass share the demo's
// key, D minor, and its five notes that go with everything.
const tau = 2 * Math.PI;
const fifths = [0, 3, 5, 7, 10];
const names = { 0:'D', 3:'F', 5:'G', 7:'A', 10:'C' };
const notes = Array.from({ length:10 }, (_, i) => fifths[i % 5] + 12 * Math.floor(i / 5));
export const keys = ['KeyA','KeyS','KeyD','KeyF','KeyG','KeyH','KeyJ','KeyK','KeyL','Semicolon'];
export const sets = [
  { id:'drums', name:'Drums', pads:['Kick','Snare','Clap','Hat','Open','Rim','Low tom','High tom','Shaker','Bell'] },
  { id:'keys', name:'Keys', pads:notes.map(n => names[n % 12]) },
  { id:'bass', name:'Bass', pads:notes.map(n => names[n % 12]) }
];

export function render(rate) {
  let seed = 77;
  const noise = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2147483648 - 1;
  const make = (seconds, fn) => {
    const out = new Float32Array(Math.round(seconds * rate));
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      out[i] = fn(t) * Math.min(1, t / .0015, (seconds - t) * 80);
    }
    return out;
  };
  let last = 0;
  const bright = () => { const n = noise(), v = n - last; last = n; return v; };
  const drop = (hz, by, fast, slow) => t => Math.sin(tau * (hz * t + by * (1 - Math.exp(-fast * t)))) * Math.exp(-slow * t);
  const kick = drop(50, 2.9, 46, 9), low = drop(92, .8, 30, 9), high = drop(150, .9, 34, 11);
  const drums = [
    make(.5, t => .85 * kick(t)),
    make(.25, t => (.4 * noise() + .32 * Math.sin(tau * 186 * t)) * Math.exp(-20 * t)),
    make(.3, t => .42 * bright() * ((t < .03 ? Math.exp(-130 * (t % .01)) : 1) * Math.exp(-17 * t))),
    make(.07, t => .24 * bright() * Math.exp(-62 * t)),
    make(.36, t => .2 * bright() * Math.exp(-9 * t)),
    make(.06, t => .5 * Math.sin(tau * 1720 * t) * Math.exp(-80 * t)),
    make(.45, t => .6 * low(t)),
    make(.36, t => .55 * high(t)),
    make(.12, t => .2 * bright() * Math.min(1, t * 40) * Math.exp(-24 * t)),
    make(.5, t => .2 * (Math.sin(tau * 562 * t) + Math.sin(tau * 845 * t)) * Math.exp(-11 * t))
  ];
  const pitch = (root, n) => root * 2 ** (n / 12);
  return [...drums,
    ...notes.map(n => { const f = pitch(293.66, n); return make(1.5, t =>
      .3 * Math.sin(tau * f * t + 1.1 * Math.sin(tau * f * 2 * t) * Math.exp(-7 * t)) * Math.exp(-3.2 * t)); }),
    ...notes.map(n => { const f = pitch(73.42, n); return make(.9, t =>
      .5 * (Math.sin(tau * f * t) + .35 * Math.sin(tau * f * 2 * t) + .16 * Math.sin(tau * f * 3 * t) * Math.exp(-6 * t)) * Math.exp(-3.4 * t)); })
  ];
}
