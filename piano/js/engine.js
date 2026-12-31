/* mõdKeys' sound and ears inside its app: the app's own engine plays the piano (modriff repo,
   native/modsynth/pianocore) and holds the microphone, so other apps' music goes on beside it.
   Takes the place of MKSound's playing and MKListen's microphone; the recordings are still
   decoded here. On the web this file does nothing. If the engine does not start, the page
   plays and listens for itself, as on the web. Loaded after sound.js, listen.js and native.js. */
(function (root) {
  "use strict";
  var N = root.MKNative, page = root.MKSound, ears = root.MKListen;
  if (!N || !N.app) return;
  var call = N.call, OP = { note: 0, up: 1, click: 2, silence: 3 };       // PianoOp, pianocore.h
  var AHEAD = 1;                                                          // seconds sent early; the rest waits here, where Stop can drop it
  function warn(e) { console.warn("mõdKeys sound", e && e.message || e); }
  function session(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) { warn(e); } }
  session("ambient");                                                     // the page itself is silent: leave other apps' music alone

  var rate = 48000, live = true, id = 0, batch = [], later = [], timer = 0;
  var web = {}; Object.keys(page).forEach(function (k) { web[k] = page[k]; });
  var up = call("ModEngine", "start").then(function (r) {
    rate = r && r.sampleRate || rate;
    // The piano has its own limiter; the engine's master passes it on as it is.
    [[0, 1], [1, 0], [2, 1], [3, 0], [4, 1], [5, 0], [8, 0]].forEach(function (m) { queue({ t: "master", i: m[0], v: m[1] }); });
    return true;
  }).catch(function (e) {
    warn(e); live = false; session("auto");
    Object.keys(web).forEach(function (k) { page[k] = web[k]; });
    ears.open = null;
    return false;
  });

  function queue(m) {
    m.part = 0;
    if (batch.push(m) === 1) Promise.resolve(up).then(function () { var msgs = batch; batch = []; if (live) call("ModEngine", "post", { msgs: msgs }).catch(warn); });
  }
  var clock = { state: "running", get currentTime() { return performance.now() / 1000; }, get sampleRate() { return rate; } };
  function send(m) {
    var ahead = m.when - clock.currentTime;
    var out = { t: "piano", i: m.op, v: m.v, id: m.id };
    if (m.when && ahead > 0) { out.atRel = Math.round(ahead * rate); out.ts = Date.now(); }
    queue(out);
  }
  function pump() {
    var t = clock.currentTime + AHEAD;
    later = later.filter(function (m) { if (m.when > t) return true; send(m); return false; });
    if (!later.length) { clearInterval(timer); timer = 0; }
  }
  function ask(op, when, v) {
    var m = { op: op, when: when || 0, v: v, id: ++id };
    if (m.when > clock.currentTime + AHEAD) { later.push(m); if (!timer) timer = setInterval(pump, 200); } else send(m);
    return m;
  }

  // ── the piano ──
  var got = {}, held = [], pedal = false;
  function pack(bytes) { var s = ""; for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
  var line = Promise.resolve();                                           // one recording at a time: each is megabytes
  function slot(k) { return k + (page.concert() ? 128 : 0); }              // the second piano: PIANO_SECOND, pianocore.h
  function fetchOne(s) {
    var key = slot(s), url = page.url(s);
    return got[key] = got[key] || (line = line.then(function () { return up; }).then(function (ok) {
      if (!ok) return;
      // In the app a sound file answers with status 0, not 200, although all of it arrives (Capacitor's file handler).
      // Taking that for a failure left the piano silent. A missing file still fails, when it is decoded.
      return fetch(url).then(function (r) { if (!r.ok && r.status !== 0) throw new Error(r.status); return r.arrayBuffer(); })
        .then(function (ab) { return new OfflineAudioContext(2, 1, rate).decodeAudioData(ab); })
        .then(function (buf) {
          var l = buf.getChannelData(0), r = buf.getChannelData(buf.numberOfChannels > 1 ? 1 : 0), n = buf.length, top = 1, i;
          for (i = 0; i < n; i++) top = Math.max(top, Math.abs(l[i]), Math.abs(r[i]));
          var s = new Int16Array(n * 2), k = 32767 / top;
          for (i = 0; i < n; i++) { s[i * 2] = Math.round(l[i] * k); s[i * 2 + 1] = Math.round(r[i] * k); }
          return call("ModEngine", "pianoLoad", { key: key, rate: buf.sampleRate, gain: top, data: pack(new Uint8Array(s.buffer)) });
        });
    }).catch(function (e) { warn(e); delete got[key]; }));                 // that note stays a soft synth tone until it is asked for again
  }
  page.init = function () { return clock; };
  page.ctx = function () { return clock; };
  page.now = function () { return clock.currentTime; };
  page.load = function (lo, hi) {
    page.range = [lo, hi];
    var need = {};
    for (var m = lo; m <= hi; m++) { var s = page.nearest(m); if (s !== null) need[s] = 1; }
    return Promise.all(Object.keys(need).map(function (s) { return fetchOne(+s); }));
  };
  page.play = function (m, when, dur, vel) {
    var s = page.nearest(m); if (s !== null) fetchOne(s);
    return ask(OP.note, when, [slot(m), dur || 0.6, vel == null ? 0.8 : vel]);
  };
  page.down = function (m, vel) { return page.play(m, 0, 8, vel); };
  page.pedal = function (on) { pedal = !!on; if (!pedal) held.splice(0).forEach(page.up); };
  page.click = function (when, strong) { ask(OP.click, when, [strong ? 1 : 0]); };
  page.up = function (v) {
    if (!v) return;
    if (pedal) { held.push(v); return; }
    var i = later.indexOf(v); if (i >= 0) { later.splice(i, 1); return; }
    queue({ t: "piano", i: OP.up, v: [], id: v.id });
  };
  page.stopAll = function () { held = []; later = []; queue({ t: "piano", i: OP.silence, v: [] }); };

  // ── the microphone: the engine's samples, looked at sixty times a second as an AnalyserNode would ──
  function spectrum(size, copy) {
    var re = new Float64Array(size), im = new Float64Array(size), win = new Float64Array(size), cos = new Float64Array(size / 2), sin = new Float64Array(size / 2), rev = new Uint32Array(size), bits = Math.log2(size), i;
    for (i = 0; i < size; i++) {
      win[i] = (0.42 - 0.5 * Math.cos(2 * Math.PI * i / size) + 0.08 * Math.cos(4 * Math.PI * i / size)) / size;   // Web Audio's window
      for (var b = 0, x = i, y = 0; b < bits; b++) { y = y << 1 | x & 1; x >>= 1; } rev[i] = y;
    }
    for (i = 0; i < size / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / size); sin[i] = -Math.sin(2 * Math.PI * i / size); }
    var wave = new Float32Array(size);
    return {
      fftSize: size, frequencyBinCount: size / 2, getFloatTimeDomainData: copy,
      getFloatFrequencyData: function (out) {
        copy(wave);
        for (var i = 0; i < size; i++) { re[rev[i]] = wave[i] * win[i]; im[i] = 0; }
        for (var half = 1; half < size; half *= 2) for (var k = 0, step = size / 2 / half; k < half; k++) {
          var c = cos[k * step], s = sin[k * step];
          for (var a = k; a < size; a += half * 2) {
            var z = a + half, xr = re[z] * c - im[z] * s, xi = re[z] * s + im[z] * c;
            re[z] = re[a] - xr; im[z] = im[a] - xi; re[a] += xr; im[a] += xi;
          }
        }
        for (i = 0; i < size / 2; i++) out[i] = 10 * Math.log10(re[i] * re[i] + im[i] * im[i] + 1e-30);
      }
    };
  }
  ears.open = function (begin, look) {
    var on = true, sr = 48000, SIZE = 8192, past = new Float32Array(SIZE), at = 0, count = 0, next = 0, zero = Infinity, seen = 0;
    function copy(out) { for (var i = 0, n = out.length; i < n; i++) out[i] = past[(at - n + i + SIZE) % SIZE]; }
    function openMic() {
      return call("ModEngine", "micStart", { live: true }).then(function (r) { sr = r.sampleRate || sr; count = next = 0; zero = Infinity; seen = performance.now(); });
    }
    function read() {
      if (!on) return;
      call("ModEngine", "micRead").then(function (r) {
        if (!on) return;
        var now = performance.now(), n = r.frames || 0;
        if (!n) {
          // Leaving the app, or headphones coming or going, closes the input: ask for it again.
          if (now - seen > 1500 && !document.hidden) { seen = now; return openMic(); }
          return;
        }
        seen = now;
        var raw = atob(r.data), bytes = new Uint8Array(raw.length); for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        var f = new Float32Array(bytes.buffer);
        // When the first sample was: by the quickest delivery so far, let slip a little in case the two clocks differ.
        zero = Math.min(zero + 0.02, now - (count + n) / sr * 1000);
        for (i = 0; i < n; i++) {
          past[at] = (f[i] + f[n + i]) / 2; at = (at + 1) % SIZE; count++;
          if (count >= next) { next += sr / 60; look(zero + count / sr * 1000); }
        }
      }).catch(warn).then(function () { if (on) setTimeout(read, 25); });
    }
    return up.then(function (ok) {
      if (!ok) throw new Error("no engine");
      return call("ModEngine", "micPermission");
    }).then(function (p) {
      if (!p.granted) throw new Error("denied");
      return openMic();
    }).then(function () {
      begin(sr, spectrum(4096, copy), spectrum(SIZE, copy), performance.now());
      read();
      return function () { on = false; call("ModEngine", "micStop").catch(warn); };
    });
  };
})(this);
