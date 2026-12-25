/* mõdChörds inside its iPhone, iPad and Mac app (modriff repo, ios/apps/modchords). On the web this returns at once.
 * A web view has no MIDI, downloads, wake lock or haptics, so the app supplies them, and Ableton Link's tempo. Plugins
 * are called by name (ModShell). Loaded before app.js, which uses ModChordsNative. */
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

  var awake = false;
  window.ModChordsNative = {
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
