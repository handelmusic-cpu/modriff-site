/* native.js: what mõdRatio does only inside the iPhone, iPad and Mac app (modriff repo,
 * ios/apps/modpulsar). On the web it returns at once. Native plugins are called by name
 * (ModShell). It adds: the sound, played by the app's own engine; saving a clip through the share sheet (a web view ignores a blob
 * download link), Ableton Link tempo, and haptics on the strikes. */
(function () {
  'use strict';
  var cap = window.Capacitor;
  if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return;
  var $ = function (s) { return document.querySelector(s); };
  var call = function (plugin, method, args) { return cap.nativePromise(plugin, method, args || {}); };
  var warn = function (e) { console.warn('mõdRatio native', e && e.message || e); };

  // ---- The sound. app.js drives a worklet through a port; here the port leads to the engine, which runs the
  // same pulses in C++ (modriff repo, native/modsynth/pulsetrain) and mixes with other apps' music. The page
  // makes no sound, so this stands in for the few Web Audio calls it makes. If the engine does not start they
  // are left as they were, and the page plays as on the web.
  var Web = window.AudioContext || window.webkitAudioContext, WebNode = window.AudioWorkletNode;
  function audioSession(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) { warn(e); } }
  function engineContext() {
    var asks = [], port = { onmessage: null }, polling = false, on = false, last = null, clip = null;
    var time = function () { return performance.now() / 1000; };
    function phase(p) {
      if (p && p.revision && port.onmessage) port.onmessage({ data: { type: 'phase', revision: p.revision, cycle: p.cycle, rate: p.rate, time: time() + (p.atMs - Date.now()) / 1000 } });
    }
    function ask(op, values) {
      if (asks.push([op].concat(values)) === 1) Promise.resolve().then(function () { var all = asks; asks = []; call('ModEngine', 'pulse', { asks: all }).catch(warn); });
    }
    async function poll() {                                  // the picture follows the sound, while there is any
      if (polling) return;
      polling = true;
      while (on) {
        await call('ModEngine', 'pulse').then(phase, warn);
        await new Promise(function (go) { setTimeout(go, 50); });
      }
      polling = false;
    }
    port.postMessage = function (m) {
      if (clip) clip.port.postMessage(m);
      if (m.type === 'speed') ask(1, [m.rate]);
      else if (m.type === 'volume') { on = m.enabled; ask(2, [on ? 1 : 0]); if (on) poll(); }
      else if (m.type === 'voicing') { var notes = m.pitchNotes || []; ask(3, [m.pulse ? 1 : 0, notes.length].concat(notes)); if (last) { last.pulse = m.pulse; last.pitchNotes = m.pitchNotes; } }
      else {
        last = Object.assign({}, m);
        ask(0, [m.revision, m.cycle, m.rate, m.targetRate, m.pulse ? 1 : 0, m.addOvertones ? 1 : 0, m.ratios.length].concat(m.ratios, m.ratios.map(function (r, i) { return m.pitchNotes ? m.pitchNotes[i] : 0; })));
      }
    };
    var plain = function () { return { connect: function () {}, disconnect: function () {} }; };
    var master = plain(), first = true;
    master.disconnect = function () { if (clip) { clip.context.close(); clip = null; } };     // the clip is done
    return {
      state: 'running', destination: {}, port: port,
      get currentTime() { return time(); },
      getOutputTimestamp: function () { return { performanceTime: performance.now(), contextTime: time() }; },
      resume: function () { return Promise.resolve(); },
      createDynamicsCompressor: plain,
      createGain: function () { return first ? (first = false, master) : plain(); },
      audioWorklet: { addModule: function () { return Promise.resolve(); } },
      voice: function (when, hz, seconds, peak, attack) { ask(4, [when - time(), hz, seconds, peak, attack]); },
      hush: function () { ask(5, []); },
      // A clip is recorded by the page, so its sound comes from the page's own worklet, which plays the very same
      // samples into the recording and nowhere else.
      prepareClip: async function () {
        var context = new Web({ sampleRate: 48000 });
        await context.audioWorklet.addModule('./pulse-processor.js?v=r2');
        var node = new WebNode(context, 'continuous-pulses', { numberOfInputs: 0, outputChannelCount: [2] });
        clip = { context: context, node: node, port: node.port };
        await context.resume();
      },
      createMediaStreamDestination: function () {
        var out = clip.context.createMediaStreamDestination(), mine = clip;
        mine.node.connect(out);
        // Already playing: join in where the engine is.
        if (on && last) call('ModEngine', 'pulse').then(function (p) {
          mine.port.postMessage(Object.assign({}, last, { cycle: p.cycle + p.rate * (Date.now() - p.atMs) / 1000, rate: p.rate, targetRate: p.rate }));
          mine.port.postMessage({ type: 'volume', enabled: true });
        }).catch(warn);
        return out;
      }
    };
  }
  call('ModEngine', 'start').then(function () {
    audioSession('ambient');                                      // the page itself is silent: leave other apps' music alone
    var master = [[0, 1], [1, 0], [2, 1], [3, 0], [4, 1], [5, 0], [8, 0]].map(function (m) { return { t: 'master', part: 0, i: m[0], v: m[1] }; });
    call('ModEngine', 'post', { msgs: master }).catch(warn);
    window.AudioContext = function () { return engineContext(); };
    window.AudioWorkletNode = function (context, name, options) {
      return context.port ? { port: context.port, connect: function () {} } : new WebNode(context, name, options);
    };
  }).catch(warn);

  // Full screen in the app, so the page's own safe-area padding keeps it clear of the notch.
  var viewport = $('meta[name="viewport"]');
  if (viewport) viewport.setAttribute('content', viewport.getAttribute('content') + ', viewport-fit=cover');

  // The app is this one page: links to the website's other pages would reload it or go nowhere.
  var home = $('.brand-home');
  if (home) { home.removeAttribute('href'); }
  var footer = $('.suite-footer');
  if (footer) {
    footer.innerHTML = 'mõd<i>Ratio</i>. No accounts and no analytics; your clips are made on this device. ' +
      '<button type="button" class="camera-button" id="native-privacy">Privacy</button>';
    $('#native-privacy').addEventListener('click', function () { window.open('https://modriff.com/privacy.html'); });
  }

  // ---- Save a clip. The file crosses the bridge in pieces (fileAppend), then one share sheet
  // (a save panel on the Mac). 768 KiB is a multiple of 3, so the base64 needs no padding midway.
  var PIECE = 768 * 1024;
  function base64(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result.slice(r.result.indexOf(',') + 1)); };
      r.onerror = function () { reject(r.error); };
      r.readAsDataURL(blob);
    });
  }
  var save = $('#save-clip'), saving = false;
  async function saveClip() {
    if (saving) return;
    saving = true;
    try {
      var blob = await (await fetch(save.href)).blob();
      var name = save.getAttribute('download');
      for (var at = 0; at < blob.size; at += PIECE) {
        await call('ModEngine', 'fileAppend', { name: name, data: await base64(blob.slice(at, at + PIECE)), first: at === 0 });
      }
      await call('ModEngine', 'shareFiles', { names: [name] });
    } catch (e) {
      warn(e);
      $('#export-status').textContent = 'Couldn’t save the clip. Try recording a shorter one.';
    } finally { saving = false; }
  }
  if (save) {
    save.addEventListener('click', function (e) { e.preventDefault(); saveClip(); });
    new MutationObserver(function () {
      var label = 'Save or share clip';
      if (save.textContent !== label) save.textContent = label;
    }).observe(save, { childList: true });
  }

  // ---- Haptics: a tap on the controls, and on each strike while the pattern is slow enough
  // to count (the page marks a lane's light data-activity="strike").
  function haptic(kind) { call('ModHaptics', 'fire', { kind: kind }).catch(warn); }
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('button, .button')) haptic('tick');
  });
  var last = 0, row = $('#strike-row');
  if (row) {
    new MutationObserver(function (list) {
      var now = performance.now();
      if (now - last < 90) return;
      var hit = list.filter(function (m) { return m.target.dataset.activity === 'strike'; });
      if (!hit.length) return;
      last = now;
      haptic(hit.some(function (m) { return m.target === row.firstElementChild; }) ? 'medium' : 'kaoss');
    }).observe(row, { subtree: true, attributes: true, attributeFilter: ['data-activity'] });
  }

  // ---- Ableton Link: tempo only, shared with the beat reference lane (the page's "Set a tempo"
  // rate). The label is the one Ableton's licence asks for.
  // In the Speed tab, beside the tempo it shares: the top bar has no room for it on a phone.
  var pane = $('#pane-speed');
  if (!pane) return;
  var button = document.createElement('button');
  button.type = 'button';
  button.className = 'button';
  button.id = 'link-button';
  button.textContent = 'Ableton Link: Disabled';
  pane.append(button);
  var session = null, mine = null;
  var rate = $('#tempo'), unit = $('#rate-unit');
  function pageBpm() { return Number(rate.value) / Number(unit.value) * 60; }
  async function sync() {
    var s = await call('ModEngine', 'linkState');
    button.textContent = 'Ableton Link: ' + (s.enabled ? 'Enabled' : 'Disabled');
    if (!s.enabled) { session = mine = null; return; }
    if (s.peers > 0 && (session === null || Math.abs(s.tempo - session) > 0.05)) {
      // The others moved the tempo (or we just joined them).
      rate.value = String(Number((s.tempo / 60 * Number(unit.value)).toPrecision(7)));
      rate.dispatchEvent(new Event('change', { bubbles: true }));
      session = s.tempo;
      mine = pageBpm();
      return;
    }
    var bpm = pageBpm();
    // A speed sweep or a pattern at pitch is no tempo to hand to the others.
    if ($('#speed-sweep').value === '0' && bpm >= 20 && bpm <= 999 && (mine === null || Math.abs(bpm - mine) > 0.05)) {
      mine = session = bpm;
      await call('ModEngine', 'linkTempo', { bpm: bpm });
    }
  }
  button.addEventListener('click', function () { call('ModEngine', 'linkSettings').catch(warn); });
  (function poll() { sync().catch(warn).finally(function () { setTimeout(poll, 500); }); })();
})();
