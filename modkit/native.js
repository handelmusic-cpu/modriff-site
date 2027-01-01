// The app's native side (ios/apps/modkit in the modriff repo). On the web this finds no Capacitor and does nothing.
// In the app the C++ player runs under AVAudioEngine (the ModKit plugin), keeps time with the screen locked and with
// Ableton Link, and the microphone is ModEngine's. The page still decides everything; the player only plays.
const C = globalThis.Capacitor;
export const NATIVE = !!(C && typeof C.isNativePlatform === 'function' && C.isNativePlatform() && typeof C.nativePromise === 'function');
export const call = (plugin, method, opts = {}) => C.nativePromise(plugin, method, opts);
export const kit = (method, opts) => call('ModKit', method, opts);
export const listen = (plugin, event, fn) => (C && typeof C.addListener === 'function' ? C.addListener(plugin, event, fn) : null);

export function bytesToB64(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function b64ToBytes(b64) {
  const s = atob(b64 || ''), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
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
