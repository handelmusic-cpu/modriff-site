/* mõdKeys practice logic: pure functions, no DOM. What makes practising work, apart from
   the tune itself: which finger goes where, which bars are still shaky, the steps of a
   drill, new pieces to read, the day's plan, the streak, and the name of a chord held down.
   In the browser it adds to window.MK (after music.js); in the tests it is require()d
   (test/practice.test.js). */
(function (root) {
  "use strict";
  var node = typeof module !== "undefined" && module.exports;
  var MK = node ? require("./music.js") : root.MK;
  var EPS = 1e-6;
  function black(m) { return [1, 3, 6, 8, 10].indexOf(((m % 12) + 12) % 12) >= 0; }

  // ───────────── finger numbers ─────────────
  // How far apart two fingers sit, in semitones, from the published ergonomic model by
  // Parncutt and others (1997): [least possible, least comfortable, least relaxed, most
  // relaxed, most comfortable, most possible]. Below zero, the thumb passes under.
  var SPAN = {
    12: [-5, -3, 1, 5, 8, 10], 13: [-4, -2, 3, 7, 10, 12], 14: [-3, -1, 5, 9, 12, 14], 15: [-1, 1, 7, 10, 13, 15],
    23: [1, 1, 1, 2, 3, 5], 24: [1, 1, 3, 4, 5, 7], 25: [2, 2, 5, 6, 8, 10],
    34: [1, 1, 1, 2, 2, 4], 35: [1, 1, 3, 4, 5, 7], 45: [1, 1, 1, 2, 3, 5]
  };
  // Beyond this a hand simply moves, and one leap is much like another.
  var LEAP = 14;
  function reach(f, x, g, y, together) {
    if (Math.abs(x - y) < EPS) return f === g ? 0 : 3;
    if (f === g) return together ? 99 : Math.min(LEAP, 7 + Math.abs(x - y) * 0.3);
    var d = f < g ? y - x : x - y, s = SPAN[Math.min(f, g) * 10 + Math.max(f, g)], c = 0;
    if (d > s[3]) c += Math.min(d, s[4]) - s[3];
    if (d > s[4]) c += (Math.min(d, s[5]) - s[4]) * 2;
    if (d > s[5]) c += 8;
    if (d < s[2]) c += s[2] - Math.max(d, s[1]);
    if (d < s[1]) c += (s[1] - Math.max(d, s[0])) * 2;
    if (d < s[0]) c += 8;
    if (d < 0) c += 1;
    return together ? c : Math.min(LEAP, c);
  }
  // every way to pick k rising fingers out of five
  function picks(k) {
    var out = [];
    (function go(from, got) { if (got.length === k) { out.push(got); return; } for (var f = from; f <= 5; f++) go(f + 1, got.concat(f)); })(1, []);
    return out;
  }
  // groups: the keys struck together by one hand, in order ([[60], [62], [60, 64]] ...).
  // Gives back one {midi: finger} a group: the cheapest path through the whole line, so a
  // finger is chosen for what comes next, too. A handful of more than five keys gets {}.
  function fingers(groups, hand) {
    var out = groups.map(function () { return {}; }), sign = hand === "lh" ? -1 : 1;
    var start = 0;
    while (start < groups.length) {
      while (start < groups.length && (groups[start].length > 5 || !groups[start].length)) start++;
      var end = start; while (end < groups.length && groups[end].length && groups[end].length <= 5) end++;
      if (end > start) line(start, end);
      start = end;
    }
    return out;
    function line(a, b) {
      var cols = [], prev = null;
      for (var i = a; i < b; i++) {
        var xs = groups[i].map(function (m) { return m * sign; }).sort(function (p, q) { return p - q; });
        var col = picks(xs.length).map(function (fs) {
          var own = 0;
          fs.forEach(function (f, k) {
            if (black(xs[k] * sign)) own += f === 1 ? 2.5 : f === 5 ? 1 : 0;
            if (f === 4) own += 0.4; else if (f === 5) own += 0.2;
            if (k) own += reach(fs[k - 1], xs[k - 1], f, xs[k], true);
          });
          var best = own, from = -1;
          if (prev) {
            best = Infinity;
            prev.col.forEach(function (p, pi) {
              var c = 0, n = 0;
              prev.xs.forEach(function (px, pk) { xs.forEach(function (x, k) { c += reach(p.fs[pk], px, fs[k], x, false); n++; }); });
              c = p.cost + c / n + own;
              if (c < best - EPS) { best = c; from = pi; }
            });
          }
          return { fs: fs, cost: best, from: from };
        });
        prev = { xs: xs, col: col }; cols.push(prev);
      }
      var at = 0, lastCol = cols[cols.length - 1].col;
      lastCol.forEach(function (c, k) { if (c.cost < lastCol[at].cost - EPS) at = k; });
      for (var j = cols.length - 1; j >= 0; j--) {
        var c = cols[j].col[at], o = out[a + j];
        cols[j].xs.forEach(function (x, k) { o[x * sign] = c.fs[k]; });
        at = c.from;
      }
    }
  }
  // For a tune's moments: [{rh: {midi: finger}, lh: {...}}], one for each moment.
  function fingerMoments(moms) {
    var out = moms.map(function () { return { rh: {}, lh: {} }; });
    ["rh", "lh"].forEach(function (h) {
      var idx = [], groups = [];
      moms.forEach(function (m, i) {
        var ks = []; m.refs.forEach(function (r) { if (r.hand === h) r.keys.forEach(function (k) { if (ks.indexOf(k) < 0) ks.push(k); }); });
        if (ks.length) { idx.push(i); groups.push(ks); }
      });
      fingers(groups, h).forEach(function (f, i) { out[idx[i]][h] = f; });
    });
    return out;
  }

  // ───────────── bars, and how well each is known ─────────────
  // Which bar a beat falls in.
  function barAt(bars, t) { for (var i = bars.length - 1; i > 0; i--) if (bars[i].start <= t + EPS) return i; return 0; }
  // Mix this pass (0..1 a bar, null where nothing was played) into what is remembered.
  // The newest pass weighs most, so a bar that has come right soon looks right.
  function remember(old, pass) {
    return pass.map(function (p, i) {
      var o = old && old[i] != null ? old[i] : null;
      if (p == null) return o;
      return Math.round((o == null ? p : o * 0.35 + p * 0.65) * 100) / 100;
    });
  }
  // The passage to work on: the weakest bar and any weak ones touching it, four at the
  // most. null when every bar played is going well.
  var SHAKY = 0.8;
  function trouble(known) {
    var worst = -1;
    (known || []).forEach(function (k, i) { if (k != null && k < SHAKY && (worst < 0 || k < known[worst])) worst = i; });
    if (worst < 0) return null;
    var a = worst, b = worst, weak = function (i) { return known[i] != null && known[i] < SHAKY; };
    while (b - a < 3) { if (weak(b + 1)) b++; else if (weak(a - 1)) a--; else break; }
    return [a, b];
  }

  // ── a drill: find the notes, then keep the beat, slowly, faster, at full speed
  var DRILL = [
    { mode: "turn", speed: 1, name: "Find the notes" },
    { mode: "intime", speed: 0.6, name: "Slowly, in time" },
    { mode: "intime", speed: 0.8, name: "A bit faster" },
    { mode: "intime", speed: 1, name: "Full speed" }
  ];
  function drillPassed(r) { return r.misses <= Math.floor(r.total * 0.12); }
  // d: {step, fails}; one slip-up is let go, three goes without a pass step back down.
  function drillNext(d, r) {
    if (drillPassed(r)) return { step: d.step + 1, fails: 0, up: true, done: d.step + 1 >= DRILL.length };
    if (d.fails + 1 >= 3 && d.step > 0) return { step: d.step - 1, fails: 0, down: true };
    return { step: d.step, fails: d.fails + 1 };
  }

  // In time: offsets in beats at `tempo`, played minus written -> how it leaned.
  function lean(offs, spb) {
    if (!offs.length) return "";
    var ms = offs.reduce(function (a, b) { return a + b; }, 0) / offs.length * spb * 1000;
    return ms < -35 ? "You tend to come in early." : ms > 35 ? "You tend to come in late." : "";
  }

  // ───────────── new pieces to read ─────────────
  var READING = [
    { n: 1, name: "Five notes", tip: "C to G, moving by step" },
    { n: 2, name: "Skips", tip: "Small jumps and quicker notes" },
    { n: 3, name: "A whole octave", tip: "C to C, some in three time" },
    { n: 4, name: "Both hands", tip: "A bass note under each bar" },
    { n: 5, name: "Sharps and flats", tip: "Both hands, in new keys" }
  ];
  function rng(seed) {   // the same seed always makes the same piece, so a link to it works
    var h = 2166136261; String(seed).split("").forEach(function (c) { h = Math.imul(h ^ c.charCodeAt(0), 16777619); });
    return function () { h = (h + 0x6D2B79F5) | 0; var t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function readingPiece(level, seed) {
    var L = READING[level - 1]; if (!L) return null;
    var r = rng(level + ":" + seed), pick = function (a) { return a[Math.floor(r() * a.length)]; };
    var key = level < 5 ? "C" : pick(["G", "F", "D", "Bb"]), pc = MK.pcOf(key);
    var three = level >= 3 && r() < 0.35, beats = three ? 3 : 4;
    // the scale as notes: degree 0 is the home note
    var home = 60 + (pc > 7 ? pc - 12 : pc), steps = [0, 2, 4, 5, 7, 9, 11];
    var note = function (d) { var o = Math.floor(d / 7), i = ((d % 7) + 7) % 7; return MK.spell(home + o * 12 + steps[i], key, i + 1); };
    var top = level < 3 ? 4 : 7, leap = level === 1 ? 1 : level === 2 ? 2 : 3;
    var shapes = three
      ? [[1, 1, 1], [2, 1], [1, .5, .5, 1], [1.5, .5, 1]]
      : level === 1 ? [[1, 1, 1, 1], [1, 1, 2], [2, 2], [2, 1, 1]]
      : level === 2 ? [[1, 1, 1, 1], [1, 1, 2], [.5, .5, 1, 2], [1, .5, .5, 1, 1], [1, 1, .5, .5, 1]]
      : [[1, 1, 1, 1], [1.5, .5, 1, 1], [.5, .5, 1, 2], [1, .5, .5, 1, 1], [1.5, .5, 2], [.5, .5, .5, .5, 1, 1]];
    // one chord a bar: home, away, and back by the dominant at the half and the end
    var prog = [0, pick([0, 3]), pick([0, 5]), 4, 0, pick([3, 1]), 4, 0];
    var qual = ["", "m", "m", "", "", "m"], rh = [], at = pick([0, 2, 4]);
    prog.forEach(function (deg, bar) {
      var tones = [deg, deg + 2, deg + 4].map(function (x) { return x % 7; });
      var shape = bar === 7 ? [beats] : bar === 3 ? (three ? [2, 1] : [1, 1, 2]) : pick(shapes), t = 0;
      shape.forEach(function (len, i) {
        if (bar === 7) at = at > 3 && top === 7 ? 7 : 0;
        else if (bar || i) {
          var can = [];
          for (var s = -leap; s <= leap; s++) {
            var d = at + s; if (d < 0 || d > top) continue;
            var w = s === 0 ? 0.5 : Math.abs(s) === 1 ? 4 : 1.4;
            if (t % 2 < EPS && tones.indexOf(d % 7) >= 0) w *= 3;
            if (bar === 6 && i === shape.length - 1 && Math.abs(d % 7) > 1) w *= 0.3;   // lean towards home
            can.push([d, w]);
          }
          var sum = can.reduce(function (a, c) { return a + c[1]; }, 0), x = r() * sum;
          for (var k = 0; k < can.length; k++) { x -= can[k][1]; if (x <= 0) { at = can[k][0]; break; } }
        }
        rh.push([note(at), len]); t += len;
      });
    });
    var ch = prog.map(function (d) { return note(d).replace(/-?\d+$/, "") + qual[d]; }).join(" | ");
    var song = { id: "read-" + level + "-" + seed, title: "Reading: " + L.name, by: "A new piece in " + key.replace("b", "♭") + " major", time: [beats, 4],
      tempo: 76, rh: rh, ch: ch, tonic: pc, reading: level };
    if (key === "F" || key === "Bb") song.flat = true;
    if (level >= 4) {
      song.lh = [];
      prog.forEach(function (d) {
        var lo = note(d - 7), five = note(d - 3);
        if (r() < 0.45 && !three) song.lh.push([lo, 2], [five, 2]); else song.lh.push([lo, beats]);
      });
    }
    return song;
  }

  // ───────────── play it back by ear ─────────────
  // Round n: a short phrase in five notes, longer and freer as the rounds go by.
  function earPhrase(n, seed) {
    var r = rng("ear" + seed + ":" + n), len = Math.min(8, 2 + Math.floor((n - 1) / 2)), wide = n > 6;
    var scale = wide ? [60, 62, 64, 65, 67, 69, 71, 72] : [60, 62, 64, 65, 67], at = n < 3 ? 0 : Math.floor(r() * 3), out = [scale[at]];
    while (out.length < len) {
      var s = [-1, 1, 1, -1, 2, -2, 0][Math.floor(r() * (n < 3 ? 4 : 7))], d = at + s;
      if (d < 0 || d >= scale.length) continue;
      at = d; out.push(scale[at]);
    }
    return out;
  }

  // ───────────── the name of the chord held down ─────────────
  var FLATN = ["C", "D♭", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
  var SHAPES = [
    ["", "0 4 7"], ["m", "0 3 7"], ["7", "0 4 7 10"], ["maj7", "0 4 7 11"], ["m7", "0 3 7 10"], ["°", "0 3 6"], ["+", "0 4 8"],
    ["sus4", "0 5 7"], ["sus2", "0 2 7"], ["m7♭5", "0 3 6 10"], ["°7", "0 3 6 9"], ["m(maj7)", "0 3 7 11"], ["6", "0 4 7 9"], ["m6", "0 3 7 9"],
    ["7sus4", "0 5 7 10"], ["9", "0 2 4 7 10"], ["maj9", "0 2 4 7 11"], ["m9", "0 2 3 7 10"], ["add9", "0 2 4 7"], ["m(add9)", "0 2 3 7"],
    ["6/9", "0 2 4 7 9"], ["7♭9", "0 1 4 7 10"], ["7♯9", "0 3 4 7 10"], ["13", "0 2 4 7 9 10"], ["7", "0 4 10"], ["maj7", "0 4 11"], ["m7", "0 3 10"], ["5", "0 7"]
  ];
  function chordName(midis) {
    if (!midis || !midis.length) return "";
    var ms = midis.slice().sort(function (a, b) { return a - b; }), bass = ms[0] % 12, pcs = [];
    ms.forEach(function (m) { if (pcs.indexOf(m % 12) < 0) pcs.push(m % 12); });
    if (pcs.length === 1) return FLATN[bass];
    // the lowest note first: C E G A is C6, A C E G is Am7
    var roots = [bass].concat(pcs.filter(function (p) { return p !== bass; }));
    for (var i = 0; i < roots.length; i++) {
      var set = pcs.map(function (p) { return (p - roots[i] + 12) % 12; }).sort(function (a, b) { return a - b; }).join(" ");
      for (var k = 0; k < SHAPES.length; k++) if (SHAPES[k][1] === set) return FLATN[roots[i]] + SHAPES[k][0] + (roots[i] === bass ? "" : "/" + FLATN[bass]);
    }
    return pcs.map(function (p) { return FLATN[p]; }).join(" ");
  }

  // ───────────── the day ─────────────
  function dayKey(d) { d = d || new Date(); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function dayBefore(key, n) { var p = key.split("-"); return dayKey(new Date(+p[0], p[1] - 1, p[2] - (n == null ? 1 : n), 12)); }
  function daysBetween(a, b) { var f = function (k) { var p = k.split("-"); return Date.UTC(+p[0], p[1] - 1, +p[2]) / 864e5; }; return Math.round(f(b) - f(a)); }
  var ENOUGH = 60;   // seconds of playing that make a day count
  function counts(days, k) { return !!(days[k] && days[k].s >= ENOUGH); }
  // Days in a row, up to today. Today not played yet doesn't break it.
  function streak(days, today) {
    var k = counts(days, today) ? today : dayBefore(today), n = 0;
    while (counts(days, k)) { n++; k = dayBefore(k); }
    return n;
  }
  // What to play today, at most three things, each with the reason: a warm-up, the tune
  // that most wants playing again, and the next step (a level up, or a new tune).
  // o: {songs, progress: {id: {L1: stars}}, seen: {id: dayKey}, today, locked: fn(song)}
  function plan(o) {
    var songs = o.songs.filter(function (s) { return !o.locked || !o.locked(s); }), out = [];
    var got = function (s, n) { return (o.progress[s.id] || {})["L" + n] || 0; };
    var top = function (s) { var t = 0; MK.levels(s).forEach(function (L) { if (got(s, L.n)) t = L.n; }); return t; };
    var begun = songs.filter(function (s) { return top(s) > 0; });
    if (!begun.length) return songs.length ? [{ kind: "new", id: songs[0].id, level: 1, title: songs[0].title, why: "Your first tune" }] : [];
    var number = daysBetween("2026-01-01", o.today);
    var again = null, best = -1;
    begun.forEach(function (s) {
      var since = o.seen[s.id] ? daysBetween(o.seen[s.id], o.today) : 7, stars = got(s, top(s));
      if (since < 1 && stars >= 4) return;
      var want = (5 - stars) * 2 + Math.min(since, 21) * 0.7;
      if (want > best) { best = want; again = { kind: "again", id: s.id, level: top(s), title: s.title, why: stars < 4 ? "You got " + stars + (stars === 1 ? " star" : " stars") + ". Try for more" : since > 1 ? "Last played " + since + " days ago" : "Keep it warm" }; }
    });
    var up = null, fresh = null;
    begun.forEach(function (s) {
      var t = top(s), next = MK.levels(s).filter(function (L) { return L.n === t + 1; })[0];
      if (!up && next && got(s, t) >= 4 && !(again && again.id === s.id)) up = { kind: "up", id: s.id, level: t + 1, title: s.title, why: "Ready for level " + (t + 1) };
    });
    songs.some(function (s) { if (top(s)) return false; fresh = { kind: "new", id: s.id, level: 1, title: s.title, why: "A new tune" }; return true; });
    var next = number % 2 ? up || fresh : fresh || up;
    // the warm-up: a scale in the key of what comes next one day, reading the other
    var target = songs.filter(function (s) { return next && s.id === next.id; })[0] || begun[0];
    if (number % 2) {
      var rt = MK.ROOTS[MK.tonic(target)];
      out.push({ kind: "warm", id: "scale-" + rt.replace("#", "s") + "-major", level: 1, title: rt.replace("b", "♭").replace("#", "♯") + " major scale", why: "Warm up" });
    } else {
      var lv = 1; READING.forEach(function (R) { if (((o.progress["read-" + R.n] || {}).L1 || 0) >= 4) lv = Math.min(READING.length, R.n + 1); });
      out.push({ kind: "warm", id: "read-" + lv + "-" + o.today.replace(/-/g, ""), level: lv, title: "Reading: " + READING[lv - 1].name, why: "Warm up" });
    }
    if (again) out.push(again);
    if (next) out.push(next);
    return out;
  }

  var api = { fingers: fingers, fingerMoments: fingerMoments, barAt: barAt, remember: remember, trouble: trouble, SHAKY: SHAKY,
    DRILL: DRILL, drillNext: drillNext, drillPassed: drillPassed, lean: lean, READING: READING, readingPiece: readingPiece, earPhrase: earPhrase,
    chordName: chordName, dayKey: dayKey, dayBefore: dayBefore, streak: streak, dayCounts: counts, plan: plan };
  if (node) module.exports = api;
  else for (var k in api) MK[k] = api[k];
})(this);
