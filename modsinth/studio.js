/* mõdSïnth for the web: up to six synths in one page, each one mõdRïff's full wavetable engine
   (engine/, the app's own files) or Mega, its first big voice (mega.js); a morph pad, the whole
   knob panel, a step sequencer per synth, a mixer, a keyboard, Web MIDI.

   One AudioContext, made on the first touch. Each synth: engine → gain → pan → master → limiter.
   Engines are built before that (their values are set on them and kept), and init()ed in the gesture. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var STORE = 'modsinth-web';          // this page's project; v1 held only {sound, sounds, base}
  var MAX_TRACKS = 6;
  var COLOURS = ['#2ad4c8', '#b46bff', '#ff9a3c', '#3a9bff', '#ff5a5f', '#ffd23f'];
  // Each engine's output gain; levels.js then trims every sound to the same loudness on top of it
  // (test/levels.cjs measures and writes it: the spread between sounds went from 3.3 dB to under 0.5).
  var OUT = { ms: 1.4, mega: 0.55 };
  var WT = MS.WEB_TRIM || {};       // levels.js; see trimOf
  var FEATURED = ['Warm Keys', 'Soft E-Piano', 'Vibraphone', 'Music Box', 'Nylon Pluck', 'Bell Pluck', 'Drift Pad',
    'Glacier', 'Formant Morph', 'Soft Lead', 'Sync Lead', 'Rubber Bass', 'Saw Bass', 'Wobble Bass'];
  // Shown names. The library keeps its ids (songs saved in the app name them); on this page a
  // name that is another company's product, or that only describes the engine, reads as the sound.
  var SHOWN = { 'Formant Morph': 'Talking Pad', 'Odyssey Lead': 'Duo Lead', 'Odyssey Sync': 'Duo Sync',
    'Odyssey S&H': 'Duo S&H', '101 Bass': 'Mono Bass', '101 Squelch': 'Mono Squelch', 'Solina Ensemble': 'String Ensemble',
    'PPG Wave': 'Wave Scan', 'Farfisa': 'Combo Organ', 'Vox Continental': 'Transistor Organ', 'CZ Bass': 'Phase Bass',
    'Wurly': 'Reed Keys' };
  var CAT_COLOUR = { Keys: '#b46bff', Organ: '#b46bff', Pluck: '#ffd23f', Arp: '#ffd23f', Perc: '#ffd23f', Pad: '#2ad4c8',
    Ambient: '#2ad4c8', Texture: '#2ad4c8', Lead: '#3a9bff', Motion: '#3a9bff', Digital: '#3a9bff', Bass: '#ff9a3c',
    Brass: '#ff9a3c', Analog: '#ff9a3c', Vintage: '#ff9a3c', Strings: '#5fdc6a', World: '#5fdc6a', Chord: '#5fdc6a',
    Modern: '#ff5a5f', FX: '#ff5a5f', Mega: '#ff5a5f', Yours: '#eef0ff' };
  function shown(n) { return SHOWN[n] || n; }
  // The app's free tier (app.js sets window.modSinthGate, which says no and shows the unlock sheet); on the web page
  // there is no gate and everything is open. quiet: only ask, show nothing (painting a lock, a saved view at load).
  function may(what, arg, quiet) { var g = window.modSinthGate; return !g || g(what, arg, quiet) !== false; }

  /* ── The library ────────────────────────────────────────────────────── */

  var BANK = MS.FACTORY_PATCHES.concat(MS.MODERN_PATCHES || []);
  var byName = {};
  BANK.forEach(function (p) { if (!byName[p.name]) byName[p.name] = p; });
  var CATS = [];
  BANK.forEach(function (p) { if (CATS.indexOf(p.category) < 0) CATS.push(p.category); });
  var megaBy = {};
  MS.MEGA_PRESETS.forEach(function (p) { megaBy[p.label] = p; });

  // A patch as the engine plays it: schema defaults, then the patch, its matrix rows into the
  // mtx slots (mõdRïff's msxValuesFor), capped for a phone as the app caps a part.
  function baseValues(patch) {
    var v = MS.paramDefaults();
    if (patch) {
      Object.keys(patch.values || {}).forEach(function (k) { if (MS.PARAM[k]) v[k] = patch.values[k]; });
      for (var i = 0; i < MS.MATRIX_SLOTS; i++) {
        var r = (patch.matrix || [])[i]; if (r && !Array.isArray(r)) r = [r.src, r.dst, r.amt, r.uni, r.via];
        v['mtx' + (i + 1) + '.src'] = r ? r[0] : 'none'; v['mtx' + (i + 1) + '.dst'] = r ? r[1] : 'none';
        v['mtx' + (i + 1) + '.amt'] = r ? r[2] : 0; v['mtx' + (i + 1) + '.uni'] = r && r[3] ? 1 : 0;
        v['mtx' + (i + 1) + '.via'] = (r && r[4]) || 'none';
      }
    }
    v['voice.poly'] = Math.min(+v['voice.poly'] || 8, 8);
    ['osc1.uni', 'osc2.uni', 'osc3.uni'].forEach(function (k) { if (MS.PARAM[k]) v[k] = Math.min(+v[k] || 1, 4); });
    return v;
  }
  function motionOf(patch, lane) {
    var a = new Float32Array(MS.MOTION_STEPS), src = patch && patch.motion && patch.motion[lane];
    if (src) for (var i = 0; i < Math.min(src.length, MS.MOTION_STEPS); i++) a[i] = +src[i] || 0;
    return a;
  }
  function same(a, b) { return a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-6); }

  /* ── Saved project ──────────────────────────────────────────────────── */

  var saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) {}
  var user = Array.isArray(saved.user) ? saved.user : [];
  var proj = saved.v === 2 ? saved : null;

  /* ── Tracks ─────────────────────────────────────────────────────────── */

  var tracks = [], parked = [], focus = 0;
  var ctx = null, master = null, starting = null;
  var bpm = 110, swing = 0;
  var solo = { on: false, root: 0, scale: 'major', notes: null };   // the Solo strip: see "The Solo strip" below

  function newTrack(spec) {
    var tr = {
      kind: spec.kind || 'ms', name: spec.name || 'Warm Keys', patchName: spec.patchName === undefined ? (spec.name || 'Warm Keys') : spec.patchName,
      edits: spec.edits || {}, motion: spec.motion || null, mega: spec.mega || null,
      vol: spec.vol == null ? 0.8 : spec.vol, pan: spec.pan || 0, mute: !!spec.mute, solo: !!spec.solo,
      kb: spec.kb || 48, grid: spec.grid || spec.kb || 48,
      pat: spec.pat && Array.isArray(spec.pat.notes) ? { len: spec.pat.len === 32 ? 32 : 16, notes: spec.pat.notes.slice() } : { len: 16, notes: [] },
      colour: spec.colour || COLOURS[tracks.length % COLOURS.length], busyTill: 0
    };
    tr.pat.moves = cleanMoves(spec.pat && spec.pat.moves, tr.pat.len);
    makeEngine(tr);
    return tr;
  }

  /* Moves: the pad and the two sliders recorded into the pattern, one value per step for each of the four
     macros (null where nothing was set, so the sound keeps what it had). pat.moves = {1: [..], 3: [..]}. */
  var LANES = [[1, 'Tone'], [2, 'Motion'], [3, 'Texture'], [4, 'Space']];
  function cleanMoves(m, len) {
    var out = {};
    if (m) LANES.forEach(function (l) {
      var a = m[l[0]]; if (!Array.isArray(a) || !a.some(function (v) { return v != null; })) return;
      out[l[0]] = []; for (var i = 0; i < len; i++) out[l[0]][i] = a[i] == null ? null : Math.max(0, Math.min(1, +a[i] || 0));
    });
    return out;
  }
  function lane(tr, i) {
    var m = tr.pat.moves || (tr.pat.moves = {});
    if (!m[i]) { m[i] = []; for (var k = 0; k < tr.pat.len; k++) m[i][k] = null; }
    return m[i];
  }
  function hasMoves(tr) { return Object.keys(tr.pat.moves || {}).length > 0; }

  function makeEngine(tr) {
    if (tr.kind === 'mega') {
      tr.eng = new MS.Mega();
      tr.eng.load(tr.mega || megaBy.Mega);
      if (tr.macros) tr.macros.forEach(function (v, i) { if (i) tr.eng.setMacro(i, v); });
    } else {
      tr.eng = new MS.Engine({ dspUrl: 'engine/dsp.js' });
      applyMs(tr);
    }
  }

  // The patch, then your edits on top of it, onto a mõdSïnth engine.
  function applyMs(tr) {
    var e = tr.eng, patch = tr.patchName ? byName[tr.patchName] : null;
    var v = baseValues(patch);
    Object.keys(tr.edits).forEach(function (k) { if (MS.PARAM[k]) v[k] = tr.edits[k]; });
    if (e.ready) e.allNotesOff();
    e.setAll(v);
    if (LIGHT) lighten(tr);
    e.syncMatrixFromParams();
    for (var lane = 0; lane < 2; lane++) {
      var m = tr.motion && tr.motion[lane] ? Float32Array.from(tr.motion[lane]) : motionOf(patch, lane);
      e.setMotion(lane, m);
    }
    for (var k = 1; k <= MS.MACRO_COUNT; k++) e.setMacro(k, +v['macro.' + k] || 0);
    e.setTempo(bpm);
  }

  // What you changed, kept as the difference from the patch, as mõdRïff saves a part.
  function collect(tr) {
    if (tr.kind === 'mega') { tr.mega = JSON.parse(JSON.stringify(tr.eng.patch)); tr.macros = tr.eng.macros.slice(); return; }
    var patch = tr.patchName ? byName[tr.patchName] : null, base = baseValues(patch), e = tr.eng, ed = {};
    MS.PARAMS.forEach(function (p) {
      // While lightened, the engine's voice counts are the governor's, not yours: keep what the sound had.
      if (LIGHT && LIGHT_KEYS[p.id]) { if (tr.edits && p.id in tr.edits) ed[p.id] = tr.edits[p.id]; return; }
      if (!same(e.values[p.id], base[p.id])) ed[p.id] = e.values[p.id];
    });
    tr.edits = ed;
    var mo = null;
    for (var lane = 0; lane < 2; lane++) {
      var a = motionOf(patch, lane), b = e.motion[lane];
      for (var i = 0; i < a.length; i++) if (!same(a[i], b[i])) { mo = [Array.from(e.motion[0]), Array.from(e.motion[1])]; break; }
      if (mo) break;
    }
    tr.motion = mo;
  }

  function trackSpec(t) {
    return { kind: t.kind, name: t.name, patchName: t.patchName, edits: t.edits, motion: t.motion, mega: t.mega,
      macros: t.macros, vol: t.vol, pan: t.pan, mute: t.mute, solo: t.solo, kb: t.kb, grid: t.grid, pat: t.pat, colour: t.colour };
  }
  var saveT = 0;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(function () {
      tracks.forEach(collect);
      var out = { v: 2, bpm: bpm, swing: swing, focus: focus, view: view, user: user, cat: libCat, solo: solo, master: saved.master, midi: saved.midi,
        tracks: tracks.map(trackSpec).concat(parked) };
      try { localStorage.setItem(STORE, JSON.stringify(out)); } catch (e) {}
    }, 400);
  }

  /* The page's own level table (levels.js, made by test/levels.cjs), not the app's: the app's trims fit each patch to
     the part it plays there, and on one mix here they left a lead about 7 dB over a pad. A rolled sound has no entry
     and takes the library's typical one; a Mega sound carries its trim in its patch, so a saved copy keeps it. */
  var TYPICAL = (function () {
    var v = Object.keys(WT).filter(function (k) { return k.indexOf('mega:') !== 0; }).map(function (k) { return WT[k]; }).sort(function (a, b) { return a - b; });
    return v.length ? v[v.length >> 1] : 1;
  })();
  function trimOf(tr) {
    if (tr.kind === 'mega') return (tr.eng.patch && tr.eng.patch.trim) || WT['mega:' + tr.name] || 1;
    return (tr.patchName && WT[tr.patchName]) || TYPICAL;
  }
  function anySolo() { return tracks.some(function (t) { return t.solo; }); }
  function audible(tr) { return !tr.mute && (!anySolo() || tr.solo); }
  function levels() {
    if (!ctx) return;
    tracks.forEach(function (tr) {
      if (!tr.gain) return;
      tr.gain.gain.setTargetAtTime(audible(tr) ? tr.vol * trimOf(tr) * OUT[tr.kind] : 0, ctx.currentTime, 0.02);
      tr.panner.pan.setTargetAtTime(tr.pan, ctx.currentTime, 0.02);
    });
  }

  function wire(tr) {
    tr.gain = ctx.createGain(); tr.gain.gain.value = 0;
    tr.panner = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (!tr.panner.pan) tr.panner.pan = { setTargetAtTime: function () {} };
    tr.an = ctx.createAnalyser(); tr.an.fftSize = 2048;
    tr.gain.connect(tr.panner); tr.panner.connect(master); tr.gain.connect(tr.an);
    return tr.eng.init(ctx, tr.gain).then(function () {
      if (tr.kind === 'ms') applyMs(tr);
      tr.eng.setTempo(bpm);
      levels();
    });
  }
  function unwire(tr) {
    try { tr.eng.dispose(); } catch (e) {}
    try { tr.gain.disconnect(); tr.panner.disconnect(); } catch (e) {}
    tr.gain = tr.panner = tr.an = null;
  }

  // Must run inside a user gesture: it makes the AudioContext.
  function start() {
    if (ctx) { if (ctx.state !== 'running') ctx.resume(); return starting; }
    // In a browser: 'playback', which sounds with the silent switch on. In the app that would stop the music another
    // app is playing (WebKit's playback session never mixes), and the app's own engine, which plays every synth,
    // has a session that mixes and ignores the switch. So the page's session is 'ambient' there: it mixes too.
    try { if (navigator.audioSession) navigator.audioSession.type = window.__modApp ? 'ambient' : 'playback'; } catch (e) {}
    status('Waking the synths…');
    var AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' });
    master = ctx.createGain(); master.gain.value = saved.master == null ? 1 : saved.master;
    var lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
    master.connect(lim); lim.connect(ctx.destination);
    starting = tracks.reduce(function (p, tr) { return p.then(function () { return wire(tr); }); }, Promise.resolve())
      .then(function () {
        status('');
        tracks.forEach(function (tr) { (tr.held || []).forEach(function (n) { tr.eng.noteOn(n, 0.8); }); });
        if (!sweepT) sweepT = setInterval(sweep, 2000);
        govHush();
        if (!govT) govT = setInterval(govern, 2000);
      }, function (err) { console.error(err); status('This browser could not start the synth.'); });
    return starting;
  }

  /* The load governor. When the device cannot render the synths in time, the audio clock falls behind the wall
     clock (measured: six wide pads in Chrome ran the clock at 0.73 of real time, and are heard as crackle). Six
     slow seconds running, every mõdSïnth is lightened a step: fewer voices and less unison, the most expensive
     parts of a big pad. Two steps at most; the sounds you saved keep their own settings, only what plays is
     lighter, and a reload starts at full weight again. */
  var LIGHT = 0, LIGHT_CAPS = [{ poly: 8, uni: 4 }, { poly: 6, uni: 2 }, { poly: 4, uni: 1 }];
  var govT = 0, govLog = [];
  // Loading a sound (its reverb above all) stalls the audio for a moment and the clock then catches up: measured
  // as 0.86 for four seconds after one pad started, then 1.6, then a steady 1.00. Not overload, so not counted.
  var govQuiet = 0;
  function govHush() { govQuiet = performance.now() + 6000; }
  function govern() {
    if (!ctx || ctx.state !== 'running' || document.hidden || performance.now() < govQuiet) { govLog = []; return; }
    var now = { c: ctx.currentTime, w: performance.now() }, last = govLog[govLog.length - 1];
    if (last && now.w - last.w > 5000) govLog = [];    // a throttled timer says nothing about the audio
    govLog.push(now);
    if (govLog.length > 4) govLog.shift();
    var g = govLog[0], dw = (now.w - g.w) / 1000;
    if (dw < 5.5) return;
    // Over six seconds, not two: a short window swings 0.8 to 1.4 while a sound settles and the clock catches up.
    var rate = (now.c - g.c) / dw;
    window.__modsinthRate = rate;
    if (rate < 0.95 && LIGHT < LIGHT_CAPS.length - 1) {
      LIGHT++; govLog = [];
      tracks.forEach(function (tr) { if (tr.kind === 'ms' && tr.eng.ready) lighten(tr); });
      status(LIGHT === 1 ? 'This device is struggling: the synths now play with fewer voices.' : 'Still too much for this device: fewer voices again. Muting a synth helps too.');
    }
  }
  function lighten(tr) {
    var cap = LIGHT_CAPS[LIGHT], e = tr.eng;
    if (+e.get('voice.poly') > cap.poly) e.set('voice.poly', cap.poly);
    ['osc1.uni', 'osc2.uni', 'osc3.uni'].forEach(function (k) { if (MS.PARAM[k] && +e.get(k) > cap.uni) e.set(k, cap.uni); });
  }
  var LIGHT_KEYS = { 'voice.poly': 1, 'osc1.uni': 1, 'osc2.uni': 1, 'osc3.uni': 1 };

  // An engine with nothing to play sleeps (mõdRïff measured an idle one at ~5% of the audio
  // thread, nearly all of it the effects rack), and wakes before its next note.
  var sweepT = 0;
  function sweep() {
    if (!ctx) return;
    tracks.forEach(function (tr) {
      var e = tr.eng;
      if (tr.kind !== 'ms' || !e.ready || e.asleep || (tr.held && tr.held.size)) return;
      if (seq.playing && tr.pat.notes.length && audible(tr)) return;
      if (ctx.currentTime > tr.busyTill + 10) e.sleep();
    });
  }
  function awake(tr, until) {
    if (tr.eng.asleep) tr.eng.wake();
    tr.busyTill = Math.max(tr.busyTill, until || (ctx ? ctx.currentTime : 0));
  }

  /* ── Sounds ─────────────────────────────────────────────────────────── */

  // spec: {kind:'ms', name} | {kind:'mega', name} | {kind:'user', i} | {kind:'roll'}
  function setSound(tr, spec) {
    govHush();
    var kind = spec.kind === 'mega' ? 'mega' : (spec.kind === 'user' && user[spec.i] && user[spec.i].kind === 'mega') ? 'mega' : 'ms';
    if (tr.held) Array.from(tr.held).forEach(function (n) { noteOff(tr, n); });
    if (kind !== tr.kind) {
      if (ctx) unwire(tr);
      tr.kind = kind; tr.edits = {}; tr.motion = null; tr.mega = null; tr.macros = null;
      makeEngine(tr);
      if (ctx) wire(tr).then(refreshAll);
    }
    if (spec.kind === 'mega') { tr.name = spec.name; tr.mega = JSON.parse(JSON.stringify(megaBy[spec.name])); tr.mega.trim = WT['mega:' + spec.name] || 1; tr.eng.load(tr.mega); }
    else if (spec.kind === 'user') {
      var u = user[spec.i]; tr.name = u.name;
      if (u.kind === 'mega') { tr.mega = JSON.parse(JSON.stringify(u.mega)); tr.eng.load(tr.mega); (u.macros || []).forEach(function (v, i) { if (i) tr.eng.setMacro(i, v); }); }
      else { tr.patchName = u.patchName || null; tr.edits = Object.assign({}, u.edits); tr.motion = u.motion || null; applyMs(tr); }
    } else if (spec.kind === 'roll') {
      var r = MS.rollPatch({ part: tr.kb < 48 ? 'bass' : 'chord' });
      tr.name = r.label || 'Roll'; tr.patchName = null; tr.motion = r.motion ? [0, 1].map(function (i) { return r.motion[i] ? Array.from(r.motion[i]) : new Array(MS.MOTION_STEPS).fill(0); }) : null;
      tr.edits = {}; var base = baseValues(null);
      Object.keys(r.values).forEach(function (k) { if (MS.PARAM[k] && !same(r.values[k], base[k])) tr.edits[k] = r.values[k]; });
      applyMs(tr);
    } else { tr.name = spec.name; tr.patchName = spec.name; tr.edits = {}; tr.motion = null; applyMs(tr); }
    levels(); save(); refreshAll();
  }

  /* ── Notes ──────────────────────────────────────────────────────────── */

  function noteOn(tr, n, vel) {
    tr.held = tr.held || new Set();
    if (tr.held.has(n)) return;
    tr.held.add(n);
    if (tr === cur()) lightKey(n, true);
    if (tr.eng.ready) { awake(tr); tr.eng.noteOn(n, vel); } else start();
    recordOn(tr, n, vel);
  }
  function noteOff(tr, n) {
    if (!tr.held || !tr.held.delete(n)) return;
    if (tr === cur()) lightKey(n, false);
    if (tr.eng.ready) { tr.eng.noteOff(n); tr.busyTill = ctx.currentTime; }
    recordOff(tr, n);
  }
  function cur() { return tracks[focus]; }

  /* ── Sequencer ──────────────────────────────────────────────────────── */

  var seq = { playing: false, step: 0, nextT: 0, queue: [], timer: 0, rec: false, nid: 1e7, recHeld: {}, timers: new Set(), movesDirty: false };
  var touching = {};   // macro number -> true while a finger holds the pad or that slider (the focused synth)
  function stepDur() { return 60 / bpm / 4; }

  function play() {
    govHush();
    start().then(function () {
      if (seq.playing) return;
      seq.playing = true; seq.step = 0; seq.nextT = ctx.currentTime + 0.08; seq.queue = [];
      seq.timer = setInterval(pump, 25); pump();
      paintTransport();
    });
  }
  function stop() {
    if (!seq.playing) return;
    seq.playing = false; seq.away = false; clearInterval(seq.timer); seq.queue = [];
    if (window.modSinthMark) window.modSinthMark(-1);
    seq.timers.forEach(clearTimeout); seq.timers.clear();
    // Notes already handed to the engines (up to the lookahead) still play and end on their own;
    // this catches anything left held.
    setTimeout(function () { tracks.forEach(function (tr) { if (tr.eng.ready && !(tr.held && tr.held.size)) tr.eng.allNotesOff(); }); }, 200);
    paintTransport(); drawGrid();
  }
  function pump() {
    if (seq.away) return;   // the app plays it while the page is off the screen (app.js), and says where it got to
    var ahead = ctx.currentTime + 0.12, from = seq.step;
    while (seq.nextT < ahead) {
      var gs = seq.step, t = seq.nextT + (gs % 2 ? swing * stepDur() * 0.5 : 0), sd = stepDur();
      tracks.forEach(function (tr) {
        var s = gs % tr.pat.len;
        if (!audible(tr) || !tr.eng.ready) return;
        tr.pat.notes.forEach(function (nt) {
          if (nt[0] !== s) return;
          var id = ++seq.nid, end = t + Math.max(0.03, nt[2] * sd - 0.004);
          awake(tr, end + 2);
          tr.eng.noteOnAt(nt[1], nt[3] || 0.85, t, id);
          tr.eng.noteOffAt(nt[1], end, id);
        });
      });
      scheduleMoves(gs, t);
      seq.queue.push({ step: gs, t: t });
      if (seq.queue.length > 64) seq.queue.shift();
      seq.step++; seq.nextT += sd;
    }
    if (seq.step !== from && window.modSinthMark) window.modSinthMark(seq.step, seq.nextT);
    if (seq.movesDirty) { seq.movesDirty = false; save(); if (view === 'seq') drawGrid(); }
  }
  // Back on the screen: go on from `step`, sounding at `t`. The step before it is put on the playhead's list, which
  // the grid and recording read before the next one is scheduled.
  function resync(step, t) {
    seq.step = step; seq.nextT = t; seq.away = false;
    seq.queue = [{ step: Math.max(0, step - 1), t: t - stepDur() }];
    pump();
  }
  // Notes need lookahead, but a touch, an edit or Clear can arrive before the beat.
  // Sample the controls and read the lanes together, once per sounding step.
  function scheduleMoves(step, t) {
    later(t, function () {
      var focus = cur(), repaint = false;
      tracks.forEach(function (tr) {
        var s = step % tr.pat.len;
        if (seq.rec && tr === focus) Object.keys(touching).forEach(function (i) {
          lane(tr, i)[s] = mac(tr, +i);
          seq.movesDirty = true;
        });
        if (!audible(tr) || !tr.eng.ready) return;
        Object.keys(tr.pat.moves || {}).forEach(function (i) {
          var v = tr.pat.moves[i][s];
          if (v == null || (tr === focus && touching[i])) return;
          setMac(tr, +i, v);
          if (tr === focus) repaint = true;
        });
      });
      if (repaint) paintPad();
    });
  }
  // Macro changes can't be timed in the engines as notes are, so each is set by a timer at its step's time
  // (the lookahead is 120 ms; the engines smooth a macro step, so a few ms of timer slop is not heard).
  function later(t, fn) {
    var h = setTimeout(function () { seq.timers.delete(h); fn(); }, Math.max(0, (t - ctx.currentTime) * 1000));
    seq.timers.add(h);
  }
  function playingStep() {
    if (!seq.playing) return -1;
    var now = ctx.currentTime, s = -1;
    for (var i = 0; i < seq.queue.length; i++) if (seq.queue[i].t <= now) s = seq.queue[i].step;
    return s;
  }
  // Recording: a key played while the sequencer runs lands on the nearest step of the focused
  // synth's pattern, as long as you held it (at least a step).
  function recordOn(tr, n, vel) {
    if (!seq.rec || !seq.playing || tr !== cur()) return;
    var sd = stepDur(), q = Math.round((ctx.currentTime - seq.queue[0].t) / sd) + seq.queue[0].step;
    seq.recHeld[n] = { step: q, t: ctx.currentTime, vel: vel || 0.85 };
  }
  function recordOff(tr, n) {
    var h = seq.recHeld[n]; if (!h) return;
    delete seq.recHeld[n];
    var len = Math.max(1, Math.min(16, Math.round((ctx.currentTime - h.t) / stepDur()))), s = ((h.step % tr.pat.len) + tr.pat.len) % tr.pat.len;
    tr.pat.notes = tr.pat.notes.filter(function (x) { return !(x[0] === s && x[1] === n); });
    tr.pat.notes.push([s, n, len, Math.round(h.vel * 100) / 100]);
    save(); drawGrid();
  }

  /* ── Views ──────────────────────────────────────────────────────────── */

  var view = proj && proj.view || 'play';
  var VIEWS = ['play', 'edit', 'seq', 'mix'];
  function setView(v, quiet) {
    v = VIEWS.indexOf(v) >= 0 ? v : 'play';
    view = v;
    document.body.dataset.view = view;
    setTimeout(buildKeys, 0);   // the keyboard is shorter outside Play
    // .tab: <body> carries data-view too, and would match first.
    VIEWS.forEach(function (k) {
      $('v-' + k).hidden = k !== view;
      var t = document.querySelector('.tab[data-view="' + k + '"]');
      t.setAttribute('aria-selected', k === view ? 'true' : 'false');
    });
    if (view === 'edit') buildEditor();
    if (view === 'seq') drawGrid();
    if (view === 'mix') paintMix();
    save();
  }
  [].forEach.call(document.querySelectorAll('.tab[data-view]'), function (b) {
    b.addEventListener('click', function () { setView(b.dataset.view); });
  });

  function status(t) { $('status').textContent = t; }

  function refreshAll() {
    paintTracks(); paintSounds(); paintPad();
    if (view === 'edit') buildEditor();
    if (view === 'seq') drawGrid();
    if (view === 'mix') paintMix();
    paintOct();
  }

  /* ── Track bar ──────────────────────────────────────────────────────── */

  var trackBar = $('tracks');
  function paintTracks() {
    trackBar.innerHTML = '';
    tracks.forEach(function (tr, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'trk'; b.style.setProperty('--c', tr.colour);
      b.setAttribute('aria-pressed', i === focus ? 'true' : 'false');
      b.innerHTML = '<b></b><span></span>';
      b.firstChild.textContent = String(i + 1);
      b.lastChild.textContent = (tr.kind === 'mega' ? 'Mega · ' : '') + shown(tr.name);
      if (!audible(tr)) b.classList.add('muted');
      b.addEventListener('click', function () { setFocus(i); });
      trackBar.appendChild(b);
    });
    if (tracks.length < MAX_TRACKS) {
      var add = document.createElement('button');
      add.type = 'button'; add.className = 'trk add'; add.textContent = '+ Synth';
      add.title = 'Add another synth (up to ' + MAX_TRACKS + ')';
      add.addEventListener('click', addTrack);
      trackBar.appendChild(add);
    }
  }
  var NEXT_SOUNDS = [['ms', 'Saw Bass', 36], ['ms', 'Glacier', 48], ['ms', 'Soft Lead', 60], ['mega', 'Mega', 48], ['ms', 'Bell Pluck', 60], ['ms', 'Warm Keys', 48]];
  function addTrack() {
    if (tracks.length >= MAX_TRACKS || !may('slot', tracks.length + 1)) return;
    var d = NEXT_SOUNDS[tracks.length % NEXT_SOUNDS.length];
    var tr = newTrack({ kind: d[0], name: d[1], patchName: d[0] === 'ms' ? d[1] : null, kb: d[2], mega: d[0] === 'mega' ? megaBy[d[1]] : null });
    tracks.push(tr);
    if (ctx) wire(tr).then(refreshAll);
    setFocus(tracks.length - 1);
  }
  function removeTrack(i) {
    if (tracks.length < 2) return;
    var tr = tracks[i];
    if (tr.held) Array.from(tr.held).forEach(function (n) { noteOff(tr, n); });
    if (ctx) unwire(tr);
    tracks.splice(i, 1);
    focus = Math.min(focus, tracks.length - 1);
    levels(); save(); refreshAll();
  }
  function setFocus(i) {
    releaseAll();
    focus = Math.max(0, Math.min(tracks.length - 1, i));
    buildKeys(); save(); refreshAll();
  }

  /* ── Sounds row and library ─────────────────────────────────────────── */

  var soundsEl = $('sounds');
  function chip(label, cat, active, onPick, sub) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'snd'; b.style.setProperty('--c', CAT_COLOUR[cat] || '#9aa0bd');
    b.innerHTML = '<span></span><small></small>';
    b.firstChild.textContent = label; b.lastChild.textContent = sub == null ? cat : sub;
    b.setAttribute('aria-pressed', active ? 'true' : 'false');
    b.addEventListener('click', function () { start(); onPick(); });
    return b;
  }
  function paintSounds() {
    var tr = cur();
    soundsEl.innerHTML = '';
    var lib = document.createElement('button');
    lib.type = 'button'; lib.className = 'snd lib'; lib.textContent = 'All sounds';
    lib.addEventListener('click', openLibrary);
    soundsEl.appendChild(lib);
    var roll = document.createElement('button');
    roll.type = 'button'; roll.className = 'snd lib'; roll.textContent = 'Roll';
    roll.title = 'A new sound, rolled from scratch';
    roll.addEventListener('click', function () { start(); setSound(cur(), { kind: 'roll' }); });
    soundsEl.appendChild(roll);
    var list = FEATURED.map(function (n) { return { kind: 'ms', name: n }; });
    list.push({ kind: 'mega', name: 'Mega' });
    var isCur = function (s) { return s.kind === tr.kind && (tr.kind === 'mega' ? tr.name === s.name : tr.patchName === s.name && !Object.keys(tr.edits).some(notMacro)); };
    if (!list.some(isCur)) list.unshift({ kind: tr.kind, name: tr.name, here: true });
    list.forEach(function (s) {
      var cat = s.kind === 'mega' ? 'Mega' : (byName[s.name] ? byName[s.name].category : 'Yours');
      var b = chip(shown(s.name), cat, s.here || isCur(s), function () { if (!s.here) setSound(cur(), s); });
      soundsEl.appendChild(b);
      if (s.here || isCur(s)) setTimeout(function () { b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, 0);
    });
  }
  function notMacro(k) { return !/^macro\./.test(k); }

  var libCat = proj && proj.cat || 'Featured';
  function openLibrary() {
    $('lib').hidden = false;
    $('lib-q').value = '';
    paintLibrary();
  }
  function closeLibrary() { $('lib').hidden = true; }
  $('lib-close').addEventListener('click', closeLibrary);
  $('lib').addEventListener('click', function (e) { if (e.target.id === 'lib') closeLibrary(); });
  $('lib-q').addEventListener('input', paintLibrary);
  function paintLibrary() {
    var cats = ['Featured'].concat(user.length ? ['Yours'] : [], CATS, ['Mega']);
    var cb = $('lib-cats'); cb.innerHTML = '';
    cats.forEach(function (c) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'cat'; b.textContent = c;
      b.style.setProperty('--c', CAT_COLOUR[c] || '#9aa0bd');
      b.setAttribute('aria-pressed', c === libCat ? 'true' : 'false');
      b.addEventListener('click', function () { libCat = c; $('lib-q').value = ''; paintLibrary(); save(); });
      cb.appendChild(b);
    });
    var q = $('lib-q').value.trim().toLowerCase(), items = [];
    var match = function (n, tags) { return !q || n.toLowerCase().indexOf(q) >= 0 || (tags || []).join(' ').indexOf(q) >= 0; };
    if (q) {
      BANK.forEach(function (p) { if (match(shown(p.name), p.tags)) items.push({ kind: 'ms', name: p.name, cat: p.category }); });
      MS.MEGA_PRESETS.forEach(function (p) { if (match(p.label)) items.push({ kind: 'mega', name: p.label, cat: 'Mega' }); });
      user.forEach(function (u, i) { if (match(u.name)) items.push({ kind: 'user', i: i, name: u.name, cat: 'Yours' }); });
    } else if (libCat === 'Featured') FEATURED.forEach(function (n) { items.push({ kind: 'ms', name: n, cat: byName[n].category }); });
    else if (libCat === 'Mega') MS.MEGA_PRESETS.forEach(function (p) { items.push({ kind: 'mega', name: p.label, cat: 'Mega', sub: p.group }); });
    else if (libCat === 'Yours') user.forEach(function (u, i) { items.push({ kind: 'user', i: i, name: u.name, cat: 'Yours', sub: u.kind === 'mega' ? 'Mega' : 'Yours' }); });
    else BANK.forEach(function (p) { if (p.category === libCat) items.push({ kind: 'ms', name: p.name, cat: p.category, sub: (p.tags || []).slice(0, 2).join(' · ') }); });
    var grid = $('lib-list'); grid.innerHTML = '';
    items.forEach(function (s) {
      var row = document.createElement('div'); row.className = 'lib-item';
      var b = chip(s.kind === 'user' ? s.name : shown(s.name), s.cat, false, function () { setSound(cur(), s); closeLibrary(); }, s.sub);
      row.appendChild(b);
      if (s.kind === 'user') {
        var del = document.createElement('button'); del.type = 'button'; del.className = 'del'; del.textContent = '✕';
        del.title = 'Delete this sound'; del.setAttribute('aria-label', 'Delete ' + s.name);
        del.addEventListener('click', function () {
          if (!del.classList.contains('arm')) { del.classList.add('arm'); del.textContent = 'Delete?'; return; }
          user.splice(s.i, 1); save(); paintLibrary();
        });
        row.appendChild(del);
      }
      grid.appendChild(row);
    });
    $('lib-count').textContent = items.length + (items.length === 1 ? ' sound' : ' sounds');
  }

  function saveSound() {
    var tr = cur(); collect(tr);
    var name = prompt('Name this sound', shown(tr.name) + (tr.name === 'Mine' ? '' : ' (mine)'));
    if (!name) return;
    name = name.trim().slice(0, 40); if (!name) return;
    var u = tr.kind === 'mega' ? { name: name, kind: 'mega', mega: tr.mega, macros: tr.macros }
      : { name: name, kind: 'ms', patchName: tr.patchName, edits: tr.edits, motion: tr.motion };
    var at = user.findIndex(function (x) { return x.name === name; });
    if (at >= 0) user[at] = u; else user.push(u);
    tr.name = name; libCat = 'Yours';
    save(); refreshAll(); status('Saved as ' + name); setTimeout(function () { status(''); }, 2000);
  }

  /* ── Morph pad and sliders ──────────────────────────────────────────── */

  var pad = $('pad'), dot = $('dot'), hint = $('hint');
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  // Right is always brighter. The library opens the filter with Macro 1 unless the patch's
  // filter is already wide open, when it closes it (a negative amount); for those the pad's
  // axis runs the other way, and the sound as made sits at the right-hand edge.
  function flips(tr) {
    if (tr.kind === 'mega') return tr.eng.toneCloses();
    var rows = tr.eng.matrix || [];
    for (var i = 0; i < rows.length; i++) if (rows[i] && rows[i].src === 'm1' && rows[i].amt) return rows[i].amt < 0;
    return false;
  }
  function mac(tr, i) { return +tr.eng.get('macro.' + i) || 0; }
  function setMac(tr, i, v) {
    tr.eng.setMacro(i, clamp01(v));
    if (ui && tr === cur()) ui.refresh('macro.' + i);
  }
  function paintPad() {
    var tr = cur(), f = flips(tr), x = f ? 1 - mac(tr, 1) : mac(tr, 1), y = mac(tr, 3);
    dot.style.left = 'calc(15px + ' + x + ' * (100% - 30px))';
    dot.style.top = 'calc(15px + ' + (1 - y) + ' * (100% - 30px))';
    pad.setAttribute('aria-valuetext', 'tone ' + Math.round(x * 100) + ', texture ' + Math.round(y * 100));
    pad.style.setProperty('--lit', tr.colour);
    [['s-motion', 2], ['s-space', 4]].forEach(function (p) {
      var t = $(p[0]), v = mac(tr, p[1]);
      t.firstChild.style.height = (v * 100) + '%';
      t.setAttribute('aria-valuenow', Math.round(v * 100));
    });
  }
  // lanes: the macros this control moves; while it is held, the sequence does not move them, and Rec records them.
  function drag(el, lanes, onMove) {
    var id = null;
    function at(e) { var r = el.getBoundingClientRect(); onMove(clamp01((e.clientX - r.left) / r.width), clamp01(1 - (e.clientY - r.top) / r.height)); }
    el.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('button')) return;
      start(); id = e.pointerId; el.setPointerCapture(id); at(e); e.preventDefault();
      lanes.forEach(function (i) { touching[i] = true; });
      recordMove(lanes);
    });
    el.addEventListener('pointermove', function (e) { if (e.pointerId === id) at(e); });
    ['pointerup', 'pointercancel'].forEach(function (t) { el.addEventListener(t, function (e) {
      if (e.pointerId !== id) return;
      recordMove(lanes);   // the value it was let go at lands on the step it was let go on
      id = null; lanes.forEach(function (i) { delete touching[i]; }); save();
    }); });
  }
  // The step sounding now (not the one being scheduled 120 ms ahead) takes the pad's value: for a tap, and for the
  // moment a drag starts and ends; between those, each sounding step samples the held control.
  function recordMove(lanes) {
    if (!seq.rec || !seq.playing) return;
    var ps = playingStep(), tr = cur(); if (ps < 0) return;
    lanes.forEach(function (i) { lane(tr, i)[ps % tr.pat.len] = mac(tr, i); });
    seq.movesDirty = true;
  }
  drag(pad, [1, 3], function (x, y) { var tr = cur(); setMac(tr, 1, flips(tr) ? 1 - x : x); setMac(tr, 3, y); hint.style.opacity = 0; paintPad(); });
  drag($('s-motion'), [2], function (x, y) { setMac(cur(), 2, y); paintPad(); });
  drag($('s-space'), [4], function (x, y) { setMac(cur(), 4, y); paintPad(); });
  function arrows(el, fn) {
    el.addEventListener('keydown', function (e) {
      var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!d) return;
      e.preventDefault(); e.stopPropagation(); fn(d[0] * 0.05, d[1] * 0.05); paintPad(); save();
    });
  }
  arrows(pad, function (dx, dy) {
    var tr = cur(), f = flips(tr), x = (f ? 1 - mac(tr, 1) : mac(tr, 1)) + dx;
    setMac(tr, 1, f ? 1 - clamp01(x) : clamp01(x)); setMac(tr, 3, mac(tr, 3) + dy);
  });
  arrows($('s-motion'), function (dx, dy) { setMac(cur(), 2, mac(cur(), 2) + dx + dy); });
  arrows($('s-space'), function (dx, dy) { setMac(cur(), 4, mac(cur(), 4) + dx + dy); });
  $('home').addEventListener('click', function () {
    var tr = cur();
    if (tr.kind === 'mega') [1, 2, 3, 4].forEach(function (i) { setMac(tr, i, 0); });
    else { var b = baseValues(tr.patchName ? byName[tr.patchName] : null); [1, 2, 3, 4].forEach(function (i) { delete tr.edits['macro.' + i]; setMac(tr, i, +b['macro.' + i] || 0); }); }
    paintPad(); save();
  });

  // The pad's background: what the focused synth is putting out, drawn as a trace.
  var scope = $('scope'), sc = scope.getContext('2d'), wave = new Float32Array(2048);
  // Every frame while there is a trace to draw. In silence the picture does not change, so the sound is only
  // looked at ten times a second: redrawing an empty pad on every frame drained the battery with the app untouched.
  // "Silent" is read from the sound itself, which is true for every kind of synth and for a sequence or MIDI too.
  var scopeRest = null;                      // the size at which the empty grid was last drawn, or null
  function drawScope() {
    var sounding = view === 'play' && traceScope();
    if (sounding) requestAnimationFrame(drawScope); else setTimeout(drawScope, 100);
  }
  function traceScope() {
    var dpr = window.devicePixelRatio || 1, w = pad.clientWidth, h = pad.clientHeight;
    var tr = cur(), peak = 0, s0 = 0, i;
    if (tr.an) { tr.an.getFloatTimeDomainData(wave); for (i = 0; i < 1024; i++) peak = Math.max(peak, Math.abs(wave[i])); }
    var silent = peak < 1e-4, size = w + 'x' + h + '@' + dpr;
    if (silent && scopeRest === size) return false;
    scopeRest = silent ? size : null;
    if (scope.width !== Math.round(w * dpr) || scope.height !== Math.round(h * dpr)) { scope.width = Math.round(w * dpr); scope.height = Math.round(h * dpr); }
    sc.setTransform(dpr, 0, 0, dpr, 0, 0);
    sc.clearRect(0, 0, w, h);
    sc.strokeStyle = 'rgba(70,80,136,.45)'; sc.lineWidth = 1; sc.beginPath();
    for (var g = 1; g < 4; g++) { sc.moveTo(w * g / 4, 0); sc.lineTo(w * g / 4, h); sc.moveTo(0, h * g / 4); sc.lineTo(w, h * g / 4); }
    sc.stroke();
    if (silent) return false;
    for (i = 1; i < 1024; i++) if (wave[i - 1] < 0 && wave[i] >= 0) { s0 = i; break; }
    var k = 0.42 / Math.max(0.15, peak);   // scaled to the pad, so a quiet pad and a loud bass both fill it
    sc.strokeStyle = tr.colour; sc.globalAlpha = 0.8; sc.lineWidth = 2; sc.beginPath();
    for (var j = 0; j < 768; j++) { var x = j / 767 * w, y = h / 2 - wave[s0 + j] * h * k; if (j) sc.lineTo(x, y); else sc.moveTo(x, y); }
    sc.stroke(); sc.globalAlpha = 1;
    return true;
  }

  /* ── Editor: the app's knob panel (engine/ui.js), or Mega's own sliders ─ */

  var ui = null, rack = null, edBuiltFor = null;
  // The amp envelope has a page of its own beside Osc: under Env, fourth along, it was hard to find on a phone.
  var PAGES = [['osc', 'Osc'], ['amp', 'Amp Env'], ['fm', 'FM'], ['filter', 'Filter'], ['env', 'Env 2–3'], ['lfo', 'LFO'], ['matrix', 'Matrix'], ['fx', 'FX']];
  var GROUP = { osc: 'synth', amp: 'synth', fm: 'synth', filter: 'synth', env: 'synth', lfo: 'mod', matrix: 'mod', fx: 'fx' };
  var OSC_CHIPS = [['Oscillator 1', 'Osc 1'], ['Oscillator 2', 'Osc 2'], ['Oscillator 3', 'Osc 3'], ['Mix & Sources', 'Sources'], ['Voice', 'Voice']];
  var MACRO_DEFS = ['Tone', 'Motion', 'Texture', 'Space', 'Drive', 'Width', 'Color', 'Chaos'];
  var edPage = 'osc', edOsc = 'Oscillator 1';

  function buildEditor() {
    var tr = cur();
    $('ed-name').textContent = (tr.kind === 'mega' ? 'Mega · ' : '') + shown(tr.name);
    $('ed-ms').hidden = tr.kind !== 'ms';
    $('ed-mega').hidden = tr.kind !== 'mega';
    if (tr.kind === 'mega') { buildMegaEditor(tr); return; }
    if (!rack) buildRack();
    if (ui.engine !== tr.eng) ui.setEngine(tr.eng);
    var patch = tr.patchName ? byName[tr.patchName] : null, names = (patch && patch.macros) || [];
    ui.setMacroNames(MACRO_DEFS.map(function (d, i) { return names[i] || d; }));
    edBuiltFor = tr;
  }
  function buildRack() {
    ui = new MS.UI({ engine: cur().eng, markDirty: function () { save(); paintPad(); paintTracks(); } });
    var mu = $('ed-ms');
    rack = { pages: {}, built: {} };
    mu.appendChild(ui.macroBar());   // one row of eight, each linkable to any knob below
    var tabs = document.createElement('div'); tabs.className = 'mu-tabs'; mu.appendChild(tabs);
    PAGES.forEach(function (pg) {
      var t = document.createElement('button'); t.type = 'button'; t.className = 'mu-tab'; t.textContent = pg[1];
      t.addEventListener('click', function () { edPage = pg[0]; showPage(); });
      tabs.appendChild(t);
      var page = document.createElement('div'); page.className = 'mu-page'; mu.appendChild(page);
      rack.pages[pg[0]] = { tab: t, page: page };
    });
    showPage();
  }
  // Pages are built when first shown, as in the app: the Mod page alone is three LFOs, two
  // motion lanes and a sixteen-row matrix.
  function showPage() {
    Object.keys(rack.pages).forEach(function (k) {
      rack.pages[k].tab.classList.toggle('on', k === edPage); rack.pages[k].page.classList.toggle('on', k === edPage);
    });
    var grp = GROUP[edPage];
    if (rack.built[grp]) return;
    rack.built[grp] = true;
    if (grp === 'fx') ui.buildFxPage(rack.pages.fx.page);
    else {
      var groups = {};
      PAGES.forEach(function (pg) {
        if (GROUP[pg[0]] !== grp) return;
        var rk = document.createElement('div'); rk.className = 'mu-rack'; rack.pages[pg[0]].page.appendChild(rk); groups[pg[0]] = rk;
      });
      if (grp === 'synth') { ui.buildSynthPage(null, groups); groups.amp.appendChild(groups.env.querySelector('[data-title^="Env 1"]')); } else ui.buildModPage(null, groups);
      Object.keys(groups).forEach(function (k) { groups[k].querySelectorAll('.mu-panel').forEach(function (p) { p.classList.remove('fold'); }); });
      if (groups.osc) oscChips(groups.osc);
    }
    ui.refreshAll();
  }
  // Each oscillator, the other sources and the voice settings are a screen each, chosen by a chip.
  function oscChips(rk) {
    var bar = document.createElement('div'); bar.className = 'mu-subtabs';
    function show(title) {
      edOsc = title;
      [].forEach.call(bar.children, function (b) { b.classList.toggle('on', b.dataset.title === title); });
      [].forEach.call(rk.children, function (p) { p.style.display = p.dataset.title === title ? '' : 'none'; });
    }
    OSC_CHIPS.forEach(function (c) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'mu-subtab'; b.dataset.title = c[0]; b.textContent = c[1];
      b.addEventListener('click', function () { show(c[0]); });
      bar.appendChild(b);
    });
    rk.parentNode.insertBefore(bar, rk);
    show(edOsc);
  }
  function buildMegaEditor(tr) {
    var host = $('ed-mega-rack'); host.innerHTML = '';
    var e = tr.eng;
    MS.MEGA_SCHEMA.forEach(function (sec) {
      var box = document.createElement('section'); box.className = 'mg-panel';
      var h = document.createElement('h3'); h.textContent = sec[0]; box.appendChild(h);
      sec[1].forEach(function (c) {
        var row = document.createElement('label'); row.className = 'mg-row';
        var lab = document.createElement('span'); lab.textContent = c[1]; row.appendChild(lab);
        if (Array.isArray(c[2])) {
          var sel = document.createElement('select');
          c[2].forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; sel.appendChild(op); });
          sel.value = e.getP(c[0]);
          sel.addEventListener('change', function () { e.setP(c[0], sel.value); save(); });
          row.appendChild(sel);
        } else {
          var r = document.createElement('input'); r.type = 'range'; r.min = c[2]; r.max = c[3]; r.step = c[4]; r.value = e.getP(c[0]);
          var out = document.createElement('output');
          var fmt = function () { var v = +r.value; out.textContent = (c[4] >= 1 ? v.toFixed(0) : v < 10 ? v.toFixed(2) : v.toFixed(1)) + (c[5] || ''); };
          fmt();
          r.addEventListener('input', function () { e.setP(c[0], +r.value); fmt(); save(); if (c[0] === 'cut') paintPad(); });
          row.appendChild(r); row.appendChild(out);
        }
        box.appendChild(row);
      });
      host.appendChild(box);
    });
  }

  $('ed-save').addEventListener('click', saveSound);
  $('ed-revert').addEventListener('click', function () {
    var tr = cur();
    if (tr.kind === 'mega') { var p = megaBy[tr.name]; if (p) { tr.eng.load(p); buildMegaEditor(tr); } }
    else if (tr.patchName) { tr.edits = {}; tr.motion = null; applyMs(tr); if (ui) ui.refreshAll(); }
    save(); refreshAll();
  });

  /* ── Sequencer view ─────────────────────────────────────────────────── */

  var grid = $('grid'), gx = grid.getContext('2d');
  var ROWS = 25, GUT = 34;
  var NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  var BLACK = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
  function gridGeom() {
    var r = grid.getBoundingClientRect(), tr = cur();
    return { w: r.width, h: r.height, cw: (r.width - GUT) / tr.pat.len, rh: r.height / ROWS, left: r.left, top: r.top, tr: tr };
  }
  function drawGrid() {
    if (view !== 'seq') return;
    var g = gridGeom(), dpr = window.devicePixelRatio || 1, tr = g.tr;
    if (grid.width !== Math.round(g.w * dpr) || grid.height !== Math.round(g.h * dpr)) { grid.width = Math.round(g.w * dpr); grid.height = Math.round(g.h * dpr); }
    gx.setTransform(dpr, 0, 0, dpr, 0, 0);
    gx.clearRect(0, 0, g.w, g.h);
    for (var r = 0; r < ROWS; r++) {
      var n = tr.grid + ROWS - 1 - r, y = r * g.rh;
      gx.fillStyle = BLACK[n % 12] ? '#11152b' : '#181d38';
      gx.fillRect(GUT, y, g.w - GUT, g.rh);
      gx.fillStyle = BLACK[n % 12] ? '#2c345c' : '#dfe2f0';
      gx.fillRect(0, y + 0.5, GUT - 4, g.rh - 1);
      if (n % 12 === 0 || g.rh > 15) {
        gx.fillStyle = BLACK[n % 12] ? '#aab3d8' : '#596080'; gx.font = Math.min(11, g.rh - 3) + 'px Outfit, system-ui, sans-serif';
        gx.textBaseline = 'middle'; gx.fillText(n % 12 === 0 ? 'C' + (Math.floor(n / 12) - 1) : NAMES[n % 12], 3, y + g.rh / 2);
      }
    }
    for (var s = 0; s <= tr.pat.len; s++) {
      gx.fillStyle = s % 4 === 0 ? 'rgba(170,179,216,.35)' : 'rgba(70,80,136,.35)';
      gx.fillRect(GUT + s * g.cw - 0.5, 0, 1, g.h);
    }
    var ps = playingStep();
    if (ps >= 0) { gx.fillStyle = 'rgba(255,255,255,.07)'; gx.fillRect(GUT + (ps % tr.pat.len) * g.cw, 0, g.cw, g.h); }
    tr.pat.notes.forEach(function (nt) {
      var row = tr.grid + ROWS - 1 - nt[1];
      if (row < 0 || row >= ROWS) return;
      var x = GUT + nt[0] * g.cw + 1, w = Math.min(nt[2], tr.pat.len - nt[0]) * g.cw - 2, y = row * g.rh + 1;
      gx.globalAlpha = 0.45 + 0.55 * (nt[3] || 0.85);
      gx.fillStyle = tr.colour; gx.fillRect(x, y, Math.max(3, w), g.rh - 2);
      gx.globalAlpha = 1;
      if (ps >= 0 && (ps % tr.pat.len) >= nt[0] && (ps % tr.pat.len) < nt[0] + nt[2]) { gx.strokeStyle = '#fff'; gx.lineWidth = 1.5; gx.strokeRect(x, y, Math.max(3, w), g.rh - 2); }
    });
    // Notes above or below the rows on show: a mark at that edge, so a pattern is never hidden.
    var above = tr.pat.notes.some(function (nt) { return nt[1] > tr.grid + ROWS - 1; }), below = tr.pat.notes.some(function (nt) { return nt[1] < tr.grid; });
    gx.fillStyle = tr.colour;
    if (above) gx.fillRect(GUT, 0, g.w - GUT, 3);
    if (below) gx.fillRect(GUT, g.h - 3, g.w - GUT, 3);
    drawMoves(ps);
    $('seq-info').textContent = tr.pat.notes.length ? tr.pat.notes.length + (tr.pat.notes.length === 1 ? ' note' : ' notes') : 'Tap the grid to add notes, drag right to make one longer';
  }
  (function () {
    var act = null;
    function cell(e) {
      var g = gridGeom(), x = e.clientX - g.left - GUT, y = e.clientY - g.top;
      if (x < 0) return null;
      return { s: Math.max(0, Math.min(g.tr.pat.len - 1, Math.floor(x / g.cw))), n: g.tr.grid + ROWS - 1 - Math.max(0, Math.min(ROWS - 1, Math.floor(y / g.rh))) };
    }
    grid.addEventListener('pointerdown', function (e) {
      var c = cell(e), tr = cur(); if (!c) return;
      e.preventDefault(); start(); grid.setPointerCapture(e.pointerId);
      var hit = tr.pat.notes.find(function (nt) { return nt[1] === c.n && c.s >= nt[0] && c.s < nt[0] + nt[2]; });
      if (hit) act = { nt: hit, s0: c.s, moved: false, created: false };
      else {
        var nt = [c.s, c.n, 1, 0.85]; tr.pat.notes.push(nt);
        act = { nt: nt, s0: c.s, moved: false, created: true };
        if (tr.eng.ready) { var id = ++seq.nid; awake(tr, ctx.currentTime + 2); tr.eng.noteOnAt(c.n, 0.8, ctx.currentTime, id); tr.eng.noteOffAt(c.n, ctx.currentTime + 0.18, id); }
      }
      drawGrid();
    });
    grid.addEventListener('pointermove', function (e) {
      if (!act) return;
      var c = cell(e); if (!c) return;
      if (c.s !== act.s0) act.moved = true;
      if (act.moved) { act.nt[2] = Math.max(1, c.s - act.nt[0] + 1); drawGrid(); }
    });
    function up() {
      if (!act) return;
      var tr = cur();
      if (!act.created && !act.moved) tr.pat.notes = tr.pat.notes.filter(function (x) { return x !== act.nt; });
      act = null; save(); drawGrid();
    }
    grid.addEventListener('pointerup', up);
    grid.addEventListener('pointercancel', up);
  })();
  // The moves strip: one row per macro, a bar per step at the value it is set to there.
  var mv = $('moves'), mx = mv.getContext('2d');
  function movesGeom() { var r = mv.getBoundingClientRect(), tr = cur(); return { w: r.width, h: r.height, cw: (r.width - GUT) / tr.pat.len, rh: r.height / 4, left: r.left, top: r.top, tr: tr }; }
  function drawMoves(ps) {
    var g = movesGeom(), dpr = window.devicePixelRatio || 1, tr = g.tr;
    if (!g.w) return;
    if (mv.width !== Math.round(g.w * dpr) || mv.height !== Math.round(g.h * dpr)) { mv.width = Math.round(g.w * dpr); mv.height = Math.round(g.h * dpr); }
    mx.setTransform(dpr, 0, 0, dpr, 0, 0); mx.clearRect(0, 0, g.w, g.h);
    mx.font = '9px Outfit, system-ui, sans-serif'; mx.textBaseline = 'middle';
    LANES.forEach(function (l, r) {
      var y = r * g.rh, a = tr.pat.moves && tr.pat.moves[l[0]];
      mx.fillStyle = r % 2 ? '#141933' : '#181d38'; mx.fillRect(GUT, y, g.w - GUT, g.rh);
      mx.fillStyle = a ? '#dfe2f0' : '#596080'; mx.fillText(l[1], 2, y + g.rh / 2);
      if (!a) return;
      mx.fillStyle = tr.colour;
      for (var i = 0; i < tr.pat.len; i++) {
        if (a[i] == null) continue;
        var hh = Math.max(2, a[i] * (g.rh - 3));
        mx.fillRect(GUT + i * g.cw + 1, y + g.rh - 1 - hh, Math.max(2, g.cw - 2), hh);
      }
    });
    for (var st = 0; st <= tr.pat.len; st += 4) { mx.fillStyle = 'rgba(170,179,216,.3)'; mx.fillRect(GUT + st * g.cw - 0.5, 0, 1, g.h); }
    if (ps >= 0) { mx.fillStyle = 'rgba(255,255,255,.08)'; mx.fillRect(GUT + (ps % tr.pat.len) * g.cw, 0, g.cw, g.h); }
    $('moves-clear').hidden = !hasMoves(tr);
  }
  // Drawn by hand: press in a row and drag across; the height in the row is the value. Dragged to the very bottom,
  // a step is cleared (the sound keeps what it had there).
  (function () {
    var row = null;
    function put(e) {
      var g = movesGeom(), x = e.clientX - g.left - GUT, s = Math.floor(x / g.cw); if (x < 0 || s < 0 || s >= g.tr.pat.len) return;
      var y = (e.clientY - g.top - row * g.rh) / g.rh, v = clamp01(1 - y);
      var a = lane(g.tr, LANES[row][0]);
      a[s] = v < 0.04 ? null : Math.round(v * 100) / 100;
      g.tr.pat.moves = cleanMoves(g.tr.pat.moves, g.tr.pat.len);
      drawGrid();
    }
    mv.addEventListener('pointerdown', function (e) {
      var g = movesGeom(); row = Math.max(0, Math.min(3, Math.floor((e.clientY - g.top) / g.rh)));
      e.preventDefault(); mv.setPointerCapture(e.pointerId); put(e);
    });
    mv.addEventListener('pointermove', function (e) { if (row != null) put(e); });
    function up() { if (row == null) return; row = null; save(); }
    mv.addEventListener('pointerup', up); mv.addEventListener('pointercancel', up);
  })();
  $('moves-clear').addEventListener('click', function () { cur().pat.moves = {}; save(); drawGrid(); });
  $('seq-len').addEventListener('click', function () {
    var tr = cur(); tr.pat.len = tr.pat.len === 16 ? 32 : 16;
    if (tr.pat.len === 32 && !tr.pat.notes.some(function (nt) { return nt[0] >= 16; }))
      tr.pat.notes = tr.pat.notes.concat(tr.pat.notes.map(function (nt) { return [nt[0] + 16, nt[1], nt[2], nt[3]]; }));
    else if (tr.pat.len === 16) tr.pat.notes = tr.pat.notes.filter(function (nt) { return nt[0] < 16; });
    Object.keys(tr.pat.moves || {}).forEach(function (i) {
      var a = tr.pat.moves[i];
      tr.pat.moves[i] = tr.pat.len === 32 ? (a.slice(16).some(function (v) { return v != null; }) ? a.slice(0, 32) : a.slice(0, 16).concat(a.slice(0, 16))) : a.slice(0, 16);
      while (tr.pat.moves[i].length < tr.pat.len) tr.pat.moves[i].push(null);
    });
    tr.pat.moves = cleanMoves(tr.pat.moves, tr.pat.len);
    paintSeqBar(); save(); drawGrid();
  });
  $('seq-clear').addEventListener('click', function () {
    var b = $('seq-clear');
    if (!b.classList.contains('arm')) { b.classList.add('arm'); b.textContent = 'Clear all?'; setTimeout(function () { b.classList.remove('arm'); b.textContent = 'Clear'; }, 2500); return; }
    cur().pat.notes = []; cur().pat.moves = {}; b.classList.remove('arm'); b.textContent = 'Clear'; save(); drawGrid();
  });
  $('seq-up').addEventListener('click', function () { cur().grid = Math.min(96, cur().grid + 12); save(); drawGrid(); });
  $('seq-down').addEventListener('click', function () { cur().grid = Math.max(12, cur().grid - 12); save(); drawGrid(); });
  $('rec').addEventListener('click', function () { seq.rec = !seq.rec; if (seq.rec) play(); paintTransport(); });
  function paintSeqBar() { $('seq-len').textContent = cur().pat.len === 32 ? '2 bars' : '1 bar'; }

  /* ── Transport ──────────────────────────────────────────────────────── */

  $('play').addEventListener('click', function () { if (seq.playing) stop(); else play(); });
  function paintTransport() {
    $('play').classList.toggle('on', seq.playing);
    $('play').setAttribute('aria-label', seq.playing ? 'Stop' : 'Play');
    $('rec').classList.toggle('on', seq.rec);
    $('rec').setAttribute('aria-pressed', seq.rec ? 'true' : 'false');
  }
  function setBpm(v) {
    bpm = Math.max(40, Math.min(240, Math.round(+v || 110)));
    $('bpm').value = bpm;
    tracks.forEach(function (tr) { tr.eng.setTempo(bpm); });
    save();
  }
  $('bpm').addEventListener('change', function () { setBpm($('bpm').value); });
  $('bpm-down').addEventListener('click', function () { setBpm(bpm - 1); });
  $('bpm-up').addEventListener('click', function () { setBpm(bpm + 1); });
  $('swing').addEventListener('input', function () { swing = +$('swing').value; $('swing-v').textContent = Math.round(swing * 100) + '%'; save(); });
  (function loop() {
    if (seq.playing && view === 'seq') { requestAnimationFrame(loop); drawGrid(); }
    else setTimeout(loop, 100);              // stopped or out of sight: nothing on the grid moves
  })();

  /* ── Mix view ───────────────────────────────────────────────────────── */

  function paintMix() {
    var host = $('mix-list'); host.innerHTML = '';
    tracks.forEach(function (tr, i) {
      var row = document.createElement('div'); row.className = 'mx'; row.style.setProperty('--c', tr.colour);
      row.innerHTML = '<button type="button" class="mx-name"></button>' +
        '<label class="mx-f"><span>Level</span><input type="range" min="0" max="1" step="0.01"></label>' +
        '<label class="mx-f"><span>Pan</span><input type="range" min="-1" max="1" step="0.01"></label>' +
        '<button type="button" class="mx-b" data-k="mute">M</button><button type="button" class="mx-b" data-k="solo">S</button>' +
        '<button type="button" class="mx-b mx-x" title="Remove this synth">✕</button>';
      var nm = row.querySelector('.mx-name');
      nm.textContent = (i + 1) + '  ' + (tr.kind === 'mega' ? 'Mega · ' : '') + shown(tr.name);
      nm.addEventListener('click', function () { setFocus(i); setView('play'); });
      var ins = row.querySelectorAll('input');
      ins[0].value = tr.vol; ins[1].value = tr.pan;
      ins[0].addEventListener('input', function () { tr.vol = +ins[0].value; levels(); save(); });
      ins[1].addEventListener('input', function () { tr.pan = +ins[1].value; levels(); save(); });
      ins[1].addEventListener('dblclick', function () { ins[1].value = 0; tr.pan = 0; levels(); save(); });
      ['mute', 'solo'].forEach(function (k) {
        var b = row.querySelector('[data-k="' + k + '"]');
        b.title = k === 'mute' ? 'Mute' : 'Solo'; b.setAttribute('aria-pressed', tr[k] ? 'true' : 'false');
        b.addEventListener('click', function () { tr[k] = !tr[k]; levels(); save(); paintMix(); paintTracks(); });
      });
      var x = row.querySelector('.mx-x');
      x.setAttribute('aria-label', 'Remove synth ' + (i + 1));
      if (tracks.length < 2) x.disabled = true;
      x.addEventListener('click', function () {
        if (!x.classList.contains('arm')) { x.classList.add('arm'); x.textContent = 'Remove?'; return; }
        removeTrack(i);
      });
      host.appendChild(row);
    });
    $('master').value = master ? master.gain.value : (saved.master == null ? 1 : saved.master);
  }
  $('master').addEventListener('input', function () { var v = +$('master').value; saved.master = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.02); save(); });
  $('proj-save').addEventListener('click', function () {
    tracks.forEach(collect);
    clearTimeout(saveT); save();
    setTimeout(function () {
      // In the app there is no download: app.js hands the file to the share sheet.
      if (window.modSinthShareText) { window.modSinthShareText('modsinth-project.json', localStorage.getItem(STORE) || '{}'); return; }
      var blob = new Blob([localStorage.getItem(STORE) || '{}'], { type: 'application/json' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'modsinth-project.json';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    }, 450);
  });
  $('proj-open').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0]; if (!f) return;
    f.text().then(function (t) {
      var j = JSON.parse(t);
      if (j.v !== 2 || !Array.isArray(j.tracks)) throw new Error('not a mõdSïnth project');
      if (!may('slot', j.tracks.length)) return;
      stop(); releaseAll();
      if (ctx) tracks.forEach(unwire);
      loadProject(j);
      if (ctx) tracks.reduce(function (p, tr) { return p.then(function () { return wire(tr); }); }, Promise.resolve()).then(refreshAll);
      buildKeys(); save(); refreshAll();
    }).catch(function (err) { status('That file is not a mõdSïnth project.'); console.warn(err); });
    e.target.value = '';
  });

  /* ── Keyboard ───────────────────────────────────────────────────────── */

  var kb = $('kb'), keyEls = {}, byPointer = new Map(), byKey = new Map();
  function buildKeys() {
    kb.hidden = solo.on; $('solo').hidden = !solo.on;
    paintSolo();
    if (solo.on) { buildSolo(); return; }
    kb.innerHTML = ''; keyEls = {};
    var w = kb.clientWidth || 800, whites = Math.max(8, Math.min(22, Math.floor(w / 46))), ww = w / whites, n = cur().kb, i = 0;
    while (i < whites) {
      var pc = n % 12, el = document.createElement('div');
      el.dataset.note = n;
      if (BLACK[pc]) { el.className = 'k b'; el.style.left = (i * ww - ww * 0.31) + 'px'; el.style.width = (ww * 0.62) + 'px'; }
      else { el.className = 'k w'; el.style.left = (i * ww) + 'px'; el.style.width = (ww + 1) + 'px'; if (pc === 0) el.textContent = 'C' + (Math.floor(n / 12) - 1); i++; }
      kb.appendChild(el); keyEls[n] = el; n++;
    }
    kb.style.setProperty('--lit', cur().colour);
    (cur().held || []).forEach(function (m) { lightKey(m, true); });
    paintOct();
  }
  // The octave you are in, named by its lowest C, or on the Solo strip by its home note.
  function paintOct() { var n = solo.on ? soloHome() : cur().kb; $('octv').textContent = (solo.on ? noteName(n) : 'C') + (Math.floor(n / 12) - 1); }
  function lightKey(n, on) { if (keyEls[n]) keyEls[n].classList.toggle('on', on); }
  function stillHeld(n) {
    var a = Array.from(byPointer.values()).concat(Array.from(byKey.values()));
    return a.indexOf(n) >= 0;
  }
  function hit(e) {
    var el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || !el.dataset || el.dataset.note == null || !kb.contains(el)) return null;
    var r = el.getBoundingClientRect();
    return { n: +el.dataset.note, vel: 0.45 + 0.5 * clamp01((e.clientY - r.top) / r.height) };   // lower on the key, louder
  }
  kb.addEventListener('pointerdown', function (e) {
    e.preventDefault(); start();
    var h = hit(e); if (!h) return;
    kb.setPointerCapture(e.pointerId);
    byPointer.set(e.pointerId, h.n); noteOn(cur(), h.n, h.vel);
  });
  kb.addEventListener('pointermove', function (e) {
    if (!byPointer.has(e.pointerId)) return;
    var h = hit(e), was = byPointer.get(e.pointerId);
    if (!h || h.n === was) return;
    byPointer.set(e.pointerId, h.n);
    if (!stillHeld(was)) noteOff(cur(), was);
    noteOn(cur(), h.n, h.vel);
  });
  function lift(e) {
    if (!byPointer.has(e.pointerId)) return;
    var n = byPointer.get(e.pointerId); byPointer.delete(e.pointerId);
    if (!stillHeld(n)) noteOff(cur(), n);
  }
  kb.addEventListener('pointerup', lift);
  kb.addEventListener('pointercancel', lift);

  /* ── The Solo strip: mõdRïff's, locked to a key and a scale ─────────── */

  // One key and scale for the whole project (it is the song's), whichever synth is being played. `notes` is a choice of
  // your own, in semitones from the root so it moves with the key; null means the scale's own notes.
  // engine/scales.js holds mõdRïff's scales, families and note names.
  var SC = MS.SCALES, SK_GAP = 4, soloNotes = [], soloKw = 44, soloPos = 0, soloFor = '';
  function cleanNotes(a) {
    if (!Array.isArray(a)) return null;
    a = a.filter(function (n, i) { return Number.isInteger(n) && n >= 0 && n < 12 && a.indexOf(n) === i; }).sort(function (x, y) { return x - y; });
    return a.length ? a : null;
  }
  function takeSolo(s) {
    if (!s) return;
    solo.on = !!s.on;
    solo.root = Number.isInteger(s.root) && s.root >= 0 && s.root < 12 ? s.root : 0;
    solo.scale = Object.prototype.hasOwnProperty.call(SC.scales, s.scale) ? s.scale : 'major';
    solo.notes = cleanNotes(s.notes);
  }
  function scaleSteps() { return SC.scales[solo.scale].steps; }
  function soloSteps() { return solo.notes || scaleSteps(); }
  function soloHome() { return cur().kb + (solo.root <= 5 ? solo.root : solo.root - 12); }
  // Sharps or flats: whichever gives the scale more letters of its own (F major has a B♭, not an A♯); where that does
  // not decide it, the key signature, a scale with a minor third counting as its relative major.
  function noteName(n) {
    var st = scaleSteps();
    var letters = function (names) { return new Set(st.map(function (s) { return names[(solo.root + s) % 12][0]; })).size; };
    var d = letters(SC.flat) - letters(SC.sharp), kr = st.indexOf(3) >= 0 && st.indexOf(4) < 0 ? (solo.root + 3) % 12 : solo.root;
    return (d > 0 || (d === 0 && [7, 2, 9, 4, 11].indexOf(kr) < 0) ? SC.flat : SC.sharp)[((n % 12) + 12) % 12];
  }

  function buildSolo() {
    var host = $('solo-keys'), tr = cur(), home = soloHome(), steps = soloSteps(), w = host.clientWidth || 360, o;
    host.innerHTML = ''; keyEls = {}; soloNotes = [];
    // Four octaves and the note that closes them: one below home, three above.
    for (o = -1; o < 3; o++) steps.forEach(function (s) { soloNotes.push(home + s + o * 12); });
    soloNotes.push(home + 36 + steps[0]);
    // As wide as lets one octave show on a phone, two on anything wider.
    var show = (w >= 600 ? 2 : 1) * steps.length + 1;
    soloKw = Math.max(26, Math.min(80, (w - SK_GAP * (show - 1)) / show));
    $('solo').style.setProperty('--lit', tr.colour);
    $('solo').style.setProperty('--kp', SC.pastel[solo.root]);
    soloNotes.forEach(function (n) {
      var el = document.createElement('div');
      el.className = 'sk' + ((n - home) % 12 === 0 ? ' root' : ''); el.dataset.note = n; el.style.width = soloKw + 'px';
      el.appendChild(document.createTextNode(noteName(n)));
      var i = document.createElement('i'); i.textContent = Math.floor(n / 12) - 1; el.appendChild(i);
      host.appendChild(el); keyEls[n] = el;
    });
    (tr.held || []).forEach(function (m) { lightKey(m, true); });
    // New notes open at home; the same notes at another size (a turned phone, another view) stay where you had them.
    var sig = soloNotes.join();
    if (sig !== soloFor) { soloFor = sig; soloPos = steps.length; }
    soloScroll(soloPos * (soloKw + SK_GAP));
    paintOct();
  }
  function soloScroll(px) {
    var host = $('solo-keys'), win = $('solo-win');
    host.scrollLeft = px;
    var sw = host.scrollWidth, cw = host.clientWidth;
    if (!cw) return;
    soloPos = host.scrollLeft / (soloKw + SK_GAP);
    win.style.left = 100 * host.scrollLeft / sw + '%'; win.style.width = 100 * cw / sw + '%';
    $('solo-range').style.visibility = sw - cw < 2 ? 'hidden' : '';
    $('solo-range').setAttribute('aria-valuenow', Math.round(100 * host.scrollLeft / Math.max(1, sw - cw)));
  }
  (function () {
    var bar = $('solo-range'), id = null, grab = 0;
    function to(e) { var r = bar.getBoundingClientRect(); soloScroll(((e.clientX - r.left) / r.width - grab) * $('solo-keys').scrollWidth); }
    bar.addEventListener('pointerdown', function (e) {
      var r = bar.getBoundingClientRect(), w = $('solo-win').getBoundingClientRect();
      // On the lit window it moves from where you took it; beside it, it comes to your finger.
      grab = (e.clientX >= w.left && e.clientX <= w.right ? e.clientX - w.left : w.width / 2) / r.width;
      id = e.pointerId; bar.setPointerCapture(id); e.preventDefault(); to(e);
    });
    bar.addEventListener('pointermove', function (e) { if (e.pointerId === id) to(e); });
    ['pointerup', 'pointercancel'].forEach(function (t) { bar.addEventListener(t, function (e) { if (e.pointerId === id) id = null; }); });
  })();

  // Which note is under a finger, from its place along the strip alone: a finger that drifts above or below the keys
  // still plays, and the gap between two keys belongs to the one before it.
  function soloHit(e) {
    var host = $('solo-keys'), r = host.getBoundingClientRect();
    var x = Math.max(0, Math.min(r.width - 1, e.clientX - r.left)) + host.scrollLeft;
    var i = Math.max(0, Math.min(soloNotes.length - 1, Math.floor(x / (soloKw + SK_GAP))));
    return { n: soloNotes[i], vel: 0.45 + 0.5 * clamp01((e.clientY - r.top) / r.height) };
  }
  $('solo-keys').addEventListener('pointerdown', function (e) {
    e.preventDefault(); start();
    var h = soloHit(e);
    this.setPointerCapture(e.pointerId);
    byPointer.set(e.pointerId, h.n); noteOn(cur(), h.n, h.vel);
  });
  $('solo-keys').addEventListener('pointermove', function (e) {
    if (!byPointer.has(e.pointerId)) return;
    var h = soloHit(e), was = byPointer.get(e.pointerId), tr = cur();
    if (h.n === was) return;
    // The new note first and the old one let go a moment later, so a mono sound finds a key still down and slides to
    // the new pitch instead of starting over (mõdRïff's MEL_SLIDE_LAG).
    byPointer.set(e.pointerId, h.n); noteOn(tr, h.n, h.vel);
    setTimeout(function () { if (!stillHeld(was)) noteOff(tr, was); }, 40);
  });
  $('solo-keys').addEventListener('pointerup', lift);
  $('solo-keys').addEventListener('pointercancel', lift);

  function setSolo(ch) {
    releaseAll();
    takeSolo(Object.assign({}, solo, ch));
    buildKeys(); save();
  }
  function paintSolo() {
    $('as-piano').setAttribute('aria-pressed', solo.on ? 'false' : 'true');
    $('as-solo').setAttribute('aria-pressed', solo.on ? 'true' : 'false');
    $('solo-ctl').hidden = !solo.on;
    $('solo-key').value = solo.root; $('solo-scale').value = solo.scale;
    $('solo-notes').classList.toggle('on', !!solo.notes);
    var on = soloSteps();
    [].forEach.call($('notes-row').children, function (b, i) {
      b.textContent = noteName(solo.root + i);
      b.setAttribute('aria-pressed', on.indexOf(i) >= 0 ? 'true' : 'false'); b.classList.toggle('on', on.indexOf(i) >= 0);
    });
  }
  SC.keys.forEach(function (k, i) { $('solo-key').add(new Option(k, i)); });
  SC.families.forEach(function (f) {
    var g = document.createElement('optgroup'); g.label = f.name;
    f.ids.forEach(function (id) { g.appendChild(new Option(SC.scales[id].label, id)); });
    $('solo-scale').appendChild(g);
  });
  for (var deg = 0; deg < 12; deg++) (function (i) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'btn';
    b.addEventListener('click', function () {
      var a = soloSteps().slice(), at = a.indexOf(i);
      if (at < 0) a.push(i); else if (a.length > 1) a.splice(at, 1);   // the last note stays: an empty strip plays nothing
      setSolo({ notes: a });
    });
    $('notes-row').appendChild(b);
  })(deg);
  $('as-piano').addEventListener('click', function () { setSolo({ on: false }); });
  $('as-solo').addEventListener('click', function () { setSolo({ on: true }); });
  $('solo-key').addEventListener('change', function () { setSolo({ root: +this.value }); this.blur(); });
  // A scale picked from the list shows its own notes, whatever was picked by hand before.
  $('solo-scale').addEventListener('change', function () { setSolo({ scale: this.value, notes: null }); this.blur(); });
  $('solo-notes').addEventListener('click', function () { releaseAll(); $('notes-sheet').hidden = false; });
  $('notes-close').addEventListener('click', function () { $('notes-sheet').hidden = true; });
  $('notes-sheet').addEventListener('click', function (e) { if (e.target === this) this.hidden = true; });
  $('notes-scale').addEventListener('click', function () { setSolo({ notes: null }); });
  $('notes-all').addEventListener('click', function () { setSolo({ notes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }); });
  // The two notes a pentatonic leaves out depend on the third: 4 and 7 over a major one, 2 and 6 over a minor one. A
  // scale that is not seven notes has no such pair, so it stays as it is.
  $('notes-penta').addEventListener('click', function () {
    var st = scaleSteps();
    setSolo({ notes: st.length !== 7 ? st : (st[2] === 4 ? [0, 1, 2, 4, 5] : [0, 2, 3, 4, 6]).map(function (i) { return st[i]; }) });
  });

  // With the strip up, the home row is the strip's notes in order and the row above it the note between two of them,
  // where there is room for one, as in mõdRïff.
  var HOME_ROW = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'];
  var UPPER_ROW = ['KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight'];
  function typedNote(code) {
    if (!solo.on) return KEYMAP[code] == null ? null : cur().kb + KEYMAP[code];
    var st = soloSteps(), at = function (i) { return soloHome() + st[i % st.length] + 12 * Math.floor(i / st.length); };
    var i = HOME_ROW.indexOf(code); if (i >= 0) return at(i);
    i = UPPER_ROW.indexOf(code);
    return i >= 0 && at(i + 1) - at(i) > 1 ? at(i) + 1 : null;
  }

  var KEYMAP = { KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9,
    KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16 };
  window.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { if (seq.playing) stop(); else play(); } return; }
    if (e.code === 'KeyZ') { octave(-1); return; }
    if (e.code === 'KeyX') { octave(1); return; }
    if (/^Digit[1-6]$/.test(e.code) && +e.code.slice(5) <= tracks.length) { setFocus(+e.code.slice(5) - 1); return; }
    var n = typedNote(e.code);
    if (n == null) return;
    e.preventDefault();
    if (e.repeat || byKey.has(e.code)) return;
    start();
    byKey.set(e.code, n); noteOn(cur(), n, 0.8);
  });
  window.addEventListener('keyup', function (e) {
    if (!byKey.has(e.code)) return;
    var n = byKey.get(e.code); byKey.delete(e.code);
    if (!stillHeld(n)) noteOff(cur(), n);
  });
  // Leaving the page with a key down would leave its note on.
  function releaseAll() {
    byPointer.clear(); byKey.clear();
    tracks.forEach(function (tr) { if (tr.held) Array.from(tr.held).forEach(function (n) { noteOff(tr, n); }); });
  }
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', function () { if (document.hidden) { releaseAll(); } });

  function octave(d) {
    var tr = cur(), nb = Math.max(24, Math.min(84, tr.kb + d * 12));
    if (nb === tr.kb) return;
    releaseAll(); tr.kb = nb; save(); buildKeys();
  }
  $('down').addEventListener('click', function () { octave(-1); });
  $('up').addEventListener('click', function () { octave(1); });

  /* ── MIDI: a keyboard or controller plays the focused synth ─────────── */

  var midiOn = false;
  function midi() {
    if (!navigator.requestMIDIAccess) { status('This browser has no MIDI.'); return; }
    navigator.requestMIDIAccess().then(function (acc) {
      midiOn = true; saved.midi = true; save();
      var hook = function () {
        var n = 0;
        acc.inputs.forEach(function (inp) { inp.onmidimessage = onMidi; n++; });
        $('midi').classList.toggle('on', n > 0);
        $('midi').textContent = n ? 'MIDI ' + n : 'MIDI';
        status(n ? '' : 'No MIDI device found. Plug one in.');
      };
      acc.onstatechange = hook; hook();
    }, function () { status('MIDI was not allowed.'); });
  }
  function onMidi(ev) {
    var d = ev.data, st = d[0] & 0xf0, tr = cur();
    if (st === 0x90 && d[2] > 0) { start(); noteOn(tr, d[1], d[2] / 127); }
    else if (st === 0x80 || (st === 0x90 && d[2] === 0)) noteOff(tr, d[1]);
    else if (st === 0xe0 && tr.eng.setBend) tr.eng.setBend(((d[2] << 7 | d[1]) - 8192) / 8192);
    else if (st === 0xb0 && d[1] === 1 && tr.eng.setModWheel) tr.eng.setModWheel(d[2] / 127);
    else if (st === 0xb0 && d[1] === 64 && tr.eng.setSustain) tr.eng.setSustain(d[2] >= 64);
  }
  $('midi').addEventListener('click', function () { start(); midi(); });

  /* ── Start up ───────────────────────────────────────────────────────── */

  // StoreKit may answer after autosave. Keep extra parts in the saved project
  // without allocating or sounding them until ownership is confirmed.
  function updateSlots() {
    if (!may('slot', 2, true) && tracks.length > 1) {
      stop(); releaseAll();
      parked = tracks.splice(1).map(function (t) {
        collect(t);
        if (ctx) unwire(t);
        return trackSpec(t);
      });
      setFocus(0); levels();
    } else if (may('slot', 2, true) && parked.length) {
      parked.splice(0).forEach(function (spec) {
        var tr = newTrack(spec);
        tracks.push(tr);
        if (ctx) wire(tr).then(refreshAll);
      });
      levels();
    }
    refreshAll();
  }
  function loadProject(p) {
    tracks = [];
    var most = MAX_TRACKS; while (most > 1 && !may('slot', most, true)) most--;
    parked = (p.tracks || []).slice(most, MAX_TRACKS);
    (p.tracks || []).slice(0, most).forEach(function (t) {
      if (t.kind === 'ms' && t.patchName && !byName[t.patchName]) t.patchName = null;
      if (t.kind === 'mega' && !t.mega) t.mega = megaBy.Mega;
      tracks.push(newTrack(t));
    });
    if (!tracks.length) tracks.push(newTrack({ name: 'Warm Keys' }));
    takeSolo(p.solo);   // a project from before the strip has none, and leaves the key you are in
    bpm = p.bpm || 110; swing = p.swing || 0;
    focus = Math.min(p.focus || 0, tracks.length - 1);
  }
  if (proj) loadProject(proj);
  else {
    // A visit from the one-synth page: its sound, its morph and its octave carry on as synth 1.
    var first = saved.sound && byName[saved.sound] ? saved.sound : 'Warm Keys';
    var tr0 = newTrack({ name: first, kb: saved.base >= 24 && saved.base <= 84 ? saved.base : 48 });
    var m = saved.sounds && saved.sounds[first];
    tracks.push(tr0);
    if (m) {
      var f = flips(tr0);
      setMac(tr0, 1, f ? 1 - m[0] : m[0]); setMac(tr0, 3, m[1]); setMac(tr0, 2, m[2]); setMac(tr0, 4, m[3]);
    }
  }
  $('bpm').value = bpm; $('swing').value = swing; $('swing-v').textContent = Math.round(swing * 100) + '%';
  buildKeys(); paintSeqBar(); paintTransport(); refreshAll(); setView(view, true);
  var rt = 0;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { buildKeys(); drawGrid(); }, 120); });
  requestAnimationFrame(drawScope);
  // Ask for MIDI again only where it was allowed before: the browser remembers, so no prompt.
  // In the app MIDI is CoreMIDI (app.js), which has no permission to ask for.
  if (saved.midi && window.__modApp) midi();
  else if (saved.midi && navigator.permissions && navigator.permissions.query) {
    navigator.permissions.query({ name: 'midi' }).then(function (r) { if (r.state === 'granted') midi(); }, function () {});
  }

  window.modSinth = { tracks: function () { return tracks; }, cur: cur, setFocus: setFocus, setSound: setSound, addTrack: addTrack,
    play: play, stop: stop, seq: seq, light: function () { return LIGHT; }, ctx: function () { return ctx; }, master: function () { return master; }, setView: setView, flips: flips,
    // For the app layer (app.js): the free tier's sound set, a repaint after an unlock, the tempo Link follows,
    // the sound on the focused synth as a file, starting the audio, and the status line.
    featured: FEATURED, view: function () { return view; }, bpm: function () { return bpm; }, swing: function () { return swing; }, audible: audible, resync: resync, setBpm: setBpm, start: start, status: status,
    updateSlots: updateSlots, refresh: function () { refreshAll(); if (!$('lib').hidden) paintLibrary(); },
    soundFile: function () { var tr = cur(); collect(tr); return tr.kind === 'mega' ? { v: 1, name: shown(tr.name), kind: 'mega', mega: tr.mega, macros: tr.macros }
      : { v: 1, name: shown(tr.name), kind: 'ms', patchName: tr.patchName, edits: tr.edits, motion: tr.motion }; },
    addSound: function (u) { if (!u || !u.name || (u.kind !== 'ms' && u.kind !== 'mega')) return false; var at = user.findIndex(function (x) { return x.name === u.name; }); if (at >= 0) user[at] = u; else user.push(u); libCat = 'Yours'; save(); refreshAll(); return true; } };
  if (window.modSinthApp) window.modSinthApp(window.modSinth);
})();
