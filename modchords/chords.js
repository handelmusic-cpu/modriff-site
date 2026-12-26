/* mõdChörds: the theory and the timing, with no page and no sound in it (test/chords.test.js runs it under node).
 *
 * The idea: a piano whose keys are chords. The white keys are the seven chords of the key you are in, plus the
 * first again at the top. The black keys, in the gaps between them, are the chords borrowed from outside. Every one
 * of the twelve roots therefore has a key, in order, like a keyboard. A flavour (7th, sus4…) applies to whatever you
 * press, and Flip swaps major and minor, which is also how you reach the chords that lead somewhere (V of vi).
 *
 * A kept chord is stored as its place in the key, never as notes, so changing the key or the mode moves the whole
 * progression: { d: 0-7 } a white key or { s: 1-11 } a black one (semitones above the key note),
 * e: the flavour's id, f: 1 when flipped, b: its length in beats.
 *
 * Chord tables, names and voice leading are mod-core's (modSuite packages/mod-core, copied by build/sync-apps.sh). */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./mod-core.js'));
  else root.ModChords = make(root.ModCore);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (M) {
  'use strict';
  // The seven-note modes with a chord table. A pentatonic has too few white keys to be a keyboard.
  var MODES = [['major', 'Major'], ['minor', 'Minor'], ['dorian', 'Dorian'], ['mixolydian', 'Mixolydian'],
    ['lydian', 'Lydian'], ['phrygian', 'Phrygian'], ['harmonic_minor', 'Harmonic minor'], ['hijaz', 'Hijaz'], ['locrian', 'Locrian']];
  var FLAVOURS = [['', 'Triad'], ['6', '6'], ['7', '7'], ['b7', '♭7'], ['9', '9'], ['add9', 'add9'], ['sus2', 'sus2'], ['sus4', 'sus4']];
  // What a black key plays when mõdRïff's borrowed chords have nothing on that root: the ♭II as a major chord,
  // anything else as the diminished chord that passes between its neighbours.
  var OUTSIDE = { 1: '♭II', 2: 'ii°', 3: '♯ii°', 4: 'iii°', 5: 'iv°', 6: '♯iv°', 7: 'v°', 8: '♯v°', 9: 'vi°', 10: '♯vi°', 11: 'vii°' };
  var ROMAN = { i: 0, ii: 1, iii: 2, iv: 3, v: 4, vi: 5, vii: 6 };
  var mod12 = function (n) { return ((n % 12) + 12) % 12; };
  var accidentals = function (n) { return n.length - 1; };

  // C♯ or D♭? Whichever writes the scale with fewer sharps or flats; flats when they tie, as mõdRïff does.
  function tonicName(key) {
    var steps = M.MODES[key.mode].steps;
    var cost = function (t) { return steps.reduce(function (n, s, i) { return n + accidentals(M.spellDegree(t, i, s)); }, 0); };
    var flat = M.pcName(key.root, { flats: true }), sharp = M.pcName(key.root, { flats: false });
    return cost(sharp) < cost(flat) ? sharp : flat;
  }
  function keyName(key) { return tonicName(key) + ' ' + MODES.filter(function (m) { return m[0] === key.mode; })[0][1]; }

  /* The keyboard: eight white keys and the black keys between them. `after` is the white key a black one follows and
     `of`/`n` its place when two share a gap (harmonic minor, hijaz). */
  function layout(mode) {
    var steps = M.MODES[mode].steps, white = steps.map(function (s, i) { return { d: i }; }).concat([{ d: 7 }]), black = [];
    steps.forEach(function (s, i) {
      var next = i === 6 ? 12 : steps[i + 1];
      for (var k = s + 1; k < next; k++) black.push({ s: k, after: i, n: k - s - 1, of: next - s - 1 });
    });
    return { white: white, black: black };
  }

  function base(key, pos) {
    var md = M.MODES[key.mode], s = pos.d != null ? (pos.d === 7 ? 12 : md.steps[pos.d]) : pos.s;
    var d = md.steps.indexOf(s % 12), r = mod12(key.root + s);
    if (d >= 0) {   // a black key's root can be inside the new mode after a change of key: then it is that chord
      var tri = M.diatonicChords(key.root, key.mode)[d], sev = M.diatonicChords(key.root, key.mode, { sevenths: true })[d];
      return { root: r, tri: tri.ivs, sev: sev.ivs, num: tri.numeral.replace('#', '♯'), func: tri.func, deg: d, semis: s % 12, own: true };
    }
    var b = M.borrowedChords(key.root, key.mode).filter(function (c) { return c.root === r; })[0];
    var num = b ? b.numeral : OUTSIDE[s], major = num === '♭II';
    var ivs = b ? b.ivs : major ? [0, 4, 7, 11] : [0, 3, 6, 9];
    return { root: r, tri: ivs.slice(0, 3), sev: ivs, num: num, func: b ? b.func : major ? 'modal' : 'dom', deg: ROMAN[num.replace(/[♭♯°+]/g, '').toLowerCase()], semis: s, own: false };
  }

  function flip(c) {
    var toMajor = c.tri[1] === 3;
    c.sev = toMajor ? [0, 4, 7, 10] : [0, 3, 7, 10];
    c.tri = c.sev.slice(0, 3);
    c.num = c.num.replace(/[°+]/g, '').replace(/[iv]+/i, function (n) { return toMajor ? n.toUpperCase() : n.toLowerCase(); });
    // A minor chord turned major is the dominant of the chord a fourth above it.
    c.flipped = true; if (toMajor) c.func = 'dom';
  }
  function flavour(c, e) {
    switch (e) {
      case '6': return c.tri.concat([9]);
      case '7': return c.sev.slice();
      case 'b7': return c.tri.concat([10]);
      case '9': return c.sev[3] === 9 ? c.sev.slice() : c.sev.concat([14]);   // a full diminished chord is complete as it is
      case 'add9': return c.tri.concat([14]);
      case 'sus2': return [0, 2, 7];
      case 'sus4': return [0, 5, 7];
    }
    return c.tri.slice();
  }
  var LETTER = { 0: 0, 2: 1, 3: 2, 4: 2, 5: 3, 6: 4, 7: 4, 8: 4, 9: 5, 10: 6, 11: 6, 14: 1 };

  function chordAt(key, pos) {
    var c = base(key, pos), tonic = tonicName(key);
    if (pos.f) flip(c);
    var ivs = flavour(c, pos.e || ''), name = M.spellDegree(tonic, c.deg, c.semis);
    if (accidentals(name) > 1) name = M.pcName(c.root, { flats: M.useFlats(key.root, key.mode) });   // B𝄫 is an A to a player
    var tones = {};
    ivs.forEach(function (i) {
      var n = M.spellDegree(name, LETTER[i], i);
      tones[mod12(c.root + i)] = accidentals(n) > 1 ? M.pcName(c.root + i, { flats: name.indexOf('♯') < 0 }) : n;
    });
    var fl = pos.e || '';
    return { root: c.root, ivs: ivs, sym: M.nameChord(c.root, ivs, null, name), rootName: name, tones: tones, func: c.func,
      numeral: c.num + (fl === 'b7' ? '7' : fl), own: c.own, flipped: !!c.flipped, major: c.tri[1] === 4, high: pos.d === 7 };
  }

  /* What a chord is doing, in plain words. */
  function describe(key, pos) {
    var c = chordAt(key, pos);
    if (c.flipped && c.major) {
      var d = M.MODES[key.mode].steps.indexOf(mod12(c.root + 5 - key.root));
      if (d >= 0) return 'leads to ' + chordAt(key, { d: d }).sym;
    }
    if (!c.own || c.flipped) return c.func === 'dom' ? 'passing through' : 'borrowed colour';
    return { tonic: 'home', subdom: 'moving away', dom: 'pulls home', modal: 'colour' }[c.func];
  }

  /* Notes for a chord, moving as little as possible from the last one. `close` is what the next chord is led from. */
  function voice(c, prev, opts) {
    opts = opts || {};
    // The eighth key is the first an octave up: it always starts over, higher.
    var v = c.high ? M.voiceLead(c, null, { low: 60, high: 72, center: 66 }) : M.voiceLead(c, prev, { low: 52, high: 67, center: 60 });
    var up = v.slice();
    if (opts.open) {
      if (up.length === 3) up = [up[0], up[2], up[1] + 12];
      else up.push(up.splice(up.length - 2, 1)[0] - 12);
      up.sort(function (a, b) { return a - b; });
    }
    var bass = opts.bass === false ? null : 36 + c.root;
    if (bass != null && up[0] <= bass) up = up.filter(function (n) { return n > bass; });
    return { close: v, up: up, bass: bass };
  }

  /* Rhythms: one 4-beat bar. [beat, length, part, loudness]; part is 'b' the bass, 'u' the chord, 'r' the chord
     rolled upward, or a number: that note of the chord, counted from the bottom and wrapping round. Length 0 lasts
     to the end of the chord. */
  var RHYTHMS = {
    hold: { name: 'Hold', ev: [[0, 0, 'b', .8], [0, 0, 'u', .75]] },
    roll: { name: 'Rolled', ev: [[0, 0, 'b', .8], [0, 0, 'r', .75]] },
    pulse: { name: 'Pulse', ev: [[0, 1.9, 'b', .85], [2, 1.9, 'b', .75], [0, .8, 'u', .8], [1, .8, 'u', .65], [2, .8, 'u', .72], [3, .8, 'u', .65]] },
    ballad: { name: 'Ballad', ev: [[0, 1.9, 'b', .85], [1, .9, 'u', .65], [2, 1.9, 'b', .7], [3, .9, 'u', .65]] },
    offbeat: { name: 'Offbeat', ev: [[0, .9, 'b', .85], [2, .9, 'b', .8], [.5, .3, 'u', .75], [1.5, .3, 'u', .75], [2.5, .3, 'u', .75], [3.5, .3, 'u', .75]] },
    broken: { name: 'Broken', ev: [[0, 0, 'b', .8]].concat([0, 1, 2, 3, 4, 3, 2, 1].map(function (n, i) { return [i / 2, .95, n, i % 4 ? .62 : .75]; })) },
    bossa: { name: 'Bossa', ev: [[0, 1.4, 'b', .85], [1.5, .45, 'b', .7], [2, 1.4, 'b', .8], [3.5, .45, 'b', .7], [0, .9, 'u', .7], [1.5, .9, 'u', .7], [3, .8, 'u', .7]] }
  };

  function hits(id, beats, v) {
    var out = [], put = function (m, at, len, vel) { if (m != null && len > .05) out.push({ midi: m, start: at, dur: len, vel: vel }); };
    for (var bar = 0; bar < beats; bar += 4) RHYTHMS[id].ev.forEach(function (e) {
      if (e[1] === 0 && bar) return;   // a held note is struck once, however long the chord
      var at = bar + e[0]; if (at >= beats) return;
      var len = Math.min(e[1] || beats, beats - at), n = v.up.length;
      if (e[2] === 'b') put(v.bass, at, len, e[3]);
      else if (e[2] === 'u') v.up.forEach(function (m) { put(m, at, len, e[3]); });
      else if (e[2] === 'r') v.up.forEach(function (m, i) { put(m, at + i * .07, len - i * .07, e[3]); });
      else put(v.up[e[2] % n] + 12 * Math.floor(e[2] / n), at, len, e[3]);
    });
    return out;
  }

  /* A whole progression as notes, in beats: what Play sounds and what the MIDI file holds. */
  function render(key, prog, opts) {
    var prev = null, at = 0, out = { notes: [], chords: [], beats: 0 };
    prog.forEach(function (p, i) {
      var c = chordAt(key, p), v = voice(c, prev, opts);
      prev = v.close;
      out.chords.push({ i: i, start: at, beats: p.b, chord: c, v: v });
      hits(opts.rhythm, p.b, v).forEach(function (n) { n.start += at; out.notes.push(n); });
      at += p.b;
    });
    out.beats = at;
    return out;
  }
  function midi(key, prog, opts) {
    var r = render(key, prog, opts), flat = tonicName(key).indexOf('♯') < 0;
    return M.midiFile(r.notes.map(function (n) { return { midi: n.midi, start: n.start, dur: n.dur, vel: Math.round(n.vel * 120) }; }),
      { bpm: opts.bpm, title: opts.title, key: M.keySignature(key.root, key.mode, { flats: flat }) });
  }

  var st = function (d, b, e, f) { var p = typeof d === 'object' ? { s: d.s } : { d: d }; p.b = b || 4; if (e) p.e = e; if (f) p.f = 1; return p; };
  var IDEAS = [
    { name: 'Four chords', say: 'the one everybody knows', prog: [st(0), st(4), st(5), st(3)] },
    { name: 'Slow dance', say: 'round and round', prog: [st(0), st(5), st(3), st(4)] },
    { name: 'Turnaround', say: 'jazz, coming home', prog: [st(1, 4, '9'), st(4, 4, '9'), st(0, 8, '9')] },
    { name: 'Major to minor', say: 'the fourth chord turns sad', prog: [st(0), st(2, 4, 'b7', 1), st(3), st(3, 4, '6', 1)] },
    { name: 'Roadhouse', say: 'one borrowed chord', prog: [st(0), st({ s: 10 }), st(3), st(0)] },
    { name: 'Climb', say: 'two borrowed chords up to home', prog: [st({ s: 8 }), st({ s: 10 }), st(0, 8)] },
    { name: 'Procession', say: 'eight chords, two beats each', prog: [0, 4, 5, 2, 3, 0, 3, 4].map(function (d) { return st(d, 2); }) },
    { name: 'Twelve bars', say: 'the blues', prog: [st(0, 16, 'b7'), st(3, 8, 'b7'), st(0, 8, 'b7'), st(4, 4, 'b7'), st(3, 4, 'b7'), st(0, 4, 'b7'), st(4, 4, 'b7')] }
  ];

  // Saved or pasted data, made safe: anything unknown is dropped, never guessed at.
  function clean(prog) {
    return (Array.isArray(prog) ? prog : []).filter(function (p) {
      return p && (p.d != null ? p.d >= 0 && p.d <= 7 && p.d % 1 === 0 : p.s >= 1 && p.s <= 11 && p.s % 1 === 0);
    }).slice(0, 64).map(function (p) {
      var e = FLAVOURS.some(function (x) { return x[0] === p.e; }) ? p.e : '';
      return st(p.d != null ? p.d : { s: p.s }, Math.max(1, Math.min(16, Math.round(p.b) || 4)), e, p.f);
    });
  }
  // The key a note on a real keyboard presses: its pitch is the chord's root.
  function posForNote(key, note) {
    var s = mod12(note - key.root), d = M.MODES[key.mode].steps.indexOf(s);
    return d >= 0 ? { d: d } : { s: s };
  }

  return { MODES: MODES, FLAVOURS: FLAVOURS, RHYTHMS: RHYTHMS, IDEAS: IDEAS, tonicName: tonicName, keyName: keyName, layout: layout,
    chordAt: chordAt, describe: describe, voice: voice, hits: hits, render: render, midi: midi, clean: clean, posForNote: posForNote };
});
