/* mõdKeys falling notes. The tune as bars of colour dropping onto the keys: each bar
   sits over its key, is as long as the note, and touches the keyboard at the moment it
   is played, so the next keys are always in sight. Colours are the keyboard's, locked
   to the tune's key (MKKeyboard.colourOf). One canvas, drawn every frame while shown.

   fall.set(moments, tonic)   the notes to show (MK.moments), coloured from the tonic
   fall.clock(fn)             follow a clock: fn() gives the beat at the keyboard now
   fall.glide(beat)           ease to a beat and wait there (Your turn)
   fall.mark(idx, state)      "done" | "miss" | "" for one moment's bars
   fall.start() / fall.stop() run or pause the drawing loop */
(function (root) {
  var LETTERS = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
  var BLACK = [1, 3, 6, 8, 10];

  function Fall(el, kb) {
    this.el = el; this.kb = kb; this.bars = []; this.marks = {};
    this.now = 0; this.target = 0; this.src = null; this.raf = 0; this.last = 0;
    this.canvas = document.createElement("canvas");
    this.canvas.setAttribute("aria-hidden", "true");
    el.appendChild(this.canvas);
    this.g = this.canvas.getContext("2d");
  }

  Fall.prototype.set = function (moms, tonic) {
    var bars = [];
    (moms || []).forEach(function (m) {
      m.refs.forEach(function (r) {
        r.keys.forEach(function (k) { bars.push({ m: k, t: m.t, b: r.beats, hand: r.hand, idx: m.idx }); });
      });
    });
    this.bars = bars; this.tonic = tonic || 0; this.marks = {};
    var first = moms && moms.length ? moms[0].t : 0;
    this.src = null; this.now = this.target = first - 0.6;
    this.draw();
  };
  Fall.prototype.clock = function (fn) { this.src = fn; };
  Fall.prototype.glide = function (beat) { this.src = null; this.target = beat; };
  Fall.prototype.jump = function (beat) { this.src = null; this.now = this.target = beat; this.draw(); };
  Fall.prototype.mark = function (idx, state) { if (state) this.marks[idx] = state; else delete this.marks[idx]; };
  Fall.prototype.clearMarks = function () { this.marks = {}; };

  Fall.prototype.start = function () {
    if (this.raf) return;
    var self = this; this.last = performance.now();
    (function frame(ts) {
      self.raf = requestAnimationFrame(frame);
      var dt = Math.min(0.1, Math.max(0, (ts - self.last) / 1000)); self.last = ts;
      if (self.src) { var b = self.src(); if (b != null) self.now = self.target = b; }
      else self.now += (self.target - self.now) * (1 - Math.exp(-dt * 9));
      self.draw();
    })(this.last);
  };
  Fall.prototype.stop = function () { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; };

  // Each key's place across the keyboard, as fractions of its width (the keys are
  // laid out in percentages, so this needs no layout reads).
  Fall.prototype._lanes = function () {
    var kb = this.kb, sig = kb.lo + ":" + kb.hi;
    if (this._sig === sig) return this._lane;
    var lane = {};
    for (var m in kb.keys) {
      var k = kb.keys[m];
      lane[m] = { x: parseFloat(k.style.left) / 100, w: parseFloat(k.style.width) / 100, black: BLACK.indexOf(+m % 12) >= 0 };
    }
    this._sig = sig; this._lane = lane;
    return lane;
  };

  Fall.prototype.draw = function () {
    var c = this.canvas, g = this.g, dpr = window.devicePixelRatio || 1;
    var W = this.el.clientWidth, H = this.el.clientHeight;
    if (!W || !H) return;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      c.style.width = W + "px"; c.style.height = H + "px";
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    var lanes = this._lanes(), kb = this.kb, m;

    // the floor: black-key lanes a shade lighter, a line at every C and between E and F
    g.fillStyle = "rgba(255,255,255,.025)";
    for (m in lanes) if (lanes[m].black) g.fillRect(lanes[m].x * W, 0, lanes[m].w * W, H);
    g.fillStyle = "rgba(255,255,255,.07)";
    for (m in lanes) { var pc = +m % 12; if (!lanes[m].black && (pc === 0 || pc === 5)) g.fillRect(Math.round(lanes[m].x * W), 0, 1, H); }

    // about four beats in view, a little more on a tall screen
    var ppb = Math.max(46, Math.min(110, H / 4)), now = this.now;
    var tonic = this.tonic, marks = this.marks, small = W < 560;
    g.textAlign = "center"; g.textBaseline = "alphabetic";
    for (var i = 0; i < this.bars.length; i++) {
      var bar = this.bars[i], ln = lanes[bar.m]; if (!ln) continue;
      var bottom = H - (bar.t - now) * ppb, top = H - (bar.t + bar.b - now) * ppb + 3;
      if (bottom < 0 || top > H) continue;
      var kw = ln.w * W, w = ln.black ? kw : kw * 0.84, x = ln.x * W + (kw - w) / 2;
      var hgt = Math.max(6, bottom - top), r = Math.min(7, w / 3, hgt / 2);
      var state = marks[bar.idx], on = bar.t <= now + 0.001 && bar.t + bar.b > now;
      var col = kb.colourAt ? kb.colourAt(bar.m) : root.MKKeyboard.colourOf(bar.m, tonic);
      g.globalAlpha = state === "miss" ? 0.28 : state === "done" && !on ? 0.55 : 1;
      if (on) { g.shadowColor = col; g.shadowBlur = 18; }
      g.fillStyle = col;
      rr(g, x, top, w, hgt, r); g.fill();
      g.shadowBlur = 0;
      // left hand: a darker band down the middle, so the two hands read apart
      if (bar.hand === "lh" && hgt > 10) { g.fillStyle = "rgba(10,10,20,.28)"; g.fillRect(x + w * 0.36, top + 4, w * 0.28, hgt - 8); }
      if (on) { g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 2; rr(g, x + 1, top + 1, w - 2, hgt - 2, r); g.stroke(); }
      // the note's name at the bottom of the bar, where it meets its key
      if (hgt >= 20 && w >= 14) {
        var fs = Math.max(9, Math.min(small ? 12 : 15, w * 0.5));
        g.font = "700 " + fs + "px Outfit, -apple-system, sans-serif";
        g.fillStyle = "rgba(14,14,22,.88)";
        var label = LETTERS[bar.m % 12];
        if (g.measureText(label).width > w - 2) label = label.charAt(0);
        g.fillText(label, x + w / 2, Math.min(bottom, H) - 6);
      }
      g.globalAlpha = 1;
    }
    // where the notes land: the top edge of the keys
    g.fillStyle = "rgba(255,255,255,.55)"; g.fillRect(0, H - 2, W, 2);
  };

  function rr(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }

  root.MKFall = Fall;
})(this);
