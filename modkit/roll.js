// The roll: every pad of the bank as a row (Drums), or one pad across its pitches (Notes). One canvas that draws
// everything and one pointer handler that edits it. It owns the view (zoom, scroll, selection, tool); the notes are
// the project's, and every change goes through api.edit so Undo has it.
//
//   tap an empty cell  adds a note           tap a note  takes it away
//   drag a note        moves it (or the whole selection)
//   drag its right end longer or shorter; up and down there is louder and softer
//   drag empty space   scrolls; with the mouse, or after a short hold, or with Select on, it selects
//   two fingers        zoom and scroll       names on the left  play the pad
//   hold a note (or right-click it)          opens the hit panel (hitpanel.js); while it is open a tap on a note
//                                            chooses it instead of taking it away
//   the corner, top left                     goes to the next bank
import { BAR, BEAT, T16, clipTicks, add, remove, moveBy, noteAt, dedupe, groupOf, baseOf, tidyTick } from './notes.js';
import { noteName } from './dsp.js';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const RULER = 26, HOLD_MS = 330, SLOP = 7;
const BLACK = [1, 3, 6, 8, 10];
const on = (t, every) => Math.abs(t / every - Math.round(t / every)) < 1e-4;

export class Roll {
  constructor(canvas, api) {
    this.cv = canvas;
    this.api = api;           // { editing(), openHit(note), nextBank(), bankName(), clip(), pads(), colorOf(i), selected(), bank(), edit(fn, tag), select(i), play(i, note, vel), stop(i, note), beat() , changed() }
    this.mode = 'drums';
    this.tool = 'edit';
    this.grid = T16;
    this.x0 = 0;              // ticks at the left edge
    this.span = 0;            // ticks across; 0 fits the clip
    this.y0 = 18;             // Notes: the pitch at the bottom edge, semitones from the pad's own + 24
    this.rows = 25;           // Notes: rows on screen
    this.sel = new Set();
    this.pointers = new Map();
    this.lit = new Map();     // row -> until when it glows
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) canvas.addEventListener(t, e => this[t](e));
    canvas.addEventListener('wheel', e => this.wheel(e), { passive: false });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  // ── where things are ──
  get w() { return this.cv.clientWidth; }
  get h() { return this.cv.clientHeight; }
  get left() { return this.w < 560 ? 72 : 92; }
  get velH() { return this.h > 330 ? clamp(this.h * 0.12, 48, 84) : 0; }
  get end() { return clipTicks(this.api.clip()); }
  get ticks() { return this.span ? Math.min(this.span, this.end) : this.end; }
  get nRows() { return this.mode === 'drums' ? 16 : this.rows; }
  get bottom() { return this.h - this.velH; }
  get rowH() { return (this.bottom - RULER) / this.nRows; }
  get perTick() { return (this.w - this.left - 6) / this.ticks; }
  x(t) { return this.left + (t - this.x0) * this.perTick; }
  tick(x) { return this.x0 + (x - this.left) / this.perTick; }
  y(row) { return this.bottom - (row + 1) * this.rowH; }
  rowAt(y) { return clamp(Math.floor((this.bottom - y) / this.rowH), 0, this.nRows - 1); }
  // A row is a pad (Drums) or a pitch (Notes).
  rowOf(n) {
    if (this.mode === 'drums') return n.pad >> 4 === this.api.bank() ? n.pad & 15 : -1;
    return n.pad === this.api.selected() ? n.note + 24 - this.y0 : -1;
  }
  target(row) { return this.mode === 'drums' ? { pad: this.api.bank() * 16 + row, note: 0 } : { pad: this.api.selected(), note: row + this.y0 - 24 }; }
  shown(n) { const r = this.rowOf(n); return r >= 0 && r < this.nRows; }
  // Short drum hits are drawn wide enough to see and to hold.
  // Hits closer together than that keep to their own space.
  width(n) { return Math.max(n.t ? 3 : 9, Math.min(n.len, this.mode === 'drums' && !this.api.pads()[n.pad].hold ? T16 : n.len) * this.perTick - 1.5); }

