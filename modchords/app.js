/* mõdChörds' page: the keyboard, the picture, the song strip and the settings. The theory is chords.js, the sound audio.js. */
(function () {
  'use strict';
  var C = window.ModChords, A = window.ModChordsAudio, N = window.ModChordsNative || null;
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
  var colour = {}; ['tonic', 'subdom', 'dom', 'modal'].forEach(function (f) { colour[f] = getComputedStyle(document.documentElement).getPropertyValue('--' + f).trim(); });

  /* ── What is saved ── */
  var STORE = 'modchords-v1', S = { root: 0, mode: 'major', sound: 'Soft E-Piano', rhythm: 'broken', bpm: 92, bass: true, open: false, hold: false, level: .8, midiOut: '', prog: C.IDEAS[0].prog };
  try { Object.assign(S, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch (e) {}
  if (!C.MODES.some(function (m) { return m[0] === S.mode; })) S.mode = 'major';
  if (!C.RHYTHMS[S.rhythm]) S.rhythm = 'broken';
  S.root = ((S.root | 0) % 12 + 12) % 12; S.bpm = Math.max(40, Math.min(220, +S.bpm || 92)); S.prog = C.clean(S.prog); S.sound = A.sound(S.sound); A.level(S.level); A.tempo(S.bpm);
  function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) {} }
  var key = function () { return { root: S.root, mode: S.mode }; };
  var opts = function () { return { rhythm: S.rhythm, open: S.open, bass: S.bass, bpm: S.bpm }; };

  /* ── MIDI ── */
  var midi = null, midiSaid = '';
  function midiOut() { return midi && S.midiOut && Array.from(midi.outputs.values()).filter(function (o) { return o.id === S.midiOut; })[0]; }
  function sendMidi(on, n, vel, at) {
    var o = midiOut(); if (!o) return;
    var when = at ? performance.now() + (at - A.now()) * 1000 : undefined;
    o.send([on ? 0x90 : 0x80, n, on ? Math.max(1, Math.min(127, Math.round(vel * 120))) : 0], when);
  }
  function midiStart() {
    if (!navigator.requestMIDIAccess) { midiSaid = 'This browser has no MIDI. Chrome and Edge do.'; return Promise.resolve(); }
    return navigator.requestMIDIAccess().then(function (acc) {
      midi = acc; S.midi = true; save();
      var hook = function () {
        var names = []; acc.inputs.forEach(function (i) { i.onmidimessage = onMidi; names.push(i.name); });
        midiSaid = names.length ? 'Listening to ' + names.join(', ') + '. Each key plays the chord on that note.' : 'No keyboard found. Plug one in.';
        if ($('sheet').open && sheetNow === settings) settings();
      };
      acc.onstatechange = hook; hook();
    }, function () { midiSaid = 'MIDI was not allowed.'; });
  }
  function onMidi(ev) {
    var d = ev.data, st = d[0] & 0xf0;
    if (st === 0x90 && d[2] > 0) press('m' + d[1], C.posForNote(key(), d[1]), d[2] / 127);
    else if (st === 0x80 || st === 0x90) lift('m' + d[1]);
  }

  /* ── Sounding: one chord at a time under the hands, over whatever the song plays ── */
  var held = new Map(), live = null, prev = null, last = null, flav = '', flipped = false;
  function strike(v, vel) {
    var at = A.now(), ns = (v.bass != null ? [v.bass] : []).concat(v.up);
    return ns.map(function (n) { sendMidi(true, n, vel); return { n: n, id: A.on(n, vel * (n === v.bass ? 1 : .92), at) }; });
  }
  function release() { if (!live) return; live.notes.forEach(function (x) { A.off(x.n, x.id); sendMidi(false, x.n); }); live = null; tape.end('live'); paintKeys(); }
  function sound(pos, vel) {
    var k = key(), c = C.chordAt(k, pos), v = C.voice(c, prev, opts());
    release();
    prev = v.close; var tapped = last = { pos: pos };
    live = { pos: pos, notes: [], vel: vel };
    var mine = live;
    if (A.ready && A.ctx.state === 'running') live.notes = strike(v, vel);
    else A.start().then(function () {   // the first tap also wakes the engine
      if (live === mine) { live.notes = strike(v, vel); return; }
      if (live || seq.on || last !== tapped) return;
      // Let go before the engine was up: sound it anyway, or the very first tap would be silent.
      var ns = strike(v, vel); setTimeout(function () { ns.forEach(function (x) { A.off(x.n, x.id); sendMidi(false, x.n); }); }, 600);
    });
    tape.begin('live', c, v); say(c, pos); paintKeys(); $('keep').textContent = 'Keep ' + c.sym;
  }
  function flavoured(p) { var o = p.d != null ? { d: p.d } : { s: p.s }; if (flav) o.e = flav; if (flipped) o.f = 1; return o; }
  function press(id, p, vel) {
    var pos = flavoured(p); held.set(id, p);
    if (selected != null && S.prog[selected]) { pos.b = S.prog[selected].b; S.prog[selected] = pos; save(); paintStrip(); }
    sound(pos, vel || .8);
    if (N) N.haptic('medium');
  }
  function lift(id) { if (!held.has(id)) return; held.delete(id); if (!held.size && !S.hold) release(); }
  // A flavour changed under a held chord is heard at once.
  function refresh() { if (live) sound(flavoured(live.pos), live.vel); paintKeys(); }

  function say(c, pos) { $('name').textContent = c.sym; $('what').textContent = c.numeral + ', ' + C.describe(key(), pos); }

  /* ── The keyboard ── */
  var keysEl = $('keys'), wide = matchMedia('(min-width:700px), (max-height:500px) and (orientation:landscape)');
  var WHITE = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k'], BLACK = [['w', 'q'], ['e'], ['r'], ['t'], ['y'], ['u'], ['i', 'o']], byCode = {};
  function same(a, b) { return !!a && !!b && (a.d != null ? a.d === b.d : a.s === b.s); }
  function buildKeys() {
    var l = C.layout(S.mode), per = wide.matches ? 8 : 4; keysEl.textContent = ''; byCode = {};
    for (var r = 0; r < 8; r += per) {
      var row = el('div', 'octave');
      l.white.slice(r, r + per).forEach(function (p) { row.appendChild(keyEl(p, 'w', WHITE[p.d])); });
      l.black.forEach(function (p) {
        if (p.after < r || p.after >= r + per) return;
        var b = keyEl(p, 'b' + (p.of > 1 ? ' slim' : ''), (BLACK[p.after] || [])[p.n]), w = p.of > 1 ? .46 : .62;
        // Centred on the gap; two in one gap stand side by side; at the end of a row it stays inside.
        var x = p.after - r + 1 + (p.of > 1 ? (p.n - .5) * (w + .03) : 0) - w / 2;
        b.style.setProperty('--x', Math.min(x, per - w) / per * 100 + '%');
        row.appendChild(b);
      });
      keysEl.appendChild(row);
    }
    paintKeys();
  }
  function keyEl(p, cls, code) {
    var b = el('button', 'ck ' + cls); b.pos = p; b.append(el('b'), el('small'));
    if (code) { byCode[code] = p; b.appendChild(el('kbd', '', code.toUpperCase())); }
    return b;
  }
  function paintKeys() {
    var k = key(), playing = seq.on && seq.now;
    keysEl.querySelectorAll('.ck').forEach(function (b) {
      var c = C.chordAt(k, flavoured(b.pos));
      b.firstChild.textContent = c.sym; b.classList.toggle('long', c.sym.length > 5); b.children[1].textContent = c.numeral;
      b.style.setProperty('--c', colour[c.func]);
      b.classList.toggle('down', same(live && live.pos, b.pos) || (!live && same(playing, b.pos)));
    });
    $('flip').setAttribute('aria-pressed', flipped);
  }
  function at(e) { var t = document.elementFromPoint(e.clientX, e.clientY); return t && t.closest('.ck'); }
  keysEl.addEventListener('pointerdown', function (e) {
    var b = e.target.closest('.ck'); if (!b || e.button) return;
    e.preventDefault(); try { keysEl.setPointerCapture(e.pointerId); } catch (x) {}
    press(e.pointerId, b.pos);
  });
  keysEl.addEventListener('pointermove', function (e) {   // slide from key to key
    if (!held.has(e.pointerId)) return;
    var b = at(e); if (b && !same(held.get(e.pointerId), b.pos)) press(e.pointerId, b.pos);
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { keysEl.addEventListener(n, function (e) { lift(e.pointerId); }); });
  keysEl.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  // Enter or space on a focused key (a pointer's own click has detail 1 and has already sounded).
  keysEl.addEventListener('click', function (e) { var b = e.target.closest('.ck'); if (b && e.detail === 0) { press('kb', b.pos); setTimeout(function () { lift('kb'); }, 700); } });

  // Flavours: a tap stays; held down while another finger plays, it lasts only as long as it is held.
  C.FLAVOURS.forEach(function (f) { var b = el('button', '', f[1]); b.dataset.e = f[0]; $('flavours').appendChild(b); });
  function paintFlavours() { $('flavours').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.e === flav); }); }
  function momentary(target, get, set) {
    var was, t0, used;
    target.addEventListener('pointerdown', function (e) { var b = e.target.closest('button'); if (!b || e.button) return; was = get(); t0 = performance.now(); used = held.size; set(b); });
    target.addEventListener('pointerup', function () { if (t0 && performance.now() - t0 > 450 && (held.size || used || last && last.t > t0)) set(null, was); t0 = 0; });
    target.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b && e.detail === 0) set(b); });
  }
  momentary($('flavours'), function () { return flav; }, function (b, was) { flav = b ? b.dataset.e : was; paintFlavours(); refresh(); });
  momentary($('flip'), function () { return flipped; }, function (b, was) { flipped = b ? !flipped : was; refresh(); });

  $('keep').addEventListener('click', function () {
    if (!last) { toast('Play a chord first, then keep it.'); return; }
    if (S.prog.length >= 64) { toast('That is 64 chords, the most a song holds.'); return; }
    var p = Object.assign({}, last.pos, { b: 4 }), i = selected == null ? S.prog.length : selected + 1;
    S.prog.splice(i, 0, p); if (selected != null) selected = i;
    save(); paintStrip(); var c = $('strip').children[i]; if (c) c.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    if (N) N.haptic('medium');
  });

  /* ── The song ── */
  var selected = null, chips = $('strip');
  function paintStrip() {
    var k = key(); chips.textContent = '';
    if (!S.prog.length) chips.appendChild(el('p', '', 'Play a chord and press Keep, or start from one of the Ideas.'));
    S.prog.forEach(function (p, i) {
      var c = C.chordAt(k, p), b = el('button', 'chip', c.sym);
      b.appendChild(el('small', '', c.numeral)); b.style.setProperty('--b', p.b); b.style.setProperty('--c', colour[c.func]);
      b.setAttribute('aria-pressed', i === selected); b.setAttribute('aria-label', c.sym + ', ' + p.b + ' beats');
      b.addEventListener('click', function () { selected = i === selected ? null : i; paintStrip(); if (selected != null && !seq.on) blip(p); });
      chips.appendChild(b);
    });
    $('play').disabled = $('export').disabled = !S.prog.length;
    $('transport').hidden = selected != null; $('edit').hidden = selected == null;
    if (selected != null) {
      var now = S.prog[selected];
      $('beats').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', +b.textContent === now.b); });
      $('left').disabled = !selected; $('right').disabled = selected === S.prog.length - 1;
    }
    markPlaying();
  }
  function blip(p) { sound(p, .75); var m = live; setTimeout(function () { if (live === m && !held.size && !S.hold) release(); }, 900); }
  [1, 2, 4, 8].forEach(function (n) { var b = el('button', '', n); b.setAttribute('aria-label', n + (n > 1 ? ' beats' : ' beat')); b.addEventListener('click', function () { S.prog[selected].b = n; save(); paintStrip(); }); $('beats').appendChild(b); });
  function move(by) { var p = S.prog.splice(selected, 1)[0]; selected += by; S.prog.splice(selected, 0, p); save(); paintStrip(); }
  $('left').addEventListener('click', function () { move(-1); }); $('right').addEventListener('click', function () { move(1); });
  $('done').addEventListener('click', function () { selected = null; paintStrip(); });
  $('remove').addEventListener('click', function () {
    var was = S.prog.slice(), c = C.chordAt(key(), S.prog[selected]); S.prog.splice(selected, 1); selected = null;
    if (!S.prog.length) stop();
    save(); paintStrip(); toast('Removed ' + c.sym, function () { setProg(was); });
  });
  function setProg(p) { S.prog = C.clean(p); selected = null; save(); paintStrip(); if (!S.prog.length) stop(); }

  /* Play: events wait in a queue in beats and go to the engine a tenth of a second ahead, so a new tempo, key, rhythm
     or an edited chord is heard from the next chord on. The voicings start over with each round, so every round, and
     the MIDI file, are the same. */
  var seq = { on: false, i: 0, beat: 0, t: 0, end: 0, q: [], shown: [], now: null, prev: null, timer: 0 };
  var timeOf = function (beat) { return seq.t + (beat - seq.beat) * 60 / S.bpm; };
  function play() {
    if (!S.prog.length) return;
    release(); seq.on = true; paintPlay();   // at once: waking the engine for the first time takes a moment
    A.start().then(function () {
      if (!seq.on || seq.timer) return;
      Object.assign(seq, { i: 0, beat: 0, t: A.now() + .1, end: 0, q: [], shown: [], now: null, prev: null });
      seq.timer = setInterval(pump, 25); pump();
    });
    if (N) N.awake(true);
  }
  function stop() {
    if (!seq.on) return;
    clearInterval(seq.timer); seq.timer = 0; seq.on = false; seq.now = null; seq.q = [];
    // What was already handed over still sounds for its tenth of a second, then this catches it.
    var hush = function () { if (!seq.on && !live) A.hush(); }; hush(); setTimeout(hush, 180);
    var o = midiOut(); if (o) o.send([0xb0, 123, 0], performance.now() + 180);
    tape.end('song'); paintPlay(); markPlaying(); paintKeys(); if (N) N.awake(false);
  }
  function pump() {
    if (!S.prog.length) return stop();
    var now = A.now(), ahead = now + .1;
    // The tab slept: carry on from here rather than playing everything missed at once.
    if (seq.q.length && timeOf(seq.q[0].b) < now - .5) seq.t += now - timeOf(seq.q[0].b);
    while (timeOf(seq.end) < ahead) {
      if (seq.i >= S.prog.length) { seq.i = 0; seq.prev = null; }
      var p = S.prog[seq.i], c = C.chordAt(key(), p), v = C.voice(c, seq.prev, opts()), b0 = seq.end; seq.prev = v.close;
      C.hits(S.rhythm, p.b, v).forEach(function (h) { seq.q.push({ b: b0 + h.start, e: b0 + h.start + h.dur, n: h.midi, v: h.vel }); });
      seq.q.sort(function (a, b) { return a.b - b.b; });
      seq.shown.push({ b: b0, p: p, c: c, v: v }); seq.end += p.b; seq.i++;
    }
    while (seq.q.length && timeOf(seq.q[0].b) < ahead) {
      var x = seq.q.shift(), t = Math.max(now, timeOf(x.b)), end = Math.max(t + .04, timeOf(x.e) - .012), id = A.on(x.n, x.v, t);
      A.off(x.n, id, end); sendMidi(true, x.n, x.v, t); sendMidi(false, x.n, 0, end);
    }
    while (seq.shown.length && timeOf(seq.shown[0].b) <= now) {
      var s = seq.shown.shift(); seq.now = s.p;
      if (!live) { say(s.c, s.p); tape.begin('song', s.c, s.v); }
      markPlaying(); paintKeys();
    }
  }
  function markPlaying() { var i = seq.on && seq.now ? S.prog.indexOf(seq.now) : -1; Array.from(chips.children).forEach(function (c, n) { if (c.classList.contains('on') !== (n === i)) { c.classList.toggle('on', n === i); if (n === i && selected == null) c.scrollIntoView({ inline: 'nearest', block: 'nearest' }); } }); }
  function paintPlay() { $('play-label').textContent = seq.on ? 'Stop' : 'Play'; $('play').setAttribute('aria-label', seq.on ? 'Stop' : 'Play'); $('play-shape').setAttribute('d', seq.on ? 'M7 7h10v10H7z' : 'M8 5v14l11-7z'); }
  $('play').addEventListener('click', function () { if (seq.on) stop(); else play(); });
  function setBpm(b) {
    b = Math.max(40, Math.min(220, Math.round(b)));
    if (seq.timer) { var now = A.now(), beat = seq.beat + (now - seq.t) * S.bpm / 60; seq.beat = beat; seq.t = now; }
    S.bpm = b; $('bpm').textContent = b; A.tempo(b); save();
  }
  [['slower', -1], ['faster', 1]].forEach(function (x) {
    var b = $(x[0]), t = 0, end = function () { clearTimeout(t); };
    b.addEventListener('pointerdown', function (e) { if (e.button) return; var n = 0; setBpm(S.bpm + x[1]); (function again() { t = setTimeout(function () { setBpm(S.bpm + x[1] * (n > 12 ? 4 : 1)); again(); }, n++ ? 90 : 400); })(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { b.addEventListener(n, end); });
    b.addEventListener('click', function (e) { if (e.detail === 0) setBpm(S.bpm + x[1]); });
  });

  /* ── The picture: every note is a line, and a chord change shows how far each one has to move ──
     The tape runs only while something sounds. */
  var tape = (function () {
    var cv = $('tape'), words = $('now'), g = cv.getContext('2d'), segs = [], clock = 0, was = 0, open = null, raf = 0, W = 0, H = 0, SPEED = 64, GAP = .3;
    var calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
    function size() { var d = Math.min(3, devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); clear(); draw(); }
    // The chord's name and its line have the top of the picture to themselves. Measured, not guessed from the height: on an
    // iPhone in the app (safe areas taken off) the guess let the top note run into "V, pulls home".
    var top = 32, clear = function () { top = Math.max(24, Math.min(words.offsetTop + words.offsetHeight + 8, H - 60)); };
    var y = function (n) { return Math.max(top, H - 12 - (n - 35) / 51 * (H - 12 - top)); }, x = function (t) { return W - 50 - (clock - t) * SPEED; };
    function begin(who, c, v) {
      end(who); if (open) open.t1 = clock;
      var before = segs[segs.length - 1], notes = (v.bass != null ? [v.bass] : []).concat(v.up);
      clock += before ? GAP : 0;
      open = { who: who, t0: clock, t1: null, notes: notes, c: c, bass: v.bass, from: before ? notes.map(function (n) {
        if (n === v.bass && before.bass != null) return before.bass;
        var up = before.notes.filter(function (m) { return m !== before.bass; });
        return up.reduce(function (a, m) { return Math.abs(m - n) < Math.abs(a - n) ? m : a; }, up[0]);
      }) : null };
      segs.push(open); if (segs.length > 60) segs.shift();
      run();
    }
    function end(who) { if (open && open.who === who) { open.t1 = clock; open = null; } }
    function run() { if (!raf) { was = 0; raf = requestAnimationFrame(frame); } }
    function frame(ms) { raf = 0; var dt = was ? Math.min(.1, (ms - was) / 1000) : 0; was = ms; if (open) { if (!calm) clock += dt; else clock = Math.max(clock, open.t0 + .5); } draw(); if (open) raf = requestAnimationFrame(frame); }
    function draw() {
      g.clearRect(0, 0, W, H); g.lineCap = 'round';
      segs.forEach(function (s, i) {
        var x0 = x(s.t0), x1 = x(s.t1 == null ? clock : s.t1), p = segs[i - 1]; if (x1 < -20) return;
        var col = colour[s.c.func];
        s.notes.forEach(function (n, k) {
          g.lineWidth = n === s.bass ? 8 : 5; g.strokeStyle = col; g.globalAlpha = s.t1 == null ? 1 : .62;
          g.beginPath(); g.moveTo(x0, y(n)); g.lineTo(Math.max(x1, x0 + .1), y(n)); g.stroke();
          if (!s.from || s.from[k] == null) return;
          var a = x(p.t1 == null ? s.t0 - GAP : p.t1), m = (a + x0) / 2, grad = g.createLinearGradient(a, 0, x0, 0);
          grad.addColorStop(0, colour[p.c.func]); grad.addColorStop(1, col); g.strokeStyle = grad; g.lineWidth = 2; g.globalAlpha = .8;
          g.beginPath(); g.moveTo(a, y(s.from[k])); g.bezierCurveTo(m, y(s.from[k]), m, y(n), x0, y(n)); g.stroke();
        });
      });
      g.globalAlpha = 1;
      var now = segs[segs.length - 1]; if (!now) return;
      // Note names at the right edge, nudged apart where two would touch.
      g.font = '600 14px Outfit, system-ui, sans-serif'; g.textBaseline = 'middle'; g.fillStyle = '#eef0ff';
      var floor = H - 9;
      now.notes.forEach(function (n) { var at = Math.min(y(n), floor); floor = at - 15; if (at > 7) g.fillText(now.c.tones[n % 12] || '', W - 36, at); });
    }
    new ResizeObserver(size).observe(cv);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { clear(); draw(); });
    // Opens on the song as it stands, so the first screen already shows what the picture means.
    function preview() {
      if (open) return; segs = []; clock = 0;
      C.render(key(), S.prog.slice(0, 8), opts()).chords.forEach(function (c) { begin('song', c.chord, c.v); clock += 1; end('song'); });
      draw();
    }
    return { begin: begin, end: end, preview: preview };
  })();

  /* ── Sheets ── */
  var sheet = $('sheet'), body = $('sheet-body'), sheetNow = null;
  function openSheet(fill, title) { sheetNow = fill; $('sheet-title').textContent = title; fill(); if (!sheet.open) sheet.showModal(); }
  $('close').addEventListener('click', function () { sheet.close(); });
  sheet.addEventListener('click', function (e) { if (e.target === sheet) sheet.close(); });
  function choices(list, now, pick, n) {
    var g = el('div', 'grid'); if (n) g.style.setProperty('--n', n);
    list.forEach(function (x) { var b = el('button', 'btn', x[1]); b.setAttribute('aria-pressed', x[0] === now); b.addEventListener('click', function () { pick(x[0]); }); g.appendChild(b); });
    return g;
  }
  function newKey(ch) {
    release(); prev = null; Object.assign(S, ch); save(); $('key').textContent = C.keyName(key()); buildKeys(); paintStrip();
    if (!seq.on) { tape.preview(); idle(); }
  }
  function keySheet() {
    body.textContent = '';
    body.append(choices(Array.from({ length: 12 }, function (_, r) { return [r, C.tonicName({ root: r, mode: S.mode })]; }), S.root, function (r) { newKey({ root: r }); keySheet(); }, 4),
      choices(C.MODES, S.mode, function (m) { newKey({ mode: m }); keySheet(); }, 3), el('p', '', 'Your chords move with the key.'));
  }
  function ideaSheet() {
    body.textContent = '';
    C.IDEAS.forEach(function (idea) {
      var b = el('button', 'idea'); b.append(el('b', '', idea.name + ', ' + idea.say), el('span', '', idea.prog.map(function (p) { return C.chordAt(key(), p).sym; }).join('  ')));
      b.addEventListener('click', function () { var was = S.prog; setProg(idea.prog); sheet.close(); stop(); play(); toast(idea.name, function () { stop(); setProg(was); }); });
      body.appendChild(b);
    });
    var clear = el('button', 'btn', 'Clear your chords'); clear.disabled = !S.prog.length;
    clear.addEventListener('click', function () { var was = S.prog; setProg([]); sheet.close(); toast('Cleared', function () { setProg(was); }); });
    body.appendChild(clear);
  }
  function exportSheet() {
    body.textContent = '';
    var title = 'Chords in ' + C.keyName(key()), bytes = function () { return C.midi(key(), S.prog, Object.assign({ title: title }, opts())); };
    if (!window.MODCHORDS_PREVIEW) {   // a preview frame blocks downloads
      var m = el('button', 'idea'); m.id = 'save-midi'; m.append(el('b', '', 'Save a MIDI file'), el('span', '', 'Your chords in the ' + C.RHYTHMS[S.rhythm].name + ' rhythm, for any music app'));
      m.addEventListener('click', function () {
        var name = title + '.mid';
        if (N) { N.share(bytes(), name).catch(function () { toast('The file could not be shared.'); }); return; }
        var a = el('a'); a.href = URL.createObjectURL(new Blob([bytes()], { type: 'audio/midi' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      });
      body.appendChild(m);
    }
    var s = el('button', 'idea'); s.append(el('b', '', 'Open in mõdStäff'), el('span', '', 'As sheet music, ready to edit'));
    s.addEventListener('click', function () { try { window.ModSuite.send('score', { kind: 'midi', from: 'chords', title: title, data: bytes() }); } catch (e) { toast('This song is too long to hand over.'); } });
    body.appendChild(s);
  }
  function seg(label, list, now, pick) {
    var r = el('div', 'opt'), g = el('div', 'seg'); r.append(el('span', '', label), g); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
    list.forEach(function (x) { var b = el('button', '', x[1]); b.setAttribute('aria-pressed', x[0] === now); b.addEventListener('click', function () { pick(x[0]); save(); settings(); }); g.appendChild(b); });
    return r;
  }
  var linkOn = false;
  function settings() {
    body.textContent = '';
    if (!$('ideas').offsetParent) {   // a phone on its side has no room for these two beside the song
      var two = el('div', 'grid'); two.style.setProperty('--n', 2);
      [['Ideas', ideaSheet], ['Export', exportSheet]].forEach(function (x) { var b = el('button', 'btn', x[0]); b.disabled = x[0] === 'Export' && !S.prog.length; b.addEventListener('click', function () { openSheet(x[1], x[0]); }); two.appendChild(b); });
      body.appendChild(two);
    }
    var vol = el('label', 'opt'), v = el('input'); v.type = 'range'; v.min = 0; v.max = 1; v.step = .01; v.value = S.level; v.addEventListener('input', function () { S.level = +v.value; A.level(S.level); save(); }); vol.append(el('span', '', 'Volume'), v);
    body.append(vol,
      seg('Bass note', [[true, 'On'], [false, 'Off']], S.bass, function (x) { S.bass = x; }),
      seg('Spacing', [[false, 'Close'], [true, 'Open']], S.open, function (x) { S.open = x; }),
      seg('A key rings', [[false, 'While held'], [true, 'Until the next']], S.hold, function (x) { S.hold = x; if (!x && !held.size) release(); }));
    if (N) { var link = el('button', 'btn', 'Ableton Link: ' + (linkOn ? 'Enabled' : 'Disabled')); link.addEventListener('click', N.linkSettings); body.appendChild(link); }
    if (midi) {
      var out = el('label', 'opt'), pick = el('span', 'pick'), sel = el('select', 'btn'); sel.add(new Option('Off', '')); midi.outputs.forEach(function (o) { sel.add(new Option(o.name, o.id)); }); sel.value = midiOut() ? S.midiOut : '';
      sel.addEventListener('change', function () { release(); S.midiOut = sel.value; save(); }); pick.appendChild(sel); out.append(el('span', '', 'Send MIDI to'), pick); body.appendChild(out);
    } else if (!window.MODCHORDS_PREVIEW) { var b = el('button', 'btn', 'Connect a MIDI keyboard'); b.addEventListener('click', function () { midiStart().then(function () { if (sheetNow === settings) settings(); }); }); body.appendChild(b); }
    if (midiSaid) body.appendChild(el('p', '', midiSaid));
    body.appendChild(el('p', '', 'White keys are the chords of your key. Black keys are borrowed from outside it. Flip turns a minor chord major, which makes it lead to another chord. Hold a flavour while you play and it lasts only as long as you hold it. Tap a chord in your song to change it.'));
    var foot = el('p', '', 'Your chords stay on this device. '), a = el('a', '', 'Privacy'); a.href = 'https://modriff.com/privacy.html'; a.target = '_blank'; a.rel = 'noopener'; a.style.color = 'inherit'; foot.appendChild(a); body.appendChild(foot);
  }
  $('key').addEventListener('click', function () { openSheet(keySheet, 'Key'); });
  $('ideas').addEventListener('click', function () { openSheet(ideaSheet, 'Ideas'); });
  $('export').addEventListener('click', function () { openSheet(exportSheet, 'Export'); });
  $('more').addEventListener('click', function () { openSheet(settings, 'Settings'); });

  var toastT = 0;
  function toast(text, undo) { var t = $('toast'), b = t.querySelector('button'); t.querySelector('span').textContent = text; b.hidden = !undo; b.onclick = function () { t.hidden = true; undo(); }; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, undo ? 5000 : 2500); }

  /* ── Computer keys: A to K the white keys, the row above the black ones ── */
  addEventListener('keydown', function (e) {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || sheet.open || /SELECT|INPUT/.test(e.target.tagName)) return;
    var k = e.key.toLowerCase();
    if (byCode[k]) press('c' + k, byCode[k]);
    else if (e.code === 'Space' && !e.target.closest('button')) { e.preventDefault(); $('play').click(); }
    else if (k === 'shift') { flipped = true; refresh(); }
    else if (k >= '1' && k <= '8') { flav = C.FLAVOURS[k - 1][0]; paintFlavours(); refresh(); }
  });
  addEventListener('keyup', function (e) { var k = e.key.toLowerCase(); if (k === 'shift' && flipped) { flipped = false; refresh(); } lift('c' + k); });
  function letGo() { held.clear(); release(); }
  addEventListener('blur', letGo);
  document.addEventListener('visibilitychange', function () { if (document.hidden) { letGo(); stop(); } });

  /* ── Start ── */
  A.SOUNDS.forEach(function (g) { var o = el('optgroup'); o.label = g[0]; g[1].forEach(function (n) { o.appendChild(new Option(n, n)); }); $('sound').appendChild(o); });
  $('sound').value = S.sound; $('sound').addEventListener('change', function () { S.sound = A.sound($('sound').value); save(); $('sound').blur(); if (!seq.on) { A.start(); blip((last && last.pos) || { d: 0 }); } });
  Object.keys(C.RHYTHMS).forEach(function (id) { $('rhythm').add(new Option(C.RHYTHMS[id].name, id)); });
  $('rhythm').value = S.rhythm; $('rhythm').addEventListener('change', function () { S.rhythm = $('rhythm').value; save(); $('rhythm').blur(); });
  function idle() { $('name').textContent = C.keyName(key()); $('what').textContent = 'press a key to hear its chord'; }
  $('key').textContent = C.keyName(key()); $('bpm').textContent = S.bpm;
  wide.addEventListener('change', buildKeys);
  paintFlavours(); buildKeys(); paintStrip(); tape.preview(); idle();
  if (S.midi && navigator.requestMIDIAccess) midiStart();
  if (N) N.link(function () { return S.bpm; }, setBpm, function (on) { if (on !== linkOn) { linkOn = on; if (sheet.open && sheetNow === settings) settings(); } });
  window.modChords = { S: S, seq: seq, get live() { return live; } };   // for the tests
})();
