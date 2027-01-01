// The Steps view: a row of boxes for each pad of the kit in view. Each row may have its own number of steps, speed,
// direction and swing (lanes.js), set in the strip under it. Like the roll it owns only what is on screen.
//
//   tap an empty box  adds a hit             tap a hit  takes it away; in a tuplet, rests just that one
//   drag up or down on a hit                 louder, softer         drag along a row  paints or wipes
//   hold a hit (or right-click it)           opens the hit panel: ratchets, tuplets, pitch, chance, flam
//   the names on the left                    play and choose the pad; the corner goes to the next kit
import { T16, add, remove, groupOf, baseOf, tidyTick } from './notes.js';
import { RATES, laneOf, stepsOf, isPlain } from './lanes.js';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const RULER = 24, HOLD_MS = 330, SLOP = 8, ARROWS = ['→', '←', '⇄', '⇆'];
export const laneText = l => [stepsOf(l), l.rate !== '1/16' ? l.rate : '', l.dir ? ARROWS[l.dir] : '', l.swing != null ? Math.round(l.swing * 100) + '%' : ''].filter(Boolean).join(' ');

export class Steps {
  constructor(canvas, api) {
    this.cv = canvas;
    this.api = api;   // { clip(), pads(), colorOf(i), selected(), bank(), bankName(), nextBank(), select(i), play(i), stop(i), preview(i, note, vel), edit(fn, tag), editing(), openHit(n), where(lane or null), changed() }
    this.page = 0;
    this.sel = new Set();
    this.lit = new Map();
    this.press = null;
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) canvas.addEventListener(t, e => this[t](e));
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    new ResizeObserver(() => this.api.changed()).observe(canvas);
  }
  get w() { return this.cv.clientWidth; }
  get h() { return this.cv.clientHeight; }
  get left() { return this.w < 560 ? 82 : 112; }
  get cols() { return this.w - this.left < 480 ? 8 : 16; }
  get colW() { return (this.w - this.left) / this.cols; }
  get rowH() { return (this.h - RULER) / 16; }
  get first() { return this.page * this.cols; }
  y(row) { return this.h - (row + 1) * this.rowH; }
  padOf(row) { return this.api.bank() * 16 + row; }
  // What holds a pad's hits: its lane, or the clip itself.
  box(pad, clip = this.api.clip()) { return laneOf(clip, pad) || clip; }
  get longest() { let n = stepsOf(this.api.clip()); for (let r = 0; r < 16; r++) { const l = laneOf(this.api.clip(), this.padOf(r)); if (l) n = Math.max(n, stepsOf(l)); } return n; }
  get pages() { return Math.ceil(this.longest / this.cols); }
  turn(by) { this.page = clamp(this.page + by, 0, this.pages - 1); this.api.changed(); }
  selection() { return [...this.sel]; }
  show(list) { if (list.length) this.page = Math.floor(list[0].at / T16 / this.cols); this.draw(); }
  prune() { const live = new Set(this.box(this.api.selected()).notes); for (const n of this.sel) if (!live.has(n)) this.sel.delete(n); this.page = clamp(this.page, 0, this.pages - 1); }
  flash(pad) { if (pad >> 4 === this.api.bank()) this.lit.set(pad & 15, performance.now() + 130); }

  // Every split of a pad as { base, hits, over, notes by place }, rested hits left undefined.
  splits(pad) {
    const out = [];
    for (const n of this.box(pad).notes) {
      if (n.pad !== pad || !n.t) continue;
      const base = baseOf(n);
      let g = out.find(x => x.hits === n.t[0] && x.over === n.t[1] && Math.abs(x.base - base) < 0.5);
      if (!g) out.push(g = { base, hits: n.t[0], over: n.t[1], notes: [] });
      g.notes[n.t[2]] = n;
    }
    return out;
  }
  // What is under a point: { row, pad, step, notes, split, place }.
  under(x, y) {
    if (x < this.left || y < RULER) return null;
    const row = clamp(Math.floor((this.h - y) / this.rowH), 0, 15), pad = this.padOf(row);
    const at = (this.first + clamp((x - this.left) / this.colW, 0, this.cols - 1e-6)) * T16, step = Math.floor(at / T16);
    if (step >= stepsOf(this.box(pad))) return null;
    const split = this.splits(pad).find(s => at >= s.base - 0.01 && at < s.base + s.over * T16 - 0.01);
    if (split) { const place = clamp(Math.floor((at - split.base) / (split.over * T16 / split.hits)), 0, split.hits - 1); return { row, pad, step, split, place, notes: split.notes[place] ? [split.notes[place]] : [] }; }
    return { row, pad, step, notes: this.box(pad).notes.filter(n => n.pad === pad && !n.t && Math.floor(n.at / T16 + 1e-6) === step) };
  }
  at(e) { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  pointerdown(e) {
    if (this.press || e.button === 1) return;
    e.preventDefault();
    try { this.cv.setPointerCapture(e.pointerId); } catch {}
    const [x, y] = this.at(e), p = this.press = { id: e.pointerId, x, y, tag: 'steps' + performance.now() };
    if (x < this.left) {
      if (y < RULER) { p.kind = 'corner'; return; }
      p.kind = 'key'; p.pad = this.padOf(clamp(Math.floor((this.h - y) / this.rowH), 0, 15));
      this.api.select(p.pad);
      return this.api.play(p.pad);
    }
    const u = p.u = this.under(x, y);
    if (!u) { p.kind = 'none'; return; }
    this.api.select(u.pad);
    p.kind = 'box';
    if (e.button === 2) { p.kind = 'none'; if (u.notes[0]) this.api.openHit(u.notes[0]); return; }
    p.timer = setTimeout(() => { if (p.kind !== 'box') return; p.kind = 'none'; navigator.vibrate?.(8); this.api.openHit(u.notes[0] || this.put(u)); }, HOLD_MS);
  }
  pointermove(e) {
    const p = this.press;
    if (!p || p.id !== e.pointerId || p.kind === 'none' || p.kind === 'key' || p.kind === 'corner') return;
    const [x, y] = this.at(e), dx = x - p.x, dy = y - p.y;
    if (p.kind === 'box') {
      if (Math.hypot(dx, dy) < SLOP) return;
      clearTimeout(p.timer);
      if (Math.abs(dy) > Math.abs(dx) && p.u.notes.length) { p.kind = 'vel'; p.was = p.u.notes.map(n => n.vel); }
      else if (Math.abs(dx) >= Math.abs(dy)) { p.kind = 'paint'; p.wipe = p.u.notes.length > 0; p.seen = new Set(); this.paint(p, p.x); }
      else { p.kind = 'none'; return; }
    }
    if (p.kind === 'vel') {
      this.api.edit(() => p.u.notes.forEach((n, i) => { n.vel = clamp(p.was[i] - dy / 120, 0.05, 1); }), p.tag);
      this.say = { x, y, t: Math.round(p.u.notes[0].vel * 127) };
      this.draw();
    }
    if (p.kind === 'paint') this.paint(p, x);
  }
  // Along the row the finger set off in, one box at a time; splits are left alone.
  paint(p, x) {
    const u = this.under(x, this.y(p.u.row) + this.rowH / 2);
    if (!u || u.split || p.seen.has(u.step)) return;
    p.seen.add(u.step);
    if (p.wipe === !u.notes.length) return;
    this.api.edit(c => { const b = this.box(u.pad, c); if (p.wipe) remove(b, u.notes); else add(b, { pad: u.pad, at: u.step * T16 }); }, p.tag);
  }
  pointerup(e) {
    const p = this.press;
    if (!p || p.id !== e.pointerId) return;
    clearTimeout(p.timer);
    this.press = this.say = null;
    if (p.kind === 'key') this.api.stop(p.pad);
    if (p.kind === 'corner') this.api.nextBank();
    if (p.kind === 'box') {
      const u = p.u;
      if (this.api.editing()) { const n = u.notes[0] || this.put(u); this.sel = new Set([n]); this.api.preview(u.pad, n.note, n.vel); }
      else if (u.notes.length) this.api.edit(c => remove(this.box(u.pad, c), u.notes));
      else this.put(u);
    }
    this.api.changed();
  }
  pointercancel(e) {
    const p = this.press;
    if (!p || p.id !== e.pointerId) return;
    clearTimeout(p.timer);
    if (p.kind === 'key') this.api.stop(p.pad);
    this.press = this.say = null;
  }
  // A hit in an empty box, or a rested one of a split put back as its neighbours are.
  put(u) {
    let made;
    this.api.edit(c => {
      const b = this.box(u.pad, c);
      if (!u.split) { made = add(b, { pad: u.pad, at: u.step * T16 }); return; }
      const s = u.split, like = s.notes.find((n, i) => n && i > 0) || s.notes.find(Boolean), gap = s.over * T16 / s.hits;
      made = add(b, { ...like, at: tidyTick(s.base + u.place * gap), t: [s.hits, s.over, u.place] });
    });
    this.api.preview(u.pad, made.note, made.vel);
    return made;
  }

  draw() {
    if (this.drawing) return;
    this.drawing = true;
    requestAnimationFrame(() => { this.drawing = false; if (this.w && this.h) this.render(); });
  }
  render() {
    const { w, h, left, cols, colW, rowH, first } = this, dpr = devicePixelRatio || 1, cv = this.cv, g = cv.getContext('2d');
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0c0d11'; g.fillRect(0, 0, w, h);
    const pads = this.api.pads(), chosen = this.api.selected(), now = performance.now(), last = first + cols, clip = this.api.clip();
    g.textBaseline = 'middle'; g.textAlign = 'center';
    for (let c = 0; c < cols; c++) {
      const s = first + c;
      g.font = (s % 4 ? '400' : '700') + ' 11px Outfit, sans-serif'; g.fillStyle = s % 4 ? '#878d9b' : '#f5f6f8';
      g.fillText(s + 1, left + (c + 0.5) * colW, RULER / 2);
    }
    for (let row = 0; row < 16; row++) {
      const pad = this.padOf(row), lane = laneOf(clip, pad), steps = stepsOf(lane || clip), y = this.y(row) + 1, bh = rowH - 3, color = this.api.colorOf(pad);
      const where = this.api.where(lane), dim = pads[pad].mute ? 0.4 : 1;
      g.save();
      g.beginPath(); g.rect(left, 0, w - left, h); g.clip();
      for (let c = 0; c < cols; c++) {
        const s = first + c, x = left + c * colW + 1.5, here = where && where.step === s;
        g.beginPath(); g.roundRect(x, y, colW - 3, bh, 5);
        if (s >= steps) { g.fillStyle = '#121319'; g.fill(); continue; }
        g.fillStyle = here ? '#4b505f' : Math.floor(s / 4) % 2 ? '#1d1f27' : '#282b35';
        g.fill();
      }
      const block = (n, x, bw, text) => {
        const on = n && where && where.at >= n.at - 0.01 && where.at < n.at + (n.t ? n.t[1] * T16 / n.t[0] : T16) - 0.01;
        g.beginPath(); g.roundRect(x, y, Math.max(2, bw), bh, Math.min(5, bw / 2));
        if (!n) { g.fillStyle = '#14151b'; g.fill(); g.strokeStyle = color; g.globalAlpha = 0.5; g.lineWidth = 1; g.stroke(); g.globalAlpha = 1; }
        else {
          // Dim all the way up, bright to as high as the hit is hard.
          g.fillStyle = color; g.globalAlpha = 0.3 * dim; g.fill();
          g.save(); g.clip();
          const tall = Math.max(3, bh * n.vel);
          g.fillStyle = on ? '#fff' : color; g.globalAlpha = dim * (n.chance < 1 ? 0.6 : 1); g.fillRect(x, y + bh - tall, bw, tall);
          g.restore();
          if (this.sel.has(n)) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
        }
        g.globalAlpha = 1;
        const mark = text || (n && n.chance < 1 ? Math.round(n.chance * 100) + '%' : n?.orn ? (n.orn === 1 ? 'f' : 'r') : n?.note ? (n.note > 0 ? '+' : '') + n.note : '');
        if (mark && bw > 11 && bh > 11) { g.font = '700 11px Outfit, sans-serif'; g.fillStyle = n ? '#0b0d18' : '#a3a8b5'; g.fillText(mark, x + bw / 2, y + bh / 2 + 0.5); }
      };
      for (const n of (lane || clip).notes) {
        if (n.pad !== pad || n.t) continue;
        const s = Math.floor(n.at / T16 + 1e-6), off = n.at / T16 - s;
        if (s < first || s >= last || s >= steps) continue;
        block(n, left + (s - first + off * 0.9) * colW + 1.5, (colW - 3) * Math.min(1, Math.max(0.3, 1 - off)));
      }
      for (const s of this.splits(pad)) {
        const x0 = left + (s.base / T16 - first) * colW, gap = s.over * colW / s.hits;
        if (x0 + s.over * colW < left || x0 > w || s.base / T16 >= steps) continue;
        g.fillStyle = '#0c0d11'; g.fillRect(x0 + 1, y - 1, s.over * colW - 2, bh + 2);
        for (let i = 0; i < s.hits; i++) block(s.notes[i], x0 + i * gap + 1.5, gap - 2.5, String(i + 1));
      }
      g.restore();
      // The name: play it, and see at a glance that the row runs on its own.
      const lit = this.lit.get(row) > now, own = lane && !(isPlain(lane) && steps === stepsOf(clip));
      g.fillStyle = lit ? color : pad === chosen ? '#3b404d' : '#20232c';
      g.beginPath(); g.roundRect(2, y, left - 6, bh, 5); g.fill();
      g.fillStyle = color; g.beginPath(); g.roundRect(2, y, 4, bh, 2); g.fill();
      g.textAlign = 'left';
      const two = own && rowH >= 25, text = (s, yy, font, fill) => { g.font = font; g.fillStyle = fill; while (s.length > 2 && g.measureText(s).width > left - 17) s = s.slice(0, -1); g.fillText(s, 11, yy); };
      text(pads[pad].src ? pads[pad].name : '', y + bh * (two ? 0.3 : 0.5) + 0.5, `600 ${clamp(rowH * (two ? 0.38 : 0.5), 9, 13)}px Outfit, sans-serif`, lit ? '#0b0d18' : own && !two ? '#ffb03a' : '#eef0f5');
      if (two) text(laneText(lane), y + bh * 0.74, '600 10px Outfit, system-ui, sans-serif', lit ? '#0b0d18' : '#ffb03a');
      g.textAlign = 'center';
    }
    g.fillStyle = '#343843'; g.beginPath(); g.roundRect(2, 1, left - 6, RULER - 4, 5); g.fill();
    g.textAlign = 'left'; g.font = '600 12px Outfit, sans-serif'; g.fillStyle = '#f5f6f8'; g.fillText(this.api.bankName() + ' ›', 10, RULER / 2);
    if (this.say) {
      const x = clamp(this.say.x, left + 22, w - 22), y = Math.max(16, this.say.y - 42);
      g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x - 20, y - 13, 40, 26, 8); g.fill();
      g.fillStyle = '#0b0d18'; g.textAlign = 'center'; g.font = '700 14px Outfit, sans-serif'; g.fillText(this.say.t, x, y + 1);
    }
    if ([...this.lit.values()].some(t => t > now)) this.draw();
  }
}
