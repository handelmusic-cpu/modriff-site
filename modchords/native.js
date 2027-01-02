/* mõdChörds inside its iPhone, iPad and Mac app (modriff repo, ios/apps/modchords). On the web this returns at once.
 * The sound is the app's own engine (ModEngine), not the page's. A web view has no MIDI, downloads, wake lock or haptics,
 * so the app supplies them, and Ableton Link's tempo. Plugins are called by name (ModShell). Loaded before audio.js and
 * app.js, which use ModChordsNative. */
(function () {
  'use strict';
  var C = window.Capacitor;
  if (window.__modApp !== 'modchords' || !C || !C.nativePromise) return;
  var call = function (plugin, method, args) { return C.nativePromise(plugin, method, args || {}); };
  var warn = function (e) { console.warn('mõdChörds native', e && e.message || e); };

  // The part of Web MIDI that app.js uses, over CoreMIDI.
  navigator.requestMIDIAccess = function () {
    var access = { inputs: new Map(), outputs: new Map(), onstatechange: null };
    function sync(r) {
      var ins = new Map(), outs = new Map();
      (r.inputs || []).forEach(function (d) { ins.set(String(d.id), access.inputs.get(String(d.id)) || { id: String(d.id), name: d.name, onmidimessage: null }); });
      (r.outputs || []).forEach(function (d) {
        outs.set(String(d.id), { id: String(d.id), name: d.name, send: function (bytes, at) {
          setTimeout(function () { call('ModMidi', 'send', { id: String(d.id), data: Array.from(bytes) }).catch(warn); }, at ? Math.max(0, at - performance.now()) : 0);
        } });
      });
      access.inputs = ins; access.outputs = outs;
    }
    return call('ModMidi', 'start').then(function (r) {
      sync(r);
      C.addListener('ModMidi', 'midimessage', function (ev) { var p = access.inputs.get(String(ev.portId)); if (p && p.onmidimessage) p.onmidimessage({ data: ev.data }); });
      C.addListener('ModMidi', 'statechange', function (ev) { sync(ev); if (access.onstatechange) access.onstatechange(); });
      return access;
    });
  };

  // The engine is running, with a warm voice in it, before the first touch. False: it did not start.
  var sr = 48000, batch = [];
  var up = call('ModEngine', 'start').then(function (r) {
    sr = (r && r.sampleRate) || sr;
    return call('ModEngine', 'ensurePart', { part: 0, warm: true });
  }).then(function () {
    // The page's limiter as the engine's: -3 dB, 20:1, with the glue compressor and the room off (native/modsynth/master.h).
    [[0, 1], [1, 0], [2, 1], [3, -3], [4, 20], [5, 0], [8, 0]].forEach(function (m) { queue({ t: 'master', i: m[0], v: m[1] }); });
    return true;
  }).catch(function (e) { warn(e); return false; });
  function queue(m) {
    m.part = 0; batch.push(m);
    if (batch.length === 1) Promise.resolve().then(flush); else if (batch.length >= 128) flush();   // the engine's queue holds 256
  }
  function flush() { if (!batch.length) return; var msgs = batch; batch = []; call('ModEngine', 'post', { msgs: msgs }).catch(warn); }
  var FIELDS = ['t', 'i', 'n', 'note', 'vel', 'id', 'lane', 'bpm', 'beat', 'uni', 'poly', 'rows'];
  var list = function (v) { return v && typeof v === 'object' && v.length != null ? Array.prototype.slice.call(v) : v; };

  var awake = false;
  window.ModChordsNative = {
    /* Hands an MS.Engine's playing to the app's engine: whatever the page tells its worklet goes there, and the worklet
     * is unplugged. Resolves true once it is done, or false, and then the page plays as it does on the web. (mõdSïnth's
     * app.js does the same.) */
    engine: function (eng) {
      var late = new Promise(function (go) { setTimeout(go, 3000, false); });   // never a key that waits for ever
      return Promise.race([up, late]).then(function (ok) {
        if (!ok || !eng.node) return false;
        var port = eng.node.port, set = eng.fx.set.bind(eng.fx), wake = eng.wake.bind(eng), slot = {}, n = 0;
        MS.HOST_PARAMS.forEach(function (p) { if (/^(fx|master)\./.test(p.id)) slot[p.id] = n++; });
        port.postMessage = function (m) {
          var o = {}; FIELDS.forEach(function (k) { if (k in m) o[k] = m[k]; });
          if (m.steps != null) o.steps = list(m.steps);
          if (m.v != null) o.v = list(m.v);
          // `at` is on the page's clock; the engine has its own, so it is told how far ahead, and when that was true.
          if (m.at != null) { o.atRel = Math.max(0, Math.round((m.at / eng.ctx.sampleRate - eng.ctx.currentTime) * sr)); o.ts = Date.now(); }
          queue(o);   // and not to the worklet: it would play every note to nobody
        };
        eng.fx.set = function (id, value, fromMod) {
          if (!fromMod && slot[id] != null && MS.PARAM[id]) queue({ t: 'fx', i: slot[id], v: MS.toNumber(MS.PARAM[id], value) });
          return set(id, value, fromMod);
        };
        // wake() plugs the worklet in again, and both would sound.
        var unplug = function () { try { eng.node.disconnect(eng.fx.input); } catch (e) {} };
        eng.wake = function () { var r = wake(); unplug(); return r; };
        unplug();
        return true;
      });
    },
    level: function (v) { queue({ t: 'strip', i: 0, v: v }); },
    share: function (bytes, name) {
      var s = ''; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
      return call('ModEngine', 'fileAppend', { name: name, data: btoa(s), first: true }).then(function () { return call('ModEngine', 'shareFiles', { names: [name] }); });
    },
    haptic: function (kind) { call('ModHaptics', 'fire', { kind: kind }).catch(warn); },
    awake: function (on) { if (on === awake) return; awake = on; call('ModWake', 'set', { on: on }).catch(warn); },
    linkSettings: function () { return call('ModEngine', 'linkSettings').catch(warn); },
    /* Link shares the tempo both ways: the session's when someone else moves it, ours when we do. */
    link: function (getBpm, setBpm, onState) {
      var session = null, mine = null;
      (function poll() {
        call('ModEngine', 'linkState').then(function (s) {
          onState(!!s.enabled);
          if (!s.enabled) { session = mine = null; return; }
          if (s.peers > 0 && (session === null || Math.abs(s.tempo - session) > .05)) { session = s.tempo; setBpm(Math.round(s.tempo)); mine = getBpm(); }
          else if (mine === null || getBpm() !== mine) { mine = session = getBpm(); return call('ModEngine', 'linkTempo', { bpm: mine }); }
        }).catch(warn).then(function () { setTimeout(poll, 500); });
      })();
    }
  };
  call('ModHaptics', 'prepare').catch(warn);
})();