  setMode(m) { this.mode = m; this.sel.clear(); if (m === 'notes') this.centre(); this.api.changed(); this.draw(); }
  // Notes opens around what is there.
  centre() {
    const mine = this.api.clip().notes.filter(n => n.pad === this.api.selected()).map(n => n.note);
    const mid = mine.length ? (Math.min(...mine) + Math.max(...mine)) / 2 : 5;
    this.y0 = clamp(Math.round(mid + 24 - this.rows / 2), 0, 72 - this.rows);
  }
  fit() { this.span = 0; this.x0 = 0; this.draw(); }
  zoom(by, at = this.left + (this.w - this.left) / 2) {
    const t = this.tick(at);
    this.span = clamp(this.ticks * by, BEAT, this.end);
    this.x0 = t - (at - this.left) / this.perTick;
    this.keep();
    this.draw();
  }
  keep() {
    if (this.span >= this.end) this.span = 0;
    this.x0 = clamp(this.x0, 0, this.end - this.ticks);
  }
  // Brings notes that sit too close to touch far enough apart, the first of them near the left.
  show(list) {
    const at = list.map(n => n.at).sort((a, b) => a - b), gap = Math.min(...at.slice(1).map((t, i) => t - at[i]).filter(d => d > 0.5));
    if (!isFinite(gap) || gap * this.perTick >= 14) return this.draw();
    this.span = clamp((this.w - this.left) / 16 * gap, BEAT, this.end);
    this.x0 = Math.floor(at[0] / BEAT) * BEAT;
    if (at[0] + gap * 3 > this.x0 + this.span) this.x0 = at[0];
    this.keep();
    this.draw();
  }
  selection() { return [...this.sel]; }
  prune() { const live = new Set(this.api.clip().notes); for (const n of this.sel) if (!live.has(n)) this.sel.delete(n); }
  flash(pad, note) {
    const r = this.rowOf({ pad, note });
    if (r >= 0) this.lit.set(r, performance.now() + 130);
  }

