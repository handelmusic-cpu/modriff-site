export const palettes = {
  Studio: ['#e8b04a', '#5fc4b0', '#d65c46', '#0b0c0b'],
  Dusk: ['#ff9d6c', '#7a6cf0', '#e0487b', '#0e0a18'],
  Reef: ['#ffd166', '#2ec4d6', '#ff6b5e', '#04141c'],
  Moss: ['#d9c26a', '#7fae5a', '#b3653a', '#0c100a'],
  Ember: ['#ffc04d', '#e8622c', '#a3242c', '#100806'],
  Tape: ['#efe6cf', '#a9a79c', '#c8402f', '#141311'],
  Sepia: ['#f0d9a8', '#b98a52', '#7d4a2a', '#130d08'],
  Lamp: ['#ffb52e', '#e2466b', '#5a3fc0', '#12060c'],
  Arcade: ['#ffe14d', '#22d3ee', '#ff3d8b', '#070514'],
  Sunset: ['#ffb347', '#a24bff', '#ff4f79', '#0b0420'],
  Phosphor: ['#b8ff9f', '#33d17a', '#0f9d6b', '#030b06'],
  Mono: ['#f4f4f0', '#9ba3ab', '#5d666f', '#08090a'],
  Candy: ['#ffd1dc', '#7ad7f0', '#ff7eb6', '#120d18'],
  Neon: ['#5cf2ff', '#8b5cff', '#ff3df0', '#04030d'],
  Ice: ['#eafcff', '#69b7ff', '#3c5bff', '#02060f'],
  Solar: ['#fff0b3', '#ff8a2b', '#ff3b2f', '#090306']
};

export const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
export const mix = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);
export const color = (c, alpha = 1) => `rgba(${c.map(Math.round).join(',')},${alpha})`;

export function inks([a, b, c, bg]) {
  return { a: rgb(a), b: rgb(b), c: rgb(c), bg: rgb(bg) };
}
