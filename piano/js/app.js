/* mõdKeys: screens and play modes.
   #shelf       the song shelf (default)
   #free        free play
   #song-<id>   a tune: Watch, Your turn (waits for each note), In time (keeps the beat) */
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
    var m = /^scale-([A-G](?:b|s)?)-(\w+)$/.exec(id);
    if (m) { var sc = MK.SCALES.filter(function (x) { return x.id === m[2]; })[0], r = m[1].replace(/s$/, "#"); if (sc && MK.ROOTS.indexOf(r) >= 0) { var sg = MK.scaleSong(r, sc); sg.id = id; return sg; } }
    return null;
  }
  function pretty(n) { return n.replace("#", "♯").replace(/([A-G])b/, "$1♭"); }

  // ───────────── MIDI (laptops and Android with a cable; Safari has none) ─────────────
  var midiIn = { ok: false, onOn: null, onOff: null };
  if (navigator.requestMIDIAccess) {
    navigator.requestMIDIAccess().then(function (ma) {
      function attach() {
        var any = false;
        ma.inputs.forEach(function (inp) { any = true; inp.onmidimessage = function (e) {
          var st = e.data[0] & 0xf0, n = e.data[1], v = e.data[2];
          if (st === 0x90 && v > 0) { if (midiIn.onOn) midiIn.onOn(n, v); }
          else if (st === 0x80 || (st === 0x90 && v === 0)) { if (midiIn.onOff) midiIn.onOff(n); }
        }; });
        midiIn.ok = any; if (any && prefs.input !== "midi" && !prefs.chosen) prefs.input = "midi";
        if (route.name === "song") renderInputs();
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
    else if (/^song-/.test(h) && findSong(h.slice(5)) && !MKNative.locked(findSong(h.slice(5)))) showSong(h.slice(5));
    else { showShelf(); if (/^song-/.test(h) && findSong(h.slice(5))) { history.replaceState(null, "", "#shelf"); MKNative.offer(); } }
    if (h !== "scales") window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", go);
  function show(id) { ["shelf", "free", "song"].forEach(function (s) { $("#" + s).hidden = s !== id; }); route.name = id; typingTo(); if (id !== "song" && fall) fall.stop(); }

  // ───────────── shelf ─────────────
  var TINT = ["var(--nC)", "var(--nD)", "var(--nE)", "var(--nF)", "var(--nG)", "var(--nA)", "var(--nB)"];
  function tile(s, i, extra) {
    var li = el("li"), a = el("a", "tune"); a.href = "#song-" + s.id;
    a.style.setProperty("--tint", TINT[i % 7]);
    a.appendChild(el("span", "staffy"));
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
    var total = 0; for (var id in progress) for (var k in progress[id]) if (/^L\d$/.test(k)) total += progress[id][k] || 0;
    $("#total").textContent = total ? "★ " + total : "";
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

  // ───────────── free play and scales ─────────────
  var freeKb = null, freeBase = 48, freeVoices = {};
  function freeSpan() { return window.innerWidth >= 900 ? 24 : window.innerWidth >= 600 ? 19 : 12; }
  function freeNote(m) { $("#free-note").textContent = pretty(MK.name(m).replace(/-?\d+$/, "")) ; $("#free-note").style.color = freeKb.colourAt(m); }
  function showFree(scales) {
    show("free");
    if (!freeKb) freeKb = new MKKeyboard($("#free-kb"), {
      onPress: function (m) { MKNative.haptic("kaoss"); MKSound.init(); MKSound.load(m, m); if (freeVoices[m]) MKSound.up(freeVoices[m]); freeVoices[m] = MKSound.down(m); freeNote(m); },
      onRelease: function (m) { MKSound.up(freeVoices[m]); delete freeVoices[m]; }
    });
    freeKb.range(freeBase, freeBase + freeSpan()); freeKb.labels(prefs.names);
    $("#free-names").setAttribute("aria-pressed", prefs.names);
    MKSound.init(); MKSound.load(freeBase, freeBase + freeSpan());
    midiIn.onOn = function (n) { freeKb.flash(n, 300); freeNote(n); };
    midiIn.onOff = null;
    typingTo();
    showScale();
    if (scales) $("#scalebar").scrollIntoView({ block: "start" });
  }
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
      setTimeout(function () { if (!freeKb) return; freeKb.flash(m, sp * 900); freeNote(m); }, at * sp * 1000 + 100);
      t += 1;
    });
  };

  // ───────────── computer keys play the piano ─────────────
  // A row of letters is a piano: A is C, W is C♯, S is D … K is the next C. Z and X
  // move an octave. Letters show on the keys once the computer keys are used.
  var CODES = ["KeyA", "KeyW", "KeyS", "KeyE", "KeyD", "KeyF", "KeyT", "KeyG", "KeyY", "KeyH", "KeyU", "KeyJ", "KeyK", "KeyO", "KeyL", "KeyP", "Semicolon", "Quote"];
  var typing = { base: null, used: false };
  function activeKb() { return route.name === "free" ? freeKb : route.name === "song" && S ? kb : null; }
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
  document.addEventListener("keyup", function (e) { var k = activeKb(); if (k && CODES.indexOf(e.code) >= 0) k.releaseId("key-" + e.code); });
  window.addEventListener("blur", function () { var k = activeKb(); if (k) CODES.forEach(function (c) { k.releaseId("key-" + c); }); });

  // ───────────── a song ─────────────
  var S = null; // the open song's state
  var tapAt = 0;  // the last touch on the screen keys, so the mic doesn't count their sound again
  var kb = new MKKeyboard($("#kb"), {
    onPress: function (m) { MKNative.haptic("kaoss"); tapAt = performance.now(); MKSound.init(); var v = MKSound.down(m, 0.75); S && (S.voices[m] = v); if (S) onPlayed(m, performance.now(), "screen"); },
    onRelease: function (m) { tapAt = performance.now(); if (S && S.voices[m]) { MKSound.up(S.voices[m]); delete S.voices[m]; } }
  });
  // The mic hears the screen's own sound: ignore it while a screen key is down and a moment after.
  function screenSounding() { return Object.keys(kb.down).length > 0 || performance.now() - tapAt < 1000; }
  var staff = new MKStaff($("#staff"));
  var fall = new MKFall($("#fall"), kb);
  // Falling notes or sheet music. The sheet is only drawn while it shows (it needs
  // its width), so everything else talks to sheet(), which is a no-op when hidden.
  var NOSHEET = { set: noop, show: noop, reset: noop, follow: noop, markMoment: noop, wobble: noop };
  function noop() {}
  function sheet() { return prefs.view === "sheet" ? staff : NOSHEET; }
  function applyView() {
    $("#paper").hidden = prefs.view !== "sheet";
    $("#fall").hidden = prefs.view !== "fall";
    [].forEach.call($("#views").children, function (b) { b.setAttribute("aria-pressed", b.dataset.view === prefs.view); });
    if (!S) return;
    if (prefs.view === "sheet") { fall.stop(); staff.set(S.play, S.hands); }
    else { fall.set(S.moms, S.tonic); fall.start(); }
  }
  [].forEach.call($("#views").children, function (b) {
    b.onclick = function () { if (prefs.view === b.dataset.view) return; stop(); prefs.view = b.dataset.view; store.set("mk_prefs", prefs); applyView(); };
  });
  // where the falling notes rest when nothing is playing: the first notes just above the keys
  function fallHome() { fall.clock(null); fall.clearMarks(); fall.glide(S && S.moms.length ? S.moms[0].t - 0.6 : 0); }

  function showSong(id) {
    show("song");
    var song = findSong(id);
    if (!song) { location.hash = "#shelf"; return; }
    var lv = MK.levels(song), want = (prefs.lvl || {})[id] || 1;
    if (!lv.some(function (L) { return L.n === want; })) want = 1;
    S = { song: song, level: want, hand: "both", mode: null, voices: {}, timers: [], tonic: MK.tonic(song) };
    kb.tonic(S.tonic);
    $("#song-title").textContent = song.title;
    $("#song-by").textContent = song.by;
    renderInputs(); renderSpeed();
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
    S.key = "L" + level + (S.hand === "both" ? "" : "-" + S.hand);
    prefs.lvl = prefs.lvl || {}; prefs.lvl[S.song.id] = level; store.set("mk_prefs", prefs);
    S.moms = MK.moments(S.play, S.hands);
    var lo = 127, hi = 0;
    S.moms.forEach(function (m) { m.midis.forEach(function (x) { lo = Math.min(lo, x); hi = Math.max(hi, x); }); });
    S.lo = lo; S.hi = hi;
    lo = Math.min(lo - 2, S.hands.indexOf("lh") >= 0 ? 48 : 60); hi = Math.max(hi + 2, lo + 14);
    lo = Math.floor(lo / 12) * 12; hi = Math.ceil((hi + 1) / 12) * 12;
    kb.range(lo, hi); kb.labels(prefs.names); kb.clear();
    MKSound.init(); MKSound.load(lo, hi);
    applyView();
    $("#best").replaceChildren(starsRow((progress[S.song.id] || {})[S.key] || 0, "small"));
    renderLevels();
    typingTo();
    var L = MK.levels(S.song).filter(function (x) { return x.n === level; })[0];
    idleCue(true);
    say((MK.levels(S.song).length > 1 ? "Level " + level + ": " + L.tip.toLowerCase() + ". " : "") + "Touch the glowing key to play, or Watch to hear it first.");
  }
  function renderLevels() {
    var box = $("#levels"), lv = MK.levels(S.song); box.innerHTML = "";
    box.hidden = lv.length < 2;
    lv.forEach(function (L) {
      var got = (progress[S.song.id] || {})["L" + L.n] || 0;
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
      b.onclick = function () { stop(); prefs.input = o[0]; prefs.chosen = true; store.set("mk_prefs", prefs); renderInputs(); };
      box.appendChild(b);
    });
  }
  function renderSpeed() {
    var b = $("#speed"); var names = { 1: "Full speed", 0.75: "A bit slower", 0.5: "Slow" };
    b.textContent = names[prefs.speed]; b.setAttribute("aria-pressed", prefs.speed < 1);
  }
  $("#speed").onclick = function () { prefs.speed = prefs.speed === 1 ? 0.75 : prefs.speed === 0.75 ? 0.5 : 1; store.set("mk_prefs", prefs); renderSpeed(); };
  $("#names").onclick = function () { prefs.names = !prefs.names; store.set("mk_prefs", prefs); kb.labels(prefs.names); this.setAttribute("aria-pressed", prefs.names); };

  // a note's name as the tune spells it: flats in a flat key (only files say which)
  var FLATS = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
  function noteName(x) { return S && S.song.flat ? FLATS[x % 12] + (Math.floor(x / 12) - 1) : pretty(MK.name(x)); }
  function say(t, cls) { var s = $("#say"); s.textContent = t; s.className = "say" + (cls ? " " + cls : ""); }
  function spb() { return 60 / (S.play.tempo * prefs.speed); }
  function later(fn, ms) { var id = setTimeout(fn, ms); S.timers.push(id); return id; }
  function setModeButtons(mode) {
    idleCue(mode == null);
    MKNative.awake(mode != null);
    [["watch", "#watch"], ["turn", "#turn"], ["intime", "#intime"]].forEach(function (p) {
      var b = $(p[1]); b.classList.toggle("on", mode === p[0]);
      b.querySelector(".lbl").textContent = mode === p[0] ? "Stop" : b.dataset.label;
    });
  }

  // Nothing running: the first keys glow, and touching one starts Your turn.
  function idleCue(on) {
    var first = S && S.moms && S.moms[0]; if (!first) return;
    kb.glow(first.midis, on); kb.want(on ? first.midis : []);
  }

  // Stop whatever is running; release the mic.
  function stop() {
    if (!S) return;
    S.timers.forEach(clearTimeout); S.timers = [];
    if (S.raf) cancelAnimationFrame(S.raf);
    MKSound.stopAll(); MKListen.stop(); MKListen.onNote = null; MKListen.onChord = null;
    midiIn.onOn = null;
    kb.clear(); S.mode = null; setModeButtons(null); fallHome();
    $("#beatdot").className = "beatdot";
  }
  function leave() { if (S) stop(); S = null; fall.stop(); midiIn.onOn = null; MKSound.stopAll(); }

  // ── Watch: play it, lighting keys and notes
  $("#watch").onclick = function () {
    if (S.mode === "watch") { stop(); return; }
    stop(); MKSound.init(); S.mode = "watch"; setModeButtons("watch"); showKeys(true);
    sheet().reset(); say("Listen and watch the keys.");
    var ctx = MKSound.ctx(), t0 = ctx.currentTime + 0.35, sp = spb(), song = S.play, perf0 = performance.now() + 350;
    fall.clearMarks(); fall.clock(function () { return (performance.now() - perf0) / 1000 / sp; });
    S.moms.forEach(function (m) {
      var when = t0 + m.t * sp, dur = 0;
      m.refs.forEach(function (r) { var d = r.beats * sp; dur = Math.max(dur, d); r.keys.forEach(function (k) { MKSound.play(k, when, d * 0.92, r.hand === "lh" ? 0.55 : 0.8); }); });
      later(function () { sheet().follow(m); sheet().markMoment(m, "mk-now"); m.midis.forEach(function (k) { kb.light(k, true); }); }, perf0 - performance.now() + m.t * sp * 1000);
      later(function () { sheet().markMoment(m, ""); m.midis.forEach(function (k) { kb.light(k, false); }); }, perf0 - performance.now() + (m.t * sp + Math.min(dur, sp) * 0.9) * 1000);
    });
    var endBeat = MK.songBeats(song);
    later(function () { stop(); sheet().show(0); say("Your turn! Touch the glowing key to start.", "good"); }, perf0 - performance.now() + endBeat * sp * 1000 + 400);
  };

  // Start listening for whichever input is chosen, then call start().
  function withInput(start) {
    MKSound.init();
    if (prefs.input === "mic") {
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
    if (how === "screen" && !S.mode) { tapToStart(m); return; }
    if (!S.mode || S.mode === "watch") return;
    if (how === "mic" && screenSounding()) return;
    if (S.mode === "turn") turnPlayed([m], how, null);
    else if (S.mode === "intime") timePlayed(m, t, how);
  }

  // ── Your turn: wait for each note
  $("#turn").onclick = function () {
    if (S.mode === "turn") { stop(); return; }
    stop(); startTurn();
  };
  function startTurn(then) {
    S.mode = "turn"; setModeButtons("turn"); sheet().reset(); sheet().show(0); showKeys(true);
    withInput(function () {
      if (S.mode !== "turn") return;
      S.i = 0; S.misses = 0; S.firstTry = 0; S.missHere = 0; S.got = {};
      hookInputs();
      cue();
      if (then) then();
    });
  }
  // A touch on the keys with nothing running. The first note starts Your turn and counts;
  // any other key just sounds, for playing around. Started by touch, the screen is the
  // instrument, so the mic isn't switched on (and doesn't ask for permission).
  function tapToStart(m) {
    var first = S.moms[0];
    if (!first || first.midis.indexOf(m) < 0 || !$("#cheer").hidden) return;
    if (prefs.input === "mic") { prefs.input = "screen"; store.set("mk_prefs", prefs); renderInputs(); }
    startTurn(function () { turnPlayed([m], "screen", null); });
  }
  function hookInputs() {
    MKListen.onNote = function (ev) { onPlayed(ev.midi, ev.t, "mic"); };
    MKListen.onChord = function (r) { if (screenSounding()) return; if (S && S.mode === "turn") turnPlayed(null, "mic", r); else if (S && S.mode === "intime") timeChord(r); };
    midiIn.onOn = function (n) { kb.flash(n, 220); if (prefs.input === "midi") onPlayed(n, performance.now(), "midi"); };
  }
  function cue() {
    var m = S.moms[S.i];
    sheet().follow(m); sheet().markMoment(m, "mk-now"); kb.want(m.midis); S.got = {}; S.missHere = 0;
    fall.glide(m.t);   // the notes wait, resting on the keys, until they are played
    if (prefs.input === "mic") MKListen.expectChord(m.midis);
    var names = m.midis.map(function (x) { return noteName(x); });
    say(names.length > 1 ? "Play " + names.join(" and ") + " together." : "Play " + names[0] + ".");
  }
  function turnPlayed(ms, how, chord) {
    var m = S.moms[S.i]; if (!m) return;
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
      sheet().markMoment(m, "mk-done"); kb.hint(m.midis, false); fall.mark(m.idx, "done");
      if (how === "mic") m.midis.forEach(function (x) { kb.flash(x, 250); });
      S.i++; S.advAt = performance.now();
      if (S.i >= S.moms.length) return finish();
      cue();
    } else {
      S.misses++; S.missHere++;
      sheet().wobble(m);
      var heard = chord ? "" : noteName(ms[0]);
      if (S.missHere >= 2) kb.hint(m.midis, true);
      say((heard ? "That was " + heard + ". " : "Not quite. ") + "Try " + m.midis.map(function (x) { return noteName(x); }).join(" and ") + ".", "soft");
    }
  }

  // ── In time: keep the beat
  $("#intime").onclick = function () {
    if (S.mode === "intime") { stop(); return; }
    stop(); S.mode = "intime"; setModeButtons("intime"); sheet().reset(); sheet().show(0); showKeys(true);
    withInput(function () {
      if (S.mode !== "intime") return;
      hookInputs();
      var sp = spb(), count = S.play.time[1] === 8 ? Math.max(2, S.play.time[0] / 2) : S.play.time[0], dot = $("#beatdot");
      S.wrong = 0; S.matched = {}; S.marked = {}; S.cur = -1; S.chordGot = {};
      S.start = performance.now() + 500 + count * sp * 1000;
      fall.clearMarks(); fall.clock(function () { return beatNow(performance.now()); });
      for (var c = 0; c < count; c++) (function (c) {
        later(function () { dot.className = "beatdot count"; say(String(count - c), "big"); later(function () { dot.className = "beatdot"; }, 120); }, 500 + c * sp * 1000);
      })(c);
      later(function () { say("Play!", "big"); tick(); }, 500 + count * sp * 1000 - 30);
    });
  };
  function beatNow(t) { return (t - S.start) / 1000 / spb(); }
  function tick() {
    if (!S || S.mode !== "intime") return;
    var b = beatNow(performance.now()), dot = $("#beatdot");
    dot.className = "beatdot" + ((b % 1 + 1) % 1 < 0.12 ? " on" : "");
    // the next moment to play
    var next = null;
    for (var i = 0; i < S.moms.length; i++) { var m = S.moms[i];
      if (!S.matched[i] && !S.marked[i] && b > m.t + 0.25) { S.marked[i] = 1; sheet().markMoment(m, "mk-miss"); fall.mark(m.idx, "miss"); }
      if (!next && !S.matched[i] && !S.marked[i]) next = m; }
    if (next) {
      if (S.cur !== next.idx) { S.cur = next.idx; sheet().follow(next); kb.want(next.midis); if (prefs.input === "mic") MKListen.expectChord(next.midis); }
    }
    var end = S.moms.length ? S.moms[S.moms.length - 1].t + 1 : 0;
    if (b > end) return finishInTime();
    S.raf = requestAnimationFrame(tick);
  }
  function timePlayed(midi, t, how) {
    var b = beatNow(t), best = null;
    S.moms.forEach(function (m, i) {
      if (S.matched[i] || S.marked[i] || Math.abs(m.t - b) > 0.25 + 1e-9) return;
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
    var b = beatNow(r.t), cands = S.moms.filter(function (m, i) { return !S.matched[i] && !S.marked[i] && m.midis.length > 1 && Math.abs(m.t - b) <= 0.25; });
    if (!cands.length || !r.ok) { S.wrong++; return; }
    hitInTime(cands[0].idx, b);
  }
  function hitInTime(i, b) {
    var m = S.moms[i], how = MK.timing(b - m.t);
    S.matched[i] = how;
    sheet().markMoment(m, how === "on" ? "mk-done" : "mk-" + how); fall.mark(m.idx, "done");
    m.midis.forEach(function (x) { kb.flash(x, 200); });
  }
  function finishInTime() {
    var total = S.moms.length, hit = Object.keys(S.matched).length, skipped = total - hit;
    var r = { misses: S.wrong + skipped, firstTry: hit, total: total };
    var off = Object.keys(S.matched).filter(function (k) { return S.matched[k] !== "on"; }).length;
    finish(r, off ? off + " note" + (off > 1 ? "s were" : " was") + " a little early or late." : "Right on the beat.");
  }

  // ── the end of a tune
  function finish(r, note) {
    r = r || { misses: S.misses, firstTry: S.firstTry, total: S.moms.length };
    var stars = MK.stars(r), id = S.song.id;
    var p = progress[id] = progress[id] || {}; var newBest = stars > (p[S.key] || 0);
    p[S.key] = Math.max(p[S.key] || 0, stars); store.set("mk_progress", progress);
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
    if (newBest && stars < 5) lines.push("Your best yet on this one.");
    var lv = MK.levels(S.song), up = lv.filter(function (L) { return L.n === S.level + 1; })[0];
    if (stars >= 4 && up && S.hand === "both") lines.push("Ready for level " + up.n + ", " + up.name.replace(/^\+ /, "with ").toLowerCase() + "?");
    $("#cheer-text").textContent = lines.join(" ");
    var next = $("#cheer-next"), list = S.song.chart ? chartList() : S.song.imported ? myList() : SONGS, idx = -1;
    list.forEach(function (x, k) { if (x.id === S.song.id) idx = k; });
    var nx = idx >= 0 ? list[idx + 1] : null;
    if (stars >= 4 && up && S.hand === "both") {
      next.hidden = false; next.querySelector(".lbl").textContent = "Level " + up.n + " ›";
      next.onclick = function () { box.hidden = true; setLevel(up.n, "both"); };
    } else {
      next.hidden = !nx; next.querySelector(".lbl").textContent = "Next tune ›";
      if (nx) next.onclick = function () { box.hidden = true; location.hash = "#song-" + nx.id; };
    }
    $("#cheer-again").focus();
  }
  $("#cheer-again").onclick = function () { $("#cheer").hidden = true; sheet().reset(); sheet().show(0); say("Touch the glowing key to play it again."); };
  $("#cheer-shelf").onclick = function () { $("#cheer").hidden = true; location.hash = "#shelf"; };

  document.addEventListener("visibilitychange", function () { if (document.hidden && S) stop(); });
  MKNative.onChange = function () { if (route.name === "shelf") showShelf(); };
  window.__mk = { state: function () { return S; }, progress: function () { return progress; } };
  go();
})();
