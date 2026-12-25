/* mõdKeys music logic: pure functions, no DOM. Loaded as a script in the browser
   (adds to window.MK) and with require() in the tests (test/music.test.js). */
(function (root) {
  var LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  var EPS = 1e-9;

  function midi(name) {
    var m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
    if (!m) throw new Error("Unknown pitch " + name);
    return LETTER[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (parseInt(m[3], 10) + 1) * 12;
  }
  function name(m) { return NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); }

  var DUR = [[4, "w"], [3, "hd"], [2, "h"], [1.5, "qd"], [1, "q"], [0.75, "8d"], [0.5, "8"], [0.25, "16"]];
  function durCode(beats) {
    for (var i = 0; i < DUR.length; i++) if (Math.abs(DUR[i][0] - beats) < EPS) return DUR[i][1];
    throw new Error("No note value for " + beats + " beats");
  }

  function barBeats(song) { return song.time[0] * 4 / song.time[1]; }

  var SCORE_TICKS = 96;
  function editionBars(song, hand) {
    var start = 0, index = 0;
    return song.edition.lengths.map(function (ticks, barIndex) {
      var len = ticks / SCORE_TICKS, groups = song[hand][barIndex];
      var notes = groups ? groups.split(" ").map(function (group) {
        var fields = group.split(":"), names = fields[4].split("+");
        var at = start + Number(fields[1]) / SCORE_TICKS, grace = Number(fields[5] || 0) / SCORE_TICKS;
        var length = Number(fields[2]) / SCORE_TICKS;
        return { start: at, beats: length, value: fields[3], voice: Number(fields[0]), grace: grace,
          playStart: Math.max(0, at + grace / 2), playBeats: grace ? length / 2 : length,
          names: names, keys: names.map(midi), rest: false, i: index++ };
      }) : [];
      var bar = { start: start, len: len, notes: notes };
      start += len;
      return bar;
    });
  }

  // The slice of a published edition that matches the tune: bars from..to, moved by
  // `shift` semitones, plus an optional closing bar.
  var FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
  function moveGroups(text, shift, flat) {
    if (!text || !shift) return text;
    return text.split(" ").map(function (group) {
      var f = group.split(":");
      f[4] = f[4].split("+").map(function (p) {
        var m = midi(p) + shift;
        return (flat ? FLATS : NAMES)[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
      }).join("+");
      return f.join(":");
    }).join(" ");
  }
  function cutEdition(edition, x) {
    var from = x.from || 0, to = x.to || edition.lengths.length;
    var out = {}; for (var k in edition) out[k] = edition[k];
    out.lengths = edition.lengths.slice(from, to);
    out.rh = edition.rh.slice(from, to); out.lh = edition.lh.slice(from, to);
    if (x.end) { out.lengths.push(x.end.len); out.rh.push(x.end.rh); out.lh.push(x.end.lh); }
    ["rh", "lh"].forEach(function (h) { out[h] = out[h].map(function (g) { return moveGroups(g, x.shift, x.flat); }); });
    if (x.note) out.credit = edition.credit + " · " + x.note;
    return out;
  }

  // One hand's notes cut into bars. Each note: {start, beats, keys:[midi], names:[str], rest, i}
  // (i = its index in the hand's list). A note may not cross a bar line.
  function bars(song, hand) {
    if (song.score) return song[hand] ? editionBars(song, hand) : [];
    var list = song[hand] || [], full = barBeats(song), out = [], t = 0;
    var barStart = 0, barLen = song.pickup || full, cur = { start: 0, len: barLen, notes: [] };
    list.forEach(function (n, i) {
      var pitches = n[0], beats = n[1], rest = pitches === "r";
      var names = rest ? [] : (Array.isArray(pitches) ? pitches : [pitches]);
      if (t + beats > barStart + barLen + EPS) throw new Error(song.id + " " + hand + ": note " + (i + 1) + " crosses a bar line");
      cur.notes.push({ start: t, beats: beats, keys: names.map(midi), names: names, rest: rest, i: i });
      t += beats;
      if (Math.abs(t - (barStart + barLen)) < EPS) {
        out.push(cur); barStart = t; barLen = full; cur = { start: t, len: full, notes: [] };
      }
    });
    if (cur.notes.length) out.push(cur);
    return out;
  }

  // Everything to play, in time order: each onset where at least one key is struck,
  // across the chosen hands. {t, midis:[sorted], refs:[{hand, i}], idx}
  function moments(song, hands) {
    var map = {};
    hands.forEach(function (hand) {
      if (!song[hand]) return;
      bars(song, hand).forEach(function (b) {
        b.notes.forEach(function (n) {
          if (n.rest) return;
          var at = song.score ? n.playStart : n.start;
          var k = at.toFixed(6);
          var m = map[k] || (map[k] = { t: at, midis: [], refs: [] });
          n.keys.forEach(function (x) { if (m.midis.indexOf(x) < 0) m.midis.push(x); });
          m.refs.push({ hand: hand, i: n.i, beats: song.score ? n.playBeats : n.beats, keys: n.keys });
        });
      });
    });
    var list = Object.keys(map).map(function (k) { return map[k]; });
    list.sort(function (a, b) { return a.t - b.t; });
    list.forEach(function (m, idx) { m.midis.sort(function (a, b) { return a - b; }); m.idx = idx; });
    return list;
  }

  function songBeats(song) {
    if (song.score) return song.edition.lengths.reduce(function (sum, ticks) { return sum + ticks; }, 0) / SCORE_TICKS;
    var s = 0; (song.rh || []).forEach(function (n) { s += n[1]; }); return s;
  }

  // The owner's rule, checked in this order.
  function stars(r) {
    if (r.misses === 0) return 5;
    if (r.misses === 1) return 4;
    if (r.misses <= 4) return 3;
    if (r.total && r.firstTry / r.total >= 0.5) return 2;
    return 1;
  }

  // Through the mic a detector can report a note an octave off: accept the right
  // letter in the written octave or one either side. Screen and MIDI are exact.
  function matchMic(want, heard) {
    for (var i = 0; i < want.length; i++) {
      var d = heard - want[i];
      if (d % 12 === 0 && Math.abs(d) <= 12) return true;
    }
    return false;
  }
  function matchExact(want, held) {
    for (var i = 0; i < want.length; i++) if (!held.has(want[i])) return false;
    return true;
  }

  // offset in beats, played minus written
  function timing(off) {
    var a = Math.abs(off);
    if (a <= 0.125 + EPS) return "on";
    if (a <= 0.25 + EPS) return off < 0 ? "early" : "late";
    return "miss";
  }


  // ───────────── chords ─────────────
  // Reads plain symbols (C, Am, G7, Fmaj7, Bdim, Esus4, D/F#) and iReal Pro's
  // shorthand (C-7, F^7, Bh7, Eo7, G7b9, C69). Extensions above the 7th are left
  // out: a child's hand plays the chord, the 9ths and 13ths can wait.
  var ORDER = "CDEFGAB";
  function pcOf(n) { return ((LETTER[n[0]] + (n[1] === "#" ? 1 : n[1] === "b" ? -1 : 0)) % 12 + 12) % 12; }
  function chord(sym) {
    var m = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(String(sym || "").trim());
    if (!m) return null;
    var q = m[2], tones = [[0, 1]];
    var half = /^(h|ø|m7b5|-7b5|mi7b5|min7b5)/.test(q), dim = !half && /^(o|°|dim)/.test(q);
    var minor = half || dim || /^(m(?!aj)|-|min|mi(?!n))/.test(q);
    var aug = /^(\+|aug)/.test(q) || /#5/.test(q);
    var maj7 = /(\^|maj|Δ|ma7|M7)/.test(q.replace(/^(-|m(?!aj)|min)/, ""));
    var has7 = /7|9|11|13|alt/.test(q), six = !has7 && /6/.test(q), sus = /sus/.test(q), power = q === "5";
    if (power) return { root: m[1], pc: pcOf(m[1]), bass: m[3] || null, tones: [[0, 1], [7, 5]], sym: sym };
    tones.push(sus ? (/sus2/.test(q) ? [2, 2] : [5, 4]) : [minor ? 3 : 4, 3]);
    tones.push([half || dim || /b5/.test(q) ? 6 : aug ? 8 : 7, 5]);
    if (half) tones.push([10, 7]);
    else if (dim && has7) tones.push([9, 7]);
    else if (maj7) tones.push([11, 7]);
    else if (has7) tones.push([10, 7]);
    else if (six) tones.push([9, 6]);
    return { root: m[1], pc: pcOf(m[1]), bass: m[3] || null, tones: tones, sym: sym };
  }
  // How a symbol is shown: Am7, Fmaj7, Bm7♭5, E°7.
  function chordLabel(sym) {
    var m = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(String(sym || "").trim());
    if (!m) return String(sym || "");
    var q = m[2].replace(/^-\^/, "mmaj").replace(/^-/, "m").replace(/^\^/, "maj").replace(/^h7?/, "m7b5").replace(/^o/, "°").replace(/^\+/, "+");
    if (q === "maj") q = "maj7";
    var acc = function (x) { return x.replace(/([A-G])#/g, "$1♯").replace(/([A-G])b/g, "$1♭").replace(/b(\d)/g, "♭$1").replace(/#(\d)/g, "♯$1"); };
    return acc(m[1]) + acc(q) + (m[3] ? "/" + acc(m[3]) : "");
  }
  // Name a pitch as a degree of a root: the 3rd of Ab is C, of E is G#.
  function spell(m, rootName, deg) {
    var letter = ORDER[(ORDER.indexOf(rootName[0]) + deg - 1) % 7];
    for (var oct = Math.floor(m / 12) - 2; oct <= Math.floor(m / 12); oct++) {
      var d = m - (LETTER[letter] + (oct + 1) * 12);
      if (d >= -1 && d <= 1) return letter + (d === 1 ? "#" : d === -1 ? "b" : "") + oct;
    }
    return name(m);
  }

  // Note values a length can be written with, longest first (no ties).
  var VALUES = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25];
  function parts(len) {
    var out = [];
    while (len > EPS) { var v = VALUES.filter(function (x) { return x <= len + EPS; })[0]; if (!v) break; out.push(v); len -= v; }
    return out;
  }

  // A song's chords, from its `ch` line ("C | C G | F - ..."; "-" = no chord), as
  // spans of time: [{t, len, sym}] (sym null for silence). Two chords in a bar of
  // three beats split 2 + 1, three in a bar of four split 2 + 1 + 1, else evenly.
  function chordSpans(song) {
    if (!song.ch) return [];
    var bs = bars(song, "rh"), cb = song.ch.split("|"), out = [];
    if (cb.length !== bs.length) throw new Error(song.id + ": " + cb.length + " chord bars for " + bs.length + " bars");
    bs.forEach(function (b, i) {
      var len = b.notes.reduce(function (a, n) { return a + n.beats; }, 0);
      var syms = cb[i].trim().split(/\s+/), n = syms.length, lens;
      if (n === 1) lens = [len];
      else if (n === 2 && Math.abs(len - 3) < EPS && song.time[1] !== 8) lens = [2, 1];
      else if (n === 3 && Math.abs(len - 4) < EPS) lens = [2, 1, 1];
      else lens = syms.map(function () { return len / n; });
      var t = b.start;
      syms.forEach(function (sy, k) {
        if (sy !== "-" && !chord(sy)) throw new Error(song.id + ": can't read chord " + sy);
        out.push({ t: t, len: lens[k], sym: sy === "-" ? null : sy }); t += lens[k];
      });
    });
    return out;
  }
  function chordAt(spans, t) { for (var i = spans.length - 1; i >= 0; i--) if (spans[i].t <= t + EPS) return spans[i]; return null; }

  // Where a chord's bass sits: its root (or slash note) between F2 and E3.
  function bassOf(c) { var nm = c.bass || c.root, pc = pcOf(nm), m = 41 + ((pc - 5 + 12) % 12); return { m: m, name: spell(m, nm, 1) }; }
  function toneNote(c, rootMidi, k, up) {   // chord tone k (0 root, 1 third, 2 fifth, 3 seventh) above rootMidi
    var t = c.tones[Math.min(k, c.tones.length - 1)], m = rootMidi + t[0] + (up || 0);
    return [spell(m, c.root, t[1]), m];
  }
  // A close chord for the right hand, near the last one (charts have no tune to play).
  function voicing(c, prevLow) {
    var best = null;
    for (var inv = 0; inv < c.tones.length; inv++) {
      for (var low = 55; low <= 66; low++) {
        if ((low - c.pc - c.tones[inv][0]) % 12 !== 0) continue;
        var notes = [], base = low - c.tones[inv][0];
        for (var j = 0; j < c.tones.length; j++) {
          var t = c.tones[(inv + j) % c.tones.length], m = base + t[0] + (j + inv >= c.tones.length ? 12 : 0);
          notes.push([spell(m, c.root, t[1]), m]);
        }
        var cost = Math.abs(low - (prevLow || 60));
        if (!best || cost < best.cost) best = { cost: cost, notes: notes, low: low };
      }
    }
    return best;
  }

  // ── levels: one tune, four ways to play it
  //   1 the tune                       (right hand)
  //   2 the tune + bass notes          (left hand on each chord)
  //   3 the tune + moving bass         (root, fifth, octave)
  //   4 full piano                     (harmony under the tune, broken chords below)
  // A chord chart (no tune) plays chords in the right hand instead.
  var LEVELS = [
    { n: 1, name: "Tune", tip: "Just the tune, right hand" },
    { n: 2, name: "+ Bass", tip: "The tune, and one bass note for each chord" },
    { n: 3, name: "Moving bass", tip: "The tune over a bass that walks" },
    { n: 4, name: "Arranged piano", tip: "A mõdKeys piano arrangement with harmony and accompaniment" }
  ];
  function levels(song) {
    if (song.reading) return [{ n: song.lh ? 2 : 1, name: "Read", tip: song.lh ? "Read both hands" : "Read the notes" }];
    if (song.imported) return [{ n: 1, name: "Play", tip: "The part from your file" }];
    if (song.edition) return LEVELS.slice(0, 3).concat([{ n: 4, name: "Full piano", tip: "Play the published score for both hands" }]);
    if (song.ch) return LEVELS;
    // no chords (a scale, a tune doubled in octaves): the tune, then both hands
    return song.lh ? [LEVELS[0], { n: 2, name: "Both hands", tip: "Both hands together" }] : [LEVELS[0]];
  }

  function arrange(song, level) {
    var out = {}; for (var k in song) out[k] = song[k];
    if (song.imported) { out.score = true; out.level = level; out.spans = []; return out; }   // a file's part, as written
    if (level === 4 && song.edition) {
      var edition = song.excerpt ? cutEdition(song.edition, song.excerpt) : song.edition;
      out.edition = edition;
      out.time = edition.time; out.tempo = edition.tempo; out.rh = edition.rh; out.lh = edition.lh;
      out.score = true; out.level = level; out.spans = [];
      delete out.pickup;
      return out;
    }
    var spans = chordSpans(song);
    out.spans = spans; out.level = level;
    if (song.chart) out.rh = chartChords(spans);
    if (level <= 1) { delete out.lh; return out; }
    if (level === 2 && song.lh) return out;
    if (!spans.length) return out;
    var lh = [], triple = song.time[1] === 8, lastI = -1;
    spans.forEach(function (sp, i) { if (sp.sym) lastI = i; });
    spans.forEach(function (sp, si) {
      if (!sp.sym) { parts(sp.len).forEach(function (v) { lh.push(["r", v]); }); return; }
      var c = chord(sp.sym), b = bassOf(c), R = b.m - (c.bass ? (pcOf(c.bass) - c.pc + 12) % 12 : 0);
      if (R < 36) R += 12;
      var root = [b.name, b.m], fifth = toneNote(c, R, 2), oct = [spell(R + 12, c.root, 1), R + 12], third = toneNote(c, R, 1);
      var pat;
      if (level === 2) pat = parts(sp.len).map(function (v) { return [root, v]; });
      // the last chord is held, so the tune ends where it should: the root at level 3,
      // root and fifth together at level 4
      else if (si === lastI) pat = parts(sp.len).map(function (v) { return [level >= 4 ? [[root[0], fifth[0]]] : root, v]; });
      else if (level === 3) {
        var L = sp.len;
        if (Math.abs(L - 4) < EPS) pat = [[root, 1], [fifth, 1], [oct, 1], [fifth, 1]];
        else if (Math.abs(L - 3) < EPS) pat = triple ? [[root, 1], [fifth, .5], [oct, 1], [fifth, .5]] : [[root, 1], [fifth, 1], [oct, 1]];
        else if (Math.abs(L - 2) < EPS) pat = [[root, 1], [fifth, 1]];
        else if (Math.abs(L - 1.5) < EPS) pat = [[root, 1], [fifth, .5]];
        else pat = parts(L).map(function (v, i) { return [i % 2 ? fifth : root, v]; });
      } else {
        // broken chord (low, high, middle, high); a boogie walks up the chord and back
        var six = [spell(R + 9, c.root, 6), R + 9], sev = toneNote(c, R, 3);
        var cyc = song.boogie ? [root, third, fifth, six, sev, six, fifth, third] : [root, fifth, third, fifth], n = Math.round(sp.len / 0.5);
        if (Math.abs(n * 0.5 - sp.len) > EPS) pat = parts(sp.len).map(function (v) { return [root, v]; });
        else { pat = []; for (var i = 0; i < n; i++) pat.push([cyc[i % cyc.length], .5]); }
      }
      pat.forEach(function (p) { lh.push([Array.isArray(p[0][0]) ? p[0][0] : p[0][0], p[1]]); });
    });
    out.lh = lh;
    if (level >= 4 && !song.chart) out.rh = harmonise(song, spans);
    return out;
  }
  function chartChords(spans) {
    var rh = [], low = 60;
    spans.forEach(function (sp) {
      if (!sp.sym) { parts(sp.len).forEach(function (v) { rh.push(["r", v]); }); return; }
      var v = voicing(chord(sp.sym), low); low = v.low;
      var names = v.notes.map(function (x) { return x[0]; });
      parts(sp.len).forEach(function (d) { rh.push([names, d]); });
    });
    return rh;
  }
  // Full piano: on the strong beats (each bar's first, the middle of a bar of four,
  // and wherever the chord changes), add a chord tone a third or sixth below the
  // tune, else a fourth. Notes outside the chord stay alone.
  var BELOW = [3, 4, 8, 9, 5];
  function harmonise(song, spans) {
    var t = 0, full = barBeats(song), pk = song.pickup || 0;
    return song.rh.map(function (n) {
      var at = t; t += n[1];
      if (n[0] === "r" || Array.isArray(n[0]) || n[1] < 1 - EPS) return n;
      var inBar = ((at - pk) % full + full) % full, sp = chordAt(spans, at);
      var strong = inBar < EPS || (full === 4 && Math.abs(inBar - 2) < EPS) || (sp && Math.abs(sp.t - at) < EPS);
      if (!strong || !sp || !sp.sym) return n;
      var c = chord(sp.sym), mel = midi(n[0]), pcs = c.tones.map(function (x) { return (c.pc + x[0]) % 12; });
      if (pcs.indexOf(mel % 12) < 0) return n;
      for (var bi = 0; bi < BELOW.length; bi++) {
        var h = mel - BELOW[bi], k = pcs.indexOf(((h % 12) + 12) % 12);
        if (k >= 0 && h >= 55) return [[spell(h, c.root, c.tones[k][1]), n[0]], n[1]];
      }
      return n;
    });
  }

  // ───────────── scales (the same list as mõdRïff's) ─────────────
  var SCALES = [
    ["major", "Major", "1 2 3 4 5 6 7"], ["minor", "Minor", "1 2 b3 4 5 b6 b7"],
    ["dorian", "Dorian", "1 2 b3 4 5 6 b7"], ["phrygian", "Phrygian", "1 b2 b3 4 5 b6 b7"],
    ["lydian", "Lydian", "1 2 3 #4 5 6 7"], ["mixolydian", "Mixolydian", "1 2 3 4 5 6 b7"],
    ["locrian", "Locrian", "1 b2 b3 4 b5 b6 b7"], ["harmonic_minor", "Harmonic Minor", "1 2 b3 4 5 b6 7"],
    ["hijaz", "Hijaz", "1 b2 3 4 5 b6 b7"], ["major_pent", "Major Pentatonic", "1 2 3 5 6"],
    ["minor_pent", "Minor Pentatonic", "1 b3 4 5 b7"], ["blues", "Blues", "1 b3 4 b5 5 b7"],
    ["double_harmonic", "Double Harmonic", "1 b2 3 4 5 b6 7"], ["whole_tone", "Whole Tone", "1 2 3 #4 #5 #6"],
    ["diminished", "Diminished (W–H)", "1 2 b3 4 b5 b6 6 7"], ["gong", "Gong (Chinese Major)", "1 2 3 5 6"],
    ["yu", "Yu (Chinese Minor)", "1 b3 4 5 b7"], ["hirajoshi", "Hirajōshi", "1 2 b3 5 b6"],
    ["in_scale", "In (Miyako-bushi)", "1 b2 4 5 b6"], ["bhairav", "Rāg Bhairav", "1 b2 3 4 5 b6 7"],
    ["todi", "Rāg Todi", "1 b2 b3 #4 5 b6 7"], ["yaman", "Rāg Yaman", "1 2 3 #4 5 6 7"],
    ["kafi", "Rāg Kāfī", "1 2 b3 4 5 6 b7"], ["asavari", "Rāg Āsāvarī", "1 2 b3 4 5 b6 b7"],
    ["shivaranjani", "Rāg Shivranjani", "1 2 b3 5 6"], ["african_hex", "African Hexatonic", "1 b2 3 4 5 b6"],
    ["prometheus", "Prometheus", "1 2 3 #4 5 b7"], ["aug_hex", "Augmented", "1 b3 3 5 #5 7"],
    ["persian", "Persian", "1 b2 3 4 b5 b6 7"], ["egyptian", "Egyptian", "1 2 4 5 b7"],
    ["pelog", "Pelog", "1 b2 b3 5 b6"], ["hungarian_minor", "Hungarian Minor", "1 2 b3 #4 5 b6 7"],
    ["romanian_minor", "Romanian Minor", "1 2 b3 #4 5 6 b7"], ["algerian", "Algerian", "1 2 b3 #4 5 b6 7"],
    ["enigmatic", "Enigmatic", "1 b2 3 #4 #5 #6 7"], ["spanish8", "Spanish 8-Tone", "1 b2 b3 3 4 b5 b6 b7"]
  ].map(function (s) { return { id: s[0], label: s[1], deg: s[2] }; });
  var DEG = { 1: 0, 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11 };
  // [{deg: "b3", semis: 3, n: 3}] for a scale
  function scaleSteps(sc) {
    return sc.deg.split(" ").map(function (d) {
      var a = /^([b#]*)(\d)$/.exec(d), n = +a[2], off = (a[1].match(/#/g) || []).length - (a[1].match(/b/g) || []).length;
      return { deg: d, n: n, semis: DEG[n] + off };
    });
  }
  // A scale as a tune: up an octave and back down in quarter notes, both hands an
  // octave apart, the last note held to the end of the bar.
  var ROOTS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
  function scaleSong(rootName, sc) {
    var pc = pcOf(rootName), base = 60 + pc - (pc > 5 ? 12 : 0), steps = scaleSteps(sc);
    var up = steps.map(function (s) { return spell(base + s.semis, rootName, s.n); });
    up.push(spell(base + 12, rootName, 1));
    var line = up.concat(up.slice(0, -1).reverse());
    var rh = line.map(function (n) { return [n, 1]; }), r = line.length % 4;
    if (r) rh[rh.length - 1][1] = 1 + (4 - r);
    var lh = rh.map(function (n) { var m = /^([A-G][#b]?)(\d)$/.exec(n[0]); return [m[1] + (+m[2] - 1), n[1]]; });
    return { id: "scale-" + rootName + "-" + sc.id, title: rootName.replace("b", "♭").replace("#", "♯") + " " + sc.label, by: "Scale · " + sc.deg.replace(/b/g, "♭").replace(/#/g, "♯"),
      time: [4, 4], tempo: 88, rh: rh, lh: lh, scale: true, tonic: pc };
  }

  // The tune's key note, as a pitch class (0 = C), so the keys' colours can be locked
  // to it. A chart says its key; a scale is its root; a tune ends on its home chord,
  // so the last chord of its `ch` line; failing that its last bass note, or tune note.
  function tonic(song) {
    if (!song) return 0;
    if (song.tonic != null) return song.tonic;
    var k = /^([A-G][#b]?)/.exec(song.key || "");
    if (k) return pcOf(k[1]);
    var syms = String(song.ch || "").split(/[\s|]+/).filter(function (x) { return x && x !== "-" && chord(x); });
    if (syms.length) return chord(syms[syms.length - 1]).pc;
    var parts = [song.lh, song.rh];
    for (var p = 0; p < parts.length; p++) {
      var notes = (parts[p] || []).filter(function (n) { return n[0] !== "r"; });
      if (notes.length) { var last = notes[notes.length - 1][0]; return midi(Array.isArray(last) ? last[0] : last) % 12; }
    }
    return 0;
  }

  var api = { tonic: tonic, midi: midi, name: name, durCode: durCode, barBeats: barBeats, bars: bars, moments: moments,
    songBeats: songBeats, stars: stars, matchMic: matchMic, matchExact: matchExact, timing: timing,
    chord: chord, chordLabel: chordLabel, spell: spell, parts: parts, chordSpans: chordSpans, chordAt: chordAt, arrange: arrange,
    levels: levels, LEVELS: LEVELS, SCALES: SCALES, ROOTS: ROOTS, scaleSteps: scaleSteps, scaleSong: scaleSong, pcOf: pcOf };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else { root.MK = root.MK || {}; for (var k in api) root.MK[k] = api[k]; }
})(this);
