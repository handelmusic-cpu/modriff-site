/* mõdKeys sound: the Salamander grand (CC-BY 3.0) that mõdScore ships, played
   from ../score/samples/salamander/ with plain Web Audio. No Tone.js: four
   samples an octave (C, D#, F#, A), each note pitched from the nearest one, and
   only the octaves a song uses are fetched, to go easy on an old iPad. */
(function (root) {
  var BASE = "../score/samples/salamander/";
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

  var api = {};
  // Call from a tap: Safari only starts audio from one.
  api.init = function () {
    if (!ctx) {
      var AC = root.AudioContext || root.webkitAudioContext; ctx = new AC();
      out = ctx.createGain(); out.gain.value = 0.85; out.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  };
  api.ctx = function () { return ctx; };
  api.now = function () { return ctx ? ctx.currentTime : 0; };

  function loadOne(s) {
    if (buffers[s] || loading[s]) return loading[s] || Promise.resolve();
    loading[s] = fetch(BASE + fileFor(s)).then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(function (ab) { return new Promise(function (ok, bad) { ctx.decodeAudioData(ab, ok, bad); }); })
      .then(function (buf) { buffers[s] = buf; })
      .catch(function () { /* that note falls back to a soft synth tone */ });
    return loading[s];
  }
  // Fetch what a range of keys needs.
  api.load = function (lo, hi) {
    api.init();
    var need = {};
    for (var m = lo; m <= hi; m++) { var s = nearestSample(m); if (s !== null) need[s] = 1; }
    return Promise.all(Object.keys(need).map(function (s) { return loadOne(+s); }));
  };

  // Play key m at audio time `when` (default now) for `dur` seconds.
  api.play = function (m, when, dur, vel) {
    api.init();
    when = when || ctx.currentTime; dur = dur || 0.6; vel = vel == null ? 0.8 : vel;
    var s = nearestSample(m), g = ctx.createGain(), node, level;
    g.connect(out);
    if (s !== null && buffers[s]) {
      node = ctx.createBufferSource(); node.buffer = buffers[s];
      node.playbackRate.value = Math.pow(2, (m - s) / 12);
      level = vel; g.gain.setValueAtTime(level, when);
    } else {
      loadOne(s === null ? m : s);
      node = ctx.createOscillator(); node.type = "triangle"; node.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
      level = vel * 0.25; g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(level, when + 0.01);
    }
    node.connect(g);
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
  api.up = function (v) {
    if (!v || !ctx) return;
    var t = ctx.currentTime;
    try { v.gain.gain.cancelScheduledValues(t); v.gain.gain.setValueAtTime(v.gain.gain.value, t); v.gain.gain.setTargetAtTime(0, t, 0.15); v.node.stop(t + 0.8); } catch (e) {}
  };
  api.stopAll = function () {
    if (!ctx) return;
    var t = ctx.currentTime;
    voices.slice().forEach(function (v) { try { v.gain.gain.cancelScheduledValues(t); v.gain.gain.setTargetAtTime(0, t, 0.05); v.node.stop(t + 0.3); } catch (e) {} });
  };
  root.MKSound = api;
})(this);
