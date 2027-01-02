/* mod-viz.js: what makes mõdRatio a mõd suite app on modriff.com, kept apart from the app's own
 * files. build/viz/mod-viz.js is the canonical copy and viz/mod-viz.js matches it; index.html
 * loads it after app.js.
 *
 * It opens handoffs from the other apps (suite.js, SUITE.md):
 *   kind "pitchset"  { set, root, tuning } or { semitones | ratios, root, name }
 *                    -> Chord frequencies, on that chord or scale.
 *   kind "rhythm"    { lanes, bpm, beats } (+ optional set/semitones/ratios, root for the strikes)
 *                    -> Rhythm studio, on those lanes at that tempo.
 * It drives the app the way its own controls do: pitch-sets.js's pitchSets and app.js's
 * state, laneSettings, laneCount, updateRhythm are top-level names in classic scripts, so
 * they're shared with this one. One chord menu (#chord-type, #root-note) serves both modes:
 * in Pulse counts its notes voice the strikes. Tested by build/viz/viz.test.js. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var SUITE_ID = 'fromSuite';
  var LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  // Just ratios for each semitone above the root, the 5-limit ones mõdRatio's own sets use.
  var JUST = [[1, 1], [16, 15], [9, 8], [6, 5], [5, 4], [4, 3], [45, 32], [3, 2], [8, 5], [5, 3], [9, 5], [15, 8]];
  // Scale degree (0 = root letter) of each semitone, for spelling: ♭2 2 ♭3 3 4 ♯4 5 ♭6 6 ♭7 7.
  var DEGREE = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6];
  var mod = function (x, n) { return ((x % n) + n) % n; };
  var gcd = function (a, b) { while (b) { var t = b; b = a % b; a = t; } return a; };
  var clamp = function (x, lo, hi) { return Math.max(lo, Math.min(hi, x)); };

  // "C", "F#", "Gb", "B♭", or a pitch class 0–11 -> the matching option of a root <select>
  // (mõdRatio's roots are C D♭ D E♭ E F F♯ G A♭ A B♭ B, so C♯ opens as D♭).
  function rootOption(select, root) {
    var pc;
    if (typeof root === 'number' && isFinite(root)) pc = mod(Math.round(root), 12);
    else {
      var m = /^\s*([A-Ga-g])\s*([#♯b♭]*)/.exec(String(root || ''));
      if (!m) return null;
      pc = LETTER[m[1].toUpperCase()];
      for (var i = 0; i < m[2].length; i++) pc += /[#♯]/.test(m[2][i]) ? 1 : -1;
      pc = mod(pc, 12);
    }
    var opts = Array.prototype.slice.call(select.options);
    for (var j = 0; j < opts.length; j++) {
      var v = opts[j].value, p = LETTER[v[0]] + (v[1] === '♯' ? 1 : v[1] === '♭' ? -1 : 0);
      if (mod(p, 12) === pc) return v;
    }
    return null;
  }

  function reduce(list) {
    var g = list.reduce(gcd);
    return list.map(function (n) { return n / g; });
  }
  function same(a, b) {
    return a.length === b.length && a.every(function (x, i) { return x === b[i]; });
  }

  // Semitones above the root (root first) -> whole-number frequency ratios, lowest = root.
  function justRatios(semis) {
    var fr = semis.map(function (s) {
      var j = JUST[mod(s, 12)], oct = Math.floor(s / 12);
      return oct >= 0 ? [j[0] * Math.pow(2, oct), j[1]] : [j[0], j[1] * Math.pow(2, -oct)];
    });
    var den = fr.reduce(function (l, f) { return l * f[1] / gcd(l, f[1]); }, 1);
    return reduce(fr.map(function (f) { return f[0] * den / f[1]; }));
  }

  // The pitchSets id for a handed-over set: its own id, the named set with the same notes,
  // or a set made for it (added to the chord menu under "From <app>").
  function resolveSet(d, fromName) {
    if (d.set && pitchSets[d.set]) return d.set;
    var semis = null, ratios = null;
    if (Array.isArray(d.ratios) && d.ratios.length) {
      ratios = d.ratios.map(Number);
      if (!ratios.every(function (r) { return isFinite(r) && r > 0; })) throw new Error('bad ratios');
      ratios.sort(function (a, b) { return a - b; });
      if (ratios.every(Number.isInteger)) ratios = reduce(ratios);
      semis = ratios.map(function (r) { return Math.round(12 * Math.log2(r / ratios[0])); });
    } else if (Array.isArray(d.semitones) && d.semitones.length) {
      semis = d.semitones.map(function (n) { return Math.round(Number(n)); });
      if (!semis.every(isFinite)) throw new Error('bad semitones');
      if (semis.indexOf(0) < 0) semis.push(0);
      semis = semis.filter(function (s, i) { return semis.indexOf(s) === i; }).sort(function (a, b) { return a - b; });
      ratios = justRatios(semis);
    } else if (d.set) throw new Error('unknown pitch set ' + d.set);
    else return null;
    if (semis.length > 12) throw new Error('too many notes');
    for (var id in pitchSets) {
      if (id === SUITE_ID) continue;
      var s = pitchSets[id];
      if (d.ratios ? same(reduce(s.ratios.slice()), ratios) : same(s.semitones, semis)) return id;
    }
    var scale = typeof d.scale === 'boolean' ? d.scale : semis.length > 6;
    var name = d.name ? String(d.name).slice(0, 40) : '';
    pitchSets[SUITE_ID] = {
      label: name || ('From ' + (fromName || 'another mõd app')),
      ratios: ratios, semitones: semis, scale: scale,
      degrees: semis.map(function (x) { return DEGREE[mod(x, 12)] + 7 * Math.floor(x / 12); }),
      // A chord symbol's suffix runs on from the root (Cm7♭13); a word gets a space (C Hijaz).
      suffix: name ? (/[\d♭♯#]/.test(name) || name.length <= 3 ? name : ' ' + name) : (scale ? ' scale' : ' chord'),
    };
    var select = $('#chord-type'), old = select.querySelector('optgroup[data-suite]');
    if (old) old.remove();
    var group = document.createElement('optgroup');
    group.label = 'From ' + (fromName || 'another mõd app');
    group.dataset.suite = '';
    group.append(new Option(pitchSets[SUITE_ID].label, SUITE_ID));
    select.prepend(group);
    return SUITE_ID;
  }

  function change(el, type) { el.dispatchEvent(new Event(type || 'change', { bubbles: true })); }
  function setMode(mode) {
    var b = $('[data-mode="' + mode + '"]');
    if (b && b.getAttribute('aria-pressed') !== 'true') b.click();
  }

  function openPitchSet(d, fromName) {
    var id = resolveSet(d, fromName);
    if (!id) throw new Error('no pitch set');
    setMode('frequency');
    if (d.tuning === 'pure' || d.tuning === 'equal') {
      var t = $('[data-tuning="' + d.tuning + '"]');
      if (t) t.click();
    }
    choose(id, d.root);
    return state.frequency.name;
  }

  // The chord menu, for both modes: in Pulse counts its notes voice the strikes.
  function choose(id, rootName) {
    var root = rootOption($('#root-note'), rootName);
    if (root) $('#root-note').value = root;
    $('#chord-type').value = id;
    change($('#chord-type'));
  }

  function openRhythm(d, fromName) {
    var lanes = (Array.isArray(d.lanes) ? d.lanes : []).map(Number).filter(isFinite)
      .map(function (n) { return clamp(Math.round(n), 1, 64); }).slice(0, laneSettings.length);
    if (!lanes.length) throw new Error('no lanes');
    var id = resolveSet(d, fromName);
    if (id) {
      choose(id, d.root);
      var notes = $('[data-sound-mode="notes"]');
      if (notes) notes.click();
    }
    setMode('rhythm');
    laneSettings.splice.apply(laneSettings, [0, lanes.length].concat(lanes));
    laneCount.value = lanes.length;
    updateRhythm(0);
    // mõdRatio's rate is the pulse of its beat reference lane, lane 2 (lane 1 with one lane):
    // one cycle is that many beats. The sender's cycle is `beats` beats at `bpm`, so scale
    // to keep the cycle's length.
    var bpm = Number(d.bpm), shown = '';
    if (isFinite(bpm) && bpm > 0) {
      var ref = lanes.length > 1 ? 1 : 0, base = lanes[ref];
      var beats = Number(d.beats) > 0 ? Number(d.beats) : base;
      $('#beat-lane').value = String(ref);
      change($('#beat-lane'));
      $('#rate-unit').value = '60';
      change($('#rate-unit'));
      var tempo = $('#tempo');
      tempo.value = String(Number((bpm * base / beats).toPrecision(7)));
      change(tempo);
      shown = ' at ' + Math.round(bpm) + ' BPM';
    }
    return lanes.join(':') + shown;
  }

  function toast(text) {
    var t = $('.mod-viz-toast');
    if (!t) {
      t = document.createElement('div');
      t.className = 'mod-viz-toast';
      t.setAttribute('role', 'status');
      document.body.append(t);
    }
    t.textContent = text;
    t.classList.add('is-shown');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.classList.remove('is-shown'); }, 5000);
  }

  function openHandoff() {
    if (!window.ModSuite) return;
    var item = ModSuite.receive();
    if (!item) return;
    var from = item.fromName ? ' from ' + item.fromName : '';
    try {
      var d = item.data || {}, what;
      if (item.kind === 'pitchset') what = openPitchSet(d, item.fromName);
      else if (item.kind === 'rhythm') what = openRhythm(d, item.fromName);
      else { toast('mõdRatio can’t open ' + item.kind + from + '. It takes chords, scales and rhythms.'); return; }
      toast('Opened' + from + ': ' + (item.title || what));
    } catch (e) {
      console.error('mõdRatio handoff', e);
      toast('Couldn’t open that link' + from + '.');
    }
  }

  openHandoff();
  window.addEventListener('hashchange', openHandoff);
})();

// No zoom on a tap. The page zoomed in by itself two ways on a phone: a double tap on anything
// but a button (text, a panel, the page background), and iOS zooming in on any text field under
// 16px the moment it takes focus. touch-action:manipulation on <html> switches double-tap zoom
// off everywhere (it applies to every element under it) without taking away scrolling or pinch;
// while a field has focus the scale is capped where it already is, then let go after blur.
// Two fingers landing on a control (a chord with two thumbs) are not read as a pinch. Pinch on
// text and pictures still zooms: on a phone that is the way to bigger type. mõdRïff does the same.
(function () {
  var html = document.documentElement;
  html.style.touchAction = 'manipulation';
  var meta = document.querySelector('meta[name="viewport"]');
  if (!meta) return;
  var base = meta.getAttribute('content') || '', timer = 0;
  var FIELD = 'input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=button])' +
    ':not([type=submit]):not([type=reset]):not([type=color]):not([type=file]),select,textarea,[contenteditable]:not([contenteditable=false])';
  function isField(t) { return !!(t && t.closest && t.closest(FIELD)); }
  document.addEventListener('focusin', function (e) {
    if (!isField(e.target)) return;
    clearTimeout(timer);
    var s = (window.visualViewport && window.visualViewport.scale) || 1;
    meta.setAttribute('content', base + ', maximum-scale=' + Math.max(1, s).toFixed(3));
  });
  document.addEventListener('focusout', function () {
    clearTimeout(timer);
    timer = setTimeout(function () { if (!isField(document.activeElement)) meta.setAttribute('content', base); }, 250);
  });
  var CONTROL = 'button,input,select,textarea,label,summary,[onclick],[role=button],[role=slider],[role=tab],[draggable=true]';
  ['gesturestart', 'gesturechange'].forEach(function (n) {
    document.addEventListener(n, function (e) {
      // Already zoomed in: let it through anywhere, or a screen full of controls has no way back out.
      if (window.visualViewport && window.visualViewport.scale > 1.01) return;
      var t = e.target;
      if (t && t.closest && t.closest(CONTROL)) e.preventDefault();
    }, { passive: false });
  });
})();
