/* Mega: mõdRïff's first big synth voice, on its own.

   This is the "multi-stage mega synth voice" the app was given in July 2026, before the
   wavetable engine existed, and still the voice behind a part's mõdSïnth while the worklet
   loads (modriff/index.html, makeVoice, wv==='modsynth', and MODSYNTH_PRESETS). Ported here
   stage for stage:
     1. a unison stack of up to eighteen oscillators, each with its own random phase
     2. a sub-octave triangle
     3. a band-passed noise click at the attack
     4. a resonant low-pass with its own open-then-close sweep
     5. a tanh drive stage
   plus what the app gave it from outside, which a standalone voice has to carry itself: an
   amp envelope, and the engine's effects rack (fx.js) behind it for reverb and delay.

   It speaks the same small API as MS.Engine (noteOn/noteOff, noteOnAt/noteOffAt, get/set,
   setMacro, the analyser), so the page treats a Mega track and a mõdSïnth track alike. */
(function (root) {
  'use strict';
  var MS = root.MS;

  var OFF = { rate: 5, depth: 0, shape: 'sine', dest: 'off' };
  function L(rate, depth, shape, dest) { return { rate: rate, depth: depth, shape: shape, dest: dest }; }
  function P(label, group, o) {
    var p = Object.assign({ voices: 1, spread: 0, type: 'sawtooth', sub: 0, noise: 0, q: 0.7, drive: 0, cut: 1, swp: 0,
      a: 0.005, d: 0.4, s: 0.85, r: 0.25, vol: 0.8, lfo1: OFF, lfo2: OFF }, o);
    p.label = label; p.group = group;
    return p;
  }
  // The app's presets (MODSYNTH_PRESETS), with the amp envelope each one was heard with there.
  var PRESETS = [
    P('Sine', 'Basic', { type: 'sine', q: 0.7 }),
    P('Saw', 'Basic', { type: 'sawtooth' }),
    P('Square', 'Basic', { type: 'square' }),
    P('Tri', 'Basic', { type: 'triangle' }),
    P('Brass', 'Classic', { voices: 4, spread: 12, sub: 0.25, noise: 0.15, q: 4, drive: 1.1, cut: 0.63, swp: 0.8, a: 0.04, lfo1: L(5.2, 0.1, 'sine', 'pitch') }),
    P('Poly Pad', 'Classic', { voices: 7, spread: 26, sub: 0.2, q: 1.6, cut: 0.74, a: 0.35, r: 1.2, lfo1: L(0.35, 0.45, 'sine', 'filter'), lfo2: L(4.4, 0.06, 'sine', 'pitch') }),
    P('Strings', 'Classic', { voices: 9, spread: 34, sub: 0.15, q: 1.2, cut: 0.78, a: 0.25, r: 0.9, lfo1: L(0.8, 0.22, 'triangle', 'filter'), lfo2: L(5.6, 0.05, 'sine', 'pitch') }),
    P('Fat Bass', 'Classic', { voices: 2, spread: 6, sub: 0.95, noise: 0.1, q: 6, drive: 2.2, cut: 0.5, swp: 0.85, d: 0.3, s: 0.7, r: 0.12 }),
    P('Lead', 'Classic', { voices: 3, spread: 10, type: 'square', sub: 0.3, noise: 0.2, q: 8, drive: 1.6, cut: 0.7, swp: 0.75, lfo1: L(5.5, 0.16, 'sine', 'pitch') }),
    P('Bell', 'Classic', { voices: 2, spread: 4, type: 'sine', noise: 0.5, q: 3, drive: 0.6, cut: 0.85, swp: 0.6, d: 1.4, s: 0, r: 1.2, lfo1: L(6.2, 0.3, 'sine', 'amp') }),
    P('Mega', 'Modern', { voices: 18, spread: 18, sub: 0.55, noise: 0.5, q: 6, drive: 1.8, cut: 0.7, swp: 0.85 }),
    P('S·Saw', 'Modern', { voices: 7, spread: 30, q: 1.2 }),
    P('Pluck', 'Modern', { voices: 5, spread: 14, sub: 0.2, noise: 0.7, q: 8, drive: 1.4, cut: 0.72, swp: 0.9, d: 0.35, s: 0, r: 0.3 }),
    P('Sub', 'Modern', { voices: 2, spread: 8, type: 'triangle', sub: 0.9, q: 2, drive: 1.2, cut: 0.4 }),
    P('Reese', 'Modern', { voices: 2, spread: 44, sub: 0.7, q: 5, drive: 1.8, cut: 0.52, lfo1: L(0.5, 0.5, 'triangle', 'filter') }),
    P('Wobble', 'Modern', { voices: 4, spread: 16, sub: 0.8, q: 14, drive: 2.4, cut: 0.45, lfo1: L(3.2, 0.85, 'sine', 'filter') }),
    P('Hoover', 'Modern', { voices: 7, spread: 48, sub: 0.4, noise: 0.2, q: 7, drive: 1.5, cut: 0.68, swp: 0.7, lfo1: L(0.9, 0.3, 'triangle', 'pitch'), lfo2: L(2.6, 0.35, 'sine', 'filter') }),
    P('Gate', 'Modern', { voices: 5, spread: 20, sub: 0.2, q: 3, drive: 0.8, cut: 0.82, lfo1: L(8, 0.95, 'square', 'amp') })
  ];

  // The editor's controls, in the order they are drawn. [key, label, min, max, step, unit]
  var WAVES = [['sine', 'Sine'], ['triangle', 'Tri'], ['sawtooth', 'Saw'], ['square', 'Square']];
  var LFO_DESTS = [['off', 'Off'], ['pitch', 'Pitch'], ['filter', 'Filter'], ['amp', 'Amp']];
  var LFO_SHAPES = [['sine', 'Sine'], ['triangle', 'Tri'], ['square', 'Square'], ['sawtooth', 'Saw']];
  var SCHEMA = [
    ['Stack', [['type', 'Wave', WAVES], ['voices', 'Voices', 1, 18, 1, ''], ['spread', 'Spread', 0, 60, 1, ' ct'], ['sub', 'Sub', 0, 1, 0.01], ['noise', 'Click', 0, 1, 0.01]]],
    ['Filter', [['cut', 'Cutoff', 0, 1, 0.005], ['q', 'Resonance', 0.3, 20, 0.1], ['swp', 'Sweep', 0, 1, 0.01], ['drive', 'Drive', 0, 3, 0.01]]],
    ['Amp', [['a', 'Attack', 0.001, 4, 0.001, ' s'], ['d', 'Decay', 0.01, 4, 0.01, ' s'], ['s', 'Sustain', 0, 1, 0.01], ['r', 'Release', 0.01, 6, 0.01, ' s'], ['vol', 'Level', 0, 1, 0.01]]],
    ['LFO 1', [['lfo1.dest', 'To', LFO_DESTS], ['lfo1.shape', 'Shape', LFO_SHAPES], ['lfo1.rate', 'Rate', 0.05, 20, 0.05, ' Hz'], ['lfo1.depth', 'Depth', 0, 1, 0.01]]],
    ['LFO 2', [['lfo2.dest', 'To', LFO_DESTS], ['lfo2.shape', 'Shape', LFO_SHAPES], ['lfo2.rate', 'Rate', 0.05, 20, 0.05, ' Hz'], ['lfo2.depth', 'Depth', 0, 1, 0.01]]]
  ];

  // 80 Hz at 0, ~1.1 kHz at .5, 16 kHz at 1 (the app's msCutHz).
  function cutHz(c) { return 80 * Math.pow(200, Math.max(0, Math.min(1, c))); }
  function clone(p) { var c = JSON.parse(JSON.stringify(p)); delete c.label; delete c.group; return c; }

  /* A patch as the list of numbers the app's engine takes (native/modsynth/megasynth.h, MegaPatch::Field): waves, LFO
     shapes and destinations go as their place in the lists above. Anything a saved patch leaves out is the default. */
  function numbers(p) {
    var at = function (list, v) { return Math.max(0, list.findIndex(function (x) { return x[0] === v; })); };
    var shapes = [['sine'], ['triangle'], ['sawtooth'], ['square']];
    p = Object.assign(P('', '', {}), p);
    var out = [at(WAVES, p.type), p.voices, p.spread, p.sub, p.noise, p.q, p.drive, p.cut, p.swp, p.a, p.d, p.s, p.r, p.vol];
    [p.lfo1, p.lfo2].forEach(function (l) { l = l || OFF; out.push(at(LFO_DESTS, l.dest), at(shapes, l.shape), l.rate || 1, l.depth || 0); });
    return out.map(Number);
  }

  var noiseBufs = new WeakMap(), waveBufs = new WeakMap();
  function noiseBuf(ctx) {
    var b = noiseBufs.get(ctx);
    if (!b) {
      b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.05), ctx.sampleRate);
      var d = b.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      noiseBufs.set(ctx, b);
    }
    return b;
  }
  // Each oscillator of a stack gets its own random phases, or eighteen saws that start
  // together sum to one loud click and then a comb (the app's _randPhaseWave).
  function phaseWave(ctx, type, i) {
    var all = waveBufs.get(ctx);
    if (!all) { all = {}; waveBufs.set(ctx, all); }
    if (!all[type]) {
      all[type] = [];
      for (var p = 0; p < 8; p++) {
        var N = 48, re = new Float32Array(N), im = new Float32Array(N);
        for (var k = 1; k < N; k++) {
          var a = type === 'sawtooth' ? 1 / k : type === 'square' ? (k % 2 ? 1 / k : 0)
            : type === 'triangle' ? (k % 2 ? 1 / (k * k) : 0) : (k === 1 ? 1 : 0);
          if (!a) continue;
          var ph = Math.random() * Math.PI * 2;
          re[k] = a * Math.cos(ph); im[k] = a * Math.sin(ph);
        }
        all[type].push(ctx.createPeriodicWave(re, im));
      }
    }
    return all[type][i % 8];
  }
  function driveCurve(amount) {
    var HEAD = 4, n = 1024, cv = new Float32Array(n);
    for (var i = 0; i < n; i++) cv[i] = Math.tanh(((i * 2 / (n - 1)) - 1) * HEAD * amount);
    return cv;
  }

  var MAX_NOTES = 10;

  function Mega() {
    this.ready = false;
    this.patch = clone(PRESETS[10]);
    this.macros = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    this.values = {};                 // macro.N, so the page reads macros the same way from both engines
    this.voices = [];                 // sounding notes, oldest first
    this.byId = new Map();
    this.bpm = 120;
    this.asleep = false;
  }

  Mega.prototype.init = function (ctx, dest) {
    this.ctx = ctx;
    this.bus = ctx.createGain();
    this.fx = new MS.FxRack(ctx);
    this.bus.connect(this.fx.input);
    // As MS.Engine does inside mõdRïff: the page's master bus has the limiter.
    if (this.fx.master && this.fx.limiter) {
      try { this.fx.master.disconnect(this.fx.limiter); this.fx.limiter.disconnect(); this.fx.master.connect(this.fx.output); } catch (e) {}
    }
    this.fx.connect(dest);
    this.fx.setTempo(this.bpm);
    this.fxValues = MS.paramDefaults();
    this._applyFx();
    this.ready = true;
    return Promise.resolve(this);
  };

  /* ── The patch ─────────────────────────────────────────────────────── */

  Mega.prototype.load = function (p) {
    this.patch = Object.assign(clone(PRESETS[10]), JSON.parse(JSON.stringify(p)));
    delete this.patch.label; delete this.patch.group;
    for (var i = 1; i <= 8; i++) { this.macros[i] = 0; this.values['macro.' + i] = 0; }
    this._live();
  };
  Mega.prototype.getP = function (key) {
    var k = key.split('.');
    return k.length > 1 ? this.patch[k[0]][k[1]] : this.patch[key];
  };
  Mega.prototype.setP = function (key, v) {
    var k = key.split('.');
    if (k.length > 1) { this.patch[k[0]] = Object.assign({}, this.patch[k[0]]); this.patch[k[0]][k[1]] = v; }
    else this.patch[key] = v;
    this._live();
  };
  Mega.prototype.get = function (id) { return this.values[id]; };
  Mega.prototype.set = function (id, v) { var m = /^macro\.(\d)$/.exec(id); if (m) this.setMacro(+m[1], v); };

  /* The four macros, as the library wires them on every mõdSïnth patch:
     1 the filter, 2 movement, 3 the timbre, 4 space. */
  Mega.prototype.setMacro = function (i, v) {
    v = Math.max(0, Math.min(1, +v || 0));
    this.macros[i] = v; this.values['macro.' + i] = v;
    if (i === 4) this._applyFx(); else this._live();
  };
  // A filter already wide open can only close, so its macro closes it (and the page turns the pad round).
  Mega.prototype.toneCloses = function () { return this.patch.cut > 0.85; };
  Mega.prototype._eff = function () {
    var p = this.patch, m = this.macros;
    var cut = this.toneCloses() ? p.cut * (1 - 0.75 * m[1]) : p.cut + (1 - p.cut) * m[1];
    var l1 = Object.assign({}, p.lfo1);
    if (m[2] > 0) {
      if (l1.dest === 'off' || !l1.depth) { l1 = { rate: 1.5 + 4 * m[2], depth: 0, shape: 'sine', dest: 'filter' }; }
      l1.depth = Math.min(1, l1.depth + m[2] * 0.7);
    }
    return { cut: cut, hz: cutHz(cut), q: p.q, spread: p.spread + 30 * m[3], drive: p.drive + 2.2 * m[3],
      sub: p.sub, lfo1: l1, lfo2: p.lfo2 };
  };
  Mega.prototype._applyFx = function () {
    if (!this.fx) return;
    var v = this.fxValues, s = this.macros[4];
    v['fx.reverb.on'] = s > 0.001 ? 1 : 0; v['fx.reverb.mix'] = 0.55 * s; v['fx.reverb.size'] = 0.6;
    v['fx.delay.on'] = s > 0.25 ? 1 : 0; v['fx.delay.mix'] = 0.3 * Math.max(0, s - 0.25) / 0.75;
    v['master.vol'] = 1;
    this.fx.applyAll(v);
  };

  /* ── Notes ─────────────────────────────────────────────────────────── */

  Mega.prototype._voice = function (note, vel, t0) {
    var ctx = this.ctx, p = this.patch, e = this._eff(), f = 440 * Math.pow(2, (note - 69) / 12);
    var V = { note: note, t0: t0, nodes: [], oscs: [], lfos: [] };
    var stack = ctx.createGain(), n = Math.max(1, p.voices | 0);
    stack.gain.value = 1 / Math.max(1, Math.sqrt(n) * 1.6);
    for (var i = 0; i < n; i++) {
      var o = ctx.createOscillator();
      o.frequency.value = f;
      if (n < 2) o.type = p.type; else { try { o.setPeriodicWave(phaseWave(ctx, p.type, (Math.random() * 8) | 0)); } catch (er) { o.type = p.type; } }
      o.detune.value = n < 2 ? 0 : (-e.spread / 2) + (i / (n - 1)) * e.spread;
      o.connect(stack); V.oscs.push(o);
    }
    var filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.Q.value = e.q;
    var S = Math.max(0, Math.min(1, p.swp || 0));
    if (S > 0) {
      var base = Math.max(60, e.hz * (1 - 0.75 * S)), peak = Math.min(18000, e.hz * (1 + 4 * S));
      filt.frequency.setValueAtTime(base, t0);
      filt.frequency.linearRampToValueAtTime(peak, t0 + 0.018);
      filt.frequency.exponentialRampToValueAtTime(Math.max(base * 1.2, 70), t0 + 0.6);
      filt.frequency.setTargetAtTime(e.hz, t0 + 0.65, 0.4);
    } else filt.frequency.setValueAtTime(e.hz, t0);
    stack.connect(filt);
    if (e.sub > 0) {
      var sub = ctx.createOscillator(); sub.type = 'triangle'; sub.frequency.value = f / 2;
      var sg = ctx.createGain(); sg.gain.value = e.sub; sub.connect(sg); sg.connect(filt); V.oscs.push(sub);
    }
    var pre = ctx.createGain(), shaper = ctx.createWaveShaper();
    pre.gain.value = 1 / 4;
    shaper.curve = driveCurve(Math.max(0.25, e.drive));
    // Made up after the curve, so a full-scale input comes out at full scale whatever the drive:
    // a patch with no drive (a straight-ish line at .25) is not quieter for passing through.
    var post = ctx.createGain(); post.gain.value = 1 / Math.tanh(Math.max(0.25, e.drive));
    filt.connect(pre); pre.connect(shaper); shaper.connect(post);
    var ampMod = ctx.createGain(); ampMod.gain.value = 1;
    var env = ctx.createGain(); env.gain.value = 0;
    post.connect(ampMod); ampMod.connect(env); env.connect(this.bus);
    var peakV = Math.max(0.05, vel) * p.vol;
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(peakV, t0 + Math.max(0.002, p.a));
    env.gain.setTargetAtTime(peakV * p.s, t0 + Math.max(0.002, p.a), Math.max(0.005, p.d / 3));
    if (p.noise > 0) {
      var ns = ctx.createBufferSource(); ns.buffer = noiseBuf(ctx);
      var nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = Math.min(f * 3, 4000); nf.Q.value = 1.1;
      var ng = ctx.createGain();
      ng.gain.setValueAtTime(p.noise * Math.max(0.05, vel), t0); ng.gain.exponentialRampToValueAtTime(0.001, t0 + 0.03);
      ns.connect(nf); nf.connect(ng); ng.connect(this.bus);
      ns.start(t0); ns.stop(t0 + 0.04);
    }
    [e.lfo1, e.lfo2].forEach(function (Lf) {
      if (!Lf || Lf.dest === 'off' || !Lf.depth) return;
      var lfo = ctx.createOscillator(); lfo.type = Lf.shape || 'sine'; lfo.frequency.value = Math.max(0.05, Lf.rate || 1);
      var amt = ctx.createGain(); lfo.connect(amt);
      if (Lf.dest === 'pitch') { amt.gain.value = Lf.depth * 120; V.oscs.forEach(function (o) { amt.connect(o.detune); }); }
      else if (Lf.dest === 'filter') { amt.gain.value = Lf.depth * Math.min(e.hz * 0.9, 6000); amt.connect(filt.frequency); }
      else { var d = Math.min(0.95, Lf.depth); ampMod.gain.value = 1 - d / 2; amt.gain.value = d / 2; amt.connect(ampMod.gain); }
      lfo.start(t0); V.lfos.push({ osc: lfo, amt: amt, dest: Lf.dest });
    });
    V.oscs.forEach(function (o) { o.start(t0); });
    V.filt = filt; V.env = env; V.shaper = shaper; V.post = post; V.stackOscs = V.oscs.slice(0, n); V.peak = peakV;
    return V;
  };

  Mega.prototype._release = function (V, t) {
    if (V.off != null) return;
    var r = Math.max(0.01, this.patch.r);
    V.off = t;
    var g = V.env.gain;
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else { g.cancelScheduledValues(t); }
    g.setTargetAtTime(0, t, r / 4);
    var end = t + r * 1.6 + 0.05;
    V.oscs.forEach(function (o) { try { o.stop(end); } catch (e) {} });
    V.lfos.forEach(function (l) { try { l.osc.stop(end); } catch (e) {} });
    var self = this;
    setTimeout(function () {
      var i = self.voices.indexOf(V); if (i >= 0) self.voices.splice(i, 1);
      try { V.env.disconnect(); } catch (e) {}
    }, Math.max(0, (end - this.ctx.currentTime) * 1000 + 100));
  };

  Mega.prototype.noteOnAt = function (note, vel, t, id) {
    if (!this.ready) return;
    // Notes past the cap: the oldest one still held goes first, quickly.
    var live = this.voices.filter(function (v) { return v.off == null; });
    if (live.length >= MAX_NOTES) this._release(live[0], Math.max(t - 0.005, this.ctx.currentTime));
    var V = this._voice(note, vel, Math.max(t, this.ctx.currentTime));
    V.id = id; this.voices.push(V);
    if (id != null) this.byId.set(id, V);
  };
  Mega.prototype.noteOffAt = function (note, t, id) {
    var V = id != null ? this.byId.get(id) : null;
    if (V) { this.byId.delete(id); this._release(V, Math.max(t, this.ctx.currentTime)); }
  };
  Mega.prototype.noteOn = function (note, vel) { this.noteOnAt(note, vel == null ? 0.8 : vel, this.ctx.currentTime, 'k' + note); };
  Mega.prototype.noteOff = function (note) { this.noteOffAt(note, this.ctx.currentTime, 'k' + note); };
  Mega.prototype.allNotesOff = function () {
    var t = this.ctx ? this.ctx.currentTime : 0, self = this;
    this.voices.slice().forEach(function (V) { self._release(V, t); });
    this.byId.clear();
  };
  Mega.prototype.panic = Mega.prototype.allNotesOff;
  Mega.prototype.setTempo = function (bpm) { this.bpm = bpm; if (this.fx) this.fx.setTempo(bpm); };
  Mega.prototype.sleep = function () {};
  Mega.prototype.wake = function () {};
  Mega.prototype.setBend = function (v) {
    var c = v * 200, t = this.ctx.currentTime;
    this.voices.forEach(function (V) { V.oscs.forEach(function (o) { try { o.detune.setTargetAtTime(o._d == null ? (o._d = o.detune.value) + c : o._d + c, t, 0.01); } catch (e) {} }); });
  };
  Mega.prototype.setModWheel = function (v) { this.setMacro(2, v); };
  Mega.prototype.dispose = function () {
    this.allNotesOff();
    try { this.bus.disconnect(); this.fx.disconnect(); } catch (e) {}
    this.ready = false;
  };

  // An edit is heard on the notes already sounding: the filter, the drive and the stack's spread
  // follow the knob, as the app's panel does for its LFOs.
  Mega.prototype._live = function () {
    if (!this.ctx) return;
    var e = this._eff(), t = this.ctx.currentTime, p = this.patch;
    this.voices.forEach(function (V) {
      if (V.off != null) return;
      if (!(p.swp > 0) || t > V.t0 + 0.65) V.filt.frequency.setTargetAtTime(e.hz, t, 0.03);
      V.filt.Q.setTargetAtTime(e.q, t, 0.03);
      V.shaper.curve = driveCurve(Math.max(0.25, e.drive));
      V.post.gain.setTargetAtTime(1 / Math.tanh(Math.max(0.25, e.drive)), t, 0.03);
      var n = V.stackOscs.length;
      if (n > 1) V.stackOscs.forEach(function (o, i) { o._d = (-e.spread / 2) + (i / (n - 1)) * e.spread; o.detune.setTargetAtTime(o._d, t, 0.03); });
      V.lfos.forEach(function (l) {
        var Lf = l.dest === e.lfo1.dest ? e.lfo1 : e.lfo2;
        if (!Lf) return;
        l.osc.frequency.setTargetAtTime(Math.max(0.05, Lf.rate), t, 0.03);
        if (l.dest === 'filter') l.amt.gain.setTargetAtTime(Lf.depth * Math.min(e.hz * 0.9, 6000), t, 0.03);
        else if (l.dest === 'pitch') l.amt.gain.setTargetAtTime(Lf.depth * 120, t, 0.03);
      });
    });
  };

  Mega.numbers = numbers;
  MS.Mega = Mega;
  MS.MEGA_PRESETS = PRESETS;
  MS.MEGA_SCHEMA = SCHEMA;
})(typeof globalThis !== 'undefined' ? globalThis : this);
