/* mõdFXY inside its iPhone, iPad and Mac app (modriff repo, ios/apps/modfxy). On the web this
 * returns at once. The sound is the app's own engine (suite/deck.js), not the page's. A web view has no
 * downloads, no wake lock and no haptics, so the app supplies them. Plugins are called by name (ModShell). Loaded before app.js, which uses ModFxyNative. */
(function () {
  'use strict';
  const C = window.Capacitor;
  if (window.__modApp !== 'modfxy' || !C || !C.nativePromise) return;
  const call = (plugin, method, args) => C.nativePromise(plugin, method, args || {});
  const warn = e => console.warn('mõdFXY native', e && e.message || e);
  // The page itself makes no sound, so it leaves other apps' music alone. Only if the engine does not start does it
  // play: heard with the ring switch on silent, and allowed to listen once the microphone is on.
  const session = type => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) { warn(e); } };
  let web = false;
  session('ambient');

  const PIECE = 768 * 1024;   // a multiple of 3, so the base64 needs no padding midway
  const base64 = blob => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
  let awake = false;
  window.ModFxyNative = {
    deck: window.ModDeck(call), call,
    webSound() { web = true; session('playback'); },
    listening(on) { if (web) session(on ? 'play-and-record' : 'playback'); },
    async share(blob, name) {
      for (let at = 0; at < blob.size; at += PIECE) await call('ModEngine', 'fileAppend', { name, data: await base64(blob.slice(at, at + PIECE)), first: at === 0 });
      await call('ModEngine', 'shareFiles', { names: [name] });
    },
    haptic(kind) { call('ModHaptics', 'fire', { kind }).catch(warn); },
    awake(on) { if (on === awake) return; awake = on; call('ModWake', 'set', { on }).catch(warn); }
  };
  addEventListener('DOMContentLoaded', () => {
    const link = document.querySelector('.foot a');
    if (link) { link.href = 'https://modriff.com/privacy.html'; link.target = '_blank'; link.rel = 'noopener'; }
  });
})();
