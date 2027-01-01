// The Keys face of the pads: two octaves of piano, one above the other, that play the chosen pad at every pitch.
// Two rows rather than one long one keep each key as wide as a fingertip on a phone.
import { noteName } from './dsp.js';

const BLACK = [1, 3, 6, 8, 10], isBlack = n => BLACK.includes(n % 12);
export const SPAN = 48;      // a pad plays up to four octaves either side of its own pitch
// The lowest C on screen for a pad whose own pitch is `root`: its own octave is the bottom row, until moved.
export const lowest = (root, octave) => 12 * (Math.floor(root / 12) + octave);
// A computer's middle row of letters is the white keys and the row above it the black ones.
const TYPED = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon', 'Quote'];
export const typedKey = code => TYPED.indexOf(code);

export class Keys {
  // down(midi, velocity) and up(midi); soft() says whether lower on a key is softer.
  constructor(el, { down, up, soft }) {
    Object.assign(this, { el, down, up, soft, low: null, fingers: new Map(), off: new Map() });
    for (const top of [1, 0]) {
      const row = document.createElement('div');
      for (const black of [false, true]) for (let k = 0; k < 12; k++) {
        if (isBlack(k) !== black) continue;
        const b = document.createElement('button');
        b.className = 'key' + (black ? ' black' : '');
        b.dataset.at = top * 12 + k;
        if (black) b.style.left = `calc(${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter(n => n < k && !isBlack(n)).length} * 100% / 7)`;
        // Enter from a keyboard or a screen reader is a click with no pointer behind it.
        b.onclick = e => { if (e.detail === 0) { const n = this.low + Number(b.dataset.at); this.down(n, 0.85); setTimeout(() => this.up(n), 200); } };
        row.append(b);
      }
      el.append(row);
    }
    const key = e => { const b = document.elementFromPoint(e.clientX, e.clientY)?.closest('.key'); return b && el.contains(b) && !b.disabled ? b : null; };
    const vel = (e, b) => { const r = b.getBoundingClientRect(); return this.soft() ? Math.max(0.4, 1 - 0.6 * Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) ** 1.4) : 0.85; };
    const lift = id => { const f = this.fingers.get(id); if (!f) return; this.fingers.delete(id); f.b.classList.remove('down'); this.up(f.n); };
    const press = (e, b) => { const n = this.low + Number(b.dataset.at); this.fingers.set(e.pointerId, { n, b }); b.classList.add('down'); this.down(n, vel(e, b)); };
    el.onpointerdown = e => { const b = e.button > 0 ? null : key(e); if (!b) return; e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch {} press(e, b); };
    // A finger that slides plays every key it crosses.
    el.onpointermove = e => { const f = this.fingers.get(e.pointerId), b = f && key(e); if (!b || b === f.b) return; lift(e.pointerId); press(e, b); };
    el.onpointerup = el.onpointercancel = e => lift(e.pointerId);
    el.oncontextmenu = e => e.preventDefault();
  }
  paint({ root, octave, color, empty }) {
    this.low = lowest(root, octave);
    this.el.style.setProperty('--c', color);
    for (const b of this.el.querySelectorAll('.key')) {
      const n = this.low + Number(b.dataset.at);
      b.disabled = empty || Math.abs(n - root) > SPAN || n < 0 || n > 127;
      b.classList.toggle('root', n === root);
      b.textContent = n % 12 === 0 ? noteName(n) : '';
      b.setAttribute('aria-label', noteName(n));
    }
  }
  at(midi) { return this.el.querySelector(`.key[data-at="${midi - this.low}"]`); }
  flash(midi) {
    const b = this.at(midi);
    if (!b) return;
    b.classList.add('hit'); clearTimeout(this.off.get(b)); this.off.set(b, setTimeout(() => b.classList.remove('hit'), 140));
  }
}
