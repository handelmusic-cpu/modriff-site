// The iPhone, iPad and Mac app. The same page, with the looper in the app's
// native engine instead of the AudioWorklet: takes, overdubs, the clock, the
// click and the mix all run in C++ (looper.h in the mõdRïff repo), the
// microphone is the app's own input (a web view's getUserMedia fails on a
// phone), and the page only draws what the engine reports.
//
// The worklet's messages are kept: app.js talks to a `port` either way, and
// this file turns each message into a ModEngine.liveLoop call and the engine's
// snapshot back into the worklet's state, so the touch, keyboard and pedal
// code is the same in both.

const C = window.Capacitor;
export const isApp = !!(C && typeof C.isNativePlatform === 'function' && C.isNativePlatform() && C.nativePromise);
const call = (plugin, method, options = {}) => C.nativePromise(plugin, method, options);
const loop = options => call('ModEngine', 'liveLoop', options);

// ── The unlock (docs/suite-app-store.md): free is two pads of 1 or 2 bars, no WAV, no pedal ──
export const FREE_PADS = 2, FREE_BARS = 2;
let owned = Array.isArray(window.__modOwnedCached) && window.__modOwnedCached.includes('unlock');
let price = '';
const listeners = new Set();
// On the web, the site's assets/web-free.js sets ModFree where the page has the same limits as the app's free tier.
export const unlocked = () => isApp ? owned : !window.ModFree;
export const onUnlock = fn => listeners.add(fn);
function setOwned(list, products) {
  const was = owned;
  owned = Array.isArray(list) && list.includes('unlock');
  if (products?.unlock?.price) price = products.unlock.price;
  if (was !== owned) listeners.forEach(fn => fn(owned));
  const tag = document.getElementById('price');
  if (tag) tag.textContent = price ? ' · ' + price : '';
}
export async function billing() {
  if (!isApp) return;
  try { C.addListener?.('ModBilling', 'entitlement', r => setOwned(r.owned, r.products)); } catch {}
  try { const r = await call('ModBilling', 'status'); setOwned(r.owned, r.products); } catch {}
}
export async function buy() {
  const r = await call('ModBilling', 'purchase', { key: 'unlock' });
  setOwned(r.owned, r.products);
  if (r.error) throw new Error(r.error === 'unavailable' ? 'The App Store did not answer. Try again in a moment.' : r.error);
  return owned;
}
export async function restore() {
  const r = await call('ModBilling', 'restore');
  setOwned(r.owned, r.products);
  return owned;
}

// ── The engine ──
const SESSION = 'modloop-session';
const STATES = ['empty', 'stopped', 'queued', 'armed', 'record', 'playing', 'overdub', 'stopping'];
const ERRORS = ['', 'That take is too long for this tempo. Choose fewer bars or a faster tempo.',
  'No sound reached the looper. Check the microphone and try again.',
  'One pad records at a time.', 'The clock stopped. Press play and try again.'];
const ROUTES = { both: 0, left: 1, right: 2 };

export class NativePort {
  constructor(count, onstate, onerror, names = () => []) {
    this.count = count;
    this.onstate = onstate;
    this.onerror = onerror;
    this.names = names;
    this.shapes = Array(count).fill(-1);   // the number of each pad's drawing: the engine sends the points when it changes
    this.mix = Array.from({ length: count }, () => ({ mute: false, solo: false, level: .8, sent: -1 }));
    this.had = Array(count).fill(false);   // the pad holds a take (the engine's Armed hides it)
    this.peaks = Array(count).fill(null);
    this.settings = { bpm: 108, click: false, route: 'both', clickLevel: .7 };
    this.snap = null;
    this.sampleRate = 48000;
    this.port = { postMessage: msg => this.receive(msg) };
  }

