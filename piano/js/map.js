/* mõdKeys song map: the whole tune in one strip, a cell for each bar with its notes in
   their colours and, underneath, how well that bar is known. Tap a bar or drag across
   several to practise just those; the line follows the playing.

   map.set(bars, moments, colourOf)   draw a tune (bars: MK.bars, colourOf(midi) -> css)
   map.known([0..1|null])             how each bar is going
   map.range([a, b] | null)           the bars being practised
   map.head(beat | null)              where the playing is
   opts.onRange([a, b] | null)        the person picked bars */
(function (root) {
  "use strict";
  function SongMap(el, opts) {
    this.el = el; this.opts = opts || {}; this.bars = []; this.notes = []; this.k = []; this.r = null; this.at = null;
    this.canvas = document.createElement("canvas"); this.canvas.setAttribute("aria-hidden", "true");
    el.appendChild(this.canvas); this.g = this.canvas.getContext("2d");
    var self = this, from = null, was = null;
    el.addEventListener("pointerdown", function (e) {
      if (!self.bars.length) return;
      try { el.setPointerCapture(e.pointerId); } catch (x) {}
      from = self._bar(e); was = self.r; self._pick(from, from);
    });
    el.addEventListener("pointermove", function (e) { if (from != null) self._pick(from, self._bar(e)); });
    el.addEventListener("pointerup", function (e) {
      if (from == null) return;
      var b = self._bar(e), tap = b === from; from = null;
      // tapping the one bar already picked lets it go
      if (tap && was && self.r && was[0] === self.r[0] && was[1] === self.r[1]) self.r = null;
      self.draw(); self._say();
      if (self.opts.onRange) self.opts.onRange(self.r);
    });
    el.addEventListener("pointercancel", function () { if (from == null) return; from = null; self.r = was; self.draw(); });
    el.addEventListener("keydown", function (e) {
      var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0, r = self.r, n = self.bars.length;
      if (e.key === "Escape" && r) r = null;
      else if (d && !r) r = [0, 0];
      else if (d && e.shiftKey) r = [r[0], Math.max(r[0], Math.min(n - 1, r[1] + d))];
      else if (d) { if (r[0] + d < 0 || r[1] + d >= n) return; r = [r[0] + d, r[1] + d]; }
      else return;
      e.preventDefault(); self.r = r; self.draw(); self._say();
      if (self.opts.onRange) self.opts.onRange(r);
    });
    if (root.ResizeObserver) new ResizeObserver(function () { self.draw(); }).observe(el);
  }
  SongMap.prototype._pick = function (a, b) {
    var lo = Math.min(a, b), hi = Math.max(a, b);
    // in a long piece a bar is thinner than a fingertip: a tap takes a small run of them
    var least = Math.max(1, Math.ceil(16 / (this.el.clientWidth / this.bars.length)));
    if (hi - lo + 1 < least) { hi = Math.min(this.bars.length - 1, lo + least - 1); lo = Math.max(0, hi - least + 1); }
    this.r = [lo, hi]; this.draw();
  };
  SongMap.prototype._bar = function (e) {
    var b = this.el.getBoundingClientRect(), t = (e.clientX - b.left) / b.width * this.total;
    for (var i = this.bars.length - 1; i > 0; i--) if (this.bars[i].start <= t) return i;
    return 0;
  };
  SongMap.prototype._say = function () {
    var r = this.r, n = this.bars.length;
    this.el.setAttribute("aria-valuetext", r ? (r[0] === r[1] ? "Bar " + (r[0] + 1) : "Bars " + (r[0] + 1) + " to " + (r[1] + 1)) : "The whole tune, " + n + " bars");
  };
  SongMap.prototype.set = function (bars, moms, colourOf) {
    var notes = [], lo = 127, hi = 0;
    moms.forEach(function (m) { m.refs.forEach(function (r) { r.keys.forEach(function (k) { notes.push([m.t, r.beats, k]); lo = Math.min(lo, k); hi = Math.max(hi, k); }); }); });
    this.bars = bars; this.notes = notes; this.lo = lo; this.hi = Math.max(hi, lo + 7); this.colourOf = colourOf;
    this.total = bars.length ? bars[bars.length - 1].start + bars[bars.length - 1].len : 1;
    this.r = null; this.at = null; this._say(); this.draw();
  };
  SongMap.prototype.known = function (k) { this.k = k || []; this.draw(); };
  SongMap.prototype.range = function (r) { this.r = r; this._say(); this.draw(); };
  SongMap.prototype.head = function (b) {
    // redrawn only when the line has moved by a pixel: this is called every frame
    var x = b == null ? null : Math.round(b / this.total * this.el.clientWidth);
    if (x === this._hx) return;
    this._hx = x; this.at = b; this.draw();
  };
  SongMap.prototype.draw = function () {
    var W = this.el.clientWidth, H = this.el.clientHeight, dpr = root.devicePixelRatio || 1, c = this.canvas, g = this.g;
    if (!W || !H || !this.bars.length) return;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.style.width = W + "px"; c.style.height = H + "px"; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    var sx = W / this.total, thin = W / this.bars.length < 10, gap = thin ? 0 : 2, foot = 5, top = H - foot - 3, self = this, r = this.r;
    this.bars.forEach(function (b, i) {
      var x = b.start * sx, w = b.len * sx - gap, k = self.k[i], inside = !r || (i >= r[0] && i <= r[1]);
      g.globalAlpha = inside ? 1 : 0.35;
      g.fillStyle = "#14172a"; g.fillRect(x, 0, w, top);
      g.fillStyle = k == null ? "#262b45" : k >= 0.95 ? "#5fdc6a" : k >= MK.SHAKY ? "#b9d94a" : k >= 0.5 ? "#ff9a3c" : "#ff5a5f";
      g.fillRect(x, H - foot, w, foot);
    });
    var span = this.hi - this.lo, nh = Math.max(2, Math.min(4, (top - 6) / span * 1.6));
    this.notes.forEach(function (n) {
      var x = n[0] * sx, bi = MK.barAt(self.bars, n[0]);
      g.globalAlpha = !r || (bi >= r[0] && bi <= r[1]) ? 1 : 0.3;
      g.fillStyle = self.colourOf(n[2]);
      g.fillRect(x + 1, 3 + (self.hi - n[2]) / span * (top - 6 - nh), Math.max(1.5, n[1] * sx - 2 - gap / 2), nh);
    });
    g.globalAlpha = 1;
    if (r) {
      var a = this.bars[r[0]].start * sx, z = (this.bars[r[1]].start + this.bars[r[1]].len) * sx - gap;
      g.strokeStyle = "#f2f3fa"; g.lineWidth = 2; g.strokeRect(a + 1, 1, z - a - 2, H - 2);
    }
    if (this.at != null) { g.fillStyle = "#fff"; g.fillRect(Math.max(0, Math.min(W - 2, this.at * sx - 1)), 0, 2, H); }
  };
  root.MKMap = SongMap;
})(this);