  // ── touch and mouse ──
  hit(x, y) {
    if (x < this.left || y < RULER || y > this.bottom) return null;
    const row = this.rowAt(y);
    let best = null;
    for (const n of this.api.clip().notes) {
      if (this.rowOf(n) !== row) continue;
      const a = this.x(n.at), w = this.width(n), b = a + w;
      if (x < a - 3 || x > b + 7) continue;
      const edge = Math.min(14, w * 0.45), d = Math.abs(x - (a + b) / 2);
      if (!best || d < best.d) best = { n, d, end: x > b - edge };
    }
    return best;
  }
  at(e) { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  pointerdown(e) {
    if (e.button === 2) { const h = this.hit(...this.at(e)); if (h) this.api.openHit(h.n); return; }
    if (e.button > 0) return;
    e.preventDefault();
    try { this.cv.setPointerCapture(e.pointerId); } catch {}
    const [x, y] = this.at(e), p = { x, y, x1: x, y1: y, type: e.pointerType, kind: '' };
    this.pointers.set(e.pointerId, p);
    if (x < this.left && y > RULER && y < this.bottom) {
      const t = this.target(this.rowAt(y));
      p.kind = 'key'; p.t = t;
      if (this.mode === 'drums') this.api.select(t.pad);
      this.api.play(t.pad, t.note, 0.9);
      return this.draw();
    }
    if (x < this.left && y <= RULER) { p.kind = 'corner'; return; }
    const grid = [...this.pointers.values()].filter(q => q.kind !== 'key');
    if (grid.length === 2) {   // the second finger turns whatever the first was starting into a zoom
      for (const q of grid) { clearTimeout(q.timer); q.kind = 'pinch'; }
      const [a, b] = grid;
      this.pinch = { t: this.tick((a.x1 + b.x1) / 2), d: Math.max(30, Math.abs(a.x1 - b.x1)), span: this.ticks, dy: Math.max(30, Math.abs(a.y1 - b.y1)), rows: this.rows, row: this.y0 + (this.bottom - (a.y1 + b.y1) / 2) / this.rowH };
      this.box = null;
      return this.draw();
    }
    if (y < RULER) {
      p.kind = Math.abs(x - this.x(this.end)) < 24 && this.w > 0 ? 'end' : 'ruler';
      p.bars = this.api.clip().bars;
      return;
    }
    if (y > this.bottom) { p.kind = 'vel'; return this.dragVel(p); }
    if (this.tool === 'draw') {
      const t = this.target(this.rowAt(y)), at = Math.floor(this.tick(x) / this.grid) * this.grid;
      p.kind = 'draw'; p.t = t; p.off = !!noteAt(this.api.clip(), t.pad, at, t.note); p.last = -1;
      this.api.edit(() => {}, 'draw' + e.timeStamp);
      p.tag = 'draw' + e.timeStamp;
      return this.drawTo(p);
    }
    const h = this.hit(x, y);
    if (h) {
      p.kind = 'note'; p.n = h.n; p.end = h.end;
      p.timer = setTimeout(() => { if (p.kind !== 'note' || p.moved) return; p.kind = 'done'; navigator.vibrate?.(8); this.api.openHit(p.n); }, HOLD_MS);
      return;
    }
    p.kind = 'empty';
    if (this.tool === 'select') p.kind = 'box';
    else if (p.type !== 'mouse') p.timer = setTimeout(() => { if (p.kind === 'empty') { p.kind = 'box'; p.held = true; this.box = [p.x, p.y, p.x, p.y]; navigator.vibrate?.(8); this.draw(); } }, HOLD_MS);
  }

  pointermove(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) { this.cv.style.cursor = this.cursor(...this.at(e)); return; }
    [p.x1, p.y1] = this.at(e);
    const dx = p.x1 - p.x, dy = p.y1 - p.y, far = Math.hypot(dx, dy) > SLOP;
    if (p.kind === 'pinch') return this.pinched();
    if (p.kind === 'vel') return this.dragVel(p);
    if (p.kind === 'draw') return this.drawTo(p);
    if (p.kind === 'end') {
      const bars = clamp(Math.round(this.tickFree(p.x1, p) / BAR), 1, 16);
      if (bars !== this.api.clip().bars) this.api.setBars(bars, 'end' + p.x);
      return;
    }
    if (p.kind === 'key') return this.keyTo(p);
    if (!far && !p.moved) return;
    p.moved = true;
    clearTimeout(p.timer);
    if (p.kind === 'empty') { p.kind = p.type === 'mouse' ? 'box' : 'pan'; p.x0 = this.x0; p.y00 = this.y0; }
    if (p.kind === 'ruler') { p.x0 ??= this.x0; }
    if (p.kind === 'pan' || p.kind === 'ruler') {
      this.x0 = p.x0 - dx / this.perTick;
      if (this.mode === 'notes' && p.kind === 'pan') this.y0 = clamp(Math.round(p.y00 + dy / this.rowH), 0, 72 - this.rows);
      this.keep();
      return this.draw();
    }
    if (p.kind === 'box') { this.box = [p.x, p.y, p.x1, p.y1]; this.boxSelect(); return this.draw(); }
    if (p.kind === 'note') this.dragNote(p, dx, dy);
  }
  // Past the right edge the view holds still, so the clip can be pulled longer than it is.
  tickFree(x, p) { p.scale ??= this.perTick; p.from ??= this.x0; return p.from + (x - this.left) / p.scale; }

