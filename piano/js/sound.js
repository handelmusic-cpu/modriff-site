/* mõdKeys sound: the two pianos mõdStäff ships, the Salamander grand (CC-BY 3.0) and
   mõd's own concert grand (computed, not recorded), with plain Web Audio. No Tone.js: four
   samples an octave (C, D#, F#, A), each note pitched from the nearest one, and
   only the octaves a song uses are fetched, to go easy on an old iPad. */
(function (root) {
  var BASE = "../score/samples/", concert = false;
  var ctx = null, out = null, buffers = {}, loading = {}, voices = [];
  var SAMPLED = [0, 3, 6, 9]; // pitch classes with a file: C, D#, F#, A

  function fileFor(m) { var pc = m % 12, oct = Math.floor(m / 12) - 1;
    return ({ 0: "C", 3: "Ds", 6: "Fs", 9: "A" })[pc] + oct + ".mp3"; }
  function nearestSample(m) {
    var best = null;
    for (var d = 0; d <= 2; d++) {
      [m - d, m + d].forEach(function (s) { if (best === null && SAMPLED.indexOf(((s % 12) + 12) % 12) >= 0 && s >= 21 && s <= 108) best = s; });
      if (best !== null) break;
    }
    return best;
  }

  function roomOf(ctx) {
    var n = Math.floor(ctx.sampleRate * 1.3), buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (var c = 0; c < 2; c++) { var d = buf.getChannelData(c), low = 0;
      for (var i = 0; i < n; i++) { var t = i / n; low += ((Math.random() * 2 - 1) - low) * (0.5 - 0.4 * t); d[i] = low * Math.pow(1 - t, 3.2); } }   // the top fades first, as in a room
    return buf;
  }

  var api = {}, pedal = false, held = [];
  api.nearest = nearestSample;
  api.url = function (s) { return BASE + (concert ? "concert/" : "salamander/") + fileFor(s); };
  // Which piano. The keys last loaded are fetched for it too; the promise is when they are ready.
  api.concert = function (on) { if (on !== undefined && !!on !== concert) { concert = !!on; if (api.range) return api.load(api.range[0], api.range[1]); } return concert; };
  function slot(s) { return s + (concert ? 128 : 0); }
  // Call from a tap: Safari only starts audio from one.
  api.init = function () {
    if (!ctx) {
      var AC = root.AudioContext || root.webkitAudioContext; ctx = new AC();
      out = ctx.createGain(); out.gain.value = 0.85;
      // Two hands and a backing are ten strings at once: ease the peaks down instead of clipping.
      var lim = ctx.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 9; lim.ratio.value = 6; lim.attack.value = 0.002; lim.release.value = 0.18;
      out.connect(lim); lim.connect(ctx.destination);
      // a small room, so the notes don't stop dead
      var room = ctx.createConvolver(), wet = ctx.createGain(); room.buffer = roomOf(ctx); wet.gain.value = 0.14;
      out.connect(room); room.connect(wet); wet.connect(lim);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  };
  api.ctx = function () { return ctx; };
  api.now = function () { return ctx ? ctx.currentTime : 0; };

  function loadOne(s) {
    var k = slot(s);
    if (buffers[k] || loading[k]) return loading[k] || Promise.resolve();
    loading[k] = fetch(api.url(s)).then(function (r) { if (!r.ok && r.status !== 0) throw new Error(r.status); return r.arrayBuffer(); })   // 0: see engine.js
      .then(function (ab) { return new Promise(function (ok, bad) { ctx.decodeAudioData(ab, ok, bad); }); })
      .then(function (buf) { buffers[k] = buf; })
      .catch(function () { /* that note falls back to a soft synth tone */ });
    return loading[k];
  }
  // Fetch what a range of keys needs.
  api.load = function (lo, hi) {
    api.init(); api.range = [lo, hi];
    var need = {};
    for (var m = lo; m <= hi; m++) { var s = nearestSample(m); if (s !== null) need[s] = 1; }
    return Promise.all(Object.keys(need).map(function (s) { return loadOne(+s); }));
  };

  // Play key m at audio time `when` (default now) for `dur` seconds.
  api.play = function (m, when, dur, vel) {
    api.init();
    when = when || ctx.currentTime; dur = dur || 0.6; vel = vel == null ? 0.8 : vel;
    var s = nearestSample(m), g = ctx.createGain(), node, level, into = g;
    // A soft touch is a duller sound as well as a quieter one.
    if (vel < 0.7) { var f = ctx.createBiquadFilter(); f.type = "lowpass"; f.Q.value = 0.3; f.frequency.value = 900 + 12000 * vel * vel; f.connect(g); into = f; }
    g.connect(out);
    if (s !== null && buffers[slot(s)]) {
      node = ctx.createBufferSource(); node.buffer = buffers[slot(s)];
      node.playbackRate.value = Math.pow(2, (m - s) / 12);
      level = vel; g.gain.setValueAtTime(level, when);
    } else {
      loadOne(s === null ? m : s);
      node = ctx.createOscillator(); node.type = "triangle"; node.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
      level = vel * 0.25; g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(level, when + 0.01);
    }
    node.connect(into);
    var end = when + dur;
    g.gain.setValueAtTime(level, end);
    g.gain.setTargetAtTime(0, end, 0.12);
    node.start(when); node.stop(end + 0.8);
    var v = { node: node, gain: g, end: end + 0.8 };
    voices.push(v);
    node.onended = function () { var i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); try { g.disconnect(); } catch (e) {} };
    return v;
  };
  // Hold a key from the screen until it's let go.
  api.down = function (m, vel) { return api.play(m, 0, 8, vel); };
  // The sustain pedal: a key let go while it is down keeps sounding until it comes up.
  api.pedal = function (on) { pedal = !!on; if (!pedal) held.splice(0).forEach(api.up); };
  // The metronome: a woody tick, higher on the first beat.
  api.click = function (when, strong) {
    api.init();
    var t = Math.max(ctx.currentTime, when || 0), o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(strong ? 1900 : 1300, t); o.frequency.exponentialRampToValueAtTime(strong ? 1100 : 800, t + 0.03);
    g.gain.setValueAtTime(strong ? 0.32 : 0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.06);
    var v = { node: o, gain: g, end: t + 0.06 }; voices.push(v);
    o.onended = function () { var i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); try { g.disconnect(); } catch (e) {} };
  };
  api.up = function (v) {
    if (!v || !ctx) return;
    if (pedal) { held.push(v); return; }
    var t = ctx.currentTime;
    try { v.gain.gain.cancelScheduledValues(t); v.gain.gain.setValueAtTime(v.gain.gain.value, t); v.gain.gain.setTargetAtTime(0, t, 0.15); v.node.stop(t + 0.8); } catch (e) {}
  };
  api.stopAll = function () {
    if (!ctx) return;
    held = [];
    var t = ctx.currentTime;
    voices.slice().forEach(function (v) { try { v.gain.gain.cancelScheduledValues(t); v.gain.gain.setTargetAtTime(0, t, 0.05); v.node.stop(t + 0.3); } catch (e) {} });
  };
  root.MKSound = api;
})(this);