  async start() {
    const r = await call('ModEngine', 'start');
    if (r.sampleRate) this.sampleRate = r.sampleRate;
    // Loops of up to 16 bars; 64 s holds 16 bars down to 60 BPM.
    await loop({ action: 'setup', maxBars: 16, seconds: 64 });
    const kept = await this.reopen();
    await this.apply();
    this.poll();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.poll();
      else if (this.saving) this.save();
    });
    return kept;
  }

  // The session: the engine writes the takes to the app's own storage, the page keeps the rest.
  async reopen() {
    let kept = null;
    try { kept = JSON.parse(localStorage.getItem(SESSION)); } catch {}
    if (!kept?.pads?.some(Boolean)) return null;
    try { await loop({ action: 'load', key: SESSION, pads: kept.pads }); } catch { return null; }
    this.settings.bpm = kept.bpm;
    kept.mix?.forEach((m, i) => Object.assign(this.mix[i], m));
    this.kept = true;   // the first state after this is what is on disk already
    return kept;
  }
  // A few seconds after the last change, so a run of quick edits is written once.
  keep() {
    clearTimeout(this.saving);
    this.saving = setTimeout(() => this.save(), 3000);
  }
  async save() {
    clearTimeout(this.saving);
    this.saving = 0;
    try {
      const { saved } = await loop({ action: 'save', key: SESSION });
      localStorage.setItem(SESSION, JSON.stringify({ bpm: this.settings.bpm, pads: saved.pads, names: this.names(),
        mix: this.mix.map(({ mute, solo, level }) => ({ mute, solo, level })) }));
    } catch { this.keep(); }   // a take is running: once it has closed
  }

  // While something moves (the clock, a pad, the microphone's meter) the engine is read every frame. With
  // everything stopped it is read four times a second, which is enough to notice Ableton Link or a pedal.
  busy() {
    const r = this.snap;
    return !r || !!r.clock?.running || !!r.mic || r.pads.some(p => p.state > 1);
  }
  poll() {
    if (this.polling) return;
    this.polling = true;
    const tick = async () => {
      if (document.hidden) { this.polling = false; return; }
      try {
        this.state(await loop({ action: 'state', shapes: this.shapes }));
      } catch {}
      if (this.busy()) requestAnimationFrame(tick);
      else this.resting = setTimeout(() => { this.resting = 0; tick(); }, 250);
    };
    this.tick = tick;
    tick();
  }
  // Back to every frame at once, not at the next slow read: a command has just started something.
  stir() {
    if (!this.resting || !this.busy()) return;
    clearTimeout(this.resting);
    this.resting = 0;
    this.tick();
  }

  async apply() {
    const s = this.settings;
    await loop({ action: 'route', pad: ROUTES[s.route] || 0 });
    await loop({ action: 'click', level: s.clickLevel, always: s.click });
    await this.levels(true);
  }

  // Solo and mute are levels to the engine: a muted or soloed-out pad plays at 0,
  // and the mix it exports is what was heard.
  async levels(all) {
    const solo = this.mix.some(m => m.solo);
    for (let i = 0; i < this.count; i++) {
      const m = this.mix[i];
      const level = m.mute || (solo && !m.solo) ? 0 : m.level;
      if (!all && level === m.sent) continue;
      m.sent = level;
      await loop({ action: 'level', pad: i, level });
    }
  }

  running() { return !!this.snap?.clock?.running; }

  async clock(countIn) {
    if (this.running() || this.starting) return;
    this.starting = true;
    try {
      await loop({ action: 'clockStart', bpm: this.settings.bpm, beats: 4, countIn, lead: 80 });
      this.snap = { ...this.snap, clock: { ...(this.snap?.clock || {}), running: true, bar: countIn ? 0 : 1, phase: 0 } };
    } finally { this.starting = false; }
  }

  async receive(msg) {
    try { this.state(await this.command(msg)); this.stir(); }
    catch (error) { this.onerror(error.message || String(error)); }
  }

  async command(msg) {
    const pads = this.snap?.pads || [];
    switch (msg.type) {
      case 'settings': {
        const tempo = msg.bpm !== this.settings.bpm;
        Object.assign(this.settings, msg);
        if (tempo && this.running()) await loop({ action: 'tempo', bpm: msg.bpm });
        await loop({ action: 'route', pad: ROUTES[msg.route] || 0 });
        return loop({ action: 'click', level: msg.clickLevel, always: msg.click });
      }
      case 'mix':
        Object.assign(this.mix[msg.index], { mute: msg.mute, solo: msg.solo, level: msg.level });
        await this.levels(false);
        this.keep();
        return loop({ action: 'state' });
      case 'play':
        if (this.running()) return loop({ action: 'state' });
        await this.clock(false);
        for (let i = 0; i < this.count; i++) if (pads[i]?.state === 1) await loop({ action: 'pad', pad: i });
        return loop({ action: 'state' });
      case 'stop':
        await loop({ action: 'clockStop' });
        return loop({ action: 'off' });
      case 'launch': {
        const p = pads[msg.index];
        if (!p || p.state === 0) return loop({ action: 'state' });
        if (!this.running()) await this.clock(false);
        return loop({ action: p.state === 5 ? 'stop' : 'pad', pad: msg.index });
      }
      case 'record': {
        const bars = Math.max(1, Math.round(msg.data.length / this.framesPerBar()));
        if (!this.running()) await this.clock(msg.countIn);
        // The engine already lines input up with what was heard (both clocks are the
        // hardware's); the offset is for what it cannot see, like an interface. 0-120 ms.
        const offset = Math.min(120, msg.delay * 1000 / this.sampleRate);
        return loop({ action: 'pad', pad: msg.index, bars, offset });
      }
      case 'cancel': {
        const r = await loop({ action: 'cancel' });
        // A take cancelled in the count-in, with nothing playing, stops the clock.
        if (r.clock?.bar === 0 && !r.pads.some(p => [2, 5, 6, 7].includes(p.state))) return loop({ action: 'clockStop' });
        return r;
      }
      case 'clear': return loop({ action: 'clear', pad: msg.index });
      case 'undo': return loop({ action: 'undo' });
      case 'demo': {
        await loop({ action: 'clockStop' });
        for (const { index, clip } of msg.parts) {
          await loop({ action: 'install', pad: index, data: base64(clip.samples), rate: this.sampleRate,
            bars: Math.max(1, Math.round(clip.samples.length / this.framesPerBar())), level: 1 });
        }
        await this.levels(true);
        await this.clock(false);
        for (const { index } of msg.parts) await loop({ action: 'pad', pad: index });
        return loop({ action: 'state' });
      }
      case 'reset':
        await loop({ action: 'clockStop' });
        for (let i = 0; i < this.count; i++) await loop({ action: 'install', pad: i, data: '' });
        this.mix.forEach(m => Object.assign(m, { mute: false, solo: false, level: .8 }));
        this.had.fill(false);
        await this.levels(true);
        return loop({ action: 'state' });
      case 'export': return this.share(!!msg.stems);
    }
    return loop({ action: 'state' });
  }

  framesPerBar() { return Math.round(this.sampleRate * 240 / this.settings.bpm); }

  async share(stems) {
    const r = await loop({ action: 'export', stems, name: 'modLoop ' + Math.round(this.settings.bpm) + ' BPM' });
    if (!r.files?.length) throw new Error('Unmute a loop and raise its level first.');
    await call('ModEngine', 'shareFiles', { names: r.files });
    this.onerror('');
    return r;
  }

  // The engine's snapshot as the worklet's state (engine.js `state()`): `bar` is
  // four, so a position is counted in beats from bar 1.
  state(r) {
    if (!r || !r.pads) return;
    this.snap = r;
    if (r.error) this.onerror(ERRORS[r.error] || 'The looper stopped that take.', true);
    r.pads.forEach((p, i) => {
      if (p.peaks) this.peaks[i] = p.peaks.map(v => v / 1000);
      this.shapes[i] = p.shape;
    });
    // A pad that was recorded, layered, cleared or undone, once no take is running.
    if (!r.pads.some(p => p.state === 3 || p.state === 4 || p.state === 6)) {
      const drawn = this.shapes.join();
      if (this.drawn !== undefined && drawn !== this.drawn && !this.kept) this.keep();
      this.drawn = drawn;
      this.kept = false;
    }
    const c = r.clock || {};
    const position = c.running ? ((c.bar || 0) - 1) * 4 + (c.phase || 0) * 4 : 0;
    const tracks = r.pads.map((p, i) => {
      const state = STATES[p.state] || 'empty';
      if (state === 'empty') this.had[i] = false;
      else if (state !== 'armed' && state !== 'record') this.had[i] = true;
      const hasClip = this.had[i];
      const taking = state === 'armed' || state === 'record' || state === 'overdub';
      // Armed: the engine's phase is the count to the take (the bar for a new
      // take, the loop for an overdub, which starts at the loop's head).
      const wait = state === 'armed' ? Math.max(.01, (1 - p.phase) * (hasClip ? p.bars : 1) * 4) : 0;
      return { state, hasClip, recorded: hasClip, bars: p.bars || 0, origin: (p.origin || 0) - 1, peaks: this.peaks[i] && (hasClip || taking) ? this.peaks[i] : null,
        active: ['playing', 'overdub', 'stopping'].includes(state), wait,
        fraction: state === 'armed' ? 0 : p.phase || 0 };
    });
    this.onstate({ position, running: !!c.running, bar: 4, bpm: this.settings.bpm, undo: r.undo ?? -1,
      peak: r.peak || 0, tracks, mic: !!r.mic, link: r.link });
  }
}