  pointerup(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    clearTimeout(p.timer);
    if (p.kind === 'key') this.api.stop(p.t.pad, p.t.note);
    if (p.kind === 'pinch') { for (const q of this.pointers.values()) q.kind = 'done'; }
    if (p.kind === 'corner') this.api.nextBank();
    if (p.kind === 'note') {
      if (p.moved) { this.api.edit(c => { dedupe(c); this.api.settle(c); }, p.tag); this.prune(); }
      else if (this.tool === 'select') { this.sel.has(p.n) ? this.sel.delete(p.n) : this.sel.add(p.n); }
      else if (this.api.editing()) { this.sel = new Set([p.n]); this.api.preview(p.n.pad, p.n.note, p.n.vel); }
      else this.api.edit(c => { remove(c, [p.n]); this.sel.delete(p.n); });
    }
    if (p.kind === 'empty' && !p.moved) {
      if (this.sel.size && !this.api.editing()) this.sel.clear();     // the first tap outside lets go of the selection
      else this.addAt(p.x, p.y);
    }
    if (p.kind === 'box') {
      if (!p.moved && !p.held) { if (this.sel.size && !this.api.editing()) this.sel.clear(); else if (this.tool !== 'select') this.addAt(p.x, p.y); }
      this.box = null;
    }
    if (p.kind === 'ruler' && !p.moved) {      // a bar's number selects the bar
      const bar = Math.floor(this.tick(p.x) / BAR);
      const inBar = this.api.clip().notes.filter(n => Math.floor(n.at / BAR) === bar && this.shown(n));
      const all = inBar.length && inBar.every(n => this.sel.has(n)) && this.sel.size === inBar.length;
      this.sel = new Set(all ? [] : inBar);
    }
    this.api.changed();
    this.draw();
  }
  pointercancel(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    clearTimeout(p.timer);
    if (p.kind === 'key') this.api.stop(p.t.pad, p.t.note);
    this.pointers.delete(e.pointerId);
    this.box = null;
    this.draw();
  }

  addAt(x, y) {
    const t = this.target(this.rowAt(y));
    if (this.api.laneOf(t.pad)) return this.api.toSteps(t.pad);   // such a row is drawn here and changed in Steps
    const at = clamp(Math.floor(this.tick(x) / this.grid) * this.grid, 0, this.end - 1);
    let made;
    this.api.edit(c => { made = add(c, { ...t, at, vel: 0.9, len: Math.max(this.grid, 6) }); });
    if (this.api.editing()) this.sel = new Set([made]);
    this.api.preview(t.pad, t.note, 0.9);
  }
  drawTo(p) {
    if (this.api.laneOf(p.t.pad)) return;
    const at = clamp(Math.floor(this.tick(p.x1) / this.grid) * this.grid, 0, this.end - 1);
    if (at === p.last) return;
    const from = p.last < 0 ? at : p.last;
    p.last = at;
    this.api.edit(c => {
      for (let k = Math.round(Math.min(from, at) / this.grid); k * this.grid <= Math.max(from, at) + 0.01; k++) {
        const t = tidyTick(k * this.grid);
        const was = noteAt(c, p.t.pad, t, p.t.note);
        if (p.off) { if (was) remove(c, [was]); } else if (!was) add(c, { ...p.t, at: t, vel: 0.9, len: Math.max(this.grid, 6) });
      }
    }, p.tag);
    if (!p.off) this.api.preview(p.t.pad, p.t.note, 0.9);
  }
  keyTo(p) {
    const t = this.target(this.rowAt(p.y1));
    if (t.pad === p.t.pad && t.note === p.t.note) return;
    this.api.stop(p.t.pad, p.t.note);
    p.t = t;
    this.api.play(t.pad, t.note, 0.9);
    this.draw();
  }

