export const palettes = {
  Studio: ['#e8b04a', '#5fc4b0', '#d65c46', '#0b0c0b'],
  Dusk: ['#ff9d6c', '#7a6cf0', '#e0487b', '#0e0a18'],
  Reef: ['#ffd166', '#2ec4d6', '#ff6b5e', '#04141c'],
  Moss: ['#d9c26a', '#7fae5a', '#b3653a', '#0c100a'],
  Ember: ['#ffc04d', '#e8622c', '#a3242c', '#100806'],
  Tape: ['#efe6cf', '#a9a79c', '#c8402f', '#141311']
};

export const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
export const mix = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);
export const color = (c, alpha = 1) => `rgba(${c.map(Math.round).join(',')},${alpha})`;

export function inks([a, b, c, bg]) {
  return { a: rgb(a), b: rgb(b), c: rgb(c), bg: rgb(bg) };
}
