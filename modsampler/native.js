// The App Store app's native side (ios/apps/modsampler in the modriff repo). On the web this
// module finds no Capacitor and does nothing: `NATIVE` is false and the page is the free page.
//
// In the app the sound comes from the C++ player (the ModSampler plugin): pads and keys are
// notes sent to it, the sequencer runs inside it (so it keeps time with the screen locked and
// with Ableton Link), and recordings come from the native microphone (ModEngine) or the
// player's own output. The page still decides everything; the player only plays.
// Plugins are called by name: only ModEngine is in Capacitor.Plugins in these apps.
import { regionOf, rateFor } from './engine.js';

const C = globalThis.Capacitor;
export const NATIVE = !!(C && typeof C.isNativePlatform === 'function' && C.isNativePlatform() && typeof C.nativePromise === 'function');
export const call = (plugin, method, opts = {}) => C.nativePromise(plugin, method, opts);
export const sampler = (method, opts) => call('ModSampler', method, opts);
export const listen = (plugin, event, fn) => (C && typeof C.addListener === 'function' ? C.addListener(plugin, event, fn) : null);

// Float32 channels <-> base64 (left then right), the way the plugins pass audio.
export function toB64(channels) {
  const n = channels[0].length;
  const all = new Float32Array(n * channels.length);
  channels.forEach((ch, c) => all.set(ch, c * n));
  const bytes = new Uint8Array(all.buffer);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function bytesToB64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function b64ToBytes(b64) {
  const s = atob(b64 || '');
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export function fromB64(b64, frames, channels) {
  const bytes = b64ToBytes(b64);
  const all = new Float32Array(bytes.buffer, 0, Math.floor(bytes.length / 4));
  return Array.from({ length: channels }, (_, c) => all.slice(c * frames, (c + 1) * frames));
}

// engine.js's Engine, as far as app.js uses it, played by the native player. `padsOf()` gives the
// 32 pads with their sound keys; they go over whole whenever one changes (32 small objects).
export class NativeEngine {
  constructor(padsOf) {
    this.native = true;
    this.voices = [];
    this.padsOf = padsOf;
    this.dirty = false;
  }
  setMix(mix) { sampler('mix', { mix }).catch(() => {}); }
  strip() { this.dirty = true; queueMicrotask(() => this.flush()); }
  // Sends pending pad changes now, so a note right after an edit plays the edit.
  flush() {
    if (!this.dirty) return;
    this.dirty = false;
    sampler('pads', { pads: this.padsOf() }).catch(() => {});
  }
  play(index, pad, buffer, { note = pad.root, vel = 1 } = {}) {
    this.flush();
    sampler('noteOn', { pad: index, note, vel }).catch(() => {});
    const now = performance.now() / 1000;
    // When the voice ends, for the waveform's playhead (the player itself keeps exact time).
    let secs = 0.25;
    if (buffer) {
      const [st, en] = regionOf(pad, buffer.length);
      secs = (en - st) / buffer.sampleRate / rateFor(pad, note);
    }
    const v = { index, note, pad, when: now, end: now + secs };
    this.voices = this.voices.filter(x => x.end > now).concat(v);
    return v;
  }
  release(voice) {
    if (!voice || voice.released) return;
    voice.released = true;
    sampler('noteOff', { pad: voice.index, note: voice.note }).catch(() => {});
  }
  stopPad() {}
  allOff() { sampler('allOff').catch(() => {}); }
}

// Web MIDI where WebKit has none: CoreMIDI (ModMidi) behind the part of the spec midi.js uses.
if (NATIVE && !navigator.requestMIDIAccess) {
  navigator.requestMIDIAccess = async () => {
    const r = await call('ModMidi', 'start', {});
    const access = { inputs: new Map(), outputs: new Map(), onstatechange: null };
    const fill = list => {
      const old = access.inputs;
      access.inputs = new Map();
      for (const d of list || []) {
        const id = String(d.id);
        access.inputs.set(id, old.get(id) || { id, name: d.name || 'MIDI', onmidimessage: null });
      }
    };
    fill(r.inputs);
    listen('ModMidi', 'midimessage', e => {
      const port = access.inputs.get(String(e.portId)) || [...access.inputs.values()].find(p => p.onmidimessage);
      if (port && port.onmidimessage) port.onmidimessage({ data: Uint8Array.from(e.data || []) });
    });
    listen('ModMidi', 'statechange', e => { fill(e.inputs); if (access.onstatechange) access.onstatechange(); });
    return access;
  };
}

// ── The unlock (one non-consumable, `unlock`; ModBilling in ModShell) ──────
// The page starts from what the app last proved owned (window.__modOwnedCached, injected before
// the first line), so a buyer is never locked out offline. Debug builds can unlock for a session.
let owned = NATIVE ? (globalThis.__modOwnedCached || []).includes('unlock') : true;
let debugOwned = false;
let price = '';
const watchers = [];
// On the web, the site's assets/web-free.js sets ModFree where the page has the same limits as the app's free tier.
export const isUnlocked = () => NATIVE ? owned || debugOwned : !globalThis.ModFree;
export const unlockPrice = () => price;
export const onUnlockChange = fn => watchers.push(fn);
function take(s) {
  if (!s) return;
  owned = (s.owned || []).includes('unlock');
  price = s.products?.unlock?.price || price;
  watchers.forEach(fn => fn());
}
export async function billingStatus() {
  if (!NATIVE) return;
  try { take(await call('ModBilling', 'status')); } catch {}
}
export async function buyUnlock() {
  const s = await call('ModBilling', 'purchase', { key: 'unlock' });
  take(s);
  return s;
}
export async function restoreUnlock() {
  const s = await call('ModBilling', 'restore');
  take(s);
  return s;
}
export function debugUnlock() {
  if (!globalThis.__modDebug) return false;
  debugOwned = true;
  watchers.forEach(fn => fn());
  return true;
}
if (NATIVE) listen('ModBilling', 'entitlement', take);