  dragNote(p, dx, dy) {
    if (!p.list) {
      if (!this.sel.has(p.n)) this.sel.clear();
      p.list = this.sel.size ? this.selection() : groupOf(this.api.clip(), p.n);
      // A split moves by where it starts. A hit taken out of one is on its own from then on.
      const whole = groupOf(this.api.clip(), p.n).every(n => p.list.includes(n));
      p.lean = whole ? p.n.at - baseOf(p.n) : 0;
      p.alone = whole ? [] : p.list.filter(n => n.t);
      p.was = p.list.map(n => ({ ...n }));
      p.tag = 'drag' + p.x + ':' + p.y + ':' + performance.now();
    }
    this.api.edit(clip => {
      p.list.forEach((n, i) => Object.assign(n, p.was[i]));
      if (p.end) {
        // One direction at a time, whichever the finger set off in.
        p.axis ??= Math.abs(dx) > Math.abs(dy) ? 'len' : 'vel';
        if (p.axis === 'len') {
          const g = Math.min(this.grid, 24), me = p.was[p.list.indexOf(p.n)];
          const len = Math.max(g, Math.round((me.at + me.len + dx / this.perTick) / g) * g - me.at);
          for (const n of p.list) n.len = clamp(n.len + len - me.len, 6, this.end);
        } else for (const n of p.list) n.vel = clamp(n.vel - dy / 140, 0.05, 1);
      } else {
        const me = p.was[p.list.indexOf(p.n)];
        // Snaps to the grid, yet a note played off it keeps its lean unless it is moved.
        const to = Math.abs(dx) < SLOP ? me.at : tidyTick(Math.round((me.at - p.lean + dx / this.perTick) / this.grid) * this.grid + p.lean);
        if (to !== me.at) for (const n of p.alone) delete n.t;
        moveBy(clip, p.list, to - me.at);
        const rows = -Math.round(dy / this.rowH);
        if (this.mode === 'drums') {
          const base = this.api.bank() * 16, lo = Math.min(...p.was.map(n => n.pad - base)), hi = Math.max(...p.was.map(n => n.pad - base));
          const d = clamp(rows, -lo, 15 - hi);
          for (const n of p.list) n.pad += d;
        } else {
          const lo = Math.min(...p.was.map(n => n.note)), hi = Math.max(...p.was.map(n => n.note));
          const d = clamp(rows, -24 - lo, 47 - hi);
          for (const n of p.list) n.note += d;
        }
        const id = p.n.pad + ':' + p.n.note;
        if (p.heard !== undefined && p.heard !== id) this.api.preview(p.n.pad, p.n.note, p.n.vel);
        p.heard = id;
      }
    }, p.tag);
    this.say = p.end && p.axis === 'vel' ? { x: p.x1, y: p.y1, t: Math.round(p.n.vel * 127) } : null;
    this.draw();
  }

  // The strip under the grid: the height of each hit is how hard it is. A finger across it draws them.
  dragVel(p) {
    const notes = this.api.clip().notes, pool = this.sel.size ? this.selection() : notes.filter(n => this.mode === 'notes' || n.pad === this.api.selected() ? this.shown(n) : false);
    const v = clamp(1 - (p.y1 - this.bottom - 8) / (this.velH - 14), 0.05, 1);
    p.tag ??= 'vel' + performance.now();
    const from = p.lastX ?? p.x1, a = Math.min(from, p.x1) - 9, b = Math.max(from, p.x1) + 9;
    p.lastX = p.x1;
    let near = pool.filter(n => { const x = this.x(n.at) + 4; return x >= a && x <= b; });
    if (near.length && from === p.x1) { const d = n => Math.abs(this.x(n.at) + 4 - p.x1), m = Math.min(...near.map(d)); near = near.filter(n => d(n) < m + 1); }
    if (near.length) this.api.edit(() => { for (const n of near) n.vel = v; }, p.tag);
    this.draw();
  }

