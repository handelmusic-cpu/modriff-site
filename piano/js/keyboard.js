/* mõdKeys on-screen keyboard. Real key shapes, several fingers at once,
   each key lit in its note's suite colour. */
(function (root) {
  var BLACK = [1, 3, 6, 8, 10];
  var COLOUR = { 0: "var(--nC)", 2: "var(--nD)", 4: "var(--nE)", 5: "var(--nF)", 7: "var(--nG)", 9: "var(--nA)", 11: "var(--nB)" };
  function colourOf(m) { var pc = m % 12; return COLOUR[BLACK.indexOf(pc) >= 0 ? pc - 1 : pc]; }
  function isBlack(m) { return BLACK.indexOf(m % 12) >= 0; }
  var LETTERS = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];

  function Keyboard(el, opts) {
    this.el = el; this.opts = opts || {}; this.keys = {}; this.down = {}; this.wanted = [];
    this.names = !!this.opts.names;
    el.classList.add("kb");
    var self = this;
    // pointer events: one finger per key, sliding onto another key plays it
    el.addEventListener("pointerdown", function (e) { e.preventDefault(); self._press(e); });
    el.addEventListener("pointermove", function (e) { if (self.down[e.pointerId] !== undefined) self._slide(e); });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (t) { el.addEventListener(t, function (e) { self._release(e.pointerId); }); });
    this.range(this.opts.lo || 60, this.opts.hi || 84);
  }
  Keyboard.prototype.range = function (lo, hi) {
    // start and end on white keys
    while (isBlack(lo)) lo--; while (isBlack(hi)) hi++;
    this.lo = lo; this.hi = hi; this.el.innerHTML = ""; this.keys = {};
    var whites = []; for (var m = lo; m <= hi; m++) if (!isBlack(m)) whites.push(m);
    var w = 100 / whites.length, self = this;
    whites.forEach(function (m, i) {
      var k = document.createElement("div"); k.className = "w"; k.style.left = (i * w) + "%"; k.style.width = w + "%";
      k.dataset.m = m; k.style.setProperty("--kc", colourOf(m)); var lab = document.createElement("span"); lab.className = "lab"; k.appendChild(lab);
      self.el.appendChild(k); self.keys[m] = k;
    });
    for (m = lo; m <= hi; m++) if (isBlack(m)) {
      var idx = whites.indexOf(m - 1), k = document.createElement("div"); k.className = "b";
      k.style.left = ((idx + 1) * w - w * 0.3) + "%"; k.style.width = (w * 0.6) + "%"; k.dataset.m = m; k.style.setProperty("--kc", colourOf(m));
      var lab = document.createElement("span"); lab.className = "lab"; k.appendChild(lab);
      this.el.appendChild(k); this.keys[m] = k;
    }
    this.labels(this.names);
    this.want(this.wanted);
    this.marks(this.markFn);
    this.typeLabels(this.typeBase);
  };
  // Scale marks: fn(midi) -> "root" | "in" | null, or null to clear.
  Keyboard.prototype.marks = function (fn) {
    this.markFn = fn || null;
    for (var m in this.keys) { var v = fn ? fn(+m) : null; this.keys[m].classList.toggle("inscale", !!v); this.keys[m].classList.toggle("isroot", v === "root"); }
  };
  // Computer-key letters on the keys, from `base` (a C) up; null clears them.
  var TYPE = ["A", "W", "S", "E", "D", "F", "T", "G", "Y", "H", "U", "J", "K", "O", "L", "P", ";", "'"];
  Keyboard.TYPE = TYPE;
  Keyboard.prototype.typeLabels = function (base) {
    this.typeBase = base == null ? null : base;
    for (var m in this.keys) { var off = +m - base; this.keys[m].dataset.type = base != null && off >= 0 && off < TYPE.length ? TYPE[off] : ""; }
  };
  // Play a key from elsewhere (a computer key); `id` releases it later.
  Keyboard.prototype.press = function (m, id) {
    if (!this.keys[m]) return false;
    if (this.down[id] !== undefined) this._release(id);
    this.down[id] = m; this.light(m, true);
    if (this.opts.onPress) this.opts.onPress(m);
    return true;
  };
  Keyboard.prototype.releaseId = function (id) { this._release(id); };
  Keyboard.prototype.labels = function (on) {
    this.names = on;
    for (var m in this.keys) {
      var lab = this.keys[m].firstChild, mm = +m;
      lab.textContent = on ? LETTERS[mm % 12] : (mm % 12 === 0 ? "C" + (Math.floor(mm / 12) - 1) : "");
      this.keys[m].classList.toggle("named", on || mm % 12 === 0);
    }
  };
  Keyboard.prototype.light = function (m, on) {
    var k = this.keys[m]; if (!k) return;
    if (on) { k.style.background = colourOf(m); k.classList.add("lit"); }
    else { k.style.background = ""; k.classList.remove("lit"); }
  };
  Keyboard.prototype.flash = function (m, ms) { var self = this; this.light(m, true); setTimeout(function () { if (!self._held(m)) self.light(m, false); }, ms || 260); };
  Keyboard.prototype.want = function (ms) {
    var self = this;
    this.wanted.forEach(function (m) { if (self.keys[m]) self.keys[m].classList.remove("want"); });
    this.wanted = (ms || []).slice();
    this.wanted.forEach(function (m) { if (self.keys[m]) self.keys[m].classList.add("want"); });
  };
  Keyboard.prototype.hint = function (ms, on) { var self = this; (ms || []).forEach(function (m) { if (self.keys[m]) self.keys[m].classList.toggle("hint", on); }); };
  Keyboard.prototype.clear = function () { for (var m in this.keys) { this.light(+m, false); this.keys[m].classList.remove("hint"); } this.want([]); };
  Keyboard.prototype._keyAt = function (e) {
    var t = document.elementFromPoint(e.clientX, e.clientY);
    while (t && t !== this.el && !(t.dataset && t.dataset.m)) t = t.parentNode;
    return t && t.dataset && t.dataset.m ? +t.dataset.m : null;
  };
  Keyboard.prototype._held = function (m) { for (var p in this.down) if (this.down[p] === m) return true; return false; };
  Keyboard.prototype._press = function (e) {
    var m = this._keyAt(e); if (m === null) return;
    this.down[e.pointerId] = m; this.light(m, true);
    if (this.opts.onPress) this.opts.onPress(m);
  };
  Keyboard.prototype._slide = function (e) {
    var m = this._keyAt(e), was = this.down[e.pointerId];
    if (m === null || m === was) return;
    this._release(e.pointerId); this.down[e.pointerId] = m; this.light(m, true);
    if (this.opts.onPress) this.opts.onPress(m);
  };
  Keyboard.prototype._release = function (pid) {
    var m = this.down[pid]; if (m === undefined) return;
    delete this.down[pid];
    if (!this._held(m)) this.light(m, false);
    if (this.opts.onRelease) this.opts.onRelease(m);
  };
  Keyboard.colourOf = colourOf;
  root.MKKeyboard = Keyboard;
})(this);
