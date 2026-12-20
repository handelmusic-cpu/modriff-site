/* app.js — the mõdFïnger screen: pick an instrument, move the note, read the chart. */
(function () {
  var MF = window.MF, T = MF.theory, A = MF.app;
  var $ = function (id) { return document.getElementById(id); };
  var STORE = 'modfinger.instrument';
  var S = 16;  // staff space in the main staff, px (viewBox units)

  var state = { inst: null, note: null, mode: 'beginner', pinned: null, wave: 'sine', pick: 0 };

  function load(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function save(key, v) { try { localStorage.setItem(key, v); } catch (e) { /* private mode */ } }

  // ---- instrument picker, grouped by family -------------------------------------
  function buildPicker() {
    var sel = $('instrument');
    MF.FAMILIES.forEach(function (fam) {
      var g = document.createElement('optgroup');
      g.label = fam.name;
      MF.instruments.filter(function (i) { return i.family === fam.id; }).forEach(function (i) {
        var o = document.createElement('option');
        o.value = i.id; o.textContent = i.name;
        g.appendChild(o);
      });
      if (g.children.length) sel.appendChild(g);
    });
    sel.addEventListener('change', function () { setInstrument(sel.value); });
  }

  function setInstrument(id) {
    state.inst = A.byIdOrFirst(id);
    save(STORE, state.inst.id);
    $('instrument').value = state.inst.id;
    state.pinned = null; $('pin').checked = false;
    state.note = A.startNote(state.inst);
    state.pick = 0;
    render();
  }

  function setMode(mode) {
    state.mode = mode;
    $('mode-beginner').setAttribute('aria-pressed', String(mode === 'beginner'));
    $('mode-full').setAttribute('aria-pressed', String(mode === 'full'));
    state.note = A.clampToRange(state.inst, state.note, mode);
    state.pick = 0;
    render();
  }

  function moveTo(n) {
    if (n.letter === state.note.letter && n.acc === state.note.acc && n.octave === state.note.octave) return;
    state.note = n; state.pick = 0; render();
  }

  function reportHref() {
    var subj = 'mõdFïnger: wrong fingering? ' + state.inst.name + ' ' + T.pretty(state.note);
    var body = 'Instrument: ' + state.inst.name + '\nWritten note: ' + T.pretty(state.note) +
      '\nChart shown: ' + chartWords() + '\nWhat it should be: \nSource (book/chart): \n';
    return 'mailto:support@modriff.com?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(body);
  }
  function chartWords() {
    var fs = MF.fingerings(state.inst, state.note);
    return fs.length ? MF.charts.text(state.inst, fs[state.pick] || fs[0]) : '(none)';
  }

  // ---- render ---------------------------------------------------------------------
  function render() {
    var inst = state.inst, note = state.note;
    var clef = MF.staff.pickClef(inst, note, state.pinned);
    $('staff').innerHTML = MF.staff.svg(note, clef, { S: S, width: S * 13, minPos: -8, maxPos: 16, className: 'staff-svg' });
    $('clef-name').textContent = MF.clefs[clef].label;
    $('pin-wrap').hidden = inst.clefs.length < 2;

    $('written').textContent = T.pretty(note);
    var other = T.enharmonic(note);
    $('enh').hidden = !other;
    if (other) {
      var here = MF.fingerings(inst, note)[0], there = MF.fingerings(inst, other)[0];
      var differs = here && there && MF.charts.text(inst, here) !== MF.charts.text(inst, there);
      $('enh').textContent = '= ' + T.pretty(other);
      $('enh').title = 'Same sound' + (differs ? ', fingered differently' : ', same fingering') + '. Tap to show it as ' + T.pretty(other) + '.';
      $('enh').setAttribute('aria-label', 'Show as ' + T.pretty(other) + ', the same sound');
    }
    var outside = state.mode === 'full' && !MF.inRange(inst, note, 'beginner');
    $('outside').hidden = !outside;
    var c = T.concertLabel(inst, note);
    $('concert').textContent = c.pretty;
    $('concert-hint').textContent = c.octaveNote || (c.same ? 'same as written' : 'sounds');
    $('concert-line').classList.toggle('same', c.same);

    var fs = MF.fingerings(inst, note);
    if (state.pick >= fs.length) state.pick = 0;
    var main = fs[state.pick];
    $('chart').innerHTML = main ? MF.charts.svg(inst, main) : '<p class="none">No fingering in this range.</p>';
    // Woodwind key codes are for the check sheet; students see the picture and the label.
    var words = main ? (main.kind === 'keys' ? (main.keys.length ? '' : 'All keys open') : MF.charts.text(inst, main)) : '';
    if (main && main.label) words = words ? words + ' — ' + main.label : main.label;
    $('chart-text').textContent = words;

    var alts = $('alts');
    alts.innerHTML = '';
    var showAlts = state.mode === 'full' && fs.length > 1;
    $('alts-wrap').hidden = !showAlts;
    if (showAlts) {
      fs.forEach(function (fg, i) {
        var b = document.createElement('button');
        b.className = 'alt' + (i === state.pick ? ' is-on' : '');
        b.setAttribute('aria-pressed', String(i === state.pick));
        b.textContent = i === 0 ? 'Main' : String(i);
        b.title = MF.charts.text(inst, fg) + (fg.label ? ' — ' + fg.label : '');
        b.addEventListener('click', function () { state.pick = i; render(); });
        alts.appendChild(b);
      });
    }

    $('unchecked').hidden = !!inst.verifiedBy;
    var href = reportHref();
    $('report').href = href; $('report2').href = href;
    $('sheet').href = 'check.html?i=' + encodeURIComponent(inst.id);
    $('source').textContent = 'Source: ' + inst.source + (inst.verifiedBy ? ' · Checked by ' + inst.verifiedBy : '');
    document.querySelectorAll('.acc').forEach(function (b) {
      b.setAttribute('aria-pressed', String(Number(b.dataset.acc) === note.acc));
    });
  }

  function play() {
    var c = T.concertLabel(state.inst, state.note);
    MF.audio.play(c.note.midi, state.wave);
  }

  // ---- input ------------------------------------------------------------------------
  function bindStaffDrag() {
    var staff = $('staff'), startY = null, startNote = null, moved = false;
    staff.addEventListener('pointerdown', function (e) {
      MF.audio.unlock();
      startY = e.clientY; startNote = state.note; moved = false;
      staff.setPointerCapture(e.pointerId);
    });
    staff.addEventListener('pointermove', function (e) {
      if (startY == null) return;
      var svg = staff.querySelector('svg');
      var scale = svg ? svg.getBoundingClientRect().height / svg.viewBox.baseVal.height : 1;
      var steps = Math.round((startY - e.clientY) / (S / 2 * scale));
      if (steps !== 0) moved = true;
      var n = startNote;
      var dir = steps > 0 ? 1 : -1;
      for (var i = 0; i < Math.abs(steps); i++) n = A.step(state.inst, n, dir, state.mode);
      if (moved) moveTo(n);
    });
    function end() {
      if (startY != null && !moved) play();
      startY = null;
    }
    staff.addEventListener('pointerup', end);
    staff.addEventListener('pointercancel', function () { startY = null; });
  }

  function bind() {
    $('up').addEventListener('click', function () { moveTo(A.step(state.inst, state.note, 1, state.mode)); });
    $('down').addEventListener('click', function () { moveTo(A.step(state.inst, state.note, -1, state.mode)); });
    document.querySelectorAll('.acc').forEach(function (b) {
      b.addEventListener('click', function () { moveTo(A.setAcc(state.inst, state.note, Number(b.dataset.acc), state.mode)); });
    });
    $('mode-beginner').addEventListener('click', function () { setMode('beginner'); });
    $('mode-full').addEventListener('click', function () { setMode('full'); });
    $('enh').addEventListener('click', function () { var o = T.enharmonic(state.note); if (o) moveTo(o); });
    $('play').addEventListener('click', play);
    document.querySelectorAll('.wave').forEach(function (b) {
      b.addEventListener('click', function () {
        state.wave = b.dataset.wave;
        document.querySelectorAll('.wave').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        play();
      });
    });
    $('pin').addEventListener('change', function () {
      state.pinned = $('pin').checked ? MF.staff.pickClef(state.inst, state.note, null) : null;
      render();
    });
    document.addEventListener('keydown', function (e) {
      if (e.target && /SELECT|INPUT/.test(e.target.tagName)) return;
      if (e.key === 'ArrowUp') { moveTo(A.step(state.inst, state.note, 1, state.mode)); e.preventDefault(); }
      else if (e.key === 'ArrowDown') { moveTo(A.step(state.inst, state.note, -1, state.mode)); e.preventDefault(); }
      else if (e.key === '#' || e.key === 's') moveTo(A.setAcc(state.inst, state.note, 1, state.mode));
      else if (e.key === 'b' || e.key === 'f') moveTo(A.setAcc(state.inst, state.note, -1, state.mode));
      else if (e.key === 'n') moveTo(A.setAcc(state.inst, state.note, 0, state.mode));
      else if (e.key === ' ' || e.key === 'Enter') { if (e.target === document.body || e.target.id === 'staff') { play(); e.preventDefault(); } }
    });
    bindStaffDrag();
  }

  buildPicker();
  bind();
  setInstrument(load(STORE) || 'flute');
})();
