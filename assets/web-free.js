/* What the free web version of each paid mõd app leaves out. The App Store apps are copies of these same pages, so
   every limit lives here or asks `window.ModFree`, and this file never runs in an app: the apps don't ship it (it is
   the site's, and build/sync-apps.mjs in the modriff repo copies only a page's own folder), and it stops at once if
   it finds itself in one. A page asks with `window.ModFree`; no ModFree means nothing is locked.

   Loaded in <head> without defer, before the page's own scripts. It runs on modriff.com only, so a local copy and the
   pages' own tests stay whole. Its test, assets/test/web-free.test.cjs, serves the site as modriff.com.

   on:    false switches one app's limits off
   store: that app's App Store link. Empty until the app is out: the sheet then says it is coming. */
(function () {
  'use strict';
  var C = window.Capacitor;
  if (window.__modApp || (C && C.isNativePlatform && C.isNativePlatform())) return;
  if (!/(^|\.)modriff\.com$/.test(location.hostname)) return;

  var APPS = {
    modsinth: { on: true, store: '', name: 'mõdSïnth', free: 'One synth with every sound and tool is free here.',
      adds: 'The app plays up to six synths together.' },
    modloop: { on: true, store: '', name: 'mõdLoop', free: 'Two pads with loops of 1 or 2 bars are free here.',
      adds: 'The app has eight pads, loops up to 16 bars, WAV export and MIDI pedals.' },
    modsampler: { on: true, store: '', name: 'mõdSämpler', free: 'Sixteen pads, every included sound, the sequencer and the effects are free here.',
      adds: 'The app adds sixteen more pads, chopping, recordings that are kept, project files and WAV export.' },
    piano: { on: true, store: '', name: 'mõdKeys', free: 'The first eleven tunes, scales, reading and playing by ear are free here.',
      adds: 'The app has every tune, your own MIDI and MusicXML files, and chord charts.' },
    modvision: { on: true, store: '', name: 'mõdVïd', free: 'Every style is free here, with 15-second previews that carry a watermark.',
      adds: 'The app exports whole songs with no watermark, up to 4K.' },
    modharp: { on: true, store: '', name: 'mõdHärp', free: 'Major and minor chords and two rhythms are free here.',
      adds: 'The app has seventh chords and the richer ones made from them, all seven rhythms, MIDI out and an instrument for other music apps.' },
    viz: { on: true, store: '', name: 'mõdRatio', free: 'Every chord, three views and up to eight lanes are free here.',
      adds: 'The app has all eight views, the mirror room, the kaleidoscope, 64 lanes and video clips.' },
    modfxy: { on: true, store: '', name: 'mõdFXY', free: 'Six effect patches on your song or microphone are free here.',
      adds: 'The app has every effect, your own patches, recording, and an effect for other music apps.' },
    modchords: { on: true, store: '', name: 'mõdChörds', free: 'Every key, three flavours, three rhythms and songs of eight chords are free here.',
      adds: 'The app has all eight flavours, seven rhythms and fifteen sounds, longer songs, MIDI keyboards and MIDI files.' }
  };
  var id = location.pathname.split('/')[1], app = APPS[id];
  if (!app || !app.on) return;

  var $ = function (s) { return document.querySelector(s); };
  var all = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  function el(tag, text, cls) { var e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; }

  // ── The sheet ──
  var css = el('style');
  css.textContent =
    '#mod-free{position:fixed;inset:0;margin:auto;width:min(420px,calc(100vw - 32px));height:fit-content;max-height:calc(100vh - 32px);overflow:auto;box-sizing:border-box;padding:22px;border:1px solid #465088;border-radius:16px;background:#1e2442;color:#eef0ff;font:400 16px/1.45 Outfit,system-ui,sans-serif;text-align:left}' +
    '#mod-free::backdrop{background:rgba(5,7,16,.72)}' +
    '#mod-free h2{margin:0 0 8px;font:700 21px/1.2 Outfit,system-ui,sans-serif;color:#eef0ff;letter-spacing:0;text-transform:none}' +
    '#mod-free p{margin:8px 0;font-size:16px;color:#c9d0ee}' +
    '#mod-free .soon{color:#eef0ff;font-weight:600}' +
    '#mod-free a,#mod-free button{display:block;box-sizing:border-box;width:100%;min-height:48px;margin:12px 0 0;padding:12px;border-radius:12px;font:600 16px/1.4 Outfit,system-ui,sans-serif;text-align:center;text-decoration:none;cursor:pointer}' +
    '#mod-free a{border:0;background:#9aa8ff;color:#12162c}' +
    '#mod-free button{border:1px solid #465088;background:transparent;color:#eef0ff}' +
    '[data-in-app]{opacity:.45}';
  document.head.appendChild(css);

  var box = null;
  function offer(why) {
    if (!box) {
      box = el('dialog'); box.id = 'mod-free'; box.setAttribute('aria-labelledby', 'mod-free-h');
      var h = el('h2', 'In the ' + app.name + ' app'); h.id = 'mod-free-h';
      box.append(h, el('p', '', 'why'), el('p', app.free + ' ' + app.adds));
      if (app.store) { var a = el('a', 'Get ' + app.name); a.href = app.store; a.target = '_blank'; a.rel = 'noopener'; box.append(a); }
      else box.append(el('p', 'Coming to the App Store for iPhone, iPad and Mac.', 'soon'));
      var b = el('button', app.store ? 'Not now' : 'OK'); b.type = 'button'; b.onclick = function () { box.close(); };
      box.append(b);
      // The pages listen for keys and touches on the window: none of them should play behind the sheet.
      ['keydown', 'keyup', 'pointerdown', 'click'].forEach(function (n) { box.addEventListener(n, function (e) { e.stopPropagation(); if (n === 'click' && e.target === box) box.close(); }); });
      document.body.append(box);
    }
    var w = box.querySelector('.why'); w.textContent = why || ''; w.hidden = !why;
    if (!box.open) box.showModal();
    return false;
  }
  window.ModFree = { app: app, offer: offer };

  // ── Locks laid over a page that has none of its own ──
  // lock(selector, why, only): a press on it opens the sheet and never reaches the page. `only` narrows the match.
  var locks = [];
  function lock(sel, why, only) { locks.push({ sel: sel, why: why, only: only }); }
  function locked(t) {
    if (!t || !t.closest) return null;
    for (var i = 0; i < locks.length; i++) { var e = t.closest(locks[i].sel); if (e && (!locks[i].only || locks[i].only(e))) return locks[i]; }
    return null;
  }
  ['pointerdown', 'mousedown', 'touchstart', 'click'].forEach(function (n) {
    window.addEventListener(n, function (e) {
      if (!e.isTrusted) return;                      // the page's own calls, and links opened from another mõd app
      var l = locked(e.target); if (!l) return;
      e.stopImmediatePropagation();
      if (n === 'click') { e.preventDefault(); offer(l.why); }
    }, { capture: true, passive: false });
  });
  function paint() { locks.forEach(function (l) { all(l.sel).forEach(function (e) { if (!l.only || l.only(e)) e.setAttribute('data-in-app', ''); else e.removeAttribute('data-in-app'); }); }); }
  // Parts of a page that are built again as it is used.
  function watch(sel) { var e = $(sel); if (e) new MutationObserver(paint).observe(e, { childList: true, subtree: true }); }
  // A menu keeps the free choices; the others stay in sight, marked and shut. A shut choice saved from before the
  // limits gives way to the first free one.
  function menu(sel, free) {
    var s = $(sel); if (!s) return;
    Array.prototype.forEach.call(s.options, function (o) {
      if (free.indexOf(o.value) < 0) { o.disabled = true; if (!/ · app$/.test(o.textContent)) o.textContent += ' · app'; }
    });
    if (free.indexOf(s.value) < 0) { s.value = free[0]; s.dispatchEvent(new Event('change', { bubbles: true })); }
  }
  function key(test, why) {
    window.addEventListener('keydown', function (e) {
      if (!e.isTrusted || e.metaKey || e.ctrlKey || e.altKey || /SELECT|INPUT|TEXTAREA/.test(e.target.tagName) || !test(e)) return;
      e.stopImmediatePropagation(); e.preventDefault(); if (!e.repeat) offer(why);
    }, true);
  }

  var PAGES = {
    // These three ask ModFree themselves, where their apps ask for the unlock: modloop/native.js,
    // modsampler/native.js, piano/js/native.js. modvision/export.js asks it for the preview length and watermark.
    modsinth: function () {
      window.modSinthGate = function (what, arg, quiet) {
        if (what !== 'slot' || arg <= 1) return true;
        if (!quiet) offer('Playing several synths together is in the app.');
        return false;
      };
    },
    modvision: function () { return function () { menu('#size', ['1']); }; },
    modharp: function () {
      lock('.ck[data-ti="2"]', 'Seventh chords are in the app.');
      return function () { menu('#pattern', ['rock1', 'waltz']); watch('#chords'); };
    },
    viz: function () {
      var MOST = 8, count = function () { return +$('#quick-lane-count').textContent; };
      lock('#room-toggle', 'The mirror room is in the app.');
      lock('#kaleido-toggle', 'The kaleidoscope is in the app.');
      lock('#record-clip', 'Recording a video clip is in the app.');
      lock('[data-pattern]', 'Patterns with more than eight lanes are in the app.');
      lock('#quick-lanes-up', 'More than eight lanes are in the app.', function () { return count() >= MOST; });
      window.addEventListener('change', function (e) {
        if (!e.isTrusted || e.target.id !== 'lane-count' || !(+e.target.value > MOST)) return;
        e.target.value = MOST; offer('More than eight lanes are in the app.');
      }, true);
      return function () { menu('#scene-view', ['rings', 'traces', 'parallel']); watch('#quick-lane-count'); };
    },
    modfxy: function () {
      var FREE = ['Filter Sweep', 'Tape Stop', 'Beat Repeat', 'Dub Delay', 'Filter Gate', 'Decimator'];
      var AXES = ['cutoff', 'reso', 'warp', 'stutter', 'delay', 'feedback', 'lpsweep', 'gate', 'srate', 'crush'];
      lock('#record', 'Recording what you hear is in the app.');
      lock('#save-patch', 'Saving your own patches is in the app.');
      // Patches saved before the limits still open and can still be deleted (.mine).
      lock('#patch-list > button', 'This patch is in the app.', function (b) { return FREE.indexOf(b.textContent) < 0; });
      return function () { menu('#x-axis', AXES); menu('#y-axis', ['reso'].concat(AXES)); menu('#filter', ['0']);
        ['#knob-0-key', '#knob-1-key'].forEach(function (s) { menu(s, ['dtime', 'reverb'].concat(AXES)); }); watch('#patch-list'); };
    },
    modchords: function () {
      var FLAVOURS = ['', '7', 'sus4'], IDEAS = ['Four chords', 'Slow dance', 'Roadhouse', 'Climb', 'Procession'], MOST = 8;
      lock('#flavours button', 'This flavour is in the app.', function (b) { return FLAVOURS.indexOf(b.dataset.e) < 0; });
      lock('#export', 'MIDI files and sheet music are in the app.');
      lock('#keep', 'Songs longer than eight chords are in the app.', function () { return all('#strip .chip').length >= MOST; });
      lock('#sheet-body .idea', 'This idea uses chords from the app.', function (b) {
        var t = b.textContent; return !IDEAS.some(function (n) { return t.indexOf(n) === 0; });
      });
      lock('#sheet-body .btn', 'MIDI keyboards are in the app.', function (b) { return b.textContent === 'Connect a MIDI keyboard'; });
      lock('#sheet-body .grid .btn', 'MIDI files and sheet music are in the app.', function (b) { return b.textContent === 'Export'; });
      // Keys 1 to 8 pick the flavours in order; 1, 3 and 8 are the free ones.
      key(function (e) { return /^[24567]$/.test(e.key); }, 'This flavour is in the app.');
      return function () {
        menu('#sound', ['Soft E-Piano', 'Nylon Pluck', 'Velvet']); menu('#rhythm', ['broken', 'hold', 'roll']);
        ['#flavours', '#strip', '#sheet-body'].forEach(watch);
      };
    }
  };
  var after = PAGES[id] && PAGES[id]();
  document.addEventListener('DOMContentLoaded', function () { if (after) after(); paint(); });
})();