  boxSelect() {
    const [ax, ay, bx, by] = this.box;
    const t0 = this.tick(Math.min(ax, bx)), t1 = this.tick(Math.max(ax, bx)), r0 = this.rowAt(Math.max(ay, by)), r1 = this.rowAt(Math.min(ay, by));
    this.sel = new Set(this.api.clip().notes.filter(n => { const r = this.rowOf(n); return r >= r0 && r <= r1 && n.at + Math.min(n.len, T16) > t0 && n.at < t1; }));
  }
  pinched() {
    const [a, b] = [...this.pointers.values()].filter(q => q.kind === 'pinch');
    if (!b) return;
    const P = this.pinch, mid = (a.x1 + b.x1) / 2;
    this.span = clamp(P.span * P.d / Math.max(30, Math.abs(a.x1 - b.x1)), BEAT, this.end);
    this.x0 = P.t - (mid - this.left) / this.perTick;
    if (this.mode === 'notes') {
      if (P.dy > 60) this.rows = Math.round(clamp(P.rows * P.dy / Math.max(30, Math.abs(a.y1 - b.y1)), 10, 49));
      this.y0 = clamp(Math.round(P.row - (this.bottom - (a.y1 + b.y1) / 2) / this.rowH), 0, 72 - this.rows);
    }
    this.keep();
    this.draw();
  }
  wheel(e) {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) return this.zoom(Math.exp(e.deltaY * 0.01), this.at(e)[0]);
    const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey || this.mode === 'drums';
    if (sideways) { this.x0 += (e.deltaX || e.deltaY) / this.perTick; this.keep(); }
    else this.y0 = clamp(this.y0 - Math.sign(e.deltaY), 0, 72 - this.rows);
    this.draw();
  }
  cursor(x, y) {
    if (y < RULER) return Math.abs(x - this.x(this.end)) < 14 ? 'ew-resize' : 'pointer';
    if (x < this.left) return 'pointer';
    const h = this.hit(x, y);
    return h ? (h.end ? 'ew-resize' : 'grab') : this.tool === 'draw' ? 'cell' : 'default';
  }

  // ── drawing ──
  draw() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(); }); }
  paint() {
    const { w, h, left, rowH, bottom } = this, dpr = devicePixelRatio || 1;
    if (!w || !h) return;
    if (this.cv.width !== Math.round(w * dpr) || this.cv.height !== Math.round(h * dpr)) { this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr); }
    this.keep();
    const g = this.cv.getContext('2d'), clip = this.api.clip(), pads = this.api.pads(), chosen = this.api.selected(), now = performance.now();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0c0d11';
    g.fillRect(0, 0, w, h);
    const t0 = this.x0, t1 = this.x0 + this.ticks;

    // Rows, then the shading of every other beat, then lines: strongest on the bar.
    for (let r = 0; r < this.nRows; r++) {
      const t = this.target(r), y = this.y(r), on = this.mode === 'drums' ? t.pad === chosen : t.note === 0;
      const dark = this.mode === 'notes' && BLACK.includes((((pads[chosen].root + t.note) % 12) + 12) % 12);
      g.fillStyle = on ? '#272a34' : dark ? '#121319' : r % 2 && this.mode === 'drums' ? '#181a21' : '#1b1d25';
      g.fillRect(left, y, w - left, rowH - 1);
    }
    g.fillStyle = '#ffffff08';
    for (let b = Math.floor(t0 / BEAT); b * BEAT < t1; b++) if (b % 2) g.fillRect(this.x(b * BEAT), RULER, BEAT * this.perTick, bottom - RULER);
    const step = this.grid * this.perTick < 5 ? BEAT : this.grid;
    // The grid first, then the beats over it: a grid in threes or fives does not land on every beat.
    for (const every of [step, BEAT]) for (let k = Math.ceil(t0 / every); k * every <= t1; k++) {
      const t = k * every, bar = on(t, BAR);
      g.fillStyle = bar ? '#7a8090' : on(t, BEAT) ? '#4a4e5a' : '#2c2f39';
      g.fillRect(Math.round(this.x(t)), bar ? 4 : RULER, 1, bottom - (bar ? 4 : RULER));
    }

    // Notes. Loudness is how much of the colour is there, so a soft hit looks soft.
    g.save();
    g.beginPath(); g.rect(left, RULER, w - left, h - RULER); g.clip();
    const beat = this.api.beat(), playT = beat == null ? -1 : beat;
    // Rows that run on their own steps, as they come round: outlines, since they are not changed here.
    for (const n of this.api.ghosts()) {
      const r = this.rowOf(n);
      if (r < 0 || r >= this.nRows) continue;
      const on = playT >= n.at && playT < n.at + T16;
      g.beginPath(); g.roundRect(this.x(n.at) + 1, this.y(r) + 2, Math.max(4, Math.min(n.len, T16) * this.perTick - 3), rowH - 5, 4);
      g.strokeStyle = g.fillStyle = on ? '#fff' : this.api.colorOf(n.pad); g.lineWidth = 1.5; g.globalAlpha = 0.3; g.fill(); g.globalAlpha = 0.85; g.stroke(); g.globalAlpha = 1;
    }
    for (const n of clip.notes) {
      const r = this.rowOf(n);
      if (r < 0 || r >= this.nRows) continue;
      const x = this.x(n.at), nw = this.width(n), y = this.y(r) + 1, nh = rowH - 3, c = this.api.colorOf(n.pad), sel = this.sel.has(n);
      if (x > w || x + nw < left) continue;
      const sounding = playT >= n.at && playT < n.at + Math.max(T16, Math.min(n.len, 96));
      g.fillStyle = '#0c0d11';
      g.beginPath(); g.roundRect(x, y, nw, nh, 4); g.fill();
      g.globalAlpha = sounding ? 1 : (0.32 + 0.68 * n.vel) * (n.chance < 1 ? 0.55 : 1);
      g.fillStyle = sounding ? '#fff' : c;
      g.fill();
      g.globalAlpha = 1;
      if (nw > 18) { g.fillStyle = '#0007'; g.fillRect(x + nw - 4, y + nh * 0.25, 1.5, nh * 0.5); }
      if (n.chance < 1) { g.strokeStyle = c; g.lineWidth = 1.5; g.setLineDash([3, 3]); g.stroke(); g.setLineDash([]); }
      if (sel) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
      // Grace hits, as the thin strokes ahead of the note that drummers write.
      if (n.orn) { g.fillStyle = c; for (let i = 1; i <= (n.orn === 2 ? 3 : 1); i++) g.fillRect(x - i * 4, y + nh * 0.3, 2, nh * 0.7); }
      if (this.mode === 'notes' && nw > 26 && nh > 11) { g.fillStyle = '#0b0d18'; g.font = '600 11px Outfit, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(noteName(pads[n.pad].root + n.note), x + 5, y + nh / 2 + 0.5); }
    }
    // A line over each split, with what it is where there is room.
    const seen = new Set();
    for (const n of clip.notes) {
      if (!n.t || !this.shown(n) || seen.has(n)) continue;
      const base = baseOf(n), x = this.x(base), wide = n.t[1] * T16 * this.perTick, y = this.y(this.rowOf(n));
      for (const m of groupOf(clip, n)) seen.add(m);
      g.fillStyle = '#fff';
      g.fillRect(x + 1, y + 1, wide - 3, 1.5);
      const text = n.t[1] > 1 ? n.t[0] + ':' + n.t[1] : '×' + n.t[0];
      if (wide > 22 && rowH > 15) {
        g.font = '700 10px Outfit, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        const tw = g.measureText(text).width + 6, mid = x + wide / 2, top = Math.max(RULER, y - 4);
        g.beginPath(); g.roundRect(mid - tw / 2, top, tw, 11, 4); g.fill();
        g.fillStyle = '#0b0d18'; g.fillText(text, mid, top + 6);
      }
    }
    // How hard each hit of the chosen pad is.
    if (this.velH) {
      const base = h - 6, tall = this.velH - 14;
      g.fillStyle = '#13141a';
      g.fillRect(left, bottom, w - left, this.velH);
      g.fillStyle = '#2c2f39';
      g.fillRect(left, bottom, w, 1);
      for (const front of [false, true]) for (const n of clip.notes) {
        const mine = this.sel.size ? this.sel.has(n) : this.mode === 'notes' || n.pad === chosen;
        if (mine !== front || !this.shown(n)) continue;
        const x = this.x(n.at) + 1, y = base - n.vel * tall;
        g.fillStyle = front ? this.api.colorOf(n.pad) : '#3a3e4a';
        g.fillRect(x, y, front ? 3 : 2, base - y);
        if (front) { g.beginPath(); g.arc(x + 1.5, y, 4, 0, 7); g.fill(); }
      }
    }
    if (this.box) {
      const [ax, ay, bx, by] = this.box;
      g.fillStyle = '#ffffff1c'; g.strokeStyle = '#ffffffb0'; g.lineWidth = 1;
      g.fillRect(ax, ay, bx - ax, by - ay); g.strokeRect(ax, ay, bx - ax, by - ay);
    }
    if (playT >= t0 && playT <= t1) { g.fillStyle = '#fff'; g.fillRect(this.x(playT) - 1, RULER, 2, h - RULER); }
    g.restore();

    // Ruler: bar numbers, and the handle that sets the length.
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    for (let t = Math.floor(t0 / BEAT) * BEAT; t < t1; t += BEAT) {
      const bar = Math.floor(t / BAR) + 1, inBar = t % BAR / BEAT, x = this.x(t);
      if (x < left - 1 || (inBar && BEAT * this.perTick < 34)) continue;
      g.font = inBar ? '400 11px Outfit, sans-serif' : '700 13px Outfit, sans-serif';
      g.fillStyle = inBar ? '#878d9b' : '#f5f6f8';
      g.fillText(inBar ? bar + '.' + (inBar + 1) : bar, x + 5, RULER / 2 + 1);
    }
    g.fillStyle = '#343843';
    g.beginPath(); g.roundRect(2, 2, left - 6, RULER - 5, 5); g.fill();
    g.font = '600 12px Outfit, sans-serif'; g.fillStyle = '#f5f6f8';
    g.fillText(this.api.bankName() + ' ›', 10, RULER / 2);
    const ex = this.x(this.end);
    if (ex <= w) { g.fillStyle = '#ffb03a'; g.beginPath(); g.moveTo(ex + 1, 3); g.lineTo(ex - 13, 3); g.lineTo(ex + 1, 18); g.fill(); g.fillRect(ex - 1, 3, 2, bottom - 3); }

    // Names: play them.
    for (let r = 0; r < this.nRows; r++) {
      const t = this.target(r), y = this.y(r), lit = this.lit.get(r) > now, c = this.api.colorOf(t.pad);
      const bg = this.mode === 'notes' ? (BLACK.includes((((pads[t.pad].root + t.note) % 12) + 12) % 12) ? '#15161c' : '#d9dce4') : t.pad === chosen ? '#343843' : '#20232c';
      g.fillStyle = lit ? c : bg;
      g.beginPath(); g.roundRect(2, y, left - 6, rowH - 2, 5); g.fill();
      if (this.mode === 'drums') { g.fillStyle = c; g.beginPath(); g.roundRect(2, y, 4, rowH - 2, 2); g.fill(); }
      const label = this.mode === 'drums' ? (pads[t.pad].src ? pads[t.pad].name : '') : (rowH > 13 || t.note % 12 === 0 ? noteName(pads[t.pad].root + t.note) : '');
      if (!label || rowH < 9) continue;
      g.fillStyle = lit ? '#0b0d18' : this.mode === 'notes' ? (bg === '#d9dce4' ? '#1b1d25' : '#c3c7d1') : pads[t.pad].mute ? '#6b707c' : '#eef0f5';
      g.font = `600 ${clamp(rowH * 0.5, 9, 13)}px Outfit, sans-serif`;
      let s = label;
      while (s.length > 2 && g.measureText(s).width > left - 15) s = s.slice(0, -1);
      g.fillText(s, 11, y + rowH / 2);
    }
    if ([...this.lit.values()].some(t => t > now)) this.draw();
  }
}