export async function micOn() {
  const p = await call('ModEngine', 'micPermission');
  if (!p.granted) {
    const e = new Error('Allow the microphone in Settings to record a loop.');
    e.name = 'NotAllowedError';
    throw e;
  }
  await loop({ action: 'mic' });
}
export const micOff = () => loop({ action: 'off' });

// ── Ableton Link: its own pane is the only place it is switched on (docs/link.md) ──
export async function linkState() { try { return await call('ModEngine', 'linkState'); } catch { return null; } }
export async function linkSettings() { return call('ModEngine', 'linkSettings'); }
export const linkTempo = bpm => call('ModEngine', 'linkTempo', { bpm }).catch(() => {});

// ── MIDI pedals through the app's CoreMIDI (USB, Bluetooth, network) ──
export function nativeMidi() {
  if (!isApp) return null;
  return {
    async requestMIDIAccess() {
      const input = { onmidimessage: null };
      const access = { inputs: new Map(), onstatechange: null };
      const fill = list => {
        access.inputs = new Map((list || []).map(i => [String(i.id ?? i.name), input]));
        access.onstatechange?.();
      };
      const r = await call('ModMidi', 'start');
      C.addListener('ModMidi', 'midimessage', m => input.onmidimessage?.({ data: m.data }));
      C.addListener('ModMidi', 'statechange', s => fill(s.inputs));
      fill(r.inputs);
      return access;
    },
    bluetooth: () => call('ModMidi', 'openBluetooth').catch(() => {})
  };
}

function base64(samples) {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
