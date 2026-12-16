/* Offline renders for levels.cjs (loudness) and load.cjs (CPU). Each sound is set up as the page sets it up
   (studio.js baseValues: the library patch, at most 8 voices and 4 unison) and played into its own gain at the
   page's output level, so what is read is what the page sends to its master. */
(function () {
  var SR = 48000;
  function baseValues(patch) {      // a copy of studio.js baseValues; keep them together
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
  var byName = {};
  (MS.FACTORY_PATCHES || []).concat(MS.MODERN_PATCHES || []).forEach(function (p) { byName[p.name] = p; });
  var megaBy = {}; MS.MEGA_PRESETS.forEach(function (p) { megaBy[p.label] = p; });
  // Bass (by its tags and category, as mõdRïff's tests/levels/trims.js decides) and mono sounds are played as one held
  // note; the rest as a four-note chord.
  function mono(p) { var m = p.values && p.values['voice.mode']; return !!(m && m !== 'poly'); }
  window.SOUNDS = Object.keys(byName).map(function (n) { var p = byName[n]; return { kind: 'ms', name: n, app: (MS.PATCH_TRIM && MS.PATCH_TRIM[n]) || 1, category: p.category, bass: /bass|sub|kick/.test((p.tags || []).join(' ') + String(p.category).toLowerCase()), mono: mono(p) }; })
    .concat(MS.MEGA_PRESETS.map(function (p) { return { kind: 'mega', name: p.label, app: 1, category: 'Mega', bass: /^(Fat Bass|Sub|Reese|Wobble)$/.test(p.label), mono: false }; }));

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // One sound, or several at once (the load test). Each spec: {kind, name, gain, notes}; notes: [[note, vel, on, off]]
  // in seconds. Returns the K-weighted loudness of the held part (from..to), the raw peak, and the render's wall time.
  window.render = async function (specs, secs, from, to, settle) {
    // Four discrete channels: the sum raw on 0-1, K-weighted on 2-3.
    var ctx = new OfflineAudioContext({ numberOfChannels: 4, length: Math.round(SR * secs), sampleRate: SR });
    ctx.destination.channelCount = 4; ctx.destination.channelInterpretation = 'discrete';
    var sum = ctx.createGain(); sum.channelCount = 2; sum.channelCountMode = 'explicit';
    // K-weighting (ITU-R BS.1770): a +4 dB shelf above ~1.7 kHz and a high-pass near 38 Hz.
    var shelf = ctx.createBiquadFilter(); shelf.type = 'highshelf'; shelf.frequency.value = 1681; shelf.gain.value = 4;
    var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 38; hp.Q.value = 0.5;
    sum.connect(shelf); shelf.connect(hp);
    var merge = ctx.createChannelMerger(4), a = ctx.createChannelSplitter(2), b = ctx.createChannelSplitter(2);
    sum.connect(a); hp.connect(b);
    a.connect(merge, 0, 0); a.connect(merge, 1, 1); b.connect(merge, 0, 2); b.connect(merge, 1, 3);
    merge.connect(ctx.destination);
    var engines = [];
    for (var s = 0; s < specs.length; s++) {
      var sp = specs[s], g = ctx.createGain(), eng;
      g.gain.value = sp.gain == null ? 1 : sp.gain;
      g.connect(sum);
      if (sp.kind === 'mega') { eng = new MS.Mega(); await eng.init(ctx, g); eng.load(megaBy[sp.name]); }
      else {
        eng = new MS.Engine({ dspUrl: '../engine/dsp.js' });
        await eng.init(ctx, g);
        eng.setAll(baseValues(byName[sp.name])); eng.syncMatrixFromParams();
      }
      engines.push(eng);
    }
    var id = 0;
    engines.forEach(function (eng, i) {
      specs[i].notes.forEach(function (n) { var k = ++id; eng.noteOnAt(n[0], n[1], n[2], k); eng.noteOffAt(n[0], n[3], k); });
    });
    // The worklets take their messages before the render starts; settle (ms) also lets the racks shut the effects a
    // sound leaves off, which they do once each tail has had time to ring out (up to 6 s for the delay).
    await wait(settle || 80);
    var t0 = performance.now();
    var out = await ctx.startRendering();
    var wall = performance.now() - t0;
    var c = [0, 1, 2, 3].map(function (i) { return out.getChannelData(i); });
    var i0 = Math.round(from * SR), i1 = Math.round(to * SR), ms = 0, peak = 0;
    for (var i = 0; i < c[0].length; i++) { var p = Math.max(Math.abs(c[0][i]), Math.abs(c[1][i])); if (p > peak) peak = p; }
    for (i = i0; i < i1; i++) ms += c[2][i] * c[2][i] + c[3][i] * c[3][i];
    ms /= Math.max(1, i1 - i0);
    // The loudest 400 ms (BS.1770 momentary loudness, 100 ms hop): a pluck is judged by its attack and a slow pad by
    // where it arrives, which is how each is heard; the mean over the whole note reads a pluck far quieter than it sounds.
    var W = Math.round(0.4 * SR), H = Math.round(0.1 * SR), best = 0;
    for (var a0 = i0; a0 + W <= i1; a0 += H) {
      var m = 0; for (i = a0; i < a0 + W; i++) m += c[2][i] * c[2][i] + c[3][i] * c[3][i];
      if (m / W > best) best = m / W;
    }
    return { lufs: -0.691 + 10 * Math.log10(ms + 1e-12), mom: -0.691 + 10 * Math.log10(best + 1e-12), peak: peak, peakDb: 20 * Math.log10(peak + 1e-9), wall: wall, secs: secs };
  };
})();
