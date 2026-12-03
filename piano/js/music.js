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

  // One hand's notes cut into bars. Each note: {start, beats, keys:[midi], names:[str], rest, i}
  // (i = its index in the hand's list). A note may not cross a bar line.
  function bars(song, hand) {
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
          var k = n.start.toFixed(6);
          var m = map[k] || (map[k] = { t: n.start, midis: [], refs: [] });
          n.keys.forEach(function (x) { if (m.midis.indexOf(x) < 0) m.midis.push(x); });
          m.refs.push({ hand: hand, i: n.i, beats: n.beats, keys: n.keys });
        });
      });
    });
    var list = Object.keys(map).map(function (k) { return map[k]; });
    list.sort(function (a, b) { return a.t - b.t; });
    list.forEach(function (m, idx) { m.midis.sort(function (a, b) { return a - b; }); m.idx = idx; });
    return list;
  }

  function songBeats(song) {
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

  // progress: {songId: {rh: stars, lh: stars, both: stars}}
  function best(p) { if (!p) return 0; return Math.max(p.rh || 0, p.lh || 0, p.both || 0); }
  function unlocked(progress, songs) {
    progress = progress || {};
    var out = {};
    songs.forEach(function (s, i) {
      var open = i < 4 || best(progress[s.id]) > 0 || best(progress[songs[i - 1].id]) > 0;
      var rhDone = ((progress[s.id] || {}).rh || 0) > 0;
      out[s.id] = { open: open, hands: { rh: open, lh: open && !!s.lh && rhDone, both: open && !!s.lh && rhDone } };
    });
    return out;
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

  var api = { midi: midi, name: name, durCode: durCode, barBeats: barBeats, bars: bars, moments: moments,
    songBeats: songBeats, stars: stars, unlocked: unlocked, matchMic: matchMic, matchExact: matchExact, timing: timing };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else { root.MK = root.MK || {}; for (var k in api) root.MK[k] = api[k]; }
})(this);
