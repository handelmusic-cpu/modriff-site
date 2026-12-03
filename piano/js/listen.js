/* mõdKeys listening: hears which piano keys are struck, through the microphone.
   The engine proved in the piano check (and its fake-microphone tests), moved
   here unchanged except that tuning is gone: the piano is electric, so in tune.

   How it hears:
   - A key strike is found by "spectral flux": how much new energy appeared across
     the spectrum since the last frame. A hammer adds energy everywhere at once,
     so this catches a re-strike of a note that is still ringing.
   - Which note was struck is read ~110 ms later from what now sounds AND rose at
     the strike, so notes still ringing (legato, a held left hand) don't count.
   - Two hands: the app says which notes the moment wants; on a strike it checks
     for exactly those (expected-note check), never transcribing chords blind.

   API: MKListen.start(ctx) -> Promise; .stop(); .onNote = fn({t, midi});
        .expectChord(midis|null); .onChord = fn({t, ok, found, extras}); .sens. */
(function (root) {
  var ctx = null, stream = null, src = null, an = null, anF = null, tbuf, fbuf, sbuf, sprev, sr = 48000, running = false;
  var micOpenedAt = 0, floorDb = -70, fluxHist = [], lastAttack = -1e9, pending = null, ring = [], chordWant = null, want1 = null, curSet = null, prevSet = null;
  var api = { onNote: null, onChord: null, onLevel: null, sens: 7, events: [] };

  function midiFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function rmsDb(buf, from, to) { var s = 0; for (var i = from; i < to; i++) s += buf[i] * buf[i]; return 10 * Math.log10(s / (to - from) + 1e-12); }
  function median(a) { var c = a.slice().sort(function (x, y) { return x - y; }); return c.length ? c[c.length >> 1] : 0; }
  function binOf(f) { return f * anF.fftSize / sr; }

  function frame() {
    if (!running) return;
    if (an.getFloatTimeDomainData) an.getFloatTimeDomainData(tbuf);
    else { var u = new Uint8Array(tbuf.length); an.getByteTimeDomainData(u); for (var k = 0; k < u.length; k++) tbuf[k] = (u[k] - 128) / 128; }
    var now = performance.now();
    var shortDb = rmsDb(tbuf, tbuf.length - 512, tbuf.length), fullDb = rmsDb(tbuf, tbuf.length - 2048, tbuf.length);
    if (shortDb < floorDb) floorDb = shortDb; else floorDb += 0.03;
    var gate = Math.max(floorDb + 10, -62);
    if (api.onLevel) api.onLevel(fullDb);

    // flux, counting only bins within 60 dB of the loudest so soft and loud playing look alike
    an.getFloatFrequencyData(sbuf);
    var fl = 0, nb = 0, b0 = Math.floor(150 * an.fftSize / sr), b1 = Math.floor(5000 * an.fftSize / sr);
    var mx = -200; for (var q = b0; q < b1; q++) if (sbuf[q] > mx) mx = sbuf[q];
    var fb = Math.max(-115, mx - 60);
    for (q = b0; q < b1; q++) { if (sbuf[q] > fb) { var dd = sbuf[q] - Math.max(sprev[q], fb); if (dd > 0) fl += dd; } nb++; }
    fl /= nb; sprev.set(sbuf);
    var thr = Math.max(1.4 + api.sens * 0.12, median(fluxHist) * (1.6 + api.sens * 0.12));
    fluxHist.push(fl); if (fluxHist.length > 40) fluxHist.shift();

    // long spectrum ring, for the before/after comparison
    anF.getFloatFrequencyData(fbuf);
    var spec = ring.length >= 4 ? ring.shift() : new Float32Array(fbuf.length); spec.set(fbuf); ring.push(spec);

    if (fl > thr && shortDb > gate && now - lastAttack > 90 && now - micOpenedAt > 1000) {
      lastAttack = now;
      pending = { t: now, pre: new Float32Array(ring[0]), chord: chordWant ? chordWant.slice() : null, want1: want1, prev: prevSet };
    }

    if (pending && now - pending.t >= (pending.chord ? 120 : 110)) {
      var p = pending; pending = null;
      if (p.chord) {
        var r = analyseChord(p.chord, p.pre, p.prev);
        var anyRise = r.found.some(function (x) { return x.rise >= 2.5 || x.kept; }) || r.extras.length;
        if (anyRise && api.onChord) api.onChord({ t: p.t, ok: r.found.every(function (x) { return x.ok; }) && !r.extras.length, found: r.found, extras: r.extras });
      } else {
        var best = bestNewNote(compare(p.pre, fbuf)), w1 = p.want1;
        // The loudest new sound can be the note before, still ringing. If the note we
        // are waiting for really did start too (its own fundamental rose), it was played.
        if (best && w1 != null && (best.m - w1) % 12 !== 0 && analyseChord([w1], p.pre).found[0].ok) best = { m: w1 };
        if (best) { var ev = { t: p.t, midi: best.m }; api.events.push(ev); if (api.onNote) api.onNote(ev); }
      }
    }
    requestAnimationFrame(frame);
  }

  // lvl[b] = how far bin b now stands above the background; gain[b] = how many dB it rose
  function compare(pre, post) {
    var n = post.length, lvl = new Float32Array(n), gain = new Float32Array(n), lo = Math.floor(binOf(50)), hi = Math.min(n, Math.floor(binOf(5000)));
    var vals = []; for (var b = lo; b < hi; b++) vals.push(post[b]); var noise = median(vals), top = -200;
    for (b = lo; b < hi; b++) { var L = post[b] - noise; if (L > 0) { lvl[b] = L; gain[b] = post[b] - Math.max(pre[b], noise); } if (post[b] > top) top = post[b]; }
    return { lvl: lvl, gain: gain, post: post, noise: noise, top: top, lo: lo, hi: hi };
  }
  var HW = [1, 1, .8, .7, .6, .5];
  function peakBin(arr, f) { var c = binOf(f), w = Math.max(1, c * 0.018), lo = Math.max(1, Math.floor(c - w)), hi = Math.min(arr.length - 1, Math.ceil(c + w)), bi = lo;
    for (var b = lo; b <= hi; b++) if (arr[b] > arr[bi]) bi = b; return bi; }
  // how strongly note m sounds now (harmonic sum of levels), and how much it rose
  function noteNow(c, m) { var f0 = midiFreq(m), s = 0, g = 0, gn = 0;
    for (var h = 1; h <= HW.length; h++) { var f = f0 * h; if (f > 5000) break; var bi = peakBin(c.lvl, f); s += HW[h - 1] * Math.min(c.lvl[bi], 60);
      if (h <= 3 && c.lvl[bi] > 15) { g += c.gain[bi]; gn++; } }
    return { score: s, rise: gn ? g / gn : -99 }; }
  // the struck note: the strongest-sounding note that also got louder at the strike
  function bestNewNote(c) {
    var best = null;
    for (var m = 33; m <= 96; m++) { var r = noteNow(c, m); if (r.rise >= 2.5 && (!best || r.score > best.score)) best = { m: m, score: r.score, rise: r.rise }; }
    return best && best.score >= 40 ? best : null;
  }
  function analyseChord(expect, pre, prev) {
    anF.getFloatFrequencyData(fbuf);
    var c = compare(pre, fbuf), lo = Math.floor(binOf(55)), hi = Math.floor(binOf(4200));
    // A key played again while its last note still rings (a repeated bass note) only
    // rises ~2-3 dB at the strike, and a ringing note that was NOT struck again can look
    // the same, so the rise cannot tell them apart. For a note that was wanted just
    // before AND was sounding before this strike, the strike itself (the flux gate) is
    // the evidence: it need only still sound now. Anything else keeps the rise test.
    var before = prev && prev.length ? compare(pre, pre) : null;
    // From C4 up a piano note's own fundamental is strong, so require it: otherwise
    // a lower note's overtones (C3's 5th is an E) can pass for a note never played.
    var found = expect.map(function (m) { var r = noteNow(c, m),
        kept = !!before && prev.indexOf(m) >= 0 && noteNow(before, m).score >= 40,
        ok = r.score >= 40 && (kept || r.rise >= 2.5);
      if (ok && m >= 60) { var f = midiFreq(m), bi = peakBin(c.lvl, f), cb = binOf(f), w = Math.max(1, cb * 0.018);
        var real = c.post[bi] >= c.post[bi - 1] && c.post[bi] >= c.post[bi + 1] && bi > Math.floor(cb - w) && bi < Math.ceil(cb + w);
        if (!real || c.lvl[bi] < 20 || (!kept && c.gain[bi] < 2.5)) ok = false; }
      return { m: m, ok: ok, rise: r.rise, kept: kept }; });
    // loud, newly risen peaks no expected note explains (a semitone around each
    // partial counts as explained: piano strings shimmer around each one)
    var extras = [];
    for (var b = lo + 1; b < hi - 1; b++) {
      if (c.post[b] > c.post[b - 1] && c.post[b] >= c.post[b + 1] && c.post[b] >= c.top - 12 && c.lvl[b] >= 30 && c.gain[b] >= 10) {
        var f = b * sr / anF.fftSize, ok = false;
        expect.forEach(function (m) { var f0 = midiFreq(m); for (var h = 1; h <= 10; h++) { if (Math.abs(1200 * Math.log2(f / (f0 * h))) < 90) ok = true; } });
        if (!ok) { var mm = Math.round(69 + 12 * Math.log2(f / 440)); if (extras.indexOf(mm) < 0) extras.push(mm); } } }
    return { found: found, extras: extras };
  }

  api.start = function (audioCtx) {
    if (running) return Promise.resolve();
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)
      return Promise.reject(new Error("insecure"));
    ctx = audioCtx;
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      .then(function (s) {
        stream = s; sr = ctx.sampleRate;
        src = ctx.createMediaStreamSource(stream);
        an = ctx.createAnalyser(); an.fftSize = 4096; an.smoothingTimeConstant = 0; src.connect(an);
        anF = ctx.createAnalyser(); anF.fftSize = 8192; anF.smoothingTimeConstant = 0; src.connect(anF);
        tbuf = new Float32Array(an.fftSize); fbuf = new Float32Array(anF.frequencyBinCount);
        sbuf = new Float32Array(an.frequencyBinCount); sprev = new Float32Array(an.frequencyBinCount).fill(-120);
        ring = []; fluxHist = []; pending = null; floorDb = -70; lastAttack = -1e9;
        micOpenedAt = performance.now(); running = true; requestAnimationFrame(frame);
      });
  };
  api.stop = function () {
    running = false; pending = null; chordWant = null; want1 = null; curSet = null; prevSet = null;
    try { if (src) src.disconnect(); } catch (e) {}
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null; src = null;
  };
  api.running = function () { return running; };
  // The moment wants more than one key: check for exactly these on each strike.
  api.expectChord = function (midis) {
    var next = midis && midis.length ? midis.slice() : null;
    // remember what the moment before wanted (not when the same moment is set again)
    if (!(next && curSet && next.join() === curSet.join())) prevSet = curSet;
    curSet = next;
    chordWant = midis && midis.length > 1 ? midis.slice() : null; want1 = midis && midis.length === 1 ? midis[0] : null;
  };
  root.MKListen = api;
})(this);
