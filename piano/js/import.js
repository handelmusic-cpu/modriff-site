/* mõdKeys: songs from files. A MIDI file (.mid) or a MusicXML score (.musicxml, .xml,
   or MuseScore's zipped .mxl) becomes a tune to practise. Guitar Pro, MuseScore,
   Sibelius, Finale and most notation apps can export one of the two.

   Reading gives every part in the file:
     {title, tempo, time:[n,d], key:{fifths, minor}|null, bars:[quarters, ...],
      parts:[{name, notes:[{t, d, m, staff}], staves}]}      t, d in quarter notes
   and toSong(file, partIndex) turns the chosen part into a mõdKeys tune in the same
   form as a published edition (music.js, editionBars): 96 ticks a quarter, one string
   of note groups a bar for each hand. A part written on two staves (a piano) gives
   both hands; a one-staff part that spans both sides of middle C is split there;
   anything else goes in the hand that suits its range.

   Pure functions apart from musicxml(), which wants a DOMParser, and unzip(), which
   wants DecompressionStream. Tests: piano/test/import.test.js */
(function (root) {
  var TICKS = 96;
  var SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  var FLAT = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
  var FAMILY = ["Piano", "Chromatic percussion", "Organ", "Guitar", "Bass", "Strings", "Ensemble", "Brass",
                "Reed", "Pipe", "Synth lead", "Synth pad", "Synth effects", "Ethnic", "Percussive", "Sound effects"];

  // ───────── MIDI ─────────
  function midiFile(buf) {
    var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf), p = 0;
    function u32() { var v = (u8[p] << 24 >>> 0) + (u8[p + 1] << 16) + (u8[p + 2] << 8) + u8[p + 3]; p += 4; return v; }
    function u16() { var v = (u8[p] << 8) + u8[p + 1]; p += 2; return v; }
    function vlq() { var v = 0, b; do { b = u8[p++]; v = v * 128 + (b & 127); } while (b & 128 && p < u8.length); return v; }
    function str(at, n) { var s = ""; for (var i = 0; i < n; i++) s += String.fromCharCode(u8[at + i]); return s; }
    if (u8.length < 14 || str(0, 4) !== "MThd") throw new Error("That is not a MIDI file.");
    p = 4; var hlen = u32(), format = u16(), ntr = u16(), div = u16(); p = 8 + hlen;
    if (div & 0x8000) throw new Error("This MIDI file counts time in SMPTE frames, which mõdKeys cannot read.");
    var parts = {}, order = [], tempo = 0, sigs = [], key = null, names = {}, title = "", end = 0;
    for (var tr = 0; tr < ntr && p + 8 <= u8.length; tr++) {
      var id = str(p, 4); p += 4; var len = u32(), stop = Math.min(u8.length, p + len);
      if (id !== "MTrk") { p = stop; continue; }
      var tick = 0, status = 0, open = {}, prog = {}, tname = "";
      while (p < stop) {
        tick += vlq();
        var b = u8[p];
        if (b & 0x80) { status = b; p++; } else if (!status) break;
        var type = status & 0xf0, ch = status & 0x0f;
        if (status === 0xff) {
          var mt = u8[p++], ml = vlq(), at = p; p += ml;
          if (mt === 0x51 && ml === 3 && !tempo) tempo = Math.round(60000000 / ((u8[at] << 16) + (u8[at + 1] << 8) + u8[at + 2]));
          else if (mt === 0x58 && ml >= 2) sigs.push({ t: tick / div, n: u8[at], d: Math.pow(2, u8[at + 1]) });
          else if (mt === 0x59 && ml === 2 && !key) key = { fifths: u8[at] > 127 ? u8[at] - 256 : u8[at], minor: u8[at + 1] === 1 };
          else if (mt === 0x03 && !tname) tname = text(u8.subarray(at, at + ml));
          status = 0;   // meta and sysex cancel running status
        } else if (status === 0xf0 || status === 0xf7) { p += vlq(); status = 0; }
        else if (type === 0xc0) { prog[ch] = u8[p++]; }
        else if (type === 0xd0) { p++; }
        else if (type === 0x80 || type === 0x90) {
          var note = u8[p], vel = u8[p + 1]; p += 2;
          var k = ch * 128 + note;
          if (type === 0x90 && vel > 0) {
            if (open[k]) close(k);
            open[k] = { start: tick, ch: ch };
          } else if (open[k]) close(k);
        } else p += 2;   // 0xA0, 0xB0, 0xE0
      }
      for (var k2 in open) close(+k2);
      if (tr === 0 && format === 1 && tname && !title) title = tname;
      for (var key2 in parts) if (parts[key2].tr === tr) names[key2] = tname;
      p = stop;
    }
    function close(k) {
      var o = open[k]; delete open[k]; if (!o) return;
      var ch = o.ch; if (ch === 9) return;   // channel 10 is drums: no pitches to play
      var pk = tr + "/" + ch, part = parts[pk];
      if (!part) { part = parts[pk] = { tr: tr, ch: ch, prog: prog[ch] || 0, notes: [] }; order.push(pk); }
      var d = Math.max(1, tick - o.start);
      part.notes.push({ t: o.start / div, d: d / div, m: k % 128, staff: 1 });
      end = Math.max(end, tick / div);
    }
    var list = order.map(function (pk) {
      var part = parts[pk], nm = names[pk] || "";
      if (!nm || nm === title) nm = FAMILY[part.prog >> 3] + (part.ch !== 0 ? " (channel " + (part.ch + 1) + ")" : "");
      part.notes.sort(function (a, b) { return a.t - b.t || a.m - b.m; });
      return { name: nm, notes: part.notes, staves: 1 };
    });
    sigs.sort(function (a, b) { return a.t - b.t; });
    return { midi: true, title: title, tempo: tempo || 100, time: sigs.length ? [sigs[0].n, sigs[0].d] : [4, 4], key: key,
      bars: barsFromSigs(sigs, end), parts: list };
  }
  function text(bytes) { try { return new TextDecoder().decode(bytes).replace(/\0/g, "").trim(); } catch (e) { return ""; } }
  function barsFromSigs(sigs, end) {
    var out = [], t = 0, n = 4, d = 4, i = 0;
    while (t < end - 1e-6 || !out.length) {
      while (i < sigs.length && sigs[i].t <= t + 1e-6) { n = sigs[i].n; d = sigs[i].d; i++; }
      var len = n * 4 / d;
      if (i < sigs.length && sigs[i].t < t + len - 1e-6) len = sigs[i].t - t;   // a change mid-bar starts a new bar
      out.push(len); t += len;
      if (out.length > 5000) break;
    }
    return out;
  }

  // ───────── MusicXML ─────────
  var STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function musicxml(xmlText, Parser) {
    var doc = new (Parser || root.DOMParser)().parseFromString(xmlText, "application/xml");
    if (doc.getElementsByTagName("parsererror").length) throw new Error("That file is not readable MusicXML.");
    if (doc.getElementsByTagName("score-timewise").length) throw new Error("This is a timewise MusicXML file. Export it as partwise MusicXML.");
    function kid(el, name) { for (var c = el && el.firstElementChild; c; c = c.nextElementSibling) if (c.tagName === name) return c; return null; }
    function kids(el, name) { var out = []; for (var c = el && el.firstElementChild; c; c = c.nextElementSibling) if (c.tagName === name) out.push(c); return out; }
    function num(el, name, d) { var k = kid(el, name); return k ? parseFloat(k.textContent) : d; }
    var names = {};
    kids(kid(doc.documentElement, "part-list"), "score-part").forEach(function (sp) {
      var n = kid(sp, "part-name"), a = kid(sp, "part-abbreviation");
      names[sp.getAttribute("id")] = (n && n.textContent.trim()) || (a && a.textContent.trim()) || "";
    });
    var wt = doc.getElementsByTagName("work-title")[0], mt = doc.getElementsByTagName("movement-title")[0];
    var title = (wt && wt.textContent.trim()) || (mt && mt.textContent.trim()) || "";
    var tempo = 0, time = null, key = null, bars = null;
    var snd = doc.querySelector("sound[tempo]"); if (snd) tempo = Math.round(parseFloat(snd.getAttribute("tempo")));
    if (!tempo) { var pm = doc.getElementsByTagName("per-minute")[0]; if (pm) tempo = Math.round(parseFloat(pm.textContent)); }
    var parts = kids(doc.documentElement, "part").map(function (part, pi) {
      var div = 1, beats = 4, bt = 4, shift = 0, staves = 1, at = 0, notes = [], lens = [], tied = {};
      kids(part, "measure").forEach(function (meas) {
        var cur = 0, far = 0, last = 0;
        for (var el = meas.firstElementChild; el; el = el.nextElementSibling) {
          var tag = el.tagName;
          if (tag === "attributes") {
            div = num(el, "divisions", div);
            var tm = kid(el, "time"); if (tm) { beats = num(tm, "beats", beats); bt = num(tm, "beat-type", bt); if (!time) time = [beats, bt]; }
            var ky = kid(el, "key"); if (ky && !key && kid(ky, "fifths")) key = { fifths: num(ky, "fifths", 0), minor: /minor/.test((kid(ky, "mode") || {}).textContent || "") };
            var tp = kid(el, "transpose"); if (tp) shift = num(tp, "chromatic", 0) + 12 * num(tp, "octave-change", 0);
            staves = Math.max(staves, num(el, "staves", 1));
          } else if (tag === "backup") cur -= num(el, "duration", 0) / div;
          else if (tag === "forward") { cur += num(el, "duration", 0) / div; far = Math.max(far, cur); }
          else if (tag === "note") {
            if (kid(el, "grace") || kid(el, "cue")) continue;
            var dur = num(el, "duration", 0) / div, chord = !!kid(el, "chord"), start = chord ? last : cur;
            var pitch = kid(el, "pitch"), stf = num(el, "staff", 1);
            if (pitch) {
              var m = STEP[(kid(pitch, "step") || {}).textContent] + Math.round(num(pitch, "alter", 0)) + 12 * (num(pitch, "octave", 4) + 1) + shift;
              var ties = kids(el, "tie").map(function (t) { return t.getAttribute("type"); });
              var prev = tied[m];
              if (ties.indexOf("stop") >= 0 && prev && Math.abs(prev.t + prev.d - (at + start)) < 1e-3) prev.d += dur;
              else if (dur > 0 && !isNaN(m)) { var n = { t: at + start, d: dur, m: m, staff: stf }; notes.push(n); prev = n; }
              if (ties.indexOf("start") >= 0) tied[m] = prev; else delete tied[m];
            }
            if (!chord) { last = cur; cur += dur; }
            far = Math.max(far, cur);
          }
        }
        var full = beats * 4 / bt, len = meas.getAttribute("implicit") === "yes" && far > 0 ? far : Math.max(full, far);
        lens.push(len); at += len;
      });
      if (pi === 0) bars = lens;
      notes.sort(function (a, b) { return a.t - b.t || a.m - b.m; });
      return { name: names[part.getAttribute("id")] || "Part " + (pi + 1), notes: notes, staves: staves };
    });
    return { title: title, tempo: tempo || 100, time: time || [4, 4], key: key, bars: bars || [4], parts: parts };
  }

  // A .mxl is a ZIP holding the MusicXML (what MuseScore saves by default). Read with the
  // browser's own DecompressionStream; the same way mõdScore opens them.
  function unzip(buf) {
    var dv = new DataView(buf), u8 = new Uint8Array(buf), eocd = -1;
    for (var i = u8.length - 22; i >= 0 && i > u8.length - 66000; i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) return Promise.reject(new Error("That .mxl file could not be opened."));
    var count = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), entries = [];
    for (var e = 0; e < count; e++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var nl = dv.getUint16(p + 28, true);
      entries.push({ method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), off: dv.getUint32(p + 42, true),
        name: new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl)) });
      p += 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    }
    function read(en) {
      var s = en.off + 30 + dv.getUint16(en.off + 26, true) + dv.getUint16(en.off + 28, true), bytes = u8.subarray(s, s + en.size);
      if (en.method === 0) return Promise.resolve(new TextDecoder().decode(bytes));
      if (en.method !== 8 || typeof DecompressionStream === "undefined") return Promise.reject(new Error("This browser cannot open a compressed .mxl. Export uncompressed MusicXML instead."));
      return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    }
    var box = entries.filter(function (x) { return /^META-INF\/container\.xml$/i.test(x.name); })[0];
    var fallback = entries.filter(function (x) { return /\.(xml|musicxml)$/i.test(x.name) && !/^META-INF\//i.test(x.name); })[0];
    var pick = box ? read(box).then(function (t) {
      var m = /full-path="([^"]+)"/.exec(t), hit = m && entries.filter(function (x) { return x.name === m[1]; })[0];
      return hit || fallback;
    }, function () { return fallback; }) : Promise.resolve(fallback);
    return pick.then(function (en) { if (!en) throw new Error("No score inside that .mxl file."); return read(en); });
  }

  // Read whichever kind of file this is.
  function read(name, buf) {
    if (/\.midi?$/i.test(name)) return Promise.resolve(midiFile(buf));
    if (/\.mxl$/i.test(name)) return unzip(buf).then(function (t) { return musicxml(t); });
    var u8 = new Uint8Array(buf);
    if (u8[0] === 0x4d && u8[1] === 0x54 && u8[2] === 0x68 && u8[3] === 0x64) return Promise.resolve(midiFile(buf));
    if (u8[0] === 0x50 && u8[1] === 0x4b) return unzip(buf).then(function (t) { return musicxml(t); });
    return Promise.resolve(musicxml(new TextDecoder().decode(u8)));
  }

  // ───────── the chosen part as a tune ─────────
  function pname(m, flat) { return (flat ? FLAT : SHARP)[m % 12] + (Math.floor(m / 12) - 1); }
  var VALUES = [[384, "w"], [288, "hd"], [192, "h"], [144, "qd"], [96, "q"], [72, "8d"], [48, "8"], [36, "16d"], [24, "16"], [12, "32"]];
  function valueOf(ticks) {
    for (var i = 0; i < VALUES.length; i++) if (VALUES[i][0] === ticks) return VALUES[i][1];
    for (i = 0; i < VALUES.length; i++) if (Math.abs(VALUES[i][0] * 2 / 3 - ticks) < 1e-6) return VALUES[i][1];   // a triplet
    for (i = 0; i < VALUES.length; i++) if (VALUES[i][0] <= ticks) return VALUES[i][1];
    return "32";
  }
  // MIDI timing is played, not written: snap each time to sixteenths or to triplet
  // eighths, whichever fits the part better.
  function snapper(notes) {
    var err = function (g) { return notes.reduce(function (s, n) { var x = n.t * TICKS; return s + Math.abs(x - Math.round(x / g) * g); }, 0); };
    var g = err(32) < err(24) * 0.8 ? 32 : 24;
    return function (q) { return Math.round(q * TICKS / g) * g; };
  }
  function hands(part) {
    var notes = part.notes;
    if (part.staves >= 2) return notes.map(function (n) { return n.staff >= 2 ? "lh" : "rh"; });
    var low = notes.filter(function (n) { return n.m < 60; }).length, share = low / Math.max(1, notes.length);
    if (share >= 0.2 && share <= 0.8) return notes.map(function (n) { return n.m < 60 ? "lh" : "rh"; });
    var side = share > 0.8 ? "lh" : "rh";
    return notes.map(function () { return side; });
  }
  // Every part at once, as a piano reduction: two parts are a right and a left hand
  // (the higher one on the right); more are split at middle C.
  function together(file) {
    var parts = file.parts.filter(function (p) { return p.notes.length; }), notes = [];
    var mid = function (p) { var ms = p.notes.map(function (n) { return n.m; }).sort(function (a, b) { return a - b; }); return ms[ms.length >> 1]; };
    var two = parts.length === 2, top = two && mid(parts[0]) >= mid(parts[1]) ? 0 : 1;
    parts.forEach(function (p, i) { p.notes.forEach(function (n) { notes.push({ t: n.t, d: n.d, m: n.m, staff: two ? (i === top ? 1 : 2) : n.m < 60 ? 2 : 1 }); }); });
    notes.sort(function (a, b) { return a.t - b.t || a.m - b.m; });
    return { name: "All parts", notes: notes, staves: 2 };
  }
  function toSong(file, index, opts) {
    opts = opts || {};
    var part = index === "all" ? together(file) : file.parts[index]; if (!part || !part.notes.length) throw new Error("That part has no notes.");
    var exact = !(opts.midi || file.midi), snap = exact ? function (q) { return Math.round(q * TICKS); } : snapper(part.notes);
    var lens = file.bars.map(function (q) { return Math.round(q * TICKS); }), starts = [], t = 0;
    lens.forEach(function (l) { starts.push(t); t += l; });
    var lastEnd = 0;
    part.notes.forEach(function (n) { lastEnd = Math.max(lastEnd, snap(n.t) + Math.max(12, snap(n.d))); });
    while (t < lastEnd) { var l = lens[lens.length - 1] || 384; starts.push(t); lens.push(l); t += l; }
    var flat = file.key ? file.key.fifths < 0 : false, side = hands(part);
    var groups = { rh: lens.map(function () { return {}; }), lh: lens.map(function () { return {}; }) };
    var bar = 0;
    part.notes.forEach(function (n, i) {
      var s = snap(n.t), d = Math.max(exact ? 1 : 12, snap(n.t + n.d) - s);
      while (bar + 1 < starts.length && starts[bar + 1] <= s) bar++;
      while (bar > 0 && starts[bar] > s) bar--;
      var off = s - starts[bar]; d = Math.min(d, lens[bar] - off); if (d <= 0) return;   // a note crossing a bar line is held to it
      var g = groups[side[i]][bar], k = off + ":" + d;
      (g[k] = g[k] || { off: off, len: d, ms: [] }).ms.indexOf(n.m) < 0 && g[k].ms.push(n.m);
    });
    function render(list) {
      return list.map(function (g) {
        var chords = Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return a.off - b.off || b.len - a.len; });
        var lanes = [];   // a voice at a time; a note that overlaps goes to the next voice
        return chords.map(function (c) {
          var v = 0; while (lanes[v] != null && lanes[v] > c.off) v++;
          lanes[v] = c.off + c.len;
          c.ms.sort(function (a, b) { return a - b; });
          return v + ":" + c.off + ":" + c.len + ":" + valueOf(c.len) + ":" + c.ms.map(function (m) { return pname(m, flat); }).join("+");
        }).join(" ");
      });
    }
    var rh = render(groups.rh), lh = render(groups.lh), has = function (a) { return a.some(Boolean); };
    var time = file.time.slice(), tempo = Math.max(40, Math.min(200, Math.round(file.tempo || 100)));
    var many = file.parts.length > 1, title = (opts.title || file.title || "Imported song").trim();
    var by = (many ? part.name + " · " : "") + (opts.source || "From a file");
    var tonic = file.key ? (((file.key.fifths * 7 + (file.key.minor ? 9 : 0)) % 12) + 12) % 12 : lowestLast(part);
    var edition = { credit: "", source: "", time: time, tempo: tempo, lengths: lens, rh: has(rh) ? rh : [], lh: has(lh) ? lh : [] };
    var song = { title: title, by: by, imported: true, flat: flat, score: true, time: time, tempo: tempo, edition: edition,
      rh: has(rh) ? rh : null, lh: has(lh) ? lh : null, tonic: tonic };
    if (!song.rh) delete song.rh; if (!song.lh) delete song.lh;
    song.id = "file-" + hash(title + "|" + part.name + "|" + rh.join("|") + lh.join("|"));
    return song;
  }
  function lowestLast(part) {
    var end = part.notes.reduce(function (e, n) { return Math.max(e, n.t); }, 0), lo = 127;
    part.notes.forEach(function (n) { if (n.t >= end - 1e-6) lo = Math.min(lo, n.m); });
    return lo % 12;
  }
  function hash(s) { var h = 5381; for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }

  // For choosing a part: its name, how many notes, and its range.
  function describe(file) {
    return file.parts.map(function (p, i) {
      var lo = 127, hi = 0; p.notes.forEach(function (n) { lo = Math.min(lo, n.m); hi = Math.max(hi, n.m); });
      var side = hands(p), l = side.indexOf("lh") >= 0, r = side.indexOf("rh") >= 0;
      return { i: i, name: p.name, count: p.notes.length, lo: lo, hi: hi, staves: p.staves, hands: l && r ? "both" : l ? "lh" : "rh" };
    }).filter(function (d) { return d.count > 0; });
  }

  var api = { together: together, midi: midiFile, musicxml: musicxml, unzip: unzip, read: read, toSong: toSong, describe: describe, TICKS: TICKS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MKImport = api;
})(this);
