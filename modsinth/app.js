/* mõdSïnth in its own App Store app (mõdRïff's ios/apps/modsinth/, which serves this folder).
   On the web page none of this runs: the app says it is there (window.__modApp, set by its view controller
   before the first line) and Capacitor says it is native, or this file returns at once.

   What the app adds to the page:
   - Sound: every mõdSïnth engine is played by the C++ engine (ModEngine, the same DSP as engine/dsp.js, held
     bit-identical by mõdRïff's null test, plus the Macro Osc models), not the AudioWorklet. Mega too: its native
     port is megasynth.cpp, held to mega.js's own render by mõdRïff's mega.test.js.
   - MIDI through CoreMIDI (ModMidi), as navigator.requestMIDIAccess, so studio.js's own MIDI code runs unchanged.
   - Share: a sound as a file, the project file and an audio recording, through the share sheet.
   - Ableton Link (tempo), switched on in Ableton's own pane.
   - The free tier and the one unlock (ModBilling; buying it also writes the record that opens the mõdSïnth Engine in
     mõdRïff). Every tool is free on one synth. The unlock adds five more slots.

   Plugins are called by name (Capacitor.nativePromise): only ModEngine is in Capacitor.Plugins in this app. */
(function () {
  'use strict';
  var C = window.Capacitor;
  if (window.__modApp !== 'modsinth' || !C || typeof C.isNativePlatform !== 'function' || !C.isNativePlatform()) return;
  document.documentElement.classList.add('in-app');
  if (window.__modMacApp) document.documentElement.classList.add('mac-app');

  function plugin(name, methods) {
    var P = {};
    methods.forEach(function (m) { P[m] = function (o) { return C.nativePromise(name, m, o || {}); }; });
    P.addListener = function (ev, cb) { return C.addListener(name, ev, cb); };
    return P;
  }
  var ENG = plugin('ModEngine', ['start', 'ensurePart', 'post', 'meters', 'stats', 'captureStart', 'captureRead', 'captureStop',
    'shareFile', 'fileAppend', 'shareFiles', 'fileDelete', 'patternSet', 'patternBack', 'linkState', 'linkSettings', 'linkTempo']);
  var BILL = plugin('ModBilling', ['status', 'purchase', 'restore']);
  var MIDI = plugin('ModMidi', ['start', 'list', 'send', 'openBluetooth']);
  var MS = window.MS;
  var app = null;   // studio.js's window.modSinth, once it has run (modSinthApp below)

  function b64(bytes) {   // Uint8Array -> base64, in slices (String.fromCharCode takes so many arguments at most)
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function utf8(text) { return new TextEncoder().encode(text); }
  function toast(t, ms) { if (app) { app.status(t); clearTimeout(toast.t); toast.t = setTimeout(function () { app.status(''); }, ms || 2500); } }

  /* ── Macro Osc: the native engine's synthesis models ─────────────────────
     index.html loads engine/patches-macro.js only in the app (the worklet has no such source). Their level here:
     the patch's trim, measured in mõdRïff against Stab Keys, on top of Stab Keys' level on this page. */
  if (MS && MS.macroOscAvailable && MS.WEB_TRIM && MS.PATCH_TRIM) {
    var stab = MS.WEB_TRIM['Stab Keys'] || 1;
    (MS.MODERN_PATCHES || []).forEach(function (p) {
      if (p.category === 'Macro Osc' && MS.PATCH_TRIM[p.name] && MS.WEB_TRIM[p.name] == null) MS.WEB_TRIM[p.name] = stab * MS.PATCH_TRIM[p.name];
    });
  }

  /* ── The native engine ──────────────────────────────────────────────────
     The same hand-over mõdRïff does (its _modNativeAttach): the engine's worklet port is wrapped, so every message the
     page sends the worklet (notes, parameters, the matrix, motion, tempo) also goes to a part of the host; the rack's
     setter is wrapped for the effects; then the worklet is unplugged, so it renders nothing and only the host is
     heard. Until the host has a part ready the worklet plays as it does on the web, so a slow start is never silence. */
  var NAT = { started: null, sr: 0, ok: false, used: [], posted: 0, refused: 0, failed: 0 };
  window.__modsinthNative = NAT;   // for the debug driver and diagnostics
  function nativeStart() {
    if (NAT.started) return NAT.started;
    NAT.started = ENG.start().then(function (r) {
      NAT.sr = (r && r.sampleRate) || 48000; NAT.ok = true;
      masterSync(true);
      return true;
    }, function (e) { console.warn('[modsinth] native engine did not start', e); NAT.started = null; return false; });
    return NAT.started;
  }
  var batch = [];
  function queue(o) {
    batch.push(o);
    if (batch.length === 1) Promise.resolve().then(flush);
    else if (batch.length >= 128) flush();   // the host's queue holds 256; a burst is sent early rather than dropped
  }
  var mark = null;   // how far the page's sequencer has got, sent with the notes it scheduled (below)
  function flush() {
    if (!batch.length && !mark) return;
    var msgs = batch, o = { msgs: msgs }; batch = [];
    if (mark) { o.mark = mark; mark = null; }
    NAT.posted += msgs.length;
    ENG.post(o).then(function (r) { if (r && r.queued != null && r.queued < msgs.length) NAT.refused += msgs.length - r.queued; },
      function () { NAT.failed += msgs.length; });
  }
  var FIELDS = ['i', 'n', 'note', 'vel', 'lane', 'bpm', 'beat', 'uni', 'poly', 'rows'];
  function post(part, eng, m) {
    if (!m || !m.t) return;
    var o = { t: m.t, part: part };
    FIELDS.forEach(function (k) { if (m[k] != null) o[k] = m[k]; });
    if ('id' in m) o.id = m.id == null ? null : m.id;   // number, null and absent mean three things to the engine
    // `at` is a frame on the web context's clock, which the host does not share: say how far ahead, in the host's
    // frames, and the host adds that to its own clock (mõdRïff's _modNativeAtRel says why).
    if (m.at != null && eng.ctx) {
      var ahead = (m.at - eng.ctx.currentTime * eng.ctx.sampleRate) / eng.ctx.sampleRate;
      if (isFinite(ahead)) { o.atRel = Math.max(0, Math.round(ahead * NAT.sr)); o.ts = Date.now(); }
    }
    if (m.steps != null) o.steps = Array.prototype.slice.call(m.steps);
    if (m.v != null) o.v = (typeof m.v === 'object' && m.v.length != null) ? Array.prototype.slice.call(m.v) : m.v;
    queue(o);
  }
  var FXIX = null;   // a rack parameter's slot: its place in MS.HOST_PARAMS among fx.* and master.*, as the host numbers them
  function fxIndex() {
    if (FXIX) return FXIX;
    FXIX = {}; var n = 0;
    MS.HOST_PARAMS.forEach(function (p) { if (/^(fx|master)\./.test(p.id)) FXIX[p.id] = n++; });
    return FXIX;
  }
  function trackOf(eng) { var t = app && app.tracks(); return t ? t.filter(function (tr) { return tr.eng === eng; })[0] : null; }
  var MAX_PARTS = 8;   // the host's kMaxParts
  // A host part for an engine, ready to be spoken to: `go(part)` runs then. Until it does, the page's own voice plays.
  function claim(eng, go) {
    if (eng._nat) return;
    var part = NAT.used.indexOf(false); if (part < 0) part = NAT.used.length;
    if (part >= MAX_PARTS) return;   // more engines than parts (never with six synths): this one stays with the page
    NAT.used[part] = true;
    eng._nat = { part: part, live: false };
    nativeStart().then(function (ok) {
      if (!ok || !eng.ready || !eng._nat) return false;
      return ENG.ensurePart({ part: part, warm: true }).then(function () { return true; });
    }).then(function (ok) {
      if (!ok || !eng._nat) { if (eng._nat) { NAT.used[part] = false; eng._nat = null; } return; }
      go(part);
      if (!eng._strip) eng._strip = [1, 0];
      post(part, eng, { t: 'strip', i: 0, v: eng._strip[0] });
      post(part, eng, { t: 'strip', i: 1, v: eng._strip[1] });
      scopeSync();
    });
  }
  function attach(eng) {
    if (!eng.node) return;
    claim(eng, function (part) {
      var port = eng.node.port, orig = port.postMessage.bind(port);
      port.postMessage = function (m) { post(part, eng, m); return orig(m); };
      if (eng.fx && typeof eng.fx.set === 'function') {
        var fxSet = eng.fx.set.bind(eng.fx);
        eng.fx.set = function (id, value, fromMod) {
          if (!fromMod) { var ix = fxIndex()[id], p = MS.PARAM[id]; if (ix != null && p) post(part, eng, { t: 'fx', i: ix, v: MS.toNumber(p, value) }); }
          return fxSet(id, value, fromMod);
        };
      }
      // Unplugged for good: wake() plugs the node back into its rack, which would sound both engines at once.
      try { eng.node.disconnect(eng.fx.input); } catch (e) {}
      var wake = eng.wake.bind(eng);
      eng.wake = function () { var r = wake(); try { eng.node.disconnect(eng.fx.input); } catch (e) {} return r; };
      eng._nat.live = true;
      post(part, eng, { t: 'mega', v: [] });   // the part may have been a Mega synth's before
      // Everything the worklet was told when it was built, told again through the wrapped port.
      try { eng.allNotesOff(); eng.setAll(eng.values); eng.pushMatrix(); eng.pushMotion(0); eng.pushMotion(1); eng.setTempo(eng.bpm); } catch (e) {}
    });
  }
  /* A Mega synth (mega.js) has no port to wrap, so its own few methods are: each tells the host, and also plays the
     page's voice while the pad draws its trace (scopeSync), which is then heard by the analyser alone. */
  function attachMega(eng) {
    claim(eng, function (part) {
      eng.allNotesOff();
      eng.fx.disconnect();
      eng._nat.live = true;
      var tell = function (m) { post(part, eng, m); };
      var num = function (id) { return typeof id === 'string' ? -1 - parseInt(id.slice(1), 10) : id; };   // a key held by hand is 'k60' on the page
      var sound = function (fresh) { tell({ t: 'mega', i: fresh ? 1 : 0, v: MS.Mega.numbers(eng.patch) }); };
      var wrap = function (name, f) { var was = eng[name].bind(eng); eng[name] = function (a, b, c, d) { f(a, b, c, d); return was(a, b, c, d); }; };
      var after = function (name, f) { var was = eng[name].bind(eng); eng[name] = function (a, b) { var x = was(a, b); f(a, b); return x; }; };
      var on = eng.noteOnAt.bind(eng);
      eng.noteOnAt = function (note, vel, t, id) {
        tell({ t: 'on', note: note, vel: vel, id: num(id), at: t * eng.ctx.sampleRate });
        if (scoped && scoped.eng === eng) on(note, vel, t, id);
      };
      wrap('noteOffAt', function (note, t, id) { tell({ t: 'off', note: note, id: num(id), at: t * eng.ctx.sampleRate }); });
      wrap('allNotesOff', function () { tell({ t: 'allOff' }); });
      eng.panic = eng.allNotesOff;
      wrap('setBend', function (v) { tell({ t: 'bend', v: v }); });
      wrap('setTempo', function (bpm) { tell({ t: 'tempo', bpm: bpm }); });
      after('setMacro', function (i) { tell({ t: 'macro', i: i, v: eng.macros[i] }); });
      after('load', function () { sound(true); });
      after('setP', function () { sound(false); });
      sound(true);
      for (var i = 1; i <= 8; i++) if (eng.macros[i]) tell({ t: 'macro', i: i, v: eng.macros[i] });
      tell({ t: 'tempo', bpm: eng.bpm });
    });
  }
  // The track's level and pan (studio.js levels(): gain = volume x trim x engine gain, 0 when muted) go to the
  // host's strip for that part; the web gain node they are also set on carries nothing once the worklet is unplugged.
  // Hooked before the engine is built, so the value the page sets while the host part is still coming is kept.
  function stripHook(tr, eng) {
    eng._strip = [0, tr.pan || 0];
    [[tr.gain && tr.gain.gain, 0], [tr.panner && tr.panner.pan, 1]].forEach(function (pi) {
      var param = pi[0], i = pi[1];
      if (!param || !param.setTargetAtTime) return;
      var set = param.setTargetAtTime.bind(param);
      param.setTargetAtTime = function (v, t, c) {
        eng._strip[i] = +v;
        if (eng._nat && eng._nat.live) post(eng._nat.part, eng, { t: 'strip', i: i, v: +v });
        return set(v, t, c);
      };
    });
  }
  // The page's master (a gain, then a limiter at -2 dB, 20:1) as the host's master bus: its glue compressor and
  // room off, its limiter set the same, its volume the page's master. (Indices: native/modsynth/master.h.)
  var lastMaster = null;
  function masterSync(force) {
    if (!NAT.ok) return;
    var m = app && app.master(), v = m ? m.gain.value : 1;
    if (!force && v === lastMaster) return;
    lastMaster = v;
    var vals = force ? [[0, v], [1, 0], [2, 1], [3, -2], [4, 20], [5, 0], [8, 0]] : [[0, v]];
    vals.forEach(function (iv) { queue({ t: 'master', part: 0, i: iv[0], v: iv[1] }); });
  }
  setInterval(function () { masterSync(false); }, 250);

  if (MS && MS.Engine) [[MS.Engine, attach], [MS.Mega, attachMega]].forEach(function (k) {
    var own = k[0].prototype, init = own.init, dispose = own.dispose;
    own.init = function (ctx, dest) {
      var eng = this, tr = trackOf(eng);
      if (!this.ctx && tr && tr.gain === dest) stripHook(tr, eng);
      return init.call(this, ctx, dest).then(function (r) { k[1](eng); return r; });
    };
    own.dispose = function () {
      var n = this._nat;
      if (n) { if (n.live) queue({ t: 'panic', part: n.part }); NAT.used[n.part] = false; this._nat = null; }
      return dispose.call(this);
    };
  });
  nativeStart();   // the host's engine is running before the first touch, so the first note is already native

  /* The pad's trace (studio.js drawScope reads the focused synth's analyser). The host's sound never reaches it, so the
     focused synth's worklet (a Mega's rack) is plugged into its analyser only (not the speaker): the same sound, so the
     same wave, at the cost of one page voice running for the picture. Only in Play, only the focused synth. */
  var scoped = null;
  function outOf(tr) { return tr.eng.node || tr.eng.fx; }
  function scopeSync() {
    if (!app) return;
    var tr = app.cur(), want = (app.view() === 'play' && tr && tr.eng._nat && tr.eng._nat.live && tr.an) ? tr : null;
    if (scoped && (scoped !== want || !scoped.an)) { try { outOf(scoped).disconnect(scoped.an); } catch (e) {} scoped = null; }
    if (want && scoped !== want) { try { outOf(want).connect(want.an); scoped = want; } catch (e) {} }
  }
  setInterval(scopeSync, 300);

  /* ── The sequence plays on when the app is left ──────────────────────────
     iOS freezes the page then, not the app's own engine. So while the sequencer plays, the app holds a copy of the
     patterns and of how far the page has got (modSinthMark, from studio.js's pump), carries on from there when the app
     is left or the phone locked (ModPatternLoop), and hands back on return. The Macs' page is never frozen, so not there.
     A recording is read by the page, so it pauses with the app as before. */
  var KEEP = 'modsinth-keep', keep = true, sentPattern = '';
  try { keep = localStorage.getItem(KEEP) !== '0'; } catch (e) {}
  if (!window.__modMacApp) ENG.patternSet({ on: false }).catch(function () {});   // a page loaded afresh owns nothing that still plays
  function pattern() {
    if (!keep || REC || window.__modMacApp) return null;
    var list = app.tracks().filter(function (tr) { return tr.eng._nat && tr.eng._nat.live && app.audible(tr) && tr.pat.notes.length; });
    return list.length ? { on: true, bpm: app.bpm(), swing: app.swing(), tracks: list.map(function (tr) {
      return { part: tr.eng._nat.part, len: tr.pat.len, moves: tr.pat.moves || {},
        notes: tr.pat.notes.map(function (n) { return [n[0], n[1], n[2], n[3] || 0.85]; }) };
    }) } : null;
  }
  window.modSinthMark = function (step, t) {
    var p = step < 0 ? null : pattern(), s = p ? JSON.stringify(p) : '';
    if (s !== sentPattern) { sentPattern = s; ENG.patternSet(p || { on: false }).catch(function () { sentPattern = ''; }); }
    if (!p) return;
    mark = { step: step, atMs: Date.now() + (t - app.ctx().currentTime) * 1000 };
    if (!batch.length) Promise.resolve().then(flush);
  };
  function comeBack() {
    function onHere() { if (app.seq.away) app.resync(app.seq.step, c.currentTime + 0.08); }
    var c = app.ctx(), was = c.currentTime;
    if (c.state !== 'running') c.resume();
    // Handed back only once the page's clock runs again; until then the app goes on playing.
    setTimeout(function () {
      if (!app.seq.away || document.hidden) return;
      if (c.state !== 'running' || c.currentTime <= was) { comeBack(); return; }
      ENG.patternBack().then(function (r) {
        if (!app.seq.away) return;
        if (r && r.step != null) app.resync(r.step, c.currentTime + (r.atMs - Date.now()) / 1000);
        else onHere();   // it went quiet instead (a call, say): on from the step it stopped at
      }, onHere);
    }, 60);
  }
  document.addEventListener('visibilitychange', function () {
    if (!app || !app.seq.playing) return;
    if (document.hidden) { if (sentPattern) app.seq.away = true; } else if (app.seq.away) comeBack();
  });

  /* ── MIDI: CoreMIDI as navigator.requestMIDIAccess ───────────────────────
     WKWebView has no Web MIDI. studio.js only assigns onmidimessage and reads .data, so plain objects will do
     (mõdRïff's platform layer does the same). */
  (function () {
    if (navigator.requestMIDIAccess) return;
    function Port(d) { this.id = String(d.id); this.name = d.name || 'MIDI'; this.manufacturer = d.manufacturer || ''; this.state = 'connected'; this.type = 'input'; this.onmidimessage = null; }
    function toMap(list, old) {
      var m = new Map();
      (list || []).forEach(function (d) { var id = String(d.id), p = old && old.get(id); if (p) p.name = d.name || p.name; else p = new Port(d); m.set(id, p); });
      return m;
    }
    var access = null;
    navigator.requestMIDIAccess = function () {
      return MIDI.start().then(function (r) {
        if (access) { access.inputs = toMap(r.inputs, access.inputs); return access; }
        access = { inputs: toMap(r.inputs), outputs: new Map(), sysexEnabled: false, onstatechange: null };
        MIDI.addListener('statechange', function (ev) {
          access.inputs = toMap(ev.inputs, access.inputs);
          if (typeof access.onstatechange === 'function') access.onstatechange({ port: null, target: access });
        });
        MIDI.addListener('midimessage', function (ev) {
          var port = access.inputs.get(String(ev.portId));
          if (port && typeof port.onmidimessage === 'function') port.onmidimessage({ data: new Uint8Array(ev.data || []), target: port, timeStamp: performance.now() });
        });
        return access;
      });
    };
  })();

  /* ── The free tier and the unlock ─────────────────────────────────────── */

  var owned = Array.isArray(window.__modOwnedCached) && window.__modOwnedCached.indexOf('unlock') >= 0;
  var price = '';
  function take(r) {
    if (!r) return;
    var was = owned;
    if (Array.isArray(r.owned)) owned = r.owned.indexOf('unlock') >= 0;
    if (r.products && r.products.unlock && r.products.unlock.price) price = r.products.unlock.price;
    paintUnlock();
    if (was !== owned && app) app.updateSlots();
  }
  BILL.status().then(take, function () {});
  BILL.addListener('entitlement', take);

  window.modSinthGate = function (what, arg, quiet) {
    if (owned || what !== 'slot' || arg <= 1) return true;
    if (!quiet) openSheet();
    return false;
  };

  var css = document.createElement('style');
  css.textContent = [
    // The web page's links (the site around it, a privacy page beside it) are not in the app: More has them.
    'html.in-app header nav a, html.in-app footer a{display:none}',
    '#app-more.btn, #app-unlock.btn{margin-left:6px}',
    '#app-unlock{border-color:var(--lit); color:var(--lit)}',
    '.app-sheet{position:fixed; inset:0; z-index:30; background:rgba(5,7,16,.72); display:flex; align-items:center; justify-content:center; padding:16px}',
    '.app-sheet[hidden]{display:none}',
    '.app-sheet .card{width:min(460px,100%); max-height:100%; overflow:auto; background:var(--body); border:1px solid var(--edge); border-radius:16px; padding:20px; box-sizing:border-box}',
    '.app-sheet h2{margin:0 0 6px; font-size:22px}',
    '.app-sheet p{color:var(--ink2); margin:8px 0; line-height:1.4}',
    '.app-sheet ul{margin:10px 0 14px; padding-left:20px; line-height:1.55}',
    '.app-sheet .row{display:flex; justify-content:space-between; align-items:center; gap:10px; width:100%; min-height:44px; margin:6px 0; box-sizing:border-box; text-align:left; color:var(--ink); font:inherit}',
    '.app-sheet .row small{color:var(--ink2)}',
    '.app-sheet .buy{width:100%; min-height:48px; margin-top:6px; border-color:var(--lit); background:color-mix(in srgb, var(--lit) 22%, var(--body2)); color:var(--ink); font:inherit; font-weight:600}',
    '.app-sheet .quiet{width:100%; margin-top:6px; color:var(--ink2); font:inherit}',
    '.app-sheet pre{white-space:pre-wrap; font-size:11px; color:var(--ink2); max-height:220px; overflow:auto}',
    '#app-recbar{position:fixed; left:50%; transform:translateX(-50%); top:calc(env(safe-area-inset-top) + 8px); z-index:25; border-color:#ff5a5f; color:#ff8a8d; font:inherit}',
    '#app-recbar[hidden]{display:none}'
  ].join('\n');
  document.head.appendChild(css);

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === 'onclick') e.addEventListener('click', attrs[k]); else e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }
  function sheet(id) {
    var s = document.getElementById(id);
    if (!s) {
      s = el('div', { id: id, class: 'app-sheet', hidden: '' });
      s.appendChild(el('div', { class: 'card', role: 'dialog' }));
      s.addEventListener('click', function (e) { if (e.target === s) s.hidden = true; });
      document.body.appendChild(s);
    }
    return s;
  }

  function openSheet() {
    var s = sheet('app-unlock-sheet'), card = s.firstChild;
    card.innerHTML = '';
    card.appendChild(el('h2', {}, 'Play up to six synths together'));
    card.appendChild(el('p', {}, 'One synth is free with every sound and tool, including Mega, the morph pad, sequencing, recording and sharing.'));
    card.appendChild(el('p', {}, 'Add five more synths to layer sounds, write separate parts and mix them together. One purchase, no subscription.'));
    card.appendChild(el('p', {}, 'Also unlocks the mõdSïnth Engine in mõdRïff. Open mõdSïnth after buying, then open mõdRïff with the same iCloud account.'));
    var buy = el('button', { type: 'button', class: 'btn buy', onclick: function () {
      buy.disabled = true; buy.textContent = 'Waiting for the App Store…';
      BILL.purchase({ key: 'unlock' }).then(function (r) {
        take(r);
        if (owned) { s.hidden = true; toast('Unlocked. Thank you.'); }
        else { buy.disabled = false; paintBuy(); if (r && r.pending) toast('Waiting for approval.'); else if (r && r.error) toast(r.error === 'unavailable' ? 'The App Store is not answering. Try again in a moment.' : 'The purchase did not go through.'); }
      }, function () { buy.disabled = false; paintBuy(); });
    } });
    function paintBuy() { buy.textContent = price ? 'Unlock for ' + price : 'Unlock'; }
    paintBuy();
    card.appendChild(buy);
    card.appendChild(el('button', { type: 'button', class: 'btn quiet', onclick: restore }, 'Restore purchases'));
    card.appendChild(el('button', { type: 'button', class: 'btn quiet', onclick: function () { s.hidden = true; } }, 'Not now'));
    s.hidden = false;
  }
  function restore() {
    toast('Asking the App Store…');
    BILL.restore().then(function (r) {
      take(r);
      var s = document.getElementById('app-unlock-sheet'); if (owned && s) s.hidden = true;
      toast(owned ? 'Unlocked.' : (r && r.error ? 'The App Store did not answer.' : 'No purchase found for this Apple Account.'));
    }, function () { toast('The App Store did not answer.'); });
  }
  function paintUnlock() {
    var b = document.getElementById('app-unlock'); if (b) b.hidden = owned;
    var m = document.getElementById('app-more-sheet'); if (m && !m.hidden) openMore();
  }

  /* ── Sharing: files go to the share sheet (WKWebView has no download) ── */

  function shareBytes(name, bytes) {
    return ENG.shareFile({ name: name, data: b64(bytes) }).catch(function (e) { toast('Could not share the file.'); console.warn(e); });
  }
  window.modSinthShareText = function (name, text) { return shareBytes(name, utf8(text)); };
  function fileName(n) { return (String(n || 'sound').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'sound').slice(0, 60); }
  function shareSound() {
    var f = app.soundFile();
    shareBytes(fileName(f.name) + '.modsinth.json', utf8(JSON.stringify(f)));
  }
  function openSoundFile() {
    var inp = el('input', { type: 'file', accept: '.json,application/json' });
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0]; if (!f) return;
      f.text().then(function (t) {
        var u = JSON.parse(t);
        if (u.v !== 1 || !app.addSound({ name: String(u.name || 'Sound').slice(0, 40), kind: u.kind, patchName: u.patchName || null, edits: u.edits || {}, motion: u.motion || null, mega: u.mega, macros: u.macros }))
          throw new Error('not a sound');
        toast('Added ' + u.name + ' to Yours');
      }).catch(function () { toast('That file is not a mõdSïnth sound.'); });
    });
    inp.click();
  }

  /* Recording what you hear, as a WAV. The host copies its master into a ring (captureStart mask 1) that is drained
     here. A Mega synth the host has no part for yet is still the page's, so then the page's own master is tapped too and
     the two are added (both start on the same tap; they can sit a few milliseconds apart). */
  var REC = null;
  function recStart() {
    if (REC) return;
    app.start();
    nativeStart().then(function (ok) {
      if (!ok) { toast('Recording needs the audio engine, which did not start.'); return; }
      REC = { native: [], web: [], frames: 0, t0: Date.now(), timer: 0, sp: null };
      var ctx = app.ctx(), master = app.master();
      var mega = app.tracks().some(function (t) { return t.kind === 'mega' && !(t.eng._nat && t.eng._nat.live); });
      if (mega && ctx && master && ctx.createScriptProcessor) {
        var sp = ctx.createScriptProcessor(4096, 2, 2);
        sp.onaudioprocess = function (e) {
          if (!REC) return;
          REC.web.push([new Float32Array(e.inputBuffer.getChannelData(0)), new Float32Array(e.inputBuffer.getChannelData(1))]);
          e.outputBuffer.getChannelData(0).fill(0); e.outputBuffer.getChannelData(1).fill(0);
        };
        master.connect(sp); sp.connect(ctx.destination);
        REC.sp = sp; REC.webSr = ctx.sampleRate;
      }
      ENG.captureStart({ mask: 1 }).then(function (r) { REC.sr = (r && r.sampleRate) || NAT.sr; });
      REC.timer = setInterval(recDrain, 200);
      paintRec();
    });
  }
  function recDrain() {
    if (!REC || REC.busy) return Promise.resolve();
    REC.busy = true;
    return ENG.captureRead().then(function (r) {
      ((r && r.streams) || []).forEach(function (s) {
        if (s.id !== 0 || !s.frames) return;
        var raw = Uint8Array.from(atob(s.data), function (c) { return c.charCodeAt(0); });
        var f = new Float32Array(raw.buffer), n = s.frames;
        REC.native.push([f.slice(0, n), f.slice(n, 2 * n)]); REC.frames += n;
      });
    }).catch(function () {}).then(function () { if (REC) REC.busy = false; paintRec(); });
  }
  function recStop() {
    if (!REC) return;
    clearInterval(REC.timer);
    var wait = function () { return REC.busy ? new Promise(function (r) { setTimeout(r, 50); }).then(wait) : recDrain(); };
    wait().then(function () {
      var R = REC; REC = null; paintRec();
      ENG.captureStop().catch(function () {});
      if (R.sp) { try { R.sp.disconnect(); app.master().disconnect(R.sp); } catch (e) {} }
      var sr = R.sr || NAT.sr || 48000, n = R.frames, L = new Float32Array(n), Rt = new Float32Array(n), at = 0;
      R.native.forEach(function (c) { L.set(c[0], at); Rt.set(c[1], at); at += c[0].length; });
      if (R.web.length) {   // added in at the host's rate (a straight resample when the two rates differ)
        var wl = 0; R.web.forEach(function (c) { wl += c[0].length; });
        var WL = new Float32Array(wl), WR = new Float32Array(wl), w = 0;
        R.web.forEach(function (c) { WL.set(c[0], w); WR.set(c[1], w); w += c[0].length; });
        var k = R.webSr / sr;
        for (var i = 0; i < n; i++) { var j = Math.floor(i * k); if (j >= wl) break; L[i] += WL[j]; Rt[i] += WR[j]; }
      }
      if (!n) { toast('Nothing was recorded.'); return; }
      shareBytes('mõdSïnth ' + new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '.') + '.wav', wav(L, Rt, sr));
    });
  }
  function wav(L, R, sr) {   // 16-bit PCM, stereo
    var n = L.length, buf = new ArrayBuffer(44 + n * 4), d = new DataView(buf);
    function str(o, s) { for (var i = 0; i < s.length; i++) d.setUint8(o + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); d.setUint32(4, 36 + n * 4, true); str(8, 'WAVE'); str(12, 'fmt ');
    d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 2, true); d.setUint32(24, sr, true);
    d.setUint32(28, sr * 4, true); d.setUint16(32, 4, true); d.setUint16(34, 16, true); str(36, 'data'); d.setUint32(40, n * 4, true);
    for (var i = 0, o = 44; i < n; i++, o += 4) {
      d.setInt16(o, Math.max(-1, Math.min(1, L[i])) * 32767, true);
      d.setInt16(o + 2, Math.max(-1, Math.min(1, R[i])) * 32767, true);
    }
    return new Uint8Array(buf);
  }
  function paintRec() {
    var b = document.getElementById('app-recbar');
    if (!b) { b = el('button', { id: 'app-recbar', class: 'btn', type: 'button', hidden: '', onclick: recStop }); document.body.appendChild(b); }
    b.hidden = !REC;
    if (REC) { var s = Math.floor((Date.now() - REC.t0) / 1000); b.textContent = 'Stop recording ' + Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  }

  /* ── Ableton Link: the tempo ──────────────────────────────────────────────
     On in Ableton's own pane (More, "Ableton Link"). With others in the session the page takes the session's tempo;
     a tempo you set here goes to the session. Alone, the page's tempo is the session's. */
  var LINK = { on: false, peers: 0, tempo: 0, timer: 0, busy: false, mine: 0, sent: 0 };
  function linkTake(st) {
    if (!st) return;
    LINK.on = !!st.enabled; LINK.peers = st.peers | 0; LINK.tempo = +st.tempo || 0;
    if (LINK.on && !LINK.timer) LINK.timer = setInterval(linkPoll, 500);
    if (!LINK.on && LINK.timer) { clearInterval(LINK.timer); LINK.timer = 0; }
  }
  function linkPoll() {
    if (LINK.busy || !app) return;
    LINK.busy = true;
    ENG.linkState().then(function (st) {
      linkTake(st);
      if (!LINK.on || !(LINK.tempo > 0)) return;
      var here = app.bpm(), there = Math.round(LINK.tempo);
      if (here !== LINK.mine) { LINK.mine = here; LINK.sent = performance.now(); if (here !== there) return ENG.linkTempo({ bpm: here }); return; }
      if (performance.now() - LINK.sent < 1200) return;   // our own change is still on its way to the session
      if (there !== here && LINK.peers > 0) { app.setBpm(there); LINK.mine = app.bpm(); }
    }).catch(function () {}).then(function () { LINK.busy = false; });
  }
  ENG.linkState().then(function (st) { linkTake(st); if (app) LINK.mine = app.bpm(); }, function () {});

  /* ── More: unlock, record, files, Link, privacy, credits ─────────────── */

  var CREDITS = 'The Macro Osc models are Emilie Gillet\'s synthesis code (plaits and stmlib), MIT licence:\n\n' +
    'Copyright 2012, 2014, 2015, 2016, 2017, 2021 Emilie Gillet.\n\n' +
    'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\n' +
    'The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\n' +
    'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';
  function row(label, value, onclick) {
    var b = el('button', { type: 'button', class: 'btn row', onclick: onclick });
    b.appendChild(el('span', {}, label)); if (value != null) b.appendChild(el('small', {}, value));
    return b;
  }
  function openMore() {
    var s = sheet('app-more-sheet'), card = s.firstChild;
    card.innerHTML = '';
    card.appendChild(el('h2', {}, 'mõdSïnth'));
    if (!owned) card.appendChild(row('Unlock mõdSïnth', price || null, function () { s.hidden = true; openSheet(); }));
    card.appendChild(row('Restore purchases', owned ? 'Unlocked' : null, restore));
    card.appendChild(row(REC ? 'Stop recording' : 'Record what you play', 'a WAV file', function () { s.hidden = true; if (REC) recStop(); else recStart(); }));
    card.appendChild(row('Share this sound', 'a file', function () { s.hidden = true; shareSound(); }));
    card.appendChild(row('Open a sound file', null, function () { s.hidden = true; openSoundFile(); }));
    if (window.modMidiBluetooth || MIDI.openBluetooth) card.appendChild(row('Bluetooth MIDI', null, function () { MIDI.openBluetooth().catch(function () {}); }));
    // The label and its Enabled/Disabled are the licence's words for the row that opens Ableton's pane.
    var link = row('Ableton Link', LINK.on ? 'Enabled' : 'Disabled', function () {
      ENG.linkSettings().then(function (st) { linkTake(st); link.lastChild.textContent = LINK.on ? 'Enabled' : 'Disabled'; }, function () {});
    });
    card.appendChild(link);
    if (!window.__modMacApp) {
      var kp = row('Keep playing when you leave', keep ? 'On' : 'Off', function () {
        keep = !keep; try { localStorage.setItem(KEEP, keep ? '1' : '0'); } catch (e) {}
        kp.lastChild.textContent = keep ? 'On' : 'Off';
      });
      card.appendChild(kp);
    }
    card.appendChild(row('Privacy', 'nothing leaves this device', function () { window.open('https://modriff.com/privacy.html', '_blank'); }));
    var cr = el('details'); cr.appendChild(el('summary', {}, 'Credits')); cr.appendChild(el('pre', {}, CREDITS));
    card.appendChild(cr);
    card.appendChild(el('button', { type: 'button', class: 'btn quiet', onclick: function () { s.hidden = true; } }, 'Done'));
    s.hidden = false;
  }

  /* ── Wiring into studio.js (which calls this when it has run) ────────── */

  window.modSinthApp = function (api) {
    app = api;
    var nav = document.querySelector('header nav');
    if (nav) {
      var u = el('button', { id: 'app-unlock', class: 'btn', type: 'button', onclick: function () { openSheet(); } }, 'Unlock');
      u.hidden = owned;
      nav.appendChild(u);
      nav.appendChild(el('button', { id: 'app-more', class: 'btn', type: 'button', 'aria-label': 'More', onclick: openMore }, 'More'));
    }
    var save = document.getElementById('ed-save');
    if (save) save.insertAdjacentElement('afterend', el('button', { id: 'ed-share', class: 'btn', type: 'button', onclick: shareSound }, 'Share'));
    var proj = document.getElementById('proj-save'); if (proj) proj.textContent = 'Share project file';
    var foot = document.querySelector('footer');
    if (foot && foot.firstChild && foot.firstChild.nodeType === 3) {
      // The letter keys are worth a line on the Mac only; an iPhone or iPad plays from the glass or MIDI.
      foot.firstChild.textContent = window.__modMacApp ? foot.firstChild.textContent.replace('Everything stays in this browser.', 'Nothing leaves this device.') : 'Nothing leaves this device.';
    }
    LINK.mine = app.bpm();
    masterSync(true);
    app.refresh();
  };

  /* Debug builds only: a driver for measuring in the simulator (window.__modDebug is set by the app's Debug build). */
  if (window.__modDebug) {
    window.__modsinthProbe = function () {
      return ENG.meters().then(function (r) {
        var t = app ? app.tracks().map(function (tr) { return { kind: tr.kind, name: tr.name, part: tr.eng._nat ? tr.eng._nat.part : null, live: !!(tr.eng._nat && tr.eng._nat.live) }; }) : [];
        return { owned: owned, sr: NAT.sr, posted: NAT.posted, refused: NAT.refused, failed: NAT.failed, rms: r && r.rms, tracks: t };
      });
    };
  }
})();
