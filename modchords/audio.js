/* mõdChörds' sound: one mõdSïnth (../modsinth/engine, mõdRïff's own engine), playing chords. Notes are either now
 * (a key under a finger) or at a time on the audio clock (the song). If this browser refuses the engine's worklet, a
 * plain two-oscillator voice takes over, so a key is never silent. In the app the same engine is native (native.js) and
 * this page's copy only stands by. */
(function () {
  'use strict';
  var MS = window.MS, N = window.ModChordsNative, native = false, SOUNDS = [
    ['Keys', ['Soft E-Piano', 'Warm Keys', 'Bright E-Piano', 'Grand Pad Keys', 'Vibraphone', 'Music Box']],
    ['Plucked', ['Nylon Pluck', 'Harp', 'Kora']],
    ['Long', ['Velvet', 'Full Strings', 'Glacier', 'Analog Choir', 'Jazz Organ', 'Reed Organ']]
  ];
  var by = {}; MS.FACTORY_PATCHES.forEach(function (p) { by[p.name] = p; });
  SOUNDS = SOUNDS.map(function (g) { return [g[0], g[1].filter(function (n) { return by[n]; })]; });

  var ctx = null, eng = null, out = null, limiter = null, meter = null, starting = null, name = 'Soft E-Piano', bpm = 92, level = .8, nid = 0;

  // The patch as the engine wants it (the same as mõdSïnth's studio.js baseValues, with room for a held chord, its
  // bass and the tail of the last one).
  function load() {
    var patch = by[name], v = MS.paramDefaults();
    Object.keys(patch.values).forEach(function (k) { if (MS.PARAM[k]) v[k] = patch.values[k]; });
    for (var i = 0; i < MS.MATRIX_SLOTS; i++) {
      var r = (patch.matrix || [])[i], m = 'mtx' + (i + 1); if (r && !Array.isArray(r)) r = [r.src, r.dst, r.amt, r.uni, r.via];
      v[m + '.src'] = r ? r[0] : 'none'; v[m + '.dst'] = r ? r[1] : 'none'; v[m + '.amt'] = r ? r[2] : 0;
      v[m + '.uni'] = r && r[3] ? 1 : 0; v[m + '.via'] = (r && r[4]) || 'none';
    }
    v['voice.poly'] = 12;
    ['osc1.uni', 'osc2.uni', 'osc3.uni'].forEach(function (k) { if (MS.PARAM[k]) v[k] = Math.min(+v[k] || 1, 2); });
    if (eng.ready) eng.allNotesOff();
    eng.setAll(v); eng.syncMatrixFromParams();
    for (var l = 0; l < 2; l++) { var a = new Float32Array(MS.MOTION_STEPS), s = patch.motion && patch.motion[l]; if (s) for (var j = 0; j < a.length; j++) a[j] = +s[j] || 0; eng.setMotion(l, a); }
    for (var k = 1; k <= MS.MACRO_COUNT; k++) eng.setMacro(k, +v['macro.' + k] || 0);
    eng.setTempo(bpm);
    setLevel();
  }
  // Every sound at about the same loudness (levels.js), with headroom for five or six notes at once.
  function setLevel() {
    var v = level * (eng && eng.plain ? .8 : ((MS.WEB_TRIM || {})[name] || 1) * .9);
    if (out) out.gain.setTargetAtTime(v, ctx.currentTime, .02);
    if (native) N.level(v);
  }

  function Plain() {   // the stand-in
    var on = {}; this.plain = this.ready = true;
    this.noteOnAt = function (n, vel, t, id) {
      var g = ctx.createGain(), f = ctx.createBiquadFilter(), hz = 440 * Math.pow(2, (n - 69) / 12);
      f.type = 'lowpass'; f.frequency.value = Math.min(6000, hz * 5);
      var os = ['triangle', 'sine'].map(function (type, i) { var o = ctx.createOscillator(); o.type = type; o.frequency.value = hz * (i ? 2.001 : 1); o.connect(f); o.start(t); return o; });
      f.connect(g); g.connect(out); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.12 * vel, t + .006); g.gain.setTargetAtTime(.04 * vel, t + .01, .9);
      on[id] = { g: g, os: os };
    };
    this.noteOffAt = function (n, t, id) { var v = on[id]; if (!v) return; delete on[id]; v.g.gain.setTargetAtTime(0, t, .08); v.os.forEach(function (o) { o.stop(t + .6); }); };
    this.allNotesOff = function () { Object.keys(on).forEach(function (id) { this.noteOffAt(0, ctx.currentTime, id); }, this); };
    this.setTempo = function () {};
  }

  function session(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) {} }

  // Must be called from a tap: it makes the AudioContext.
  function start() {
    if (ctx) { if (ctx.state !== 'running') ctx.resume(); return starting; }
    // On the web, 'playback': past the iPhone's silent switch. It also stops other apps' music, so not in the app, where
    // this page makes no sound of its own.
    session(N ? 'ambient' : 'playback');
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    out = ctx.createGain(); out.gain.value = 0;
    limiter = ctx.createDynamicsCompressor(); limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = .002; limiter.release.value = .12;
    meter = ctx.createAnalyser(); meter.fftSize = 2048;
    out.connect(limiter); limiter.connect(ctx.destination); limiter.connect(meter);
    var url = '../modsinth/engine/dsp.js', e = new MS.Engine({ dspUrl: url });
    // The plain address first: a page that may not load code from a blob: address (the engine's own first choice) can
    // still load its own file. When that fails, the engine tries its other ways in.
    starting = (ctx.audioWorklet ? ctx.audioWorklet.addModule(url).then(function () { ctx._msDspLoad = Promise.resolve('direct'); }, function () {}) : Promise.resolve())
      .then(function () { return e.init(ctx, out); })
      .then(function () { return N ? N.engine(e) : false; })
      .then(function (ok) {
        native = ok; if (N && !ok) session('playback');
        if (ok) out.disconnect();   // the page's effects have nothing to play, so they stop using the battery
        eng = e; load();
      }, function (err) { console.warn('mõdChörds: plain sound,', err); session('playback'); eng = new Plain(); setLevel(); });
    return starting;
  }

  window.ModChordsAudio = {
    SOUNDS: SOUNDS, start: start,
    get ctx() { return ctx; }, get ready() { return !!eng; }, get native() { return native; }, get plain() { return !!(eng && eng.plain); },
    now: function () { return ctx ? ctx.currentTime : 0; },
    on: function (n, vel, at) { if (!eng) return 0; var id = ++nid; eng.noteOnAt(n, vel, at || ctx.currentTime, id); return id; },
    off: function (n, id, at) { if (eng && id) eng.noteOffAt(n, at || ctx.currentTime, id); },
    hush: function () { if (eng) eng.allNotesOff(); },
    sound: function (n) { if (by[n]) { name = n; if (eng && !eng.plain) load(); } return name; },
    tempo: function (b) { bpm = b; if (eng) eng.setTempo(b); },
    level: function (v) { level = v; if (ctx) setLevel(); },
    rms: function () { if (!meter) return 0; var a = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(a); return Math.sqrt(a.reduce(function (s, x) { return s + x * x; }, 0) / a.length); }
  };
})();
