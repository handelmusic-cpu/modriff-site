// The waveform: the whole sound, the played region bright, two handles to trim it, and slice
// markers while chopping. Drag a handle (or press it and use the arrow keys) to move it.
import { peaks } from './dsp.js';

export class Wave {
  constructor(canvas, { onTrim, onTap }) {
    this.canvas = canvas;
    this.onTrim = onTrim;
    this.onTap = onTap;
    this.sound = null;
    this.start = 0;
    this.end = 0;
    this.markers = [];
    this.color = '#74edcf';
    this.drag = null;
    this.head = null;
    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.move(e));
    canvas.addEventListener('pointerup', e => this.up(e));
    canvas.addEventListener('pointercancel', () => { this.drag = null; });
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  set(sound, start, end, { markers = [], color } = {}) {
    if (sound !== this.sound) this.cache = null;
    this.sound = sound;
    this.start = start;
    this.end = end;
    this.markers = markers;
    if (color) this.color = color;
    this.draw();
  }

  get frames() { return this.sound ? this.sound.channels[0].length : 0; }
  x(frame) { return frame / Math.max(1, this.frames) * this.canvas.clientWidth; }
  frame(x) { return Math.round(Math.max(0, Math.min(1, x / this.canvas.clientWidth)) * this.frames); }

  down(e) {
    if (!this.sound) return;
    const r = this.canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const ds = Math.abs(x - this.x(this.start)), de = Math.abs(x - this.x(this.end));
    const reach = e.pointerType === 'touch' ? 28 : 14;
    if (Math.min(ds, de) <= reach) {
      this.drag = ds <= de ? 'start' : 'end';
      this.canvas.setPointerCapture(e.pointerId);
    } else this.tapAt = x;
  }

  move(e) {
    if (!this.drag) return;
    const r = this.canvas.getBoundingClientRect();
    const f = this.frame(e.clientX - r.left);
    const min = Math.round(this.sound.rate * 0.01);
    if (this.drag === 'start') this.start = Math.min(f, this.end - min);
    else this.end = Math.max(f, this.start + min);
    this.draw();
  }

  up(e) {
    if (this.drag) {
      this.drag = null;
      this.onTrim(this.start, this.end);
    } else if (this.tapAt !== undefined && this.sound) {
      this.onTap?.(this.frame(this.tapAt));
    }
    this.tapAt = undefined;
  }

  nudge(which, frames) {
    if (!this.sound) return;
    const min = Math.round(this.sound.rate * 0.01);
    if (which === 'start') this.start = Math.max(0, Math.min(this.start + frames, this.end - min));
    else this.end = Math.min(this.frames, Math.max(this.end + frames, this.start + min));
    this.draw();
    this.onTrim(this.start, this.end);
  }

  playhead(frame) {
    this.head = frame;
    this.draw();
  }

  draw() {
    const c = this.canvas, dpr = devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight;
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      this.cache = null;
    }
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    if (!this.sound) {
      g.fillStyle = '#a3a8b5';
      g.font = '15px Outfit, system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText('Empty pad: record, load a file or pick a sound', w / 2, h / 2 + 5);
      return;
    }
    const bins = Math.max(32, Math.floor(w));
    if (!this.cache || this.cache.length !== bins) {
      this.cache = peaks(this.sound, bins);
      const top = Math.max(...this.cache) || 1;
      this.cache = this.cache.map(v => v / top);
    }
    const mid = h / 2, s = this.x(this.start), e = this.x(this.end);
    for (let i = 0; i < bins; i++) {
      const x = i * w / bins, y = Math.max(1, this.cache[i] * (mid - 6));
      g.fillStyle = x >= s && x <= e ? this.color : '#3a3d47';
      g.fillRect(x, mid - y, Math.max(1, w / bins - 0.5), y * 2);
    }
    g.fillStyle = '#0006';
    g.fillRect(0, 0, s, h);
    g.fillRect(e, 0, w - e, h);
    g.strokeStyle = '#ffd23f';
    g.lineWidth = 1.5;
    for (const m of this.markers) {
      const x = this.x(m);
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke();
    }
    for (const [x, flip] of [[s, 1], [e, -1]]) {
      g.fillStyle = '#f5f6f8';
      g.fillRect(x - 1, 0, 2, h);
      g.beginPath();
      g.moveTo(x, 0); g.lineTo(x + 12 * flip, 0); g.lineTo(x, 14);
      g.moveTo(x, h); g.lineTo(x + 12 * flip, h); g.lineTo(x, h - 14);
      g.fill();
    }
    if (this.head !== null) {
      g.fillStyle = '#ffffffcc';
      g.fillRect(this.x(this.head), 0, 1.5, h);
    }
  }
}
