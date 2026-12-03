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
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function starsRow(n, cls) { var d = el("span", "stars " + (cls || "")); d.setAttribute("aria-label", n + " of 5 stars"); for (var i = 1; i <= 5; i++) d.appendChild(el("i", i <= n ? "on" : "", "★")); return d; }
  function bestOf(id) { var p = progress[id] || {}; return Math.max(p.rh || 0, p.lh || 0, p.both || 0); }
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
    var h = location.hash.replace(/^#/, "");
    if (h === "free") showFree();
    else if (/^song-/.test(h) && SONGS.some(function (s) { return "song-" + s.id === h; })) showSong(h.slice(5));
    else showShelf();
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", go);
  function show(id) { ["shelf", "free", "song"].forEach(function (s) { $("#" + s).hidden = s !== id; }); route.name = id; }

  // ───────────── shelf ─────────────
  function showShelf() {
    show("shelf");
    var u = MK.unlocked(progress, SONGS), list = $("#tunes"); list.innerHTML = "";
    SONGS.forEach(function (s, i) {
      var open = u[s.id].open, li = el("li");
      var a = el(open ? "a" : "div", "tune" + (open ? "" : " locked")); if (open) a.href = "#song-" + s.id;
      a.style.setProperty("--tint", ["var(--nC)", "var(--nD)", "var(--nE)", "var(--nF)", "var(--nG)", "var(--nA)", "var(--nB)"][i % 7]);
      a.appendChild(el("span", "staffy"));
      a.appendChild(el("span", "tt", s.title));
      a.appendChild(el("span", "by", s.by + (s.lh ? " · two hands" : "")));
      if (open) a.appendChild(starsRow(bestOf(s.id)));
      else a.appendChild(el("span", "lock", "Earn a star on " + SONGS[i - 1].title + " to open"));
      li.appendChild(a); list.appendChild(li);
    });
    var total = SONGS.reduce(function (t, s) { return t + bestOf(s.id); }, 0);
    $("#total").textContent = total ? total + " of " + SONGS.length * 5 + " stars" : "";
  }

  // ───────────── free play ─────────────
  var freeKb = null, freeBase = 48, freeVoices = {};
  function freeSpan() { return window.innerWidth >= 900 ? 24 : window.innerWidth >= 600 ? 19 : 12; }
  function showFree() {
    show("free");
    if (!freeKb) freeKb = new MKKeyboard($("#free-kb"), {
      onPress: function (m) { MKSound.init(); MKSound.load(m, m); freeVoices[m] = MKSound.down(m); $("#free-note").textContent = pretty(MK.name(m)); $("#free-note").style.color = MKKeyboard.colourOf(m); },
      onRelease: function (m) { MKSound.up(freeVoices[m]); delete freeVoices[m]; }
    });
    freeKb.range(freeBase, freeBase + freeSpan()); freeKb.labels(prefs.names);
    $("#free-names").setAttribute("aria-pressed", prefs.names);
    MKSound.init(); MKSound.load(freeBase, freeBase + freeSpan());
    midiIn.onOn = function (n) { freeKb.flash(n, 300); $("#free-note").textContent = pretty(MK.name(n)); $("#free-note").style.color = MKKeyboard.colourOf(n); };
    midiIn.onOff = null;
  }
  $("#free-down").onclick = function () { if (freeBase > 24) { freeBase -= 12; showFree(); } };
  $("#free-up").onclick = function () { if (freeBase + freeSpan() < 96) { freeBase += 12; showFree(); } };
  $("#free-names").onclick = function () { prefs.names = !prefs.names; store.set("mk_prefs", prefs); freeKb.labels(prefs.names); this.setAttribute("aria-pressed", prefs.names); };

  // ───────────── a song ─────────────
  var S = null; // the open song's state
  var kb = new MKKeyboard($("#kb"), {
    onPress: function (m) { MKSound.init(); var v = MKSound.down(m, 0.75); S && (S.voices[m] = v); if (S) onPlayed(m, performance.now(), "screen"); },
    onRelease: function (m) { if (S && S.voices[m]) { MKSound.up(S.voices[m]); delete S.voices[m]; } }
  });
  var staff = new MKStaff($("#staff"));

  function handsFor(pick) { return pick === "both" ? ["rh", "lh"] : [pick]; }
  function showSong(id) {
    show("song");
    var song = SONGS.filter(function (s) { return s.id === id; })[0];
    var u = MK.unlocked(progress, SONGS)[id];
    if (!u.open) { location.hash = "#shelf"; return; }
    S = { song: song, pick: "rh", mode: null, voices: {}, timers: [] };
    $("#song-title").textContent = song.title;
    $("#song-by").textContent = song.by;
    renderHands(); renderInputs(); renderSpeed();
    setHands("rh");
  }
  function setHands(pick) {
    S.pick = pick; S.hands = handsFor(pick); S.moms = MK.moments(S.song, S.hands);
    var lo = 127, hi = 0;
    S.moms.forEach(function (m) { m.midis.forEach(function (x) { lo = Math.min(lo, x); hi = Math.max(hi, x); }); });
    S.lo = lo; S.hi = hi;
    lo = Math.min(lo - 2, 60 - (pick === "rh" ? 0 : 24)); hi = Math.max(hi + 2, lo + 14);
    lo = Math.floor(lo / 12) * 12; hi = Math.ceil((hi + 1) / 12) * 12;
    kb.range(lo, hi); kb.labels(prefs.names); kb.clear();
    MKSound.init(); MKSound.load(lo, hi);
    staff.set(S.song, S.hands);
    $("#best").replaceChildren(starsRow((progress[S.song.id] || {})[pick] || 0, "small"));
    renderHands();
    say("Tap Watch to hear it first, or Your turn to play it.");
  }
  function renderHands() {
    var box = $("#hands"); box.innerHTML = "";
    if (!S.song.lh) { box.hidden = true; return; }
    box.hidden = false;
    var u = MK.unlocked(progress, SONGS)[S.song.id].hands;
    [["rh", "Right hand"], ["lh", "Left hand"], ["both", "Both hands"]].forEach(function (h) {
      var b = el("button", "seg", h[1]); b.setAttribute("aria-pressed", S.pick === h[0]);
      if (!u[h[0]]) { b.disabled = true; b.title = "Earn a star with the right hand first"; b.appendChild(el("span", "lk", " 🔒")); }
      b.onclick = function () { stop(); setHands(h[0]); };
      box.appendChild(b);
    });
  }
  function renderInputs() {
    var box = $("#inputs"); if (!box || !S) return; box.innerHTML = "";
    var opts = [["mic", "My piano"], ["screen", "This screen"]];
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

  function say(t, cls) { var s = $("#say"); s.textContent = t; s.className = "say" + (cls ? " " + cls : ""); }
  function spb() { return 60 / (S.song.tempo * prefs.speed); }
  function later(fn, ms) { var id = setTimeout(fn, ms); S.timers.push(id); return id; }
  function setModeButtons(mode) {
    [["watch", "#watch"], ["turn", "#turn"], ["intime", "#intime"]].forEach(function (p) {
      var b = $(p[1]); b.classList.toggle("on", mode === p[0]);
      b.querySelector(".lbl").textContent = mode === p[0] ? "Stop" : b.dataset.label;
    });
  }

  // Stop whatever is running; release the mic.
  function stop() {
    if (!S) return;
    S.timers.forEach(clearTimeout); S.timers = [];
    if (S.raf) cancelAnimationFrame(S.raf);
    MKSound.stopAll(); MKListen.stop(); MKListen.onNote = null; MKListen.onChord = null;
    midiIn.onOn = null;
    kb.clear(); S.mode = null; setModeButtons(null);
    $("#beatdot").className = "beatdot";
  }
  function leave() { if (S) stop(); S = null; midiIn.onOn = null; MKSound.stopAll(); }

  // ── Watch: play it, lighting keys and notes
  $("#watch").onclick = function () {
    if (S.mode === "watch") { stop(); return; }
    stop(); MKSound.init(); S.mode = "watch"; setModeButtons("watch");
    staff.reset(); say("Listen and watch the keys.");
    var ctx = MKSound.ctx(), t0 = ctx.currentTime + 0.35, sp = spb(), song = S.song, perf0 = performance.now() + 350;
    S.moms.forEach(function (m) {
      var when = t0 + m.t * sp, dur = 0;
      m.refs.forEach(function (r) { var d = r.beats * sp; dur = Math.max(dur, d); r.keys.forEach(function (k) { MKSound.play(k, when, d * 0.92, r.hand === "lh" ? 0.55 : 0.8); }); });
      later(function () { staff.follow(m); staff.markMoment(m, "mk-now"); m.midis.forEach(function (k) { kb.light(k, true); }); }, perf0 - performance.now() + m.t * sp * 1000);
      later(function () { staff.markMoment(m, ""); m.midis.forEach(function (k) { kb.light(k, false); }); }, perf0 - performance.now() + (m.t * sp + Math.min(dur, sp) * 0.9) * 1000);
    });
    var endBeat = MK.songBeats(song);
    later(function () { stop(); staff.show(0); say("Your turn! Tap Your turn and play it.", "good"); }, perf0 - performance.now() + endBeat * sp * 1000 + 400);
  };

  // Start listening for whichever input is chosen, then call start().
  function withInput(start) {
    MKSound.init();
    if (prefs.input === "mic") {
      say("Starting the microphone…");
      MKListen.start(MKSound.ctx()).then(start, function (e) {
        stop();
        say(e && e.message === "insecure" ? "The microphone needs the https address, modriff.com/piano." :
          "The microphone is blocked. In Safari tap ᴀA, then Website Settings, and allow Microphone. Or choose This screen.", "warn");
      });
    } else start();
  }
  // A key was played (screen, MIDI) or heard (mic). `how`: "screen" | "midi" | "mic"
  function onPlayed(m, t, how) {
    if (!S || !S.mode || S.mode === "watch") return;
    if (how === "screen" && prefs.input !== "screen") return;   // taps only count when the screen is the instrument
    if (S.mode === "turn") turnPlayed([m], how, null);
    else if (S.mode === "intime") timePlayed(m, t, how);
  }

  // ── Your turn: wait for each note
  $("#turn").onclick = function () {
    if (S.mode === "turn") { stop(); return; }
    stop(); S.mode = "turn"; setModeButtons("turn"); staff.reset(); staff.show(0);
    withInput(function () {
      if (S.mode !== "turn") return;
      S.i = 0; S.misses = 0; S.firstTry = 0; S.missHere = 0; S.got = {};
      hookInputs();
      cue();
    });
  };
  function hookInputs() {
    MKListen.onNote = function (ev) { onPlayed(ev.midi, ev.t, "mic"); };
    MKListen.onChord = function (r) { if (S && S.mode === "turn") turnPlayed(null, "mic", r); else if (S && S.mode === "intime") timeChord(r); };
    midiIn.onOn = function (n) { kb.flash(n, 220); if (prefs.input === "midi") onPlayed(n, performance.now(), "midi"); };
  }
  function cue() {
    var m = S.moms[S.i];
    staff.follow(m); staff.markMoment(m, "mk-now"); kb.want(m.midis); S.got = {}; S.missHere = 0;
    if (prefs.input === "mic") MKListen.expectChord(m.midis);
    var names = m.midis.map(function (x) { return pretty(MK.name(x)); });
    say(names.length > 1 ? "Play " + names.join(" and ") + " together." : "Play " + names[0] + ".");
  }
  function turnPlayed(ms, how, chord) {
    var m = S.moms[S.i]; if (!m) return;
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
      staff.markMoment(m, "mk-done"); kb.hint(m.midis, false);
      if (how === "mic") m.midis.forEach(function (x) { kb.flash(x, 250); });
      S.i++; S.advAt = performance.now();
      if (S.i >= S.moms.length) return finish();
      cue();
    } else {
      S.misses++; S.missHere++;
      staff.wobble(m);
      var heard = chord ? "" : pretty(MK.name(ms[0]));
      if (S.missHere >= 2) kb.hint(m.midis, true);
      say((heard ? "That was " + heard + ". " : "Not quite. ") + "Try " + m.midis.map(function (x) { return pretty(MK.name(x)); }).join(" and ") + ".", "soft");
    }
  }

  // ── In time: keep the beat
  $("#intime").onclick = function () {
    if (S.mode === "intime") { stop(); return; }
    stop(); S.mode = "intime"; setModeButtons("intime"); staff.reset(); staff.show(0);
    withInput(function () {
      if (S.mode !== "intime") return;
      hookInputs();
      var sp = spb(), count = S.song.time[1] === 8 ? 3 : S.song.time[0], dot = $("#beatdot");
      S.wrong = 0; S.matched = {}; S.marked = {};
      S.start = performance.now() + 500 + count * sp * 1000;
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
      if (!S.matched[i] && !S.marked[i] && b > m.t + 0.25) { S.marked[i] = 1; staff.markMoment(m, "mk-miss"); }
      if (!next && !S.matched[i] && !S.marked[i]) next = m; }
    if (next) {
      if (S.cur !== next.idx) { S.cur = next.idx; staff.follow(next); kb.want(next.midis); if (prefs.input === "mic") MKListen.expectChord(next.midis); }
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
    staff.markMoment(m, how === "on" ? "mk-done" : "mk-" + how);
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
    var stars = MK.stars(r), id = S.song.id, before = MK.unlocked(progress, SONGS);
    var p = progress[id] = progress[id] || {}; var newBest = stars > (p[S.pick] || 0);
    p[S.pick] = Math.max(p[S.pick] || 0, stars); store.set("mk_progress", progress);
    var after = MK.unlocked(progress, SONGS), opened = SONGS.filter(function (s) { return after[s.id].open && !before[s.id].open; });
    var handsOpened = S.pick === "rh" && S.song.lh && !before[id].hands.lh && after[id].hands.lh;
    stop();
    celebrate(stars, r, note, opened[0], handsOpened, newBest);
    $("#best").replaceChildren(starsRow(p[S.pick], "small")); renderHands();
  }
  var CHEER = { 5: "Perfect!", 4: "Brilliant!", 3: "Great playing!", 2: "Nice work!", 1: "You finished it!" };
  function celebrate(stars, r, note, opened, handsOpened, newBest) {
    var box = $("#cheer"); box.hidden = false;
    $("#cheer-title").textContent = CHEER[stars];
    var st = $("#cheer-stars"); st.innerHTML = "";
    for (var i = 1; i <= 5; i++) { var s = el("i", i <= stars ? "on" : "", "★"); s.style.animationDelay = (i * 0.14) + "s"; st.appendChild(s); }
    var lines = [];
    lines.push(r.misses === 0 ? "Every note right." : r.misses === 1 ? "Just one slip." : r.misses + " slips, and you kept going.");
    if (note) lines.push(note);
    if (newBest && stars < 5) lines.push("Your best yet on this one.");
    if (handsOpened) lines.push("The left hand and both hands are open now.");
    if (opened) lines.push("New tune: " + opened.title + "!");
    $("#cheer-text").textContent = lines.join(" ");
    var next = $("#cheer-next");
    var idx = SONGS.indexOf(S.song), nx = SONGS[idx + 1], ok = nx && MK.unlocked(progress, SONGS)[nx.id].open;
    next.hidden = !ok; if (ok) next.onclick = function () { box.hidden = true; location.hash = "#song-" + nx.id; };
    $("#cheer-again").focus();
  }
  $("#cheer-again").onclick = function () { $("#cheer").hidden = true; staff.reset(); staff.show(0); };
  $("#cheer-shelf").onclick = function () { $("#cheer").hidden = true; location.hash = "#shelf"; };

  document.addEventListener("visibilitychange", function () { if (document.hidden && S) stop(); });
  window.__mk = { state: function () { return S; }, progress: function () { return progress; } };
  go();
})();
