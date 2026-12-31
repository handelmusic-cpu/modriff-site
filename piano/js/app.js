/* mõdKeys: screens and play modes.
   #shelf       the song shelf (default)
   #free        free play
   #read        pieces to sight-read, by level       #ear   play a phrase back by ear
   #song-<id>   a tune: Watch, Your turn (waits for each note), In time (keeps the beat).
                Bars picked on the song map loop; a drill takes the shaky ones from finding
                the notes to full speed.
   Saved here: mk_progress (stars), mk_bars (how well each bar is known), mk_days (seconds
   and notes a day), mk_seen (when each tune was last played), mk_plan (today's three),
   mk_prefs, mk_songs, mk_charts, mk_ear. */
(function () {
  "use strict";
  var SONGS = MK.SONGS;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };
  var progress = store.get("mk_progress", {});
  var prefs = store.get("mk_prefs", { input: "mic", names: false, speed: 1 });
  if (prefs.fingers == null) prefs.fingers = true;
  var known = store.get("mk_bars", {}), days = store.get("mk_days", {}), seen = store.get("mk_seen", {});
  if (prefs.view !== "sheet") prefs.view = "fall";
  // On a phone or tablet the screen is the instrument, until someone picks another.
  if (!prefs.chosen && window.matchMedia && matchMedia("(pointer: coarse)").matches) prefs.input = "screen";
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function starsRow(n, cls) { var d = el("span", "stars " + (cls || "")); d.setAttribute("aria-label", n + " of 5 stars"); for (var i = 1; i <= 5; i++) d.appendChild(el("i", i <= n ? "on" : "", "★")); return d; }
  // progress: {songId: {L1: stars, L2: stars, "L2-rh": stars, ...}}. Before levels
  // it was {rh, lh, both}: the right hand alone was the tune, both hands level 2.
  Object.keys(progress).forEach(function (id) {
    var p = progress[id]; if (!p || !("rh" in p || "lh" in p || "both" in p)) return;
    var q = {}; if (p.rh) q.L1 = p.rh; if (p.both) q.L2 = p.both; if (p.lh) q["L2-lh"] = p.lh; progress[id] = q;
  });
  store.set("mk_progress", progress);
  function bestOf(id) { var p = progress[id] || {}, b = 0; for (var k in p) b = Math.max(b, p[k] || 0); return b; }
  function topLevel(id) { var p = progress[id] || {}, top = 0; for (var k in p) { var m = /^L(\d)$/.exec(k); if (m && p[k] > 0) top = Math.max(top, +m[1]); } return top; }

  // ── iReal Pro charts: the ones added here, and mõdRïff's on this device
  function chartList() {
    var mine = store.get("mk_charts", []), theirs = store.get("modo-ireal-songs", []), seen = {}, out = [];
    [[mine, false], [theirs, true]].forEach(function (pair) {
      (Array.isArray(pair[0]) ? pair[0] : []).forEach(function (st) {
        try { var s = MKIReal.toSong(st, MK); if (seen[s.id]) return; seen[s.id] = 1; s.fromRiff = pair[1]; s.stored = st; out.push(s); } catch (e) {}
      });
    });
    return out.sort(function (a, b) { return a.title.localeCompare(b.title); });
  }
  function findSong(id) {
    var s = SONGS.filter(function (x) { return x.id === id; })[0]; if (s) return s;
    s = chartList().filter(function (x) { return x.id === id; })[0]; if (s) return s;
    s = myList().filter(function (x) { return x.id === id; })[0]; if (s) return s;
    var rd = /^read-([1-5])-(\w+)$/.exec(id); if (rd) return MK.readingPiece(+rd[1], rd[2]);
    var m = /^scale-([A-G](?:b|s)?)-(\w+)$/.exec(id);
    if (m) { var sc = MK.SCALES.filter(function (x) { return x.id === m[2]; })[0], r = m[1].replace(/s$/, "#"); if (sc && MK.ROOTS.indexOf(r) >= 0) { var sg = MK.scaleSong(r, sc); sg.id = id; return sg; } }
    return null;
  }
  function pretty(n) { return n.replace("#", "♯").replace(/([A-G])b/, "$1♭"); }

  // ───────────── MIDI (laptops and Android with a cable; Safari has none) ─────────────
  var midiIn = { ok: false, onOn: null, onOff: null, onPedal: null };
  if (navigator.requestMIDIAccess) {
    navigator.requestMIDIAccess().then(function (ma) {
      function attach() {
        var any = false;
        ma.inputs.forEach(function (inp) { any = true; inp.onmidimessage = function (e) {
          var st = e.data[0] & 0xf0, n = e.data[1], v = e.data[2];
          if (st === 0x90 && v > 0) { if (midiIn.onOn) midiIn.onOn(n, v); }
          else if (st === 0xb0 && n === 64) { if (midiIn.onPedal) midiIn.onPedal(v >= 64); }
          else if (st === 0x80 || (st === 0x90 && v === 0)) { if (midiIn.onOff) midiIn.onOff(n); }
        }; });
        midiIn.ok = any; if (any && prefs.input !== "midi" && !prefs.chosen) prefs.input = "midi";
        if (route.name === "song") { renderInputs(); renderHelp(); }
      }
      attach(); ma.onstatechange = attach;
    }).catch(function () {});
  }

  // ───────────── routing ─────────────
  var route = { name: "" };
  function go() {
    leave();
    var h = decodeURIComponent(location.hash.replace(/^#/, ""));
    if (h === "free" || h === "scales") showFree(h === "scales");
    else if (h === "read") showRead();
    else if (h === "ear") showEar();
    else if (/^song-/.test(h) && findSong(h.slice(5)) && !MKNative.locked(findSong(h.slice(5)))) showSong(h.slice(5));
    else { showShelf(); if (/^song-/.test(h) && findSong(h.slice(5))) { history.replaceState(null, "", "#shelf"); MKNative.offer(); } }
    if (h !== "scales") window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", go);
  function show(id) { ["shelf", "read", "ear", "free", "song"].forEach(function (s) { $("#" + s).hidden = s !== id; }); route.name = id; typingTo(); if (id !== "song" && fall) fall.stop(); if (id !== "free" && rise) rise.stop(); }

  // ───────────── shelf ─────────────
  // The tune's own first notes on the tile's staff, in the colours they will have on the keys.
  var SVGNS = "http://www.w3.org/2000/svg", STEPS = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
  function opening(s) {
    var box = el("span", "staffy"), svg = document.createElementNS(SVGNS, "svg"), top = [];
    svg.setAttribute("viewBox", "0 0 178 58"); svg.setAttribute("preserveAspectRatio", "xMinYMid meet");
    function add(tag, o) { var e = document.createElementNS(SVGNS, tag); for (var k in o) e.setAttribute(k, o[k]); svg.appendChild(e); return e; }
    for (var l = 0; l < 5; l++) add("path", { d: "M0 " + (13 + l * 8) + "h178", stroke: "#8f8a7c", "stroke-width": 1 });
    try {
      var play = MK.arrange(s, 1), ms = MK.moments(play, play.rh ? ["rh"] : ["lh"]), t0 = ms[0].t;
      top = ms.filter(function (m) { return m.t - t0 < 8; }).slice(0, 9).map(function (m) { return m.midis[m.midis.length - 1]; });
    } catch (e) {}
    var pos = top.map(function (m) { return Math.floor(m / 12) * 7 + STEPS[m % 12]; }), mid = pos.slice().sort(function (a, b) { return a - b; })[pos.length >> 1] || 0;
    var ton = MK.tonic(s);
    pos.forEach(function (p, i) {
      // shown in the middle of the staff whatever the octave: it is the shape of the tune, not a score
      var y = 29 - Math.max(-6, Math.min(6, p - mid)) * 4, x = 13 + i * 19, up = y >= 29;
      add("path", { d: up ? "M" + (x + 4.6) + " " + y + "v-20" : "M" + (x - 4.6) + " " + y + "v20", stroke: "#17161d", "stroke-width": 1.4 });
      add("ellipse", { cx: x, cy: y, rx: 5.4, ry: 4, transform: "rotate(-20 " + x + " " + y + ")", fill: MKKeyboard.colourOf(top[i], ton), stroke: "rgba(0,0,0,.35)", "stroke-width": .7 });
    });
    box.setAttribute("aria-hidden", "true"); box.appendChild(svg);
    return box;
  }
  function tile(s, i, extra) {
    var li = el("li"), a = el("a", "tune"); a.href = "#song-" + s.id;
    a.appendChild(opening(s));
    a.appendChild(el("span", "tt", s.title));
    if (MKNative.locked(s)) { a.classList.add("locked"); var lk = el("span", "lock", "🔒"); lk.setAttribute("aria-label", "Locked"); a.appendChild(lk); }
    a.appendChild(el("span", "by", s.by));
    var top = topLevel(s.id), foot = el("span", "tfoot");
    if (top) { foot.appendChild(el("span", "lvl", "Level " + top)); foot.appendChild(starsRow((progress[s.id] || {})["L" + top] || 0)); }
    else foot.appendChild(el("span", "lvl new", MK.levels(s).length > 1 ? MK.levels(s).length + " levels" : "New"));
    a.appendChild(foot); li.appendChild(a);
    if (extra) extra(li);
    return li;
  }
  function showShelf() {
    show("shelf");
    var box = $("#tunes"); box.innerHTML = "";
    var n = 0;
    Object.keys(SONGS.GROUPS).forEach(function (g) {
      var list = SONGS.filter(function (s) { return s.group === g; }); if (!list.length) return;
      box.appendChild(el("h2", "shelf-h", SONGS.GROUPS[g]));
      var ol = el("ol", "tunes"); list.forEach(function (s) { ol.appendChild(tile(s, n++)); }); box.appendChild(ol);
    });
    renderMine();
    renderCharts();
    renderToday();
    var total = 0; for (var id in progress) for (var k in progress[id]) if (/^L\d$/.test(k)) total += progress[id][k] || 0;
    $("#total").textContent = total ? "★ " + total : "";
  }
  // ── today: the streak, and three things to play (MK.plan). The plan is fixed for the day,
  // so finishing one ticks it off instead of dealing another.
  function todayPlan() {
    var today = MK.dayKey(), p = store.get("mk_plan", null);
    var fine = p && p.day === today && p.items.length && p.items.every(function (it) { var s = findSong(it.id); return s && !MKNative.locked(s); });
    if (!fine) {
      p = { day: today, items: MK.plan({ songs: SONGS, progress: progress, seen: seen, today: today, locked: MKNative.locked }) };
      store.set("mk_plan", p);
    }
    return p;
  }
  function planDone(id, level) {
    var p = store.get("mk_plan", null); if (!p || p.day !== MK.dayKey()) return;
    p.items.forEach(function (it) { if (it.id === id && it.level === level) it.done = true; });
    store.set("mk_plan", p);
  }
  function renderToday() {
    var box = $("#today"), today = MK.dayKey(), p = todayPlan(), run = MK.streak(days, today); box.innerHTML = "";
    var head = el("div", "today-head"), h = el("h2", "", bestEver() ? "Today" : "Start here"); h.id = "today-h"; head.appendChild(h);
    if (bestEver()) {
      var wk = el("div", "week"), said = 0;
      for (var i = 6; i >= 0; i--) {
        var k = MK.dayBefore(today, i), d = days[k], on = MK.dayCounts(days, k), c = el("span", "day" + (on ? " on" : "") + (i ? "" : " now"));
        c.appendChild(el("i")); c.appendChild(el("small", "", ["S", "M", "T", "W", "T", "F", "S"][new Date(k + "T12:00").getDay()]));
        c.title = d ? Math.max(1, Math.round(d.s / 60)) + " min, " + d.n + " notes" : "No playing"; said += on ? 1 : 0; wk.appendChild(c);
      }
      wk.setAttribute("role", "img"); wk.setAttribute("aria-label", "Played on " + said + " of the last 7 days");
      head.appendChild(wk);
      var mins = Math.round(((days[today] || {}).s || 0) / 60);
      head.appendChild(el("span", "run", run > 1 ? run + " days in a row" + (MK.dayCounts(days, today) ? "" : ". Play a minute to keep it") : mins ? mins + (mins === 1 ? " minute today" : " minutes today") : "A minute counts"));
    }
    box.appendChild(head);
    var ol = el("ol", "plan"), next = true;
    p.items.forEach(function (it) {
      var li = el("li"), a = el("a", "planit" + (it.done ? " done" : next ? " next" : "")); a.href = "#song-" + it.id;
      a.onclick = function () { prefs.lvl = prefs.lvl || {}; prefs.lvl[it.id] = it.level; store.set("mk_prefs", prefs); };
      a.appendChild(el("span", "why", it.done ? "Done" : it.why)); a.appendChild(el("b", "", it.title));
      if (!it.done) next = false;
      li.appendChild(a); ol.appendChild(li);
    });
    box.appendChild(ol);
  }
  function bestEver() { for (var id in progress) if (bestOf(id)) return true; return false; }

  // ── reading: five levels, a new piece each time
  function newSeed() { return Math.random().toString(36).slice(2, 8); }
  function showRead() {
    show("read");
    var ol = $("#read-levels"); ol.innerHTML = "";
    MK.READING.forEach(function (R) {
      var p = progress["read-" + R.n] || {}, li = el("li"), a = el("a", "readlv"); a.href = "#song-read-" + R.n + "-" + newSeed();
      a.appendChild(el("span", "n", String(R.n)));
      var t = el("span", "rt"); t.appendChild(el("b", "", R.name)); t.appendChild(el("small", "", R.tip)); a.appendChild(t);
      if (p.n) { a.appendChild(starsRow(p.L1 || 0)); a.appendChild(el("small", "cnt", p.n + (p.n === 1 ? " piece read" : " pieces read"))); }
      li.appendChild(a); ol.appendChild(li);
    });
  }

  function renderCharts() {
    var ol = $("#charts"); ol.innerHTML = "";
    var list = chartList();
    list.forEach(function (s, i) {
      ol.appendChild(tile(s, i + 3, function (li) {
        if (s.fromRiff) { li.querySelector(".by").textContent += " · in mõdRïff"; return; }
        var x = el("button", "del", "×"); x.setAttribute("aria-label", "Remove " + s.title);
        x.onclick = function () {
          var mine = store.get("mk_charts", []).filter(function (st) { return MKIReal.chartId(st) !== s.id; });
          store.set("mk_charts", mine); renderCharts();
        };
        li.appendChild(x);
      }));
    });
    $("#add-charts").open = !list.length && $("#add-charts").open;
    ol.hidden = !list.length;
  }
  // ── songs from files (MIDI, MusicXML): the chosen part, kept on this device
  function myList() { var l = store.get("mk_songs", []); return Array.isArray(l) ? l : []; }
  function renderMine() {
    var ol = $("#mine"); ol.innerHTML = "";
    var list = myList();
    list.forEach(function (s, i) {
      ol.appendChild(tile(s, i + 5, function (li) {
        var x = el("button", "del", "×"); x.setAttribute("aria-label", "Remove " + s.title);
        x.onclick = function () { store.set("mk_songs", myList().filter(function (o) { return o.id !== s.id; })); renderMine(); };
        li.appendChild(x);
      }));
    });
    ol.hidden = !list.length;
  }
  function songMsg(t, cls) { var m = $("#song-msg"); m.textContent = t; m.className = "say" + (cls ? " " + cls : ""); }
  function keepSong(song) {
    var list = myList().filter(function (o) { return o.id !== song.id; }); list.push(song);
    try { localStorage.setItem("mk_songs", JSON.stringify(list)); }
    catch (e) { songMsg("That song is too big to keep on this device. Try a shorter piece, or remove some of your songs.", "warn"); return; }
    songMsg("");
    location.hash = "#song-" + song.id;
  }
  $("#song-file").onchange = function () {
    var f = this.files && this.files[0]; this.value = ""; if (!f) return;
    songMsg("Reading " + f.name + "…");
    var base = f.name.replace(/\.(mid|midi|xml|musicxml|mxl)$/i, "").replace(/[_-]+/g, " ").trim();
    base = base.charAt(0).toUpperCase() + base.slice(1);
    f.arrayBuffer().then(function (buf) { return MKImport.read(f.name, buf); }).then(function (file) {
      var parts = MKImport.describe(file);
      if (!parts.length) { songMsg("There are no notes to play in that file.", "warn"); return; }
      var opts = { title: file.title || base };
      if (parts.length === 1) keepSong(MKImport.toSong(file, parts[0].i, opts));
      else { songMsg(""); chooseParts(file, parts, opts); }
    }).catch(function (e) { songMsg((e && e.message) || "That file could not be read.", "warn"); });
  };
  // A file with several parts: show each with its range, and let it be heard first.
  function chooseParts(file, parts, opts) {
    var box = $("#parts"), list = $("#parts-list"); list.innerHTML = "";
    $("#parts-sub").textContent = (opts.title ? opts.title + " has " : "This file has ") + parts.length + " parts. Pick the one to practise.";
    parts.forEach(function (d) {
      var li = el("li"), pick = el("button", "part");
      var hands = { both: "both hands", lh: "left hand", rh: "right hand" }[d.hands];
      pick.appendChild(el("b", "", d.name));
      pick.appendChild(el("span", "", d.count + " notes · " + pretty(MK.name(d.lo)) + "–" + pretty(MK.name(d.hi)) + " · " + hands));
      pick.onclick = function () { MKSound.stopAll(); box.hidden = true; keepSong(MKImport.toSong(file, d.i, opts)); };
      var hear = el("button", "seg", "Hear it"); hear.setAttribute("aria-label", "Hear " + d.name);
      hear.onclick = function () { previewPart(file, d.i); };
      li.appendChild(pick); li.appendChild(hear); list.appendChild(li);
    });
    // several parts can be played at once as a piano reduction (a choir, a band's two piano tracks)
    if (parts.length <= 4) {
      var li = el("li"), all = el("button", "part"), hear = el("button", "seg", "Hear it");
      all.appendChild(el("b", "", parts.length === 2 ? "Both parts together" : "All " + parts.length + " parts together"));
      all.appendChild(el("span", "", parts.length === 2 ? "The higher part in the right hand, the lower in the left" : "Split between the hands at middle C"));
      all.onclick = function () { MKSound.stopAll(); box.hidden = true; keepSong(MKImport.toSong(file, "all", opts)); };
      hear.setAttribute("aria-label", "Hear all the parts"); hear.onclick = function () { previewPart(file, "all"); };
      li.appendChild(all); li.appendChild(hear); list.appendChild(li);
    }
    box.hidden = false;
    $("#parts-cancel").focus();
  }
  $("#parts-cancel").onclick = function () { MKSound.stopAll(); $("#parts").hidden = true; };
  function previewPart(file, i) {
    MKSound.init(); MKSound.stopAll();
    var song = MK.arrange(MKImport.toSong(file, i, {}), 1), moms = MK.moments(song, ["rh", "lh"]);
    if (!moms.length) return;
    var lo = 127, hi = 0; moms.forEach(function (m) { m.midis.forEach(function (x) { lo = Math.min(lo, x); hi = Math.max(hi, x); }); });
    MKSound.load(lo, hi);
    var sp = 60 / song.tempo, t0 = MKSound.ctx().currentTime + 0.3, from = moms[0].t;
    moms.forEach(function (m) {
      if ((m.t - from) * sp > 12) return;   // the first twelve seconds or so
      m.refs.forEach(function (r) { r.keys.forEach(function (k) { MKSound.play(k, t0 + (m.t - from) * sp, Math.max(0.15, r.beats * sp * 0.92), r.hand === "lh" ? 0.55 : 0.8); }); });
    });
  }

  function addCharts(text) {
    var r = MKIReal.read(text), msg = $("#chart-msg");
    if (!r.charts.length) {
      msg.className = "say warn";
      msg.textContent = MKNative.app ? "No chord chart in that. Paste a link that starts with irealb://" : r.old ? "That is iReal Pro's older irealbook:// format. Share it again as an irealb:// link." : "No iReal Pro chart in that. Paste a link that starts with irealb://";
      return;
    }
    var mine = store.get("mk_charts", []), ids = mine.map(MKIReal.chartId), added = 0;
    r.charts.forEach(function (st) { var id = MKIReal.chartId(st), at = ids.indexOf(id); if (at >= 0) mine[at] = st; else { mine.push(st); ids.push(id); } added++; });
    store.set("mk_charts", mine);
    msg.className = "say good";
    msg.textContent = "Added " + added + " chart" + (added > 1 ? "s" : "") + (r.failed ? " (" + r.failed + " could not be read)" : "") + ".";
    $("#chart-text").value = "";
    renderCharts();
  }
  $("#chart-add").onclick = function () { addCharts($("#chart-text").value); };
  $("#chart-text").addEventListener("paste", function () { var t = this; setTimeout(function () { if (/irealb:\/\//.test(t.value)) addCharts(t.value); }, 0); });
  $("#chart-file").onchange = function () {
    var f = this.files && this.files[0]; if (!f) return;
    var rd = new FileReader(); rd.onload = function () { addCharts(String(rd.result || "")); }; rd.readAsText(f);
    this.value = "";
  };

  // ── the practice log: seconds and notes a day
  var logAt = 0, logDirty = 0;
  function logNote() {
    var t = performance.now(), k = MK.dayKey(), d = days[k] = days[k] || { s: 0, n: 0 };
    // time between notes counts as playing, up to eight seconds of finding the next one
    d.s = Math.round((d.s + (logAt ? Math.min(8, (t - logAt) / 1000) : 1)) * 10) / 10; d.n++; logAt = t;
    if (++logDirty >= 10) saveLog();
  }
  function saveLog() { if (!logDirty) return; logDirty = 0; store.set("mk_days", days); }
  window.addEventListener("pagehide", saveLog);

  // ───────────── free play and scales ─────────────
  var freeKb = null, rise = null, freeBase = 48, freeVoices = {}, freeHeld = {}, take = null, taking = false, takeTimers = [];
  // as many keys as stay wide enough for a finger
  function freeSpan() { var w = window.innerWidth; return w >= 1000 ? 36 : w >= 760 ? 24 : w >= 560 ? 19 : 12; }
  function freeName() {
    var ms = Object.keys(freeHeld).map(Number); if (!ms.length) return;
    var n = $("#free-note"); n.textContent = MK.chordName(ms); n.classList.add("on");
    n.style.color = freeKb.colourAt(Math.min.apply(null, ms));
  }
  function freeDown(m, id, vel, sound) {
    freeUp(id);
    freeVoices[id] = { m: m, v: sound ? MKSound.down(m, vel) : null, n: null };
    if (taking) { var now = performance.now(); if (!take.t0) take.t0 = now; freeVoices[id].n = { m: m, t: (now - take.t0) / 1000, d: 0, v: vel }; take.notes.push(freeVoices[id].n); }
    freeHeld[m] = 1; freeName(); rise.down(m, id); logNote();
  }
  function freeUp(id) {
    var h = freeVoices[id]; if (!h) return;
    delete freeVoices[id]; if (h.v) MKSound.up(h.v);
    if (h.n) h.n.d = Math.max(0.05, (performance.now() - take.t0) / 1000 - h.n.t);
    rise.up(id);
    for (var k in freeVoices) if (freeVoices[k].m === h.m) return;
    delete freeHeld[h.m];
  }
  function showFree(scales) {
    show("free");
    if (!freeKb) {
      freeKb = new MKKeyboard($("#free-kb"), {
        onPress: function (m) { MKNative.haptic("kaoss"); MKSound.init(); MKSound.load(m, m); freeDown(m, "k" + m, 0.8, true); },
        onRelease: function (m) { freeUp("k" + m); }
      });
      rise = new MKRise($("#free-rise"), freeKb);
    }
    freeKb.range(freeBase, freeBase + freeSpan()); freeKb.labels(prefs.names);
    $("#free-names").setAttribute("aria-pressed", prefs.names);
    MKSound.init(); MKSound.load(freeBase, freeBase + freeSpan());
    midiIn.onOn = function (n, v) { freeKb.light(n, true); freeDown(n, "m" + n, 0.25 + v / 127 * 0.75, !!prefs.echo); };
    midiIn.onOff = function (n) { freeKb.light(n, false); freeUp("m" + n); };
    midiIn.onPedal = pedal;
    typingTo();
    showScale(); rise.draw();
    if (scales) $("#scalebar").scrollIntoView({ block: "start" });
  }
  function pedal(on) { MKSound.pedal(on); $("#free-pedal").setAttribute("aria-pressed", !!on); }
  $("#free-pedal").onclick = function () { pedal(this.getAttribute("aria-pressed") !== "true"); this.blur(); };
  // ── record what is played, hear it, keep it as a MIDI file
  function takeStop() {
    taking = false; takeTimers.forEach(clearTimeout); takeTimers = [];
    // a key still down when the recording stops ends there
    for (var id in freeVoices) if (freeVoices[id].n && !freeVoices[id].n.d) { freeVoices[id].n.d = Math.max(0.05, (performance.now() - take.t0) / 1000 - freeVoices[id].n.t); freeVoices[id].n = null; }
    $("#free-hear").textContent = "Play it back";
    var b = $("#free-rec"); b.textContent = take && take.notes.length ? "Record again" : "Record"; b.setAttribute("aria-pressed", false);
    $("#free-hear").hidden = !(take && take.notes.length); $("#free-save").hidden = !(take && take.notes.length);
  }
  $("#free-rec").onclick = function () {
    this.blur();
    if (taking) { takeStop(); return; }
    takeStop(); MKSound.stopAll(); take = { t0: 0, notes: [] }; taking = true;
    this.textContent = "Stop recording"; this.setAttribute("aria-pressed", true); $("#free-hear").hidden = $("#free-save").hidden = true;
  };
  $("#free-hear").onclick = function () {
    this.blur();
    if (takeTimers.length) { takeStop(); MKSound.stopAll(); return; }
    var t0 = MKSound.init().currentTime + 0.1, end = 0; this.textContent = "Stop";
    take.notes.forEach(function (n, i) {
      MKSound.load(n.m, n.m); MKSound.play(n.m, t0 + n.t, n.d, n.v); end = Math.max(end, n.t + n.d);
      takeTimers.push(setTimeout(function () { freeKb.flash(n.m, n.d * 1000); rise.down(n.m, "t" + i); }, 100 + n.t * 1000), setTimeout(function () { rise.up("t" + i); }, 100 + (n.t + n.d) * 1000));
    });
    takeTimers.push(setTimeout(takeStop, end * 1000 + 300));
  };
  // The app's web view can't download; there the file goes out through the share sheet.
  function takeFile() {
    var notes = take.notes.map(function (n) { return { midi: n.m, start: n.t * 2, dur: n.d * 2, vel: Math.round(n.v * 110) }; });   // seconds to beats at 120
    return new File([ModSuite.midi(notes, { bpm: 120, title: "modKeys" })], "modKeys-" + MK.dayKey() + ".mid", { type: "audio/midi" });
  }
  $("#free-save").onclick = function () {
    var f = takeFile(); this.blur();
    if (MKNative.app) { MKNative.share(f); return; }
    var a = document.createElement("a"), u = URL.createObjectURL(f); a.href = u; a.download = f.name; a.click(); setTimeout(function () { URL.revokeObjectURL(u); }, 5000);
  };
  $("#free-down").onclick = function () { if (freeBase > 24) { freeBase -= 12; showFree(); } };
  $("#free-up").onclick = function () { if (freeBase + freeSpan() < 96) { freeBase += 12; showFree(); } };
  $("#free-names").onclick = function () { prefs.names = !prefs.names; store.set("mk_prefs", prefs); freeKb.labels(prefs.names); this.setAttribute("aria-pressed", prefs.names); };

  (function () {
    var r = $("#sc-root"), t = $("#sc-type");
    MK.ROOTS.forEach(function (n) { r.add(new Option(pretty(n), n)); });
    t.add(new Option("Choose a scale…", ""));
    var g1 = document.createElement("optgroup"); g1.label = "Major, minor and the modes";
    var g2 = document.createElement("optgroup"); g2.label = "From around the world";
    MK.SCALES.forEach(function (sc, i) { (i < 12 ? g1 : g2).appendChild(new Option(sc.label, sc.id)); });
    t.appendChild(g1); t.appendChild(g2);
    r.value = prefs.scRoot || "C"; t.value = prefs.scType || "";
    r.onchange = t.onchange = function () { prefs.scRoot = r.value; prefs.scType = t.value; store.set("mk_prefs", prefs); showScale(); this.blur(); };   // so letter keys go back to the piano
  })();
  function curScale() { var id = $("#sc-type").value; return MK.SCALES.filter(function (x) { return x.id === id; })[0] || null; }
  function showScale() {
    var sc = curScale(), root = $("#sc-root").value, notes = $("#sc-notes"), play = $("#sc-play");
    if (freeKb) freeKb.tonic(MK.pcOf(root));   // the colours follow the key picked
    $("#sc-hear").disabled = !sc;
    play.setAttribute("aria-disabled", !sc);
    if (!sc) { if (freeKb) freeKb.marks(null); notes.innerHTML = ""; play.removeAttribute("href"); return; }
    var rpc = MK.pcOf(root), steps = MK.scaleSteps(sc), pcs = steps.map(function (st) { return (rpc + st.semis) % 12; });
    if (freeKb) freeKb.marks(function (m) { var pc = m % 12; return pc === rpc ? "root" : pcs.indexOf(pc) >= 0 ? "in" : null; });
    notes.innerHTML = "";
    steps.forEach(function (st) {
      var nm = MK.spell(60 + rpc + st.semis, root, st.n).replace(/-?\d+$/, ""), d = el("span", "sn");
      d.appendChild(el("b", "", pretty(nm))); d.appendChild(el("small", "", st.deg.replace(/b/g, "♭").replace(/#/g, "♯")));
      d.style.setProperty("--c", MKKeyboard.colourOf(MK.midi(MK.spell(60 + rpc + st.semis, root, st.n)), rpc));
      notes.appendChild(d);
    });
    play.href = "#song-scale-" + root.replace("#", "s") + "-" + sc.id;
  }
  $("#sc-hear").onclick = function () {
    var sc = curScale(); if (!sc) return;
    MKSound.init();
    var song = MK.scaleSong($("#sc-root").value, sc), ctx = MKSound.ctx(), sp = 0.32, t0 = ctx.currentTime + 0.1, t = 0;
    MKSound.load(48, 84);
    song.rh.forEach(function (n) {
      var m = MK.midi(n[0]), at = t;
      MKSound.play(m, t0 + at * sp, sp * 1.1, 0.8);
      setTimeout(function () { if (!freeKb) return; freeKb.flash(m, sp * 900); rise.down(m, "s" + at); setTimeout(function () { rise.up("s" + at); }, sp * 900); }, at * sp * 1000 + 100);
      t += 1;
    });
  };

  // ───────────── computer keys play the piano ─────────────
  // A row of letters is a piano: A is C, W is C♯, S is D … K is the next C. Z and X
  // move an octave. Letters show on the keys once the computer keys are used.
  var CODES = ["KeyA", "KeyW", "KeyS", "KeyE", "KeyD", "KeyF", "KeyT", "KeyG", "KeyY", "KeyH", "KeyU", "KeyJ", "KeyK", "KeyO", "KeyL", "KeyP", "Semicolon", "Quote"];
  var typing = { base: null, used: false };
  function activeKb() { return route.name === "free" ? freeKb : route.name === "song" && S ? kb : route.name === "ear" ? earKb : null; }
  function typingTo() {
    var k = activeKb(); if (!k) return;
    if (route.name === "free") typing.base = freeBase + (freeSpan() >= 19 ? 12 : 0);
    else { var b = 60; while (b + 12 > k.hi && b - 12 >= k.lo) b -= 12; while (b < k.lo) b += 12; typing.base = b; }
    k.typeLabels(typing.used ? typing.base : null);
  }
  var hint = $("#type-hint");
  if (window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches) hint.hidden = false;
  document.addEventListener("keydown", function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var tg = e.target && e.target.tagName; if (tg === "TEXTAREA" || tg === "INPUT" || tg === "SELECT") return;
    var k = activeKb(); if (!k || !$("#cheer").hidden) return;
    if (e.code === "Space" && route.name === "free" && !(tg === "BUTTON" || tg === "A")) { e.preventDefault(); if (!e.repeat) pedal(true); return; }
    if (e.code === "KeyZ" || e.code === "KeyX") {
      e.preventDefault();
      var up = e.code === "KeyX";
      if (route.name === "free") { if (up) $("#free-up").click(); else $("#free-down").click(); }
      else { var nb = typing.base + (up ? 12 : -12); if (nb + 12 > k.lo && nb <= k.hi) typing.base = nb; }
      typing.used = true; k.typeLabels(typing.base); return;
    }
    var i = CODES.indexOf(e.code); if (i < 0) return;
    e.preventDefault(); if (e.repeat) return;
    if (!typing.used) { typing.used = true; k.typeLabels(typing.base); }
    k.press(typing.base + i, "key-" + e.code);
  });
  document.addEventListener("keyup", function (e) { var k = activeKb(); if (e.code === "Space" && route.name === "free") pedal(false); if (k && CODES.indexOf(e.code) >= 0) k.releaseId("key-" + e.code); });
  window.addEventListener("blur", function () { var k = activeKb(); if (k) CODES.forEach(function (c) { k.releaseId("key-" + c); }); });

  // ───────────── a song ─────────────
  var S = null; // the open song's state
  var tapAt = 0;  // the last touch on the screen keys, so the mic doesn't count their sound again
  var kb = new MKKeyboard($("#kb"), {
    onPress: function (m) { MKNative.haptic("kaoss"); tapAt = performance.now(); MKSound.init(); var v = MKSound.down(m, 0.8); S && (S.voices[m] = v); if (S) onPlayed(m, performance.now(), "screen"); },
    onRelease: function (m) { tapAt = performance.now(); if (S && S.voices[m]) { MKSound.up(S.voices[m]); delete S.voices[m]; } }
  });
  // The mic hears the screen's own sound: ignore it while a screen key is down and a moment after.
  function screenSounding() { return Object.keys(kb.down).length > 0 || performance.now() - tapAt < 1000; }
  var staff = new MKStaff($("#staff"));
  var fall = new MKFall($("#fall"), kb);
  var map = new MKMap($("#map"), { onRange: function (r) { pickBars(r); } });
  var cheerMap = new MKMap($("#cheer-map"));
  // Falling notes or sheet music. The sheet is only drawn while it shows (it needs
  // its width), so everything else talks to sheet(), which is a no-op when hidden.
  var NOSHEET = { set: noop, show: noop, reset: noop, follow: noop, markMoment: noop, wobble: noop };
  function noop() {}
  // A piece to read is always sheet music: falling notes would read it for you.
  function view() { return S && S.song.reading ? "sheet" : prefs.view; }
  function sheet() { return view() === "sheet" ? staff : NOSHEET; }
  function applyView() {
    var v = view();
    $("#paper").hidden = v !== "sheet"; $("#fall").hidden = v !== "fall";
    $("#song").classList.toggle("reading", v === "sheet");
    $("#views").hidden = !!(S && S.song.reading);
    [].forEach.call($("#views").children, function (b) { b.setAttribute("aria-pressed", b.dataset.view === v); });
    if (!S) return;
    var show = prefs.fingers && !S.song.reading;
    fall.fingers(show ? S.fing : null);
    var byNote = {};
    S.moms.forEach(function (m, i) { m.refs.forEach(function (r) { var f = S.fing[i][r.hand], t = r.keys.map(function (k) { return f[k]; }).filter(Boolean); if (t.length) byNote[r.hand + ":" + r.i] = t.join(""); }); });
    staff.fingers(show ? byNote : null);
    if (v === "sheet") { fall.stop(); staff.set(S.play, S.hands); }
    else { fall.set(S.moms, S.tonic); showWindow(); fall.start(); }
  }
  [].forEach.call($("#views").children, function (b) {
    b.onclick = function () { if (prefs.view === b.dataset.view) return; stop(); prefs.view = b.dataset.view; store.set("mk_prefs", prefs); applyView(); idleCue(true); };
  });
  // where the falling notes rest when nothing is playing: the first notes just above the keys
  function fallHome() { fall.clock(null); fall.clearMarks(); var m = S && S.moms[S.from]; fall.glide(m ? m.t - 0.6 : 0); }

  function showSong(id) {
    show("song");
    var song = findSong(id);
    if (!song) { location.hash = "#shelf"; return; }
    var lv = MK.levels(song), want = (prefs.lvl || {})[id] || 1;
    if (!lv.some(function (L) { return L.n === want; })) want = lv[0].n;
    // pieces to read come and go, so their stars are kept by level
    S = { song: song, pid: song.reading ? "read-" + song.reading : id, level: want, hand: "both", mode: null, voices: {}, timers: [], tonic: MK.tonic(song), spd: 0 };
    kb.tonic(S.tonic);
    $("#song-title").textContent = song.title;
    $("#song-by").textContent = song.by;
    document.querySelector("#song .back").setAttribute("href", song.reading ? "#read" : song.scale ? "#scales" : "#shelf");
    document.querySelector("#song .back").textContent = song.reading ? "‹ Levels" : song.scale ? "‹ Scales" : "‹ Tunes";
    openOptions(false);
    renderInputs(); renderSpeed(); renderHelp();
    setLevel(want, "both");
    // playing on the screen: the falling notes and the keys in view from the start
    if (prefs.input === "screen") requestAnimationFrame(function () { showKeys(false); });
  }
  // Scroll so the whole keyboard is on screen (on a phone it starts below the fold). The
  // keys end the page, so scroll to the bottom: that holds when Safari's bar comes and goes.
  function showKeys(smooth) {
    var r = $("#kb").getBoundingClientRect();
    if (r.height && (r.bottom > innerHeight || r.top < 0)) window.scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }
  // The keys to show: the tune's own range and a little round it, so on a phone each key is
  // as wide as it can be. A tune inside one hand gets ten white keys, not three octaves.
  function keySpan(lo, hi) {
    var W = innerWidth, least = W < 560 ? 10 : W < 900 ? 15 : 22, whites = function () { var n = 0; for (var m = lo; m <= hi; m++) if ([1, 3, 6, 8, 10].indexOf(m % 12) < 0) n++; return n; };
    lo -= 1; hi += 1;
    for (var up = false; whites() < least && (lo > 21 || hi < 108); up = !up) { if (up) hi = Math.min(108, hi + 1); else lo = Math.max(21, lo - 1); }
    return [lo, hi];
  }
  // The arranged tune for the level, and which hands play it.
  function setLevel(level, hand) {
    S.level = level; S.hand = level > 1 || S.song.imported ? hand : "both";
    S.play = MK.arrange(S.song, level);
    var credit = $("#edition-credit"), source = $("#edition-source");
    credit.hidden = !(S.play.score && S.play.edition.credit);
    if (!credit.hidden) {
      source.textContent = S.play.edition.credit;
      source.href = S.play.edition.source;
    }
    // the hands this level has notes for, then the ones chosen
    var has = ["rh", "lh"].filter(function (h) { return Array.isArray(S.play[h]) && S.play[h].some(function (x) { return x && (typeof x === "string" || x[0] !== "r"); }); });
    S.hands = has.length < 2 || S.hand === "both" ? has : [S.hand];
    if (S.hands.length < 2 && has.length < 2) S.hand = "both";
    S.hasBoth = has.length > 1;
    S.key = (S.song.reading ? "L1" : "L" + level) + (S.hand === "both" ? "" : "-" + S.hand);
    if (!S.song.reading) { prefs.lvl = prefs.lvl || {}; prefs.lvl[S.song.id] = level; store.set("mk_prefs", prefs); }
    S.moms = MK.moments(S.play, S.hands);
    S.bars = MK.bars(S.play, S.hands[0]); S.fing = MK.fingerMoments(S.moms);
    S.back = backing(has); S.range = null; S.drill = null; S.spd = 0; S.from = 0; S.to = S.moms.length;
    var lo = 127, hi = 0;
    S.moms.forEach(function (m) { m.midis.forEach(function (x) { lo = Math.min(lo, x); hi = Math.max(hi, x); }); });
    S.lo = lo; S.hi = hi;
    var span = keySpan(lo, hi);
    kb.range(span[0], span[1]); kb.labels(prefs.names && !S.song.reading); kb.clear();
    MKSound.init(); MKSound.load(lo, hi);
    if (S.back.length) MKSound.load(Math.min.apply(null, S.back.map(function (b) { return b.keys[0]; })), Math.max.apply(null, S.back.map(function (b) { return b.keys[b.keys.length - 1]; })));
    applyView();
    map.set(S.bars, S.moms, function (m) { return S.song.reading ? "#8a90b5" : kb.colourAt(m); }); map.known(knownBars());
    $("#best").replaceChildren(starsRow((progress[S.pid] || {})[S.key] || 0, "small"));
    renderLevels(); renderHelp(); renderRange();
    typingTo();
    var L = MK.levels(S.song).filter(function (x) { return x.n === level; })[0];
    idleCue(true);
    sayIdle(MK.levels(S.song).length > 1 ? "Level " + level + ": " + L.tip.charAt(0).toLowerCase() + L.tip.slice(1) + ". " : "");
  }
  function sayIdle(lead) {
    say((lead || "") + (S.song.reading ? "Read the blue note and play it to begin." : "Touch the glowing key to play, or Watch to hear it first."));
  }
  function knownBars() { return S.song.reading ? [] : (known[S.song.id] || {})[S.key] || []; }

  // What plays under you: the other hand when you practise one, or a bass from the tune's
  // chords when the level is the tune alone. [{t, beats, keys}], nothing for both hands.
  function backing(has) {
    var src = null, h = "lh";
    if (S.hands.length === 1 && has.length === 2) { src = S.play; h = S.hands[0] === "rh" ? "lh" : "rh"; }
    else if (S.hands.length === 1 && !S.song.imported && !S.song.scale && (S.song.ch || S.song.lh)) src = MK.arrange(S.song, S.song.ch ? 3 : 2);
    if (!src || !src[h]) return [];
    var out = [];
    MK.moments(src, [h]).forEach(function (m) { m.refs.forEach(function (r) { out.push({ t: m.t, beats: r.beats, keys: r.keys.slice().sort(function (a, b) { return a - b; }) }); }); });
    return out;
  }
  // Through the microphone the backing and the clicks would be heard as playing, so there
  // they wait to be asked for (with headphones on).
  function helpOn(k) { return prefs.input === "mic" ? !!prefs[k + "Mic"] : prefs[k] == null ? k === "band" : !!prefs[k]; }

  function renderLevels() {
    var box = $("#levels"), lv = MK.levels(S.song); box.innerHTML = "";
    box.hidden = lv.length < 2;
    lv.forEach(function (L) {
      var got = (progress[S.pid] || {})["L" + L.n] || 0;
      var b = el("button", "lv"); b.setAttribute("aria-pressed", S.level === L.n); b.title = L.tip;
      b.appendChild(el("span", "n", String(L.n))); b.appendChild(el("span", "nm", L.name));
      if (got) b.appendChild(el("span", "got", "★" + got));
      b.onclick = function () { stop(); setLevel(L.n, S.hand); };
      box.appendChild(b);
    });
    var hb = $("#hands"); hb.innerHTML = "";
    hb.hidden = !S.hasBoth;
    [["both", "Both hands"], ["rh", "Right only"], ["lh", "Left only"]].forEach(function (h) {
      var b = el("button", "seg", h[1]); b.setAttribute("aria-pressed", S.hand === h[0]);
      b.onclick = function () { stop(); setLevel(S.level, h[0]); };
      hb.appendChild(b);
    });
  }
  function renderInputs() {
    var box = $("#inputs"); if (!box || !S) return; box.innerHTML = "";
    var opts = [["mic", "My piano"], ["screen", typing.used ? "Screen or keys" : "This screen"]];
    if (midiIn.ok) opts.unshift(["midi", "Piano cable"]);
    if (!opts.some(function (o) { return o[0] === prefs.input; })) prefs.input = "mic";
    opts.forEach(function (o) {
      var b = el("button", "seg", o[1]); b.setAttribute("aria-pressed", prefs.input === o[0]);
      b.onclick = function () { stop(); prefs.input = o[0]; prefs.chosen = true; store.set("mk_prefs", prefs); renderInputs(); renderHelp(); };
      box.appendChild(b);
    });
  }
  function renderHelp() {
    if (!S) return;
    var set = function (id, on, show) { var b = $(id); b.setAttribute("aria-pressed", !!on); b.hidden = show === false; };
    set("#names", prefs.names, !S.song.reading);
    set("#fingers", prefs.fingers, !S.song.reading);
    set("#band", helpOn("band"), !!(S.back && S.back.length));
    set("#click", helpOn("click"));
    set("#echo", prefs.echo, midiIn.ok && prefs.input === "midi");
  }
  ["band", "click"].forEach(function (k) {
    $("#" + k).onclick = function () {
      var key = prefs.input === "mic" ? k + "Mic" : k, on = !helpOn(k); stop(); prefs[key] = on; store.set("mk_prefs", prefs); renderHelp();
      if (on && prefs.input === "mic") say("Use headphones, or the microphone will hear " + (k === "band" ? "the other part" : "the clicks") + " as your playing.", "warn");
    };
  });
  $("#echo").onclick = function () { prefs.echo = !prefs.echo; store.set("mk_prefs", prefs); renderHelp(); };
  $("#fingers").onclick = function () { stop(); prefs.fingers = !prefs.fingers; store.set("mk_prefs", prefs); renderHelp(); applyView(); idleCue(true); };
  $("#names").onclick = function () { prefs.names = !prefs.names; store.set("mk_prefs", prefs); kb.labels(prefs.names); this.setAttribute("aria-pressed", prefs.names); };
  // The other piano: kept for next time, and heard at once.
  function showPiano() { ["#concert", "#free-concert"].forEach(function (b) { $(b).setAttribute("aria-pressed", !!prefs.concert); }); }
  MKSound.concert(!!prefs.concert); showPiano();
  ["#concert", "#free-concert"].forEach(function (b) {
    $(b).onclick = function () {
      stop(); prefs.concert = !prefs.concert; store.set("mk_prefs", prefs); showPiano(); this.blur();
      MKSound.init(); var mine = prefs.concert; MKSound.concert(mine);
      MKSound.load.apply(null, MKSound.range || [60, 67]).then(function () { if (prefs.concert === mine) [60, 64, 67].forEach(function (m) { MKSound.play(m, 0, 1.2, 0.8); }); });
    };
  });
  function openOptions(on) { $("#opts").classList.toggle("open", on); $("#more").setAttribute("aria-expanded", on); }
  $("#more").onclick = function () { openOptions(!$("#opts").classList.contains("open")); };

  var SPEEDS = [0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1, 1.1, 1.2];
  function renderSpeed() {
    var v = S && S.spd || prefs.speed; $("#speed").textContent = Math.round(v * 100) + "%";
    $("#slower").disabled = v <= SPEEDS[0]; $("#faster").disabled = v >= SPEEDS[SPEEDS.length - 1];
  }
  function stepSpeed(d) {
    var i = 0; SPEEDS.forEach(function (s, k) { if (Math.abs(s - prefs.speed) < Math.abs(SPEEDS[i] - prefs.speed)) i = k; });
    var was = S.mode, drilling = S.drill;
    // The beat clock is read from the speed, so changing it mid-tune would jump: start over at the new one.
    if (was === "watch" || was === "intime") stop();
    prefs.speed = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, i + d))]; store.set("mk_prefs", prefs); renderSpeed();
    if (was === "watch") startWatch(); else if (was === "intime" && !drilling) startTime();
  }
  $("#slower").onclick = function () { stepSpeed(-1); };
  $("#faster").onclick = function () { stepSpeed(1); };

  // ───────────── practising a few bars ─────────────
  function barWords(r) { return r[0] === r[1] ? "bar " + (r[0] + 1) : "bars " + (r[0] + 1) + "–" + (r[1] + 1); }
  function cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function pickBars(r) {
    if (!S) return;
    stop(); setRange(r);
    if (r) say(S.from < S.to ? cap(barWords(r)) + ", round and round. Touch the glowing key, or pick how to play." : "Nothing to play in " + barWords(r) + ".");
    else sayIdle();
  }
  function setRange(r) {
    S.range = r; S.from = 0; S.to = S.moms.length;
    if (r) {
      var a = S.bars[r[0]].start, z = S.bars[r[1]].start + S.bars[r[1]].len;
      while (S.from < S.moms.length && S.moms[S.from].t < a - 1e-6) S.from++;
      S.to = S.from; while (S.to < S.moms.length && S.moms[S.to].t < z - 1e-6) S.to++;
    }
    map.range(r); showWindow(); renderRange(); fallHome(); idleCue(true); sheetHome();
  }
  function showWindow() { var r = S && S.range; if (r) fall.window(S.bars[r[0]].start, S.bars[r[1]].start + S.bars[r[1]].len); else fall.window(null); }
  function sheetHome() { sheet().reset(); if (S.moms[S.from]) sheet().follow(S.moms[S.from]); else sheet().show(0); }
  function renderRange() {
    var t = S.range || S.drill ? null : MK.trouble(knownBars()), fix = $("#fix");
    fix.hidden = !t; if (t) { fix.textContent = "Fix " + barWords(t); fix.onclick = function () { startDrill(t); }; }
    $("#whole").hidden = !S.range;
  }
  $("#whole").onclick = function () { pickBars(null); };

  // ── the drill (MK.DRILL): the same bars, from finding the notes to full speed
  function startDrill(r) {
    stop(); setRange(r); S.drill = { step: 0, fails: 0 };
    renderRange(); drillStep();
  }
  function drillStep() {
    var d = MK.DRILL[S.drill.step];
    S.spd = d.mode === "intime" ? d.speed * prefs.speed : 0; renderSpeed(); renderDrill();
    if (d.mode === "turn") startTurn(); else startTime();
  }
  function renderDrill() {
    var ol = $("#drill-steps"); $("#drill").hidden = !S.drill; $("#song").classList.toggle("drilling", !!S.drill); ol.innerHTML = "";
    if (!S.drill) return;
    MK.DRILL.forEach(function (d, i) { var li = el("li", i < S.drill.step ? "past" : i === S.drill.step ? "now" : "", d.name); if (i === S.drill.step) li.setAttribute("aria-current", "step"); ol.appendChild(li); });
  }
  function drillPass(r) {
    var n = MK.drillNext(S.drill, r); S.drill = { step: n.step, fails: n.fails };
    if (n.done) {
      var bars = S.range; S.drill = null; S.spd = 0; stop(); renderSpeed(); renderDrill(); setRange(null);
      MKNative.haptic("bounce");
      say(cap(barWords(bars)) + (bars[0] === bars[1] ? " is" : " are") + " yours, at full speed. Now the whole tune.", "good");
      return;
    }
    say(n.up ? "Good. Next: " + lower(MK.DRILL[n.step].name) + "." : n.down ? "Back a step: " + lower(MK.DRILL[n.step].name) + "." : "Once more.", n.up ? "good" : "soft");
    later(drillStep, 1100);
  }
  function lower(t) { return t.charAt(0).toLowerCase() + t.slice(1); }

  // a note's name as the tune spells it: flats in a flat key (only files say which)
  var FLATS = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
  function noteName(x) { return S && S.song.flat ? FLATS[x % 12] + (Math.floor(x / 12) - 1) : pretty(MK.name(x)); }
  function say(t, cls) { var s = $("#say"); s.textContent = t; s.className = "say" + (cls ? " " + cls : ""); }
  function spb() { return 60 / (S.play.tempo * (S.spd || prefs.speed)); }
  function later(fn, ms) { var id = setTimeout(fn, ms); S.timers.push(id); return id; }
  function setModeButtons(mode) {
    idleCue(mode == null);
    MKNative.awake(mode != null);
    if (mode) openOptions(false);
    $("#song").classList.toggle("playing", mode != null);
    [["watch", "#watch"], ["turn", "#turn"], ["intime", "#intime"]].forEach(function (p) {
      var b = $(p[1]); b.classList.toggle("on", mode === p[0]);
      b.querySelector(".lbl").textContent = mode === p[0] ? "Stop" : b.dataset.label;
    });
  }
  // the fingers for a moment, both hands in one table
  function fingersFor(i) { var o = {}, f = S.fing[i]; if (!prefs.fingers || S.song.reading || !f) return null; for (var h in f) for (var k in f[h]) o[k] = f[h][k]; return o; }

  // Nothing running: the first keys glow, and touching one starts Your turn. A piece to
  // read marks the note on the paper instead: finding the key is the exercise.
  function idleCue(on) {
    var first = S && S.moms && S.moms[S.from]; if (!first) return;
    for (var k in kb.keys) kb.keys[k].classList.remove("glow");
    kb.want([]);
    if (S.song.reading) { sheet().markMoment(first, on ? "mk-now" : ""); return; }
    kb.glow(first.midis, on); kb.want(on ? first.midis : [], fingersFor(S.from));
  }

  // Stop the clocks and the sound, keep the microphone: between passes of a loop.
  function quiet() {
    S.timers.forEach(clearTimeout); S.timers = [];
    if (S.raf) cancelAnimationFrame(S.raf); S.raf = 0;
    MKSound.stopAll(); kb.clear(); $("#beatdot").className = "beatdot";
  }
  // Stop whatever is running; release the mic.
  function stop() {
    if (!S) return;
    quiet();
    MKListen.stop(); MKListen.onNote = null; MKListen.onChord = null;
    midiIn.onOn = midiIn.onOff = midiIn.onPedal = null;
    if (S.drill) { S.drill = null; S.spd = 0; renderSpeed(); renderDrill(); }
    S.mode = null; setModeButtons(null); fallHome(); map.head(null); renderRange(); saveLog();
  }
  function leave() {
    if (S) stop(); S = null; fall.stop(); midiIn.onOn = midiIn.onOff = midiIn.onPedal = null;
    if (taking || takeTimers.length) takeStop();
    earStop(); MKSound.pedal(false); $("#free-pedal").setAttribute("aria-pressed", false); MKSound.stopAll(); saveLog();
  }
  // where this run begins and ends, in beats
  function runStart() { return S.range ? S.bars[S.range[0]].start : 0; }
  function runEnd() { return S.range ? S.bars[S.range[1]].start + S.bars[S.range[1]].len : MK.songBeats(S.play); }

  // ── Watch: play it, lighting keys and notes
  $("#watch").onclick = function () { if (S.mode === "watch") { stop(); return; } stop(); startWatch(); };
  function startWatch() {
    MKSound.init(); S.mode = "watch"; setModeButtons("watch"); showKeys(true);
    sheetHome(); say("Listen and watch the keys.");
    var ctx = MKSound.ctx(), t0 = ctx.currentTime + 0.35, sp = spb(), perf0 = performance.now() + 350, b0 = runStart(), b1 = runEnd();
    fall.clearMarks(); fall.clock(function () { return b0 + (performance.now() - perf0) / 1000 / sp; });
    S.moms.slice(S.from, S.to).forEach(function (m) {
      var at = (m.t - b0) * sp, when = t0 + at, dur = 0;
      m.refs.forEach(function (r) { var d = r.beats * sp; dur = Math.max(dur, d); r.keys.forEach(function (k) { MKSound.play(k, when, d * 0.92, r.hand === "lh" ? 0.55 : 0.8); }); });
      later(function () { sheet().follow(m); sheet().markMoment(m, "mk-now"); m.midis.forEach(function (k) { kb.light(k, true); }); }, perf0 - performance.now() + at * 1000);
      later(function () { sheet().markMoment(m, ""); m.midis.forEach(function (k) { kb.light(k, false); }); }, perf0 - performance.now() + (at + Math.min(dur, sp) * 0.9) * 1000);
    });
    if (helpOn("band") && S.level === 1) playBacking(b0, b1, t0);
    if (helpOn("click")) clicks(b0, b1, t0);
    (function follow() { if (!S || S.mode !== "watch") return; map.head(Math.max(b0, Math.min(b1, b0 + (performance.now() - perf0) / 1000 / sp))); S.raf = requestAnimationFrame(follow); })();
    later(function () {
      if (S.range) { quiet(); startWatch(); return; }
      stop(); sheetHome(); idleCue(true); say(S.song.reading ? "Your turn." : "Your turn! Touch the glowing key to start.", "good");
    }, perf0 - performance.now() + (b1 - b0) * sp * 1000 + (S.range ? 0 : 400));
  }
  // The part under yours, from beat a up to beat b; beat a sounds at audio time t0.
  function playBacking(a, b, t0) {
    var sp = spb();
    S.back.forEach(function (n) {
      if (n.t < a - 1e-6 || n.t >= b - 1e-6) return;
      n.keys.forEach(function (k) { MKSound.play(k, t0 + (n.t - a) * sp, Math.max(0.12, n.beats * sp * 0.92), 0.42); });
    });
  }
  // How a bar is counted: 6/8 in dotted beats, the rest in quarter notes.
  function pulse() { return S.play.time[1] === 8 ? 1.5 : 1; }
  function clicks(a, b, t0) {
    var sp = spb();
    S.bars.forEach(function (bar) {
      // a short first bar counts back from its bar line, so its last beat lands on one
      var full = MK.barBeats(S.play), off = bar === S.bars[0] && bar.len < full - 1e-6 ? full - bar.len : 0;
      for (var x = 0; x < full - 1e-6; x += pulse()) { var t = bar.start - off + x; if (t >= bar.start - 1e-6 && t < bar.start + bar.len - 1e-6 && t >= a - 1e-6 && t < b - 1e-6) MKSound.click(t0 + (t - a) * sp, x === 0); }
    });
  }

  // Start listening for whichever input is chosen, then call start().
  function withInput(start) {
    MKSound.init();
    if (prefs.input === "mic") {
      if (MKListen.running()) { start(); return; }
      say("Starting the microphone…");
      MKListen.start(MKSound.ctx()).then(start, function (e) {
        stop();
        say(MKNative.micBlocked ? MKNative.micBlocked : e && e.message === "insecure" ? "The microphone needs the https address, modriff.com/piano." :
          "The microphone is blocked. In Safari tap ᴀA, then Website Settings, and allow Microphone. Or choose This screen.", "warn");
      });
    } else start();
  }
  // A key was played (screen, MIDI) or heard (mic). `how`: "screen" | "midi" | "mic"
  function onPlayed(m, t, how) {
    if (!S) return;
    // the screen keys always count, whatever else is chosen; with nothing running,
    // touching the glowing first key starts Your turn
    if (how === "screen" && !S.mode) { logNote(); tapToStart(m); return; }
    if (!S.mode || S.mode === "watch") return;
    if (how === "mic" && screenSounding()) return;
    logNote();
    if (S.mode === "turn") turnPlayed([m], how, null);
    else if (S.mode === "intime") timePlayed(m, t, how);
  }
  // how each bar went this pass: {bar: [notes, good ones]}
  function tally(m, good) { var b = MK.barAt(S.bars, m.t), t = S.tally[b] = S.tally[b] || [0, 0]; t[0]++; t[1] += good; }

  // ── Your turn: wait for each note
  $("#turn").onclick = function () { if (S.mode === "turn") { stop(); return; } stop(); startTurn(); };
  function startTurn(then) {
    if (S.from >= S.to) { say("Nothing to play there."); return; }
    S.mode = "turn"; setModeButtons("turn"); fall.clock(null); fall.clearMarks(); sheetHome(); showKeys(true);
    withInput(function () {
      if (!S || S.mode !== "turn") return;
      beginTurn();
      if (then) then();
    });
  }
  function beginTurn() {
    S.i = S.from; S.misses = 0; S.firstTry = 0; S.missHere = 0; S.got = {}; S.tally = {};
    fall.clearMarks(); sheetHome(); hookInputs(); cue();
  }
  // A touch on the keys with nothing running. The first note starts Your turn and counts;
  // any other key just sounds, for playing around. Started by touch, the screen is the
  // instrument, so the mic isn't switched on (and doesn't ask for permission).
  function tapToStart(m) {
    var first = S.moms[S.from];
    if (!first || S.from >= S.to || first.midis.indexOf(m) < 0 || !$("#cheer").hidden) return;
    if (prefs.input === "mic") { prefs.input = "screen"; store.set("mk_prefs", prefs); renderInputs(); renderHelp(); }
    startTurn(function () { turnPlayed([m], "screen", null); });
  }
  function hookInputs() {
    MKListen.onNote = function (ev) { onPlayed(ev.midi, ev.t, "mic"); };
    MKListen.onChord = function (r) { if (screenSounding()) return; logNote(); if (S && S.mode === "turn") turnPlayed(null, "mic", r); else if (S && S.mode === "intime") timeChord(r); };
    midiIn.onOn = function (n, v) {
      kb.flash(n, 220);
      if (prefs.echo && prefs.input === "midi" && S) { MKSound.up(S.voices["m" + n]); S.voices["m" + n] = MKSound.down(n, 0.25 + v / 127 * 0.75); }
      if (prefs.input === "midi") onPlayed(n, performance.now(), "midi");
    };
    midiIn.onOff = function (n) { if (S && S.voices["m" + n]) { MKSound.up(S.voices["m" + n]); delete S.voices["m" + n]; } };
    midiIn.onPedal = MKSound.pedal;
  }
  function cue() {
    var m = S.moms[S.i];
    sheet().follow(m); sheet().markMoment(m, "mk-now"); if (!S.song.reading) kb.want(m.midis, fingersFor(S.i)); S.got = {}; S.missHere = 0;
    fall.glide(m.t); map.head(m.t);   // the notes wait, resting on the keys, until they are played
    if (prefs.input === "mic") MKListen.expectChord(m.midis);
    if (S.song.reading) { say(m.midis.length > 1 ? "Play the blue notes together." : "Play the blue note."); return; }
    var names = m.midis.map(function (x) { return noteName(x); });
    say(names.length > 1 ? "Play " + names.join(" and ") + " together." : "Play " + names[0] + ".");
  }
  function turnPlayed(ms, how, chord) {
    var m = S.moms[S.i]; if (!m || S.i >= S.to) return;
    if (MKNative.log) MKNative.log("heard " + how + " " + (ms ? ms.join(",") : "chord") + " for note " + S.i + " (wants " + m.midis.join(",") + ")");
    var right;
    if (chord) right = chord.ok;
    else if (how === "mic") {
      right = MK.matchMic(m.midis, ms[0]);
      // A microphone also hears the note before still ringing, and now and then a stray
      // low reading. Neither is the child's mistake, so neither counts as a miss.
      if (!right) {
        var prev = S.moms[S.i - 1], lo = S.lo - 12, hi = S.hi + 12;
        if (ms[0] < lo || ms[0] > hi) return;
        if (prev && performance.now() - S.advAt < 1200 && MK.matchMic(prev.midis, ms[0])) return;
      }
    }
    else {
      if (m.midis.indexOf(ms[0]) >= 0) { S.got[ms[0]] = 1; right = MK.matchExact(m.midis, new Set(Object.keys(S.got).map(Number))); if (!right) return; }
      else right = false;
    }
    if (right) {
      if (S.missHere === 0) S.firstTry++;
      tally(m, S.missHere === 0 ? 1 : 0);
      sheet().markMoment(m, "mk-done"); kb.hint(m.midis, false); fall.mark(m.idx, "done");
      if (how === "mic") m.midis.forEach(function (x) { kb.flash(x, 250); });
      S.i++; S.advAt = performance.now();
      // the part underneath goes on to where the next note is due, and waits there too
      var next = S.moms[S.i];
      if (helpOn("band")) playBacking(m.t, S.i < S.to && next ? next.t : runEnd(), MKSound.now());
      if (S.i >= S.to) return passDone({ misses: S.misses, firstTry: S.firstTry, total: S.to - S.from });
      cue();
    } else {
      S.misses++; S.missHere++;
      sheet().wobble(m);
      var heard = chord ? "" : noteName(ms[0]);
      if (S.missHere >= 2) kb.hint(m.midis, true);
      if (S.song.reading && S.missHere < 2) { say((heard ? "That was " + heard + ". " : "Not quite. ") + "Look again.", "soft"); return; }
      say((heard ? "That was " + heard + ". " : "Not quite. ") + "Try " + m.midis.map(function (x) { return noteName(x); }).join(" and ") + ".", "soft");
    }
  }

  // ── In time: keep the beat
  $("#intime").onclick = function () { if (S.mode === "intime") { stop(); return; } stop(); startTime(); };
  function startTime() {
    if (S.from >= S.to) { say("Nothing to play there."); return; }
    S.mode = "intime"; setModeButtons("intime"); sheetHome(); showKeys(true);
    withInput(function () { if (S && S.mode === "intime") beginTime(); });
  }
  function beginTime() {
    hookInputs();
    var sp = spb(), step = pulse(), full = MK.barBeats(S.play), dot = $("#beatdot"), b0 = runStart(), b1 = runEnd();
    // A bar is counted in. A tune that starts on a short bar starts inside the count: the
    // numbers run on into it, as a teacher would count it, so "one" is always a bar line.
    var lead = b0 === 0 && S.bars[0].len < full - 1e-6 ? 2 * full - S.bars[0].len : full;
    if (lead / step < 2) lead += full;
    S.wrong = 0; S.matched = {}; S.marked = {}; S.offs = []; S.cur = -1; S.chordGot = {}; S.tally = {}; S.b0 = b0;
    S.start = performance.now() + 500 + lead * sp * 1000;
    for (var i = 0; i < S.from; i++) S.marked[i] = 1;   // the notes before these bars are not waited for
    fall.clearMarks(); fall.clock(function () { return beatNow(performance.now()); });
    var au = function (b) { return MKSound.now() + (S.start - performance.now()) / 1000 + (b - b0) * sp; };
    for (var x = 0; x < lead - 1e-6; x += step) (function (x) {
      var one = Math.round((x % full) / step);
      MKSound.click(au(b0 - lead + x), one === 0);
      later(function () { dot.className = "beatdot count"; say(String(one + 1), "big"); later(function () { dot.className = "beatdot"; }, 120); }, 500 + x * sp * 1000);
    })(x);
    if (helpOn("band")) playBacking(b0, b1, au(b0));
    if (helpOn("click")) clicks(b0, b1, au(b0));
    later(function () { say("Play!", "big"); tick(); }, 500 + lead * sp * 1000 - 30);
  }
  function beatNow(t) { return S.b0 + (t - S.start) / 1000 / spb(); }
  function tick() {
    if (!S || S.mode !== "intime") return;
    var b = beatNow(performance.now()), dot = $("#beatdot");
    dot.className = "beatdot" + ((b % 1 + 1) % 1 < 0.12 ? " on" : "");
    map.head(Math.max(S.b0, b));
    // the next moment to play
    var next = null;
    for (var i = S.from; i < S.to; i++) { var m = S.moms[i];
      if (!S.matched[i] && !S.marked[i] && b > m.t + 0.25) { S.marked[i] = 1; tally(m, 0); sheet().markMoment(m, "mk-miss"); fall.mark(m.idx, "miss"); }
      if (!next && !S.matched[i] && !S.marked[i]) next = m; }
    if (next) {
      if (S.cur !== next.idx) { S.cur = next.idx; sheet().follow(next); if (!S.song.reading) kb.want(next.midis, fingersFor(next.idx)); if (prefs.input === "mic") MKListen.expectChord(next.midis); }
    } else kb.want([]);
    // bars being looped run to their bar line, so the next time round keeps the count
    if (b > (S.range ? runEnd() : S.moms[S.to - 1].t + 1) && !next) return timeDone();
    S.raf = requestAnimationFrame(tick);
  }
  function timePlayed(midi, t, how) {
    var b = beatNow(t), best = null;
    if (b < S.b0 - 0.3) return;   // noodling during the count is nobody's mistake
    S.moms.forEach(function (m, i) {
      if (i >= S.to || S.matched[i] || S.marked[i] || Math.abs(m.t - b) > 0.25 + 1e-9) return;
      var ok = how === "mic" ? MK.matchMic(m.midis, midi) : m.midis.indexOf(midi) >= 0;
      if (ok && (!best || Math.abs(m.t - b) < Math.abs(best.m.t - b))) best = { m: m, i: i };
    });
    if (!best) { S.wrong++; return; }
    var m = best.m;
    if (m.midis.length > 1 && how !== "mic") {   // a chord on screen/MIDI: every key, within the window
      S.chordGot = S.chordGot || {}; var g = S.chordGot[best.i] = S.chordGot[best.i] || {}; g[midi] = 1;
      if (!MK.matchExact(m.midis, new Set(Object.keys(g).map(Number)))) return;
    }
    hitInTime(best.i, b);
  }
  function timeChord(r) {
    var b = beatNow(r.t); if (b < S.b0 - 0.3) return;
    var cands = S.moms.filter(function (m, i) { return i < S.to && !S.matched[i] && !S.marked[i] && m.midis.length > 1 && Math.abs(m.t - b) <= 0.25; });
    if (!cands.length || !r.ok) { S.wrong++; return; }
    hitInTime(cands[0].idx, b);
  }
  function hitInTime(i, b) {
    var m = S.moms[i], how = MK.timing(b - m.t);
    S.matched[i] = how; S.offs.push(b - m.t); tally(m, how === "on" ? 1 : 0.7);
    sheet().markMoment(m, how === "on" ? "mk-done" : "mk-" + how); fall.mark(m.idx, "done");
    if (how !== "on") fall.pop(m.midis, how === "early" ? "Early" : "Late", "#ffd23f");
    m.midis.forEach(function (x) { kb.flash(x, 200); });
  }
  function timeDone() {
    var total = S.to - S.from, hit = Object.keys(S.matched).length, skipped = total - hit;
    var off = Object.keys(S.matched).filter(function (k) { return S.matched[k] !== "on"; }).length;
    var note = !hit ? "" : off ? off + " note" + (off > 1 ? "s were" : " was") + " a little early or late. " + MK.lean(S.offs, spb()) : "Right on the beat.";
    passDone({ misses: S.wrong + skipped, firstTry: hit, total: total }, note.trim());
  }

  // ── the end of a pass: remember the bars, then drill on, go round again, or finish
  function passDone(r, note) {
    if (!S.song.reading) {
      var pass = S.bars.map(function (b, i) { var t = S.tally[i]; return t ? t[1] / t[0] : null; });
      var k = known[S.song.id] = known[S.song.id] || {}; k[S.key] = MK.remember(k[S.key], pass);
      store.set("mk_bars", known); map.known(k[S.key]);
    }
    if (S.song.group || S.song.chart || S.song.imported) { seen[S.song.id] = MK.dayKey(); store.set("mk_seen", seen); }
    if (S.drill) { quiet(); drillPass(r); return; }
    if (S.range) {
      var mode = S.mode; quiet();
      say(r.misses === 0 ? "Clean! Again." : r.misses + (r.misses === 1 ? " slip." : " slips.") + " Again.", r.misses === 0 ? "good" : "soft");
      later(function () { if (mode === "turn") beginTurn(); else beginTime(); }, mode === "turn" ? 900 : 300);
      return;
    }
    finish(r, note);
  }
  function finish(r, note) {
    var stars = MK.stars(r), id = S.pid;
    var p = progress[id] = progress[id] || {}; var newBest = stars > (p[S.key] || 0);
    p[S.key] = Math.max(p[S.key] || 0, stars); if (S.song.reading) p.n = (p.n || 0) + 1;
    store.set("mk_progress", progress);
    planDone(S.song.id, S.song.reading || S.level);
    stop();
    MKNative.haptic("bounce");
    celebrate(stars, r, note, newBest);
    $("#best").replaceChildren(starsRow(p[S.key], "small")); renderLevels();
  }
  var CHEER = { 5: "Perfect!", 4: "Brilliant!", 3: "Great playing!", 2: "Nice work!", 1: "You finished it!" };
  function celebrate(stars, r, note, newBest) {
    var box = $("#cheer"); box.hidden = false;
    $("#cheer-title").textContent = CHEER[stars];
    var st = $("#cheer-stars"); st.innerHTML = "";
    for (var i = 1; i <= 5; i++) { var s = el("i", i <= stars ? "on" : "", "★"); s.style.animationDelay = (i * 0.14) + "s"; st.appendChild(s); }
    var lines = [];
    lines.push(r.misses === 0 ? "Every note right." : r.misses === 1 ? "Just one slip." : r.misses + " slips, and you kept going.");
    if (note) lines.push(note);
    if (newBest && stars < 5) lines.push("Your best yet" + (S.song.reading ? " at this level." : " on this one."));
    // the bars that went wrong this time, and a button that goes straight to them
    var bad = S.song.reading || !r.misses ? null : MK.trouble(knownBars()), fix = $("#cheer-fix");
    fix.hidden = !bad; $("#cheer-map").hidden = !!S.song.reading;
    if (bad) {
      lines.push(cap(barWords(bad)) + (bad[0] === bad[1] ? " needs" : " need") + " the most work.");
      fix.querySelector(".lbl").textContent = "Fix " + barWords(bad);
      fix.onclick = function () { box.hidden = true; startDrill(bad); };
    }
    if (!S.song.reading) { cheerMap.set(S.bars, S.moms, function (m) { return kb.colourAt(m); }); cheerMap.known(knownBars()); }
    var again = $("#cheer-again"); again.classList.toggle("main", !bad);
    var lv = MK.levels(S.song), up = S.song.reading ? null : lv.filter(function (L) { return L.n === S.level + 1; })[0];
    if (stars >= 4 && up && S.hand === "both") lines.push("Ready for level " + up.n + ", " + up.name.replace(/^\+ /, "with ").toLowerCase() + "?");
    $("#cheer-text").textContent = lines.join(" ");
    $("#cheer-shelf").textContent = S.song.reading ? "All levels" : "All tunes";
    var next = $("#cheer-next"), list = S.song.chart ? chartList() : S.song.imported ? myList() : SONGS, idx = -1;
    list.forEach(function (x, k) { if (x.id === S.song.id) idx = k; });
    var nx = idx >= 0 ? list[idx + 1] : null, rd = S.song.reading;
    if (rd) {
      var to = stars === 5 && MK.READING[rd] ? rd + 1 : rd;
      next.hidden = false; next.querySelector(".lbl").textContent = to > rd ? "Try level " + to + " ›" : "A new piece ›";
      next.onclick = function () { box.hidden = true; location.hash = "#song-read-" + to + "-" + newSeed(); };
    } else if (stars >= 4 && up && S.hand === "both") {
      next.hidden = false; next.querySelector(".lbl").textContent = "Level " + up.n + " ›";
      next.onclick = function () { box.hidden = true; setLevel(up.n, "both"); };
    } else {
      next.hidden = !nx; next.querySelector(".lbl").textContent = "Next tune ›";
      if (nx) next.onclick = function () { box.hidden = true; location.hash = "#song-" + nx.id; };
    }
    (bad ? fix : again).focus();
  }
  $("#cheer-again").onclick = function () { $("#cheer").hidden = true; sheetHome(); idleCue(true); sayIdle(); };
  $("#cheer-shelf").onclick = function () { var rd = S && S.song.reading; $("#cheer").hidden = true; location.hash = rd ? "#read" : "#shelf"; };

  // ───────────── play by ear ─────────────
  // A phrase is played; play it back on the screen, the computer keys, a MIDI keyboard or
  // (when that is the chosen input) a real piano. Three hearts' worth of misses ends the game.
  var earKb = null, E = null;
  function earSay(t, cls) { var s = $("#ear-say"); s.textContent = t; s.className = "say" + (cls ? " " + cls : ""); }
  function showEar() {
    show("ear");
    if (!earKb) earKb = new MKKeyboard($("#ear-kb"), {
      onPress: function (m) { MKNative.haptic("kaoss"); tapAt = performance.now(); MKSound.init(); if (E) E.v[m] = MKSound.down(m, 0.8); else MKSound.play(m, 0, 0.5, 0.8); earPlayed(m, false); },
      onRelease: function (m) { tapAt = performance.now(); if (E && E.v[m]) { MKSound.up(E.v[m]); delete E.v[m]; } }
    });
    earKb.range(60, 72); earKb.labels(true); earKb.tonic(0); earKb.clear();
    MKSound.init(); MKSound.load(60, 72); typingTo();
    E = null; $("#ear-go").querySelector(".lbl").textContent = "Start"; $("#ear-skip").hidden = true; $("#ear-dots").innerHTML = "";
    $("#ear-round").textContent = ""; earBest(); earSay("Listen to a few notes, then play them back.");
  }
  function earBest() { var b = store.get("mk_ear", 0); $("#ear-best").textContent = b ? "Best: round " + b : ""; }
  function earStop() { if (E) { E.t.forEach(clearTimeout); E = null; MKListen.stop(); MKListen.onNote = null; } }
  $("#ear-go").onclick = function () {
    this.blur();
    if (E) { earPlay(); return; }
    E = { n: 1, seed: newSeed(), lives: 3, t: [], v: {}, open: false };
    midiIn.onOn = function (n, v) { earKb.flash(n, 220); if (prefs.echo) MKSound.play(n, 0, 0.6, 0.3 + v / 180); earPlayed(n, false); };
    MKListen.onNote = function (ev) { if (performance.now() - tapAt > 1000) earPlayed(ev.midi, true); };
    if (prefs.input === "mic" && prefs.chosen) MKListen.start(MKSound.init()).then(earRound, function () { earSay("The microphone is blocked. The keys here work too.", "warn"); later2(earRound, 1500); });
    else earRound();
  };
  function later2(fn, ms) { if (E) E.t.push(setTimeout(function () { if (E) fn(); }, ms)); }
  function earRound() {
    if (!E) return;
    E.p = MK.earPhrase(E.n, E.seed); E.slips = 0;
    $("#ear-go").querySelector(".lbl").textContent = "Hear it again"; $("#ear-skip").hidden = false;
    earPlay();
  }
  function earDots(k, cls) {
    var d = $("#ear-dots"); d.innerHTML = "";
    E.p.forEach(function (m, i) { var c = el("i", i < k ? "on" : i === k && cls ? cls : ""); if (i < k && cls !== "hear") c.style.background = earKb.colourAt(m); d.appendChild(c); });
    $("#ear-round").textContent = "Round " + E.n + " · " + (E.lives === 1 ? "last chance" : E.lives + " chances left");
  }
  function earPlay(show) {
    E.t.forEach(clearTimeout); E.t = []; E.open = false; E.i = 0; earKb.clear();
    earSay(show ? "Like this." : "Listen…"); earDots(0);
    var gap = Math.max(0.36, 0.62 - E.n * 0.015), t0 = MKSound.init().currentTime + 0.25;
    E.p.forEach(function (m, i) {
      MKSound.play(m, t0 + i * gap, gap * 0.95, 0.8);
      later2(function () { earDots(i + 1, "hear"); if (show || i === 0) earKb.flash(m, gap * 800); }, 250 + i * gap * 1000);
    });
    // the first note is always shown: the rest is hearing how it moves from there
    later2(function () { E.open = true; earDots(0); earKb.want([E.p[0]]); earSay("Your turn. It starts on the ringed key."); }, 350 + E.p.length * gap * 1000);
  }
  function earPlayed(m, mic) {
    if (!E || !E.open) return;
    logNote();
    var want = E.p[E.i];
    if (mic ? MK.matchMic([want], m) : m === want) {
      E.i++; earKb.want([]); earDots(E.i);
      if (E.i < E.p.length) return;
      E.open = false; if (E.n > store.get("mk_ear", 0)) store.set("mk_ear", E.n); earBest();
      earSay(["Yes!", "That's it!", "Good ear!"][E.n % 3], "good"); E.n++; later2(earRound, 1100);
      return;
    }
    if (mic) return;   // a stray reading from the microphone costs nothing
    E.lives--; E.open = false;
    if (!E.lives) {
      earDots(E.i, "bad"); $("#ear-round").textContent = "You reached round " + E.n;
      earSay("Here it is once more. Start again whenever you like.", "soft");
      var p = E.p, over = E; later2(function () { var t = MKSound.now() + 0.05; p.forEach(function (k, i) { MKSound.play(k, t + i * 0.5, 0.45, 0.8); later2(function () { earKb.flash(k, 400); }, 50 + i * 500); }); later2(function () { if (E === over) earStop(); }, p.length * 500 + 400); }, 900);
      $("#ear-go").querySelector(".lbl").textContent = "Start again"; $("#ear-go").disabled = true; $("#ear-skip").hidden = true;
      setTimeout(function () { $("#ear-go").disabled = false; }, 1400 + p.length * 500);
      return;
    }
    earDots(E.i, "bad"); earSay(m > want ? "Too high. Listen again." : "Too low. Listen again.", "soft"); later2(function () { earPlay(); }, 1200);
  }
  $("#ear-skip").onclick = function () { this.blur(); if (E && E.p) earPlay(true); };

  // Turning the phone, or a new window size: keys as wide as the new width allows.
  var sizeW = innerWidth;
  window.addEventListener("resize", function () {
    if (innerWidth === sizeW) return; sizeW = innerWidth;
    if (route.name === "song" && S) { var sp = keySpan(S.lo, S.hi); if (!S.mode) { kb.range(sp[0], sp[1]); applyView(); idleCue(true); typingTo(); } }
    else if (route.name === "free") showFree();
  });
  document.addEventListener("visibilitychange", function () { if (document.hidden && S) stop(); if (document.hidden) saveLog(); });
  MKNative.onChange = function () { if (route.name === "shelf") showShelf(); };
  window.__mk = { state: function () { return S; }, progress: function () { return progress; }, known: function () { return known; }, days: function () { return days; }, ear: function () { return E; }, take: function () { return take; } };
  go();
})();
