import { Engine, render, regionOf } from './engine.js';
import { tidy, levelGain, detectPitch, onsets, evenCuts, regions, fitTempo, encodeWav, slice, reverse, normalize, peaks, noteName, tailEnd, clamp } from './dsp.js';
import * as seq from './seq.js';
import { defaultProject, upgrade, blankPad, libraryPad, pack, unpack, userAudio, PADS, PATTERNS } from './project.js';
import { LIBRARY, CATEGORIES, byFile } from './library.js';
import * as store from './store.js';
import { Wave } from './wave.js';
import { setupMidi } from './midi.js';
import { NATIVE, NativeEngine, sampler, call, listen, toB64, fromB64, bytesToB64, b64ToBytes, isUnlocked, unlockPrice, onUnlockChange, billingStatus, buyUnlock, restoreUnlock, debugUnlock } from './native.js';

const $ = id => document.getElementById(id);
const COLORS = ['#ff5a5f', '#ff9a3c', '#ffd23f', '#5fdc6a', '#2ad4c8', '#3a9bff', '#b46bff'];
const colorOf = i => COLORS[(Math.floor((i % 16) / 4) + (i >= 16 ? 3 : 0)) % 7];
const padLabel = i => (i < 16 ? 'A' : 'B') + (i % 16 + 1);
const MAX_RECORD = 30, MAX_FILE = 60;

let P = defaultProject();
let ctx, engine, capture, captureSink;
const sounds = new Map();     // key -> { rate, channels }
const buffers = new Map();    // key -> AudioBuffer
const loading = new Map();    // key -> Promise
let view = 'pads', octave = 4, page = 0;
const held = new Map();       // keyboard note -> { voice, rec }
let statusTimer;

// ---------- status ----------
function say(text, error = false) {
  clearTimeout(statusTimer);
  $('status').textContent = text;
  document.body.classList.toggle('error', error);
  statusTimer = setTimeout(() => { $('status').textContent = ''; document.body.classList.remove('error'); }, error ? 9000 : 4000);
}

// ---------- audio ----------
function audio() {
  if (!ctx) {
    // In the app the AudioContext only decodes and renders WAVs offline; the native player plays.
    ctx = new AudioContext({ latencyHint: 'interactive' });
    engine = NATIVE ? new NativeEngine(() => P.pads.map(p => ({ ...p, key: keyOf(p) }))) : new Engine(ctx);
    engine.setMix(P.mix, P.bpm);
    P.pads.forEach((pad, i) => engine.strip(i, pad, solo()));
  }
  return ctx;
}
async function wake() {
  audio();
  if (NATIVE) {
    if (!wake.native) wake.native = sampler('start').catch(e => { wake.native = null; say(e.message || 'The audio output would not start.', true); });
    return wake.native;
  }
  if (ctx.state !== 'running') await ctx.resume();
}
// The clock notes are timed against: the audio context's on the web, the page's own in the app.
const now = () => (NATIVE ? performance.now() / 1000 : ctx.currentTime);
// A sound the player needs: in the app it is copied to the native player under its key.
function nativeLoad(key, sound) {
  if (!NATIVE || !key || !sound) return Promise.resolve();
  return sampler('load', { key, rate: sound.rate, channels: sound.channels.length, data: toB64(sound.channels) }).catch(() => {});
}
const solo = () => P.pads.some(p => p.solo);
const keyOf = pad => pad.src?.lib ? 'lib:' + pad.src.lib : pad.src?.user ? 'user:' + pad.src.user : null;

function toBuffer(sound) {
  const b = audio().createBuffer(sound.channels.length, sound.channels[0].length, sound.rate);
  sound.channels.forEach((ch, i) => b.copyToChannel(ch, i));
  return b;
}
function fromBuffer(b) {
  return { rate: b.sampleRate, channels: Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i)) };
}

function ensure(key) {
  if (!key || buffers.has(key)) return Promise.resolve(buffers.get(key));
  if (loading.has(key)) return loading.get(key);
  const job = (async () => {
    let buf;
    if (key.startsWith('lib:')) {
      const res = await fetch('sounds/' + key.slice(4));
      // In the iPhone and Mac app a sound file answers with status 0, not 200, although all of it arrives. Taking that
      // for a failure left every factory pad silent. A file that is really missing still fails, when it is decoded.
      if (!res.ok && !(NATIVE && res.status === 0)) throw new Error('Could not load ' + key.slice(4));
      buf = await audio().decodeAudioData(await res.arrayBuffer());
      // The library's files are kept as shipped; their levels are evened out here instead.
      const s = fromBuffer(buf), g = levelGain(s);
      for (const ch of s.channels) for (let i = 0; i < ch.length; i++) ch[i] *= g;
      sounds.set(key, s);
      await nativeLoad(key, s);
    } else {
      const s = await store.loadAudio(key.slice(5));
      if (!s) throw new Error('A recording is missing from this browser.');
      sounds.set(key, s);
      buf = toBuffer(s);
      await nativeLoad(key, s);
    }
    buffers.set(key, buf);
    return buf;
  })();
  loading.set(key, job);
  job.catch(() => {}).finally(() => loading.delete(key));
  return job;
}

async function loadAll() {
  const keys = [...new Set(P.pads.map(keyOf).filter(Boolean))];
  const results = await Promise.allSettled(keys.map(ensure));
  const failed = results.filter(r => r.status === 'rejected');
  if (failed.length) say(failed[0].reason.message, true);
  paintAll();
}

function trigger(i, { note, vel = 0.9, when } = {}) {
  const pad = P.pads[i];
  const buf = buffers.get(keyOf(pad));
  if (!buf) {
    if (keyOf(pad)) ensure(keyOf(pad)).then(() => paintPads());
    return null;
  }
  const v = engine.play(i, pad, buf, { note: note ?? pad.root, vel, when });
  flash(i, when);
  return v;
}

function flash(i, when) {
  const el = $('grid').children[i % 16];
  if (!el || (i >= 16) !== (P.bank === 1)) return;
  const delay = when ? Math.max(0, (when - now()) * 1000) : 0;
  setTimeout(() => {
    el.classList.add('hit');
    setTimeout(() => el.classList.remove('hit'), 110);
  }, delay);
}

function syncStrip(i) { if (engine) engine.strip(i, P.pads[i], solo()); }
function syncStrips() { if (engine) P.pads.forEach((_, i) => syncStrip(i)); }

// ---------- saving ----------
let saveTimer;
function changed() {
  if (NATIVE) { engine?.strip(); syncSeq(); }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => store.saveProject(P).catch(() => say('This browser would not save the project.', true)), 500);
}

// ---------- pads view ----------
function buildGrid() {
  const grid = $('grid');
  for (let k = 0; k < 16; k++) {
    const b = document.createElement('button');
    b.className = 'pad';
    b.innerHTML = '<b></b><small></small><canvas></canvas>';
    b.addEventListener('pointerdown', async e => {
      e.preventDefault();
      await wake();
      const i = P.bank * 16 + k;
      select(i);
      const v = trigger(i, { vel: 0.9 });
      recordNote(i, P.pads[i].root, 0.9, v);
      const up = () => {
        if (v && P.pads[i].mode === 'hold') engine.release(v);
        finishNote(v);
        b.removeEventListener('pointerup', up);
        b.removeEventListener('pointercancel', up);
        b.removeEventListener('pointerleave', up);
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
    });
    b.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); wake().then(() => { select(P.bank * 16 + k); trigger(P.bank * 16 + k); }); }
    });
    grid.append(b);
  }
}

function paintPads() {
  [...$('grid').children].forEach((b, k) => {
    const i = P.bank * 16 + k, pad = P.pads[i];
    b.style.setProperty('--c', colorOf(i));
    b.classList.toggle('sel', i === P.selected);
    b.classList.toggle('empty', !pad.src);
    b.classList.toggle('muted', pad.mute);
    b.querySelector('b').textContent = pad.src ? pad.name || 'Untitled' : 'Empty';
    b.querySelector('small').textContent = padLabel(i);
    b.setAttribute('aria-label', padLabel(i) + ' ' + (pad.src ? pad.name : 'empty'));
    const c = b.querySelector('canvas');
    const s = sounds.get(keyOf(pad));
    const sig = s ? keyOf(pad) + pad.start + ':' + pad.end + pad.reverse : '';
    if (c.dataset.sig === sig) return;
    c.dataset.sig = sig;
    const w = c.width = 120, h = c.height = 40, g = c.getContext('2d');
    g.clearRect(0, 0, w, h);
    if (!s) return;
    const [st, en] = regionOf(pad, s.channels[0].length);
    let pk = peaks(s, 60, st, en);
    if (pad.reverse) pk = pk.reverse();
    const top = Math.max(...pk) || 1;
    pk = pk.map(v => v / top);
    g.fillStyle = colorOf(i);
    pk.forEach((p, x) => { const y = Math.max(1, p * h); g.fillRect(x * 2, h - y, 1.5, y); });
  });
  document.querySelectorAll('[data-bank]').forEach(b => b.setAttribute('aria-pressed', Number(b.dataset.bank) === P.bank));
  const pad = P.pads[P.selected];
  $('padInfo').textContent = padLabel(P.selected) + ' · ' + (pad.src ? pad.name : 'empty') + (pad.src ? ' · root ' + noteName(pad.root) : '');
}

function select(i) {
  if (i === P.selected) return;
  P.selected = i;
  changed();
  paintAll();
}

// ---------- keyboard ----------
const KEYMAP = 'awsedftgyhujkolp;';
function buildKeys() {
  const keys = $('keys');
  keys.innerHTML = '';
  const narrow = innerWidth < 560;
  const span = narrow ? 13 : 25;
  const low = octave * 12 + (narrow ? 12 : 0);
  const whites = [];
  for (let n = low; n < low + span; n++) if (![1, 3, 6, 8, 10].includes(n % 12)) whites.push(n);
  const width = 100 / whites.length;
  for (let n = low; n < low + span; n++) {
    const black = [1, 3, 6, 8, 10].includes(n % 12);
    const k = document.createElement('div');
    k.className = 'key' + (black ? ' black' : '');
    k.dataset.note = n;
    if (n % 12 === 0) k.textContent = noteName(n);
    if (black) {
      const left = whites.filter(w => w < n).length;
      k.style.left = `calc(${left * width}% - ${width * 0.32}%)`;
      k.style.width = width * 0.64 + '%';
    }
    keys.append(k);
  }
  paintKeys();
}
function paintKeys() {
  const pad = P.pads[P.selected];
  for (const k of $('keys').children) {
    const n = Number(k.dataset.note);
    k.classList.toggle('root', !!pad.src && n === pad.root);
    k.classList.toggle('down', held.has(n));
  }
  $('kbInfo').textContent = pad.src ? 'Playing ' + padLabel(P.selected) + ' ' + pad.name : 'Pick a pad with a sound';
}
async function noteOn(n, vel = 0.85) {
  await wake();
  if (held.has(n)) noteOff(n);
  const v = trigger(P.selected, { note: n, vel });
  held.set(n, { voice: v, rec: recordNote(P.selected, n, vel, v) });
  paintKeys();
}
function noteOff(n) {
  const h = held.get(n);
  if (!h) return;
  held.delete(n);
  if (h.voice && P.pads[P.selected].mode === 'hold') engine.release(h.voice);
  finishNote(h.voice);
  paintKeys();
}
function setupKeys() {
  const keys = $('keys');
  const active = new Map();
  const noteAt = e => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.key');
    return el && keys.contains(el) ? Number(el.dataset.note) : null;
  };
  keys.addEventListener('pointerdown', e => {
    e.preventDefault();
    try { keys.setPointerCapture(e.pointerId); } catch {}
    const n = noteAt(e);
    if (n === null) return;
    active.set(e.pointerId, n);
    noteOn(n);
  });
  keys.addEventListener('pointermove', e => {
    if (!active.has(e.pointerId)) return;
    const n = noteAt(e);
    if (n === null || n === active.get(e.pointerId)) return;
    noteOff(active.get(e.pointerId));
    active.set(e.pointerId, n);
    noteOn(n);
  });
  const end = e => {
    if (!active.has(e.pointerId)) return;
    noteOff(active.get(e.pointerId));
    active.delete(e.pointerId);
  };
  keys.addEventListener('pointerup', end);
  keys.addEventListener('pointercancel', end);
  $('octDown').onclick = () => { octave = Math.max(1, octave - 1); buildKeys(); };
  $('octUp').onclick = () => { octave = Math.min(7, octave + 1); buildKeys(); };
  addEventListener('resize', () => buildKeys());
  const down = new Set();
  addEventListener('keydown', e => {
    if (e.target.closest('input,select,textarea') || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
    const key = e.key.toLowerCase();
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); return; }
    if (/^Digit[1-8]$/.test(e.code)) {
      if (e.repeat) return;
      const i = P.bank * 16 + Number(e.code.slice(5)) - 1 + (e.shiftKey ? 8 : 0);
      wake().then(() => { select(i); recordNote(i, P.pads[i].root, 0.9, trigger(i)); });
      return;
    }
    if (key === 'z' || key === 'x') { octave = clamp(octave + (key === 'z' ? -1 : 1), 1, 7); buildKeys(); return; }
    const at = KEYMAP.indexOf(key);
    if (at < 0 || e.repeat || down.has(key)) return;
    down.add(key);
    noteOn(octave * 12 + 12 + at);
  });
  addEventListener('keyup', e => {
    const key = e.key.toLowerCase();
    const at = KEYMAP.indexOf(key);
    if (at < 0 || !down.has(key)) return;
    down.delete(key);
    noteOff(octave * 12 + 12 + at);
  });
}

// ---------- sequencer ----------
const clock = { playing: false, step: 0, next: 0, start: 0, current: 0, songPos: 0, timer: 0, skip: new Set() };
const curPattern = () => P.patterns[clock.playing ? clock.current : P.pattern];

function togglePlay() { clock.playing ? stop() : start(); }
async function start() {
  await wake();
  if (!clock.playing) wakeFrame();
  if (NATIVE) {
    clock.playing = true;
    clock.songPos = 0;
    clock.current = P.songMode ? P.song[0] : P.pattern;
    engine.flush();
    syncSeq(true);
    sampler('play').catch(() => {});
    paintTransport();
    return;
  }
  clock.playing = true;
  clock.songPos = 0;
  clock.current = P.songMode ? P.song[0] : P.pattern;
  clock.step = 0;
  clock.start = clock.next = ctx.currentTime + 0.06;
  clock.skip.clear();
  clock.timer = setInterval(tick, 25);
  tick();
  paintTransport();
}
function stop() {
  clock.playing = false;
  if (NATIVE) sampler('stop').catch(() => {});
  clearInterval(clock.timer);
  engine?.allOff();
  paintTransport();
  paintSteps();
}
function tick() {
  const horizon = ctx.currentTime + 0.12;
  while (clock.playing) {
    const pat = P.patterns[clock.current];
    const when = clock.start + seq.stepOffset(clock.step, P.bpm, P.swing);
    if (when >= horizon) break;
    for (const n of seq.notesAt(pat, clock.step)) {
      const id = n.pad + ':' + n.step;
      if (clock.skip.delete(id)) continue;
      const pad = P.pads[n.pad];
      const buf = buffers.get(keyOf(pad));
      if (!buf) continue;
      engine.play(n.pad, pad, buf, { when, note: pad.root + n.note, vel: n.vel, hold: (n.len || 1) * seq.sixteenth(P.bpm) });
      flash(n.pad, when);
    }
    if (clickOn && clock.step % 4 === 0) blip(when, clock.step === 0);
    clock.step++;
    if (clock.step >= seq.stepsOf(pat)) {
      clock.step = 0;
      clock.start += seq.patternSeconds(pat, P.bpm);
      clock.skip.clear();
      if (P.songMode) {
        clock.songPos = (clock.songPos + 1) % P.song.length;
        clock.current = P.song[clock.songPos];
      } else clock.current = P.pattern;
    }
  }
}
// The sequencer, in the app: the native player has its own copy of the patterns and the tempo.
let seqQueued = false;
function syncSeq(now) {
  if (!NATIVE) return;
  const send = () => { seqQueued = false; sampler('seq', { patterns: P.patterns, song: P.song, songMode: P.songMode, pattern: P.pattern, bpm: P.bpm, swing: P.swing, click: clickOn }).catch(() => {}); };
  if (now) return send();
  if (!seqQueued) { seqQueued = true; queueMicrotask(send); }
}
// Where the native player is: polled every frame, and moved on by the time since the poll.
let npos = null, nposAt = 0, nposBusy = false, nnotes = 0;
function pollNative() {
  if (!NATIVE || nposBusy) return;
  nposBusy = true;
  sampler('position').then(p => {
    nposBusy = false;
    npos = p; nposAt = performance.now();
    if (clock.playing && p.playing) { clock.current = p.pattern; clock.songPos = p.songPos; }
    // With Ableton Link on, the session's tempo is the tempo.
    if (p.linkEnabled && Math.abs(p.tempo - P.bpm) > 0.05) { P.bpm = Math.round(p.tempo * 10) / 10; paintTransport(); }
    if (p.notes !== nnotes) { if (clock.playing && p.lastPad >= 0) flash(p.lastPad); nnotes = p.notes; }
    paintLink(p);
  }, () => { nposBusy = false; });
}
function nativeBeat() {
  if (!npos || !npos.playing) return -1;
  return npos.beat + (performance.now() - nposAt) / 1000 * (npos.tempo || P.bpm) / 60;
}
// A new tempo while playing keeps the place in the pattern instead of jumping.
function setTempo(bpm) {
  if (NATIVE) { P.bpm = bpm; syncSeq(); return; }
  if (clock.playing) {
    const steps = (ctx.currentTime - clock.start) / seq.sixteenth(P.bpm);
    clock.start = ctx.currentTime - steps * seq.sixteenth(bpm);
  }
  P.bpm = bpm;
  engine?.setMix(P.mix, P.bpm);
}
let clickOn = false;
function blip(when, accent) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = accent ? 1500 : 1000;
  g.gain.setValueAtTime(0.25, when);
  g.gain.exponentialRampToValueAtTime(0.001, when + 0.05);
  o.connect(g).connect(ctx.destination);
  o.start(when);
  o.stop(when + 0.06);
}

// Live recording: a note played while Rec is on lands on the nearest step of the playing pattern.
function recordNote(pad, midi, vel, voice) {
  if (!P.pads[pad].src || !clock.playing || !$('recSeq').classList.contains('on')) return null;
  const pat = P.patterns[clock.current];
  const len = seq.patternSeconds(pat, P.bpm);
  const t = NATIVE ? nativeBeat() * 60 / P.bpm : ctx.currentTime - (ctx.outputLatency || 0) - clock.start;
  const pos = (t % len + len) % len;
  const step = seq.quantize(pos, pat, P.bpm, P.swing);
  P.patterns[clock.current] = seq.write(pat, { pad, step, note: midi - P.pads[pad].root, vel, len: 1 });
  // A note quantised forward would be played again by the clock: skip it once.
  if (seq.stepOffset(step, P.bpm, P.swing) > pos || (step === 0 && pos > len / 2)) {
    if (NATIVE) sampler('skip', { pad, step }).catch(() => {}); else clock.skip.add(pad + ':' + step);
  }
  const rec = { pattern: clock.current, pad, step, at: now() };
  if (voice) voice.rec = rec;
  changed();
  paintSteps();
  return rec;
}
function finishNote(voice) {
  const rec = voice?.rec;
  if (!rec || P.pads[rec.pad].mode !== 'hold') return;
  const pat = P.patterns[rec.pattern];
  const n = pat.notes.find(x => x.pad === rec.pad && x.step === rec.step);
  if (n) n.len = clamp(Math.round((now() - rec.at) / seq.sixteenth(P.bpm)), 1, seq.stepsOf(pat));
  changed();
}

function buildSteps() {
  const box = $('steps');
  box.innerHTML = '';
  for (let k = 0; k < 16; k++) {
    const row = document.createElement('div');
    row.className = 'srow';
    const name = document.createElement('button');
    name.addEventListener('click', async () => { await wake(); const i = P.bank * 16 + k; select(i); trigger(i); });
    row.append(name);
    for (let s = 0; s < 16; s++) {
      const b = document.createElement('button');
      b.className = 'step' + (s % 4 === 0 ? ' beat' : '');
      b.addEventListener('click', () => {
        const i = P.bank * 16 + k, step = page * 16 + s;
        const pat = P.patterns[P.pattern];
        if (step >= seq.stepsOf(pat)) return;
        const on = seq.has(pat, i, step);
        P.patterns[P.pattern] = seq.toggle(pat, i, step);
        if (!on && P.pads[i].mode === 'hold') {
          const n = P.patterns[P.pattern].notes.find(x => x.pad === i && x.step === step);
          n.len = 2;
        }
        if (!on && !clock.playing) wake().then(() => trigger(i));
        changed();
        paintSteps();
      });
      row.append(b);
    }
    box.append(row);
  }
}
function paintSteps() {
  const pat = P.patterns[P.pattern];
  const steps = seq.stepsOf(pat);
  page = Math.min(page, steps / 16 - 1);
  const now = clock.playing && clock.current === P.pattern ? playingStep() : -1;
  [...$('steps').children].forEach((row, k) => {
    const i = P.bank * 16 + k, pad = P.pads[i];
    row.style.setProperty('--c', colorOf(i));
    row.classList.toggle('sel', i === P.selected);
    row.classList.toggle('empty', !pad.src);
    const name = row.children[0];
    name.textContent = padLabel(i) + ' ' + (pad.src ? pad.name : '');
    name.style.setProperty('--c', colorOf(i));
    for (let s = 0; s < 16; s++) {
      const b = row.children[s + 1], step = page * 16 + s;
      const n = pat.notes.find(x => x.pad === i && x.step === step);
      b.classList.toggle('on', !!n);
      b.classList.toggle('soft', !!n && n.vel < 0.6);
      b.classList.toggle('now', step === now);
      b.style.setProperty('--c', colorOf(i));
      b.textContent = n && n.note ? (n.note > 0 ? '+' : '') + n.note : '';
      b.setAttribute('aria-label', padLabel(i) + ' step ' + (step + 1) + (n ? ' on' : ' off'));
      b.setAttribute('aria-pressed', !!n);
    }
  });
  document.querySelectorAll('[data-bars]').forEach(b => b.setAttribute('aria-pressed', Number(b.dataset.bars) === pat.bars));
  const seg = $('pageSeg');
  if (seg.children.length !== steps / 16) {
    seg.innerHTML = '';
    for (let p = 0; p < steps / 16; p++) {
      const b = document.createElement('button');
      b.textContent = 'Bar ' + (p + 1);
      b.onclick = () => { page = p; paintSteps(); };
      seg.append(b);
    }
  }
  [...seg.children].forEach((b, p) => b.setAttribute('aria-pressed', p === page));
  seg.hidden = steps === 16;
  $('swing').value = P.swing;
  // Song chain
  const chain = $('chain');
  chain.innerHTML = '';
  P.song.forEach((pi, k) => {
    const b = document.createElement('button');
    b.textContent = pi + 1;
    b.title = 'Pattern ' + (pi + 1) + '. Tap to remove';
    b.classList.toggle('now', clock.playing && P.songMode && clock.songPos === k);
    b.onclick = () => {
      if (P.song.length > 1) { P.song.splice(k, 1); changed(); paintSteps(); }
    };
    chain.append(b);
  });
  $('addWhich').textContent = P.pattern + 1;
}
function playingStep() {
  const pat = P.patterns[clock.current];
  const t = NATIVE ? nativeBeat() * 60 / P.bpm : ctx.currentTime - (ctx.outputLatency || 0) - clock.start;
  let s = 0;
  while (s + 1 < seq.stepsOf(pat) && seq.stepOffset(s + 1, P.bpm, P.swing) <= t) s++;
  return t < 0 ? -1 : s;
}

// ---------- transport ----------
function buildTransport() {
  const sel = $('patternSel');
  for (let i = 0; i < PATTERNS; i++) sel.add(new Option(String(i + 1), i));
  sel.onchange = () => { P.pattern = Number(sel.value); page = 0; changed(); paintAll(); };
  $('play').onclick = togglePlay;
  $('bpm').onchange = () => {
    setTempo(clamp(Number($('bpm').value) || 96, 40, 240));
    changed();
    paintTransport();
  };
  $('modePattern').onclick = () => { P.songMode = false; changed(); paintTransport(); };
  $('modeSong').onclick = () => { P.songMode = true; changed(); paintTransport(); };
  $('recSeq').onclick = () => {
    const on = !$('recSeq').classList.contains('on');
    $('recSeq').classList.toggle('on', on);
    $('recSeq').setAttribute('aria-pressed', on);
    if (on) { if (!clock.playing) start(); say('Rec: play pads or keys and they are written into pattern ' + (P.pattern + 1) + '.'); }
  };
  $('click').onclick = () => { clickOn = !clickOn; $('click').setAttribute('aria-pressed', clickOn); syncSeq(); };
}
function paintTransport() {
  $('play').setAttribute('aria-pressed', clock.playing);
  $('play').querySelector('use').setAttribute('href', clock.playing ? '#i-stop' : '#i-play');
  $('play').setAttribute('aria-label', clock.playing ? 'Stop' : 'Play');
  if (document.activeElement !== $('bpm')) $('bpm').value = P.bpm;
  $('patternSel').value = P.pattern;
  $('modePattern').setAttribute('aria-pressed', !P.songMode);
  $('modeSong').setAttribute('aria-pressed', P.songMode);
}
function frame() {
  idleFrame = 0;
  pollNative();
  if (clock.playing) {
    const s = playingStep();
    const bar = s < 0 ? 1 : Math.floor(s / 16) + 1, beat = s < 0 ? 1 : Math.floor((s % 16) / 4) + 1;
    const text = (P.songMode ? (clock.songPos + 1) + ' · ' : '') + bar + '.' + beat;
    if ($('pos').value !== text) $('pos').value = text;
    if (view === 'seq') {
      const last = frame.last;
      if (last !== s + ':' + clock.current + ':' + clock.songPos) { frame.last = s + ':' + clock.current + ':' + clock.songPos; paintSteps(); }
    }
    if (view === 'sound') soundHead();
  } else if ($('pos').value !== '1.1') $('pos').value = '1.1';
  // Stopped, only Ableton Link's row and tempo can change: four looks a second, not one a frame.
  if (clock.playing) requestAnimationFrame(frame);
  else idleFrame = setTimeout(frame, 250);
}
let idleFrame = 0;
function wakeFrame() { if (!idleFrame) return; clearTimeout(idleFrame); idleFrame = 0; requestAnimationFrame(frame); }

// ---------- sound view ----------
let wave, chopMode = 'hits';
function sel() { return P.pads[P.selected]; }
function soundOf(pad) { return sounds.get(keyOf(pad)); }

function paintSound() {
  const pad = sel(), s = soundOf(pad);
  $('padTag').textContent = padLabel(P.selected);
  $('padTag').style.background = colorOf(P.selected);
  if (document.activeElement !== $('padName')) $('padName').value = pad.name;
  $('padName').disabled = !pad.src;
  const markers = s ? chopMarkers() : [];
  if (s) {
    const [st, en] = regionOf(pad, s.channels[0].length);
    wave.set(s, st, en, { markers: $('chop').open ? markers.slice(1) : [], color: colorOf(P.selected) });
    const secs = (en - st) / s.rate;
    $('trimInfo').textContent = secs.toFixed(2) + ' s of ' + (s.channels[0].length / s.rate).toFixed(2) + ' s · root ' + noteName(pad.root) + (pad.fine ? ' ' + (pad.fine > 0 ? '+' : '') + Math.round(pad.fine) + ' cents' : '');
    const n = markers.length;
    $('chopInfo').textContent = n + ' slice' + (n === 1 ? '' : 's');
    const fit = fitTempo(secs);
    $('chopTempoLabel').textContent = fit ? `Set the tempo to ${fit.bpm} BPM, so it lasts ${fit.bars} bar${fit.bars > 1 ? 's' : ''}` : 'Set the tempo to fit (this sound is too short or long for 1 to 8 bars)';
    $('chopTempo').disabled = !fit;
    $('chopPatternLabel').textContent = `Write the slices into pattern ${P.pattern + 1} (replaces it)`;
    $('chopGo').querySelector('span').textContent = `Chop onto bank ${P.selected < 16 ? 'B' : 'A'}`;
  } else {
    wave.set(null, 0, 0);
    $('trimInfo').textContent = '';
    $('chopInfo').textContent = '';
  }
  ['trimReset', 'normBtn', 'clearPad', 'chopGo', 'audition'].forEach(id => { $(id).disabled = !s; });
  paintFx();
}
function soundHead() {
  const v = engine?.voices.filter(x => x.index === P.selected).at(-1);
  const s = soundOf(sel());
  if (!v || !s || now() > v.end) { if (wave.head !== null) wave.playhead(null); return; }
  const [st, en] = regionOf(sel(), s.channels[0].length);
  const f = clamp((now() - v.when) / (v.end - v.when), 0, 1);
  wave.playhead(sel().reverse ? en - f * (en - st) : st + f * (en - st));
}
function chopMarkers() {
  const pad = sel(), s = soundOf(pad);
  if (!s) return [];
  const [st, en] = regionOf(pad, s.channels[0].length);
  if (chopMode === 'even') return evenCuts(st, en, Number($('chopCount').value));
  const part = slice(s, st, en);
  return regions(onsets(part, Number($('chopSens').value)).map(f => f + st), st, en).map(r => r[0]);
}

const FX = [
  ['pitch', 'Pitch', -24, 24, 1, v => (v > 0 ? '+' : '') + v + ' st'],
  ['fine', 'Fine', -100, 100, 1, v => (v > 0 ? '+' : '') + Math.round(v) + ' c'],
  ['root', 'Root note', 24, 96, 1, noteName],
  ['gain', 'Level', 0, 1.5, 0.01, v => Math.round(v * 100) + '%'],
  ['pan', 'Pan', -1, 1, 0.01, v => Math.abs(v) < 0.02 ? 'Centre' : (v < 0 ? 'L ' : 'R ') + Math.round(Math.abs(v) * 100)],
  ['attack', 'Attack', 0, 1, 0.005, v => Math.round(v * 1000) + ' ms'],
  ['release', 'Release', 0.005, 2, 0.005, v => Math.round(v * 1000) + ' ms'],
  ['cutoff', 'Cutoff', 0, 1, 0.005, v => { const hz = 40 * Math.pow(500, v); return hz >= 1000 ? (hz / 1000).toFixed(1) + ' kHz' : Math.round(hz) + ' Hz'; }],
  ['reso', 'Resonance', 0, 1, 0.01, v => Math.round(v * 100) + '%'],
  ['delay', 'Delay send', 0, 1, 0.01, v => Math.round(v * 100) + '%'],
  ['reverb', 'Reverb send', 0, 1, 0.01, v => Math.round(v * 100) + '%'],
];
const CHOICES = [
  ['filter', 'Filter', [['off', 'Off'], ['lowpass', 'Low'], ['highpass', 'High'], ['bandpass', 'Band']]],
  ['mode', 'Play', [['oneshot', 'Once'], ['hold', 'Hold']]],
  ['mono', 'Voices', [[false, 'Many'], [true, 'One']]],
  ['reverse', 'Direction', [[false, 'Forward'], [true, 'Reverse']]],
];
function slider(label, min, max, step, onInput) {
  const wrap = document.createElement('label');
  wrap.className = 'slider';
  wrap.innerHTML = `<span>${label}<output></output></span><input type="range" min="${min}" max="${max}" step="${step}">`;
  wrap.querySelector('input').addEventListener('input', e => onInput(Number(e.target.value)));
  return wrap;
}
function choice(label, options, onPick) {
  const wrap = document.createElement('div');
  wrap.className = 'choice';
  wrap.innerHTML = `<span>${label}</span><div class="seg" role="group" aria-label="${label}"></div>`;
  for (const [value, text] of options) {
    const b = document.createElement('button');
    b.textContent = text;
    b.dataset.value = JSON.stringify(value);
    b.onclick = () => onPick(value);
    wrap.querySelector('.seg').append(b);
  }
  return wrap;
}
function buildFx() {
  const box = $('fx');
  for (const [key, label, min, max, step] of FX) {
    const el = slider(label, min, max, step, v => { sel()[key] = v; syncStrip(P.selected); changed(); paintFx(); if (key === 'root' || key === 'fine') paintSound(); if (key === 'root') paintKeys(); });
    el.dataset.key = key;
    box.append(el);
  }
  for (const [key, label, options] of CHOICES) {
    const el = choice(label, options, v => { sel()[key] = v; syncStrip(P.selected); changed(); paintFx(); if (key === 'reverse') { paintSound(); paintPads(); } });
    el.dataset.key = key;
    box.append(el);
  }
}
function paintFx() {
  const pad = sel();
  for (const el of $('fx').children) {
    const key = el.dataset.key;
    const def = FX.find(f => f[0] === key);
    if (def) {
      const input = el.querySelector('input');
      if (document.activeElement !== input) input.value = pad[key];
      el.querySelector('output').textContent = def[5](pad[key]);
      input.disabled = !pad.src || ((key === 'cutoff' || key === 'reso') && pad.filter === 'off');
    } else {
      for (const b of el.querySelectorAll('button')) {
        b.setAttribute('aria-pressed', JSON.stringify(pad[key]) === b.dataset.value);
        b.disabled = !pad.src;
      }
    }
  }
}

function setupSound() {
  wave = new Wave($('wave'), {
    onTrim: (s, e) => {
      const pad = sel(), n = soundOf(pad).channels[0].length;
      pad.start = s;
      pad.end = e >= n ? null : e;
      changed();
      paintSound();
      paintPads();
      wake().then(() => trigger(P.selected));
    },
    onTap: () => wake().then(() => trigger(P.selected)),
  });
  $('wave').tabIndex = 0;
  $('wave').addEventListener('keydown', e => {
    const s = soundOf(sel());
    if (!s) return;
    const step = Math.round(s.rate * (e.shiftKey ? 0.1 : 0.01));
    const map = { ArrowLeft: ['start', -step], ArrowRight: ['start', step], ArrowDown: ['end', -step], ArrowUp: ['end', step] };
    if (map[e.key]) { e.preventDefault(); wave.nudge(...map[e.key]); }
  });
  $('prevPad').onclick = () => select((P.selected + PADS - 1) % PADS);
  $('nextPad').onclick = () => select((P.selected + 1) % PADS);
  $('audition').onclick = () => wake().then(() => trigger(P.selected));
  $('padName').oninput = () => { sel().name = $('padName').value.slice(0, 24); changed(); paintPads(); paintSteps(); };
  $('trimReset').onclick = () => { Object.assign(sel(), { start: 0, end: null }); changed(); paintSound(); paintPads(); };
  $('normBtn').onclick = normalizePad;
  $('clearPad').onclick = () => ask('Clear ' + padLabel(P.selected) + '?', 'The pad becomes empty and its steps are removed from every pattern.', 'Clear pad', () => {
    P.pads[P.selected] = blankPad();
    P.patterns = P.patterns.map(p => seq.clearPad(p, P.selected));
    syncStrip(P.selected);
    changed();
    gc();
    paintAll();
  });
  $('loadBtn').onclick = () => $('fileIn').click();
  $('fileIn').onchange = () => { const f = $('fileIn').files[0]; $('fileIn').value = ''; if (f) loadFile(f); };
  $('libBtn').onclick = openLibrary;
  $('recordBtn').onclick = openRecorder;
  $('chopHits').onclick = () => { chopMode = 'hits'; paintChop(); };
  $('chopEven').onclick = () => { chopMode = 'even'; paintChop(); };
  $('chopCount').onchange = paintSound;
  $('chopSens').oninput = paintSound;
  $('chop').addEventListener('toggle', paintSound);
  $('chopGo').onclick = chop;
  // Drop a file anywhere to load it onto the selected pad.
  addEventListener('dragover', e => { e.preventDefault(); });
  addEventListener('drop', e => {
    e.preventDefault();
    const f = [...(e.dataTransfer?.files || [])].find(x => /audio|\.(wav|mp3|m4a|aiff?|flac|ogg)$/i.test(x.type + x.name));
    if (f) loadFile(f);
    else {
      const proj = [...(e.dataTransfer?.files || [])].find(x => x.name.endsWith('.modsampler'));
      if (proj) openProject(proj);
    }
  });
  buildFx();
}
function paintChop() {
  $('chopHits').setAttribute('aria-pressed', chopMode === 'hits');
  $('chopEven').setAttribute('aria-pressed', chopMode === 'even');
  $('chopCountWrap').hidden = chopMode !== 'even';
  $('chopSensWrap').hidden = chopMode !== 'hits';
  paintSound();
}

async function normalizePad() {
  const pad = sel(), s = soundOf(pad);
  const [st, en] = regionOf(pad, s.channels[0].length);
  const part = normalize(slice(s, st, en));
  await placeSound(P.selected, part, { name: pad.name, keepFx: true, root: pad.root, fine: pad.fine });
  say('Normalized ' + pad.name + '.');
}

// A new sound for a pad: stored in this browser, and the pad points at it.
async function placeSound(i, sound, { name, keepFx = false, root, fine = 0 } = {}) {
  const id = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  // The app's free tier plays a recording but does not keep it: it is gone when the app closes.
  if (isUnlocked()) await store.saveAudio(id, sound);
  const key = 'user:' + id;
  sounds.set(key, sound);
  buffers.set(key, toBuffer(sound));
  await nativeLoad(key, sound);
  const old = P.pads[i];
  P.pads[i] = { ...(keepFx ? old : blankPad()), name, src: { user: id }, start: 0, end: null, root: root ?? 60, fine };
  syncStrip(i);
  changed();
  gc();
  paintAll();
}
function tuned(sound, fallback = 60) {
  const p = sound.channels[0].length / sound.rate < 12 ? detectPitch(sound) : null;
  return p && p.midi >= 24 && p.midi <= 96 ? { root: p.midi, fine: -p.cents, pitched: true } : { root: fallback, fine: 0, pitched: false };
}

async function loadFile(file) {
  try {
    say('Loading ' + file.name + '...');
    const buf = await audio().decodeAudioData(await file.arrayBuffer());
    let sound = fromBuffer(buf);
    let note = '';
    if (buf.duration > MAX_FILE) { sound = slice(sound, 0, Math.round(MAX_FILE * buf.sampleRate)); note = ' The first 60 seconds were kept.'; }
    sound = { rate: sound.rate, channels: sound.channels.slice(0, 2).map(c => Float32Array.from(c)) };
    const clean = tidy(sound) || sound;
    const t = tuned(clean);
    const name = file.name.replace(/\.[^.]+$/, '').slice(0, 24);
    await placeSound(P.selected, clean, { name, root: t.root, fine: t.fine });
    say('Loaded ' + name + (t.pitched ? ', root ' + noteName(t.root) : '') + '.' + note);
    wake().then(() => trigger(P.selected));
  } catch (e) {
    say('That file could not be read as audio.', true);
  }
}

async function chop() {
  const pad = sel(), s = soundOf(pad);
  const [st, en] = regionOf(pad, s.channels[0].length);
  const bank = P.selected < 16 ? 1 : 0;
  if (bank === 1 && !isUnlocked()) return offerUnlock('Chopping puts the slices on bank B, which comes with the unlock.');
  let cuts = regions(chopMarkers(), st, en);
  if (NATIVE) {
    // The player finds the hits itself, from the samples it plays (the same cuts, to the frame).
    try {
      const r = await sampler('chop', { key: keyOf(pad), start: st, end: en, mode: chopMode, count: Number($('chopCount').value), sensitivity: Number($('chopSens').value) });
      cuts = regions(r.cuts.map(Number), st, en);
      chop.native = cuts.length;
    } catch {}
  }
  const targets = cuts.map((_, k) => bank * 16 + k);
  const go = () => {
    const src = { ...pad };
    cuts.forEach(([a, b], k) => {
      P.pads[targets[k]] = { ...src, name: (src.name || 'Slice').slice(0, 18) + ' ' + (k + 1), start: a, end: b, mono: false, mode: 'oneshot', mute: false, solo: false };
      syncStrip(targets[k]);
    });
    const secs = (en - st) / s.rate;
    const fit = fitTempo(secs);
    if ($('chopTempo').checked && fit) setTempo(fit.bpm);
    if ($('chopPattern').checked) {
      const bars = fit && $('chopTempo').checked ? Math.min(4, fit.bars) : P.patterns[P.pattern].bars;
      P.patterns[P.pattern] = seq.sliceRun(targets, cuts.map(([a]) => (a - st) / (en - st)), bars);
    }
    P.bank = bank;
    P.selected = targets[0];
    changed();
    setView('pads');
    paintAll();
    say(cuts.length + ' slices on bank ' + (bank ? 'B' : 'A') + '. Press play to hear them in order.');
  };
  const busy = P.pads.slice(bank * 16, bank * 16 + 16).some(p => p.src);
  if (busy) ask('Replace bank ' + (bank ? 'B' : 'A') + '?', 'The slices go onto pads ' + (bank ? 'B' : 'A') + '1 to ' + (bank ? 'B' : 'A') + cuts.length + ', replacing what is there.', 'Chop', go);
  else go();
}

// ---------- library ----------
let libCat = 'Drums';
function openLibrary() {
  const tabs = $('libTabs');
  if (!tabs.children.length) {
    for (const c of CATEGORIES) {
      const b = document.createElement('button');
      b.textContent = c;
      b.onclick = () => { libCat = c; paintLibrary(); };
      tabs.append(b);
    }
  }
  paintLibrary();
  $('libDlg').showModal();
}
function paintLibrary() {
  [...$('libTabs').children].forEach(b => b.setAttribute('aria-pressed', b.textContent === libCat));
  const list = $('libList');
  list.innerHTML = '';
  for (const s of LIBRARY.filter(x => x.cat === libCat)) {
    const b = document.createElement('button');
    b.innerHTML = `<span></span><small></small>`;
    b.firstChild.textContent = s.name;
    b.lastChild.textContent = s.kit || (s.root ? noteName(s.root) : s.cat === 'Loops' ? 'Loop' : '');
    b.classList.toggle('primary', sel().src?.lib === s.file);
    b.onclick = async () => {
      await wake();
      const old = P.pads[P.selected];
      P.pads[P.selected] = { ...libraryPad(s.file), ...(old.src ? { gain: old.gain, pan: old.pan, delay: old.delay, reverb: old.reverb } : {}) };
      if (s.cat === 'Loops' || /hat/i.test(s.name)) P.pads[P.selected].mono = true;
      syncStrip(P.selected);
      changed();
      try { await ensure('lib:' + s.file); } catch (e) { say(e.message, true); }
      gc();
      paintAll();
      paintLibrary();
      trigger(P.selected);
    };
    list.append(b);
  }
}

// ---------- recording ----------
let recSource = 'mic', rec = null;
function openRecorder() {
  $('recPad').textContent = padLabel(P.selected);
  paintRecorder();
  $('recDlg').showModal();
}
function paintRecorder() {
  $('srcMic').setAttribute('aria-pressed', recSource === 'mic');
  $('srcApp').setAttribute('aria-pressed', recSource === 'app');
  const on = !!rec;
  $('recGo').classList.toggle('on', on);
  $('recGo').querySelector('span').textContent = on ? 'Stop' : 'Record';
  $('srcMic').disabled = $('srcApp').disabled = on;
  $('recWait').disabled = on;
}
async function captureNode() {
  await wake();
  if (!capture) {
    await ctx.audioWorklet.addModule('./capture.js');
    capture = new AudioWorkletNode(ctx, 'modsampler-capture', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 2, channelCountMode: 'explicit' });
    captureSink = ctx.createGain();
    captureSink.gain.value = 0;
    capture.connect(captureSink).connect(ctx.destination);
    capture.port.onmessage = ({ data }) => {
      if (data.type === 'level') $('recMeter').value = Math.min(1, Math.sqrt(data.level));
      else if (data.type === 'heard' && rec) { rec.heardAt = ctx.currentTime; $('recState').textContent = 'Recording. Tap Stop when you are done.'; }
      else if (data.type === 'data' && rec) { rec.left.push(data.left); rec.right.push(data.right); rec.frames += data.left.length; }
      else if (data.type === 'done' && rec) finishRecording();
    };
  }
  return capture;
}
async function startRecording() {
  if (rec) return;
  const token = {};
  rec = { token, left: [], right: [], frames: 0, source: recSource };
  paintRecorder();
  if (NATIVE) return startNativeRecording(token);
  try {
    if (!globalThis.AudioWorkletNode) throw new Error('Recording needs a current browser on a secure connection.');
    const node = await captureNode();
    if (recSource === 'mic') {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access needs a secure connection.');
      $('recState').textContent = 'Allow the microphone to continue.';
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (rec?.token !== token) { stream.getTracks().forEach(t => t.stop()); return; }
      rec.stream = stream;
      rec.input = ctx.createMediaStreamSource(stream);
    } else {
      rec.input = engine.out;
    }
    rec.input.connect(node);
    node.port.postMessage({ type: 'start', wait: $('recWait').checked, threshold: recSource === 'mic' ? 0.03 : 0.002 });
    rec.began = ctx.currentTime;
    $('recState').textContent = $('recWait').checked ? (recSource === 'mic' ? 'Waiting for sound. Play or sing.' : 'Waiting for sound. Play the pads, keys or a pattern.') : 'Recording. Tap Stop when you are done.';
    rec.limit = setInterval(() => {
      if (rec && rec.frames / ctx.sampleRate >= MAX_RECORD) stopRecording();
    }, 200);
  } catch (e) {
    endInput();
    rec = null;
    paintRecorder();
    $('recState').textContent = e.name === 'NotAllowedError' ? 'Microphone access was refused. Allow it in the browser settings to record.' : e.message;
  }
}
function stopRecording() {
  if (!rec || rec.stopping) return;
  rec.stopping = true;
  if (rec.native) return stopNativeRecording();
  capture?.port.postMessage({ type: 'stop' });
}
// In the app: the microphone is ModEngine's native input, "This app" is the native player's own
// output. Both are drained every 100 ms; silence before the first sound is cut afterwards by tidy().
async function startNativeRecording(token) {
  const mic = recSource === 'mic';
  try {
    await wake();
    if (mic) {
      $('recState').textContent = 'Allow the microphone to continue.';
      const perm = await call('ModEngine', 'micPermission');
      if (!perm.granted) throw new Error('Microphone access is off. Turn it on for mõdSämpler in Settings to record.');
    }
    if (rec?.token !== token) return;
    const r = mic ? await call('ModEngine', 'micStart') : await sampler('resampleStart');
    rec.native = true;
    rec.rate = r.sampleRate;
    rec.began = now();
    $('recState').textContent = 'Recording. Tap Stop when you are done.';
    const read = async () => {
      const d = mic ? await call('ModEngine', 'micRead') : await sampler('resampleRead');
      if (!rec || rec.token !== token) return;
      const frames = d.frames | 0;
      if (frames) {
        const [l, r2] = fromB64(d.data, frames, 2);
        rec.left.push(l); rec.right.push(r2); rec.frames += frames;
        rec.rate = d.sampleRate || rec.rate;
        let pk = 0;
        for (let i = 0; i < frames; i++) pk = Math.max(pk, Math.abs(l[i]));
        $('recMeter').value = Math.min(1, Math.sqrt(pk));
      }
      if (rec.frames / rec.rate >= MAX_RECORD) stopRecording();
    };
    rec.read = read;
    rec.limit = setInterval(() => { read().catch(() => {}); }, 100);
  } catch (e) {
    rec = null;
    paintRecorder();
    $('recState').textContent = e.message;
  }
}
async function stopNativeRecording() {
  const r = rec;
  clearInterval(r.limit);
  try { await r.read(); } catch {}
  await (r.source === 'mic' ? call('ModEngine', 'micStop') : sampler('resampleStop')).catch(() => {});
  finishRecording();
}
function endInput() {
  if (!rec) return;
  clearInterval(rec.limit);
  if (rec.native && !rec.stopping) (rec.source === 'mic' ? call('ModEngine', 'micStop') : sampler('resampleStop')).catch(() => {});
  try { rec.input?.disconnect(capture); } catch {}
  rec.stream?.getTracks().forEach(t => t.stop());
}
async function finishRecording() {
  const r = rec;
  endInput();
  rec = null;
  paintRecorder();
  $('recMeter').value = 0;
  if (!r.frames) { $('recState').textContent = 'Nothing was heard. Try again, or turn off "Start when I play".'; return; }
  const join = list => { const out = new Float32Array(r.frames); let at = 0; for (const b of list) { out.set(b, at); at += b.length; } return out; };
  const stereo = r.source === 'app';
  let sound = { rate: r.rate || ctx.sampleRate, channels: stereo ? [join(r.left), join(r.right)] : [join(r.left)] };
  if (sound.channels[0].length > MAX_RECORD * sound.rate) sound = slice(sound, 0, MAX_RECORD * sound.rate);
  const clean = tidy(sound);
  if (!clean) { $('recState').textContent = 'That take was silent. Check the input and try again.'; return; }
  const t = tuned(clean);
  const word = r.source === 'app' ? 'Resample' : 'Recording';
  const used = P.pads.map(p => p.name.match(new RegExp('^' + word + ' (\\d+)$'))?.[1]).filter(Boolean).map(Number);
  const name = word + ' ' + (Math.max(0, ...used) + 1);
  await placeSound(P.selected, clean, { name, root: t.root, fine: t.fine });
  $('recDlg').close();
  say(name + ' is on ' + padLabel(P.selected) + (t.pitched ? ', tuned to ' + noteName(t.root) : '') + '.');
  trigger(P.selected);
}
function setupRecorder() {
  $('srcMic').onclick = () => { recSource = 'mic'; paintRecorder(); };
  $('srcApp').onclick = () => { recSource = 'app'; paintRecorder(); };
  $('recGo').onclick = () => rec ? stopRecording() : startRecording();
  $('recDlg').addEventListener('close', () => {
    if (rec && !rec.stopping) {
      // Closing the sheet cancels the take and lets go of the microphone.
      const r = rec;
      endInput();
      rec = null;
      if (r.input) capture?.port.postMessage({ type: 'stop' });
      clearInterval(r.limit);
      paintRecorder();
    }
  });
}

// ---------- mix ----------
const MASTER = [
  ['delayFeedback', 'Delay feedback', 0, 0.9, 0.01, v => Math.round(v * 100) + '%'],
  ['delayTone', 'Delay tone', 0, 1, 0.01, v => Math.round(v * 100) + '%'],
  ['reverbSize', 'Reverb size', 0, 1, 0.01, v => Math.round(v * 100) + '%'],
  ['reverbLevel', 'Reverb level', 0, 1.5, 0.01, v => Math.round(v * 100) + '%'],
  ['comp', 'Compressor', 0, 1, 0.01, v => Math.round(v * 100) + '%'],
  ['volume', 'Volume', 0, 1.2, 0.01, v => Math.round(v * 100) + '%'],
];
function buildMix() {
  const box = $('master');
  box.append(choice('Delay time', [['16', '1/16'], ['8', '1/8'], ['8d', '1/8 dotted'], ['4', '1/4'], ['4d', '1/4 dotted']], v => { P.mix.delayTime = v; engine?.setMix(P.mix, P.bpm); changed(); paintMix(); }));
  box.lastChild.dataset.key = 'delayTime';
  for (const [key, label, min, max, step] of MASTER) {
    const el = slider(label, min, max, step, v => { P.mix[key] = v; engine?.setMix(P.mix, P.bpm); changed(); paintMix(); });
    el.dataset.key = key;
    box.append(el);
  }
  $('wavPad').onclick = savePadWav;
  $('wavPattern').onclick = savePatternWav;
  $('wavSong').onclick = saveSongWav;
  $('saveProj').onclick = saveProjectFile;
  if (NATIVE) {
    $('shareProj').hidden = false;
    $('shareProj').onclick = shareProjectFile;
    $('openProj').onclick = async () => {
      try {
        const d = await sampler('projectOpen');
        if (d && d.data) await openProjectBytes(b64ToBytes(d.data).buffer, d.name);
      } catch (e) { say(e.message || 'That project could not be opened.', true); }
    };
    $('linkRow').hidden = false;
    $('linkBtn').onclick = async () => { try { paintLink(await sampler('linkSettings')); } catch {} };
    $('keepNote').textContent = 'Save project keeps it in Files (On My iPhone or iPad, mõdSämpler), recordings included; Share sends it by AirDrop or Messages. Opening a .modsampler file from Files opens it here.';
  } else
  $('openProj').onclick = () => $('projIn').click();
  $('projIn').onchange = () => { const f = $('projIn').files[0]; $('projIn').value = ''; if (f) openProject(f); };
  $('newProj').onclick = () => ask('Start a new project?', 'This clears your pads, patterns and recordings from this ' + (NATIVE ? 'app' : 'browser') + '. Save a project file first to keep them.', 'New project', async () => {
    stop();
    await store.clearAll();
    P = defaultProject();
    projectName = '';
    sounds.clear(); buffers.clear();
    engine?.setMix(P.mix, P.bpm);
    syncStrips();
    await loadAll();
    say('New project.');
  });
  const connect = setupMidi({
    pad: (k, vel) => wake().then(() => { const i = P.bank * 16 + k; recordNote(i, P.pads[i].root, vel, trigger(i, { vel })); }),
    noteOn: (n, vel) => noteOn(n, vel),
    noteOff,
    status: (text, ok) => { $('midiStatus').textContent = text; if (ok) $('midiBtn').hidden = true; },
  });
  if (connect) $('midiBtn').onclick = connect; else $('midiBtn').hidden = true;
}
function paintMix() {
  for (const el of $('master').children) {
    const key = el.dataset.key;
    const def = MASTER.find(f => f[0] === key);
    if (def) {
      const input = el.querySelector('input');
      if (document.activeElement !== input) input.value = P.mix[key];
      el.querySelector('output').textContent = def[5](P.mix[key]);
    } else for (const b of el.querySelectorAll('button')) b.setAttribute('aria-pressed', JSON.stringify(P.mix[key]) === b.dataset.value);
  }
  $('mixBank').textContent = P.bank ? 'B' : 'A';
  const box = $('levels');
  if (box.children.length !== 16) {
    box.innerHTML = '';
    for (let k = 0; k < 16; k++) {
      const row = document.createElement('div');
      row.className = 'lvl';
      row.innerHTML = '<span></span><input type="range" min="0" max="1.5" step="0.01"><button class="mute">Mute</button><button class="solo">Solo</button>';
      const idx = () => P.bank * 16 + k;
      row.querySelector('input').oninput = e => { P.pads[idx()].gain = Number(e.target.value); syncStrip(idx()); changed(); };
      row.querySelector('.mute').onclick = () => { const p = P.pads[idx()]; p.mute = !p.mute; syncStrip(idx()); changed(); paintMix(); paintPads(); };
      row.querySelector('.solo').onclick = () => { const p = P.pads[idx()]; p.solo = !p.solo; syncStrips(); changed(); paintMix(); };
      box.append(row);
    }
  }
  [...box.children].forEach((row, k) => {
    const i = P.bank * 16 + k, pad = P.pads[i];
    row.style.setProperty('--c', colorOf(i));
    row.querySelector('span').textContent = padLabel(i) + ' ' + (pad.src ? pad.name : '');
    const input = row.querySelector('input');
    if (document.activeElement !== input) input.value = pad.gain;
    input.setAttribute('aria-label', padLabel(i) + ' level');
    row.querySelector('.mute').setAttribute('aria-pressed', pad.mute);
    row.querySelector('.solo').setAttribute('aria-pressed', pad.solo);
    row.querySelectorAll('input,button').forEach(x => { x.disabled = !pad.src; });
  });
}

// ---------- exports ----------
function download(data, name, type) {
  if (NATIVE) {
    // WKWebView has no downloads: the share sheet (Save to Files, AirDrop), or a save panel on a Mac.
    call('ModEngine', 'shareFile', { name, data: bytesToB64(data) }).catch(e => say(e.message || 'Could not share the file.', true));
    return;
  }
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
const fileSafe = s => (s || 'sound').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-').toLowerCase() || 'sound';

function savePadWav() {
  if (!isUnlocked()) return offerUnlock('Saving WAVs comes with the unlock.');
  const pad = sel(), s = soundOf(pad);
  if (!s) return say('The selected pad is empty.', true);
  const [st, en] = regionOf(pad, s.channels[0].length);
  let part = slice(s, st, en);
  if (pad.reverse) part = reverse(part);
  const ch = part.channels.map(c => c.map(v => v * pad.gain));
  download(encodeWav(ch.length === 1 ? [ch[0], ch[0]] : ch, part.rate), 'modsampler-' + fileSafe(pad.name) + '.wav', 'audio/wav');
  say('Saved ' + pad.name + ' as a WAV.');
}
async function renderEvents(events, seconds, tail) {
  await Promise.allSettled(P.pads.map(p => ensure(keyOf(p))));
  const bufs = P.pads.map(p => buffers.get(keyOf(p)));
  return render({ pads: P.pads, buffers: bufs, mix: P.mix, bpm: P.bpm, events, seconds, tail, rate: audio().sampleRate });
}
const rootOf = i => P.pads[i].root;
async function savePatternWav() {
  if (!isUnlocked()) return offerUnlock('Saving WAVs comes with the unlock.');
  const pat = P.patterns[P.pattern];
  if (!pat.notes.length) return say('Pattern ' + (P.pattern + 1) + ' is empty.', true);
  say('Rendering pattern ' + (P.pattern + 1) + '...');
  const len = seq.patternSeconds(pat, P.bpm);
  // Render two passes and keep the second, so the delay and reverb from the end wrap into the start and it loops cleanly.
  const events = [...seq.patternEvents(pat, { bpm: P.bpm, swing: P.swing, rootOf }), ...seq.patternEvents(pat, { bpm: P.bpm, swing: P.swing, offset: len, rootOf })];
  const [l, r] = await renderEvents(events, len * 2, 0);
  const n = Math.round(len * ctx.sampleRate);
  download(encodeWav([l.slice(l.length - n), r.slice(r.length - n)], ctx.sampleRate), 'modsampler-pattern-' + (P.pattern + 1) + '.wav', 'audio/wav');
  say('Saved pattern ' + (P.pattern + 1) + ' as a WAV loop.');
}
async function saveSongWav() {
  if (!isUnlocked()) return offerUnlock('Saving WAVs comes with the unlock.');
  const { events, seconds } = seq.songEvents(P.patterns, P.song, { bpm: P.bpm, swing: P.swing, rootOf });
  if (!events.length) return say('The song has no notes yet.', true);
  say('Rendering the song...');
  const [l, r] = await renderEvents(events, seconds, 4);
  const end = tailEnd([l, r], ctx.sampleRate, Math.round(seconds * ctx.sampleRate));
  download(encodeWav([l.slice(0, end), r.slice(0, end)], ctx.sampleRate), 'modsampler-song.wav', 'audio/wav');
  say('Saved the song as a WAV.');
}

async function packProject() {
  const ids = userAudio(P);
  const audioMap = {};
  for (const id of ids) {
    const s = sounds.get('user:' + id) || await store.loadAudio(id);
    if (s) audioMap[id] = s;
  }
  return pack(P, audioMap);
}
// The project's name in the app: the file it was opened from or last saved as.
let projectName = '';
async function saveProjectFile() {
  if (!isUnlocked()) return offerUnlock('Saving projects comes with the unlock.');
  if (NATIVE) {
    try {
      const r = await sampler('projectSave', { name: projectName || 'Project', data: bytesToB64(await packProject()), inPlace: true });
      projectName = r.name;
      saveProjectFile.last = r;
      say('Saved ' + r.name + ' (' + r.where + ').');
    } catch (e) { say(e.message || 'The project was not saved.', true); }
    return;
  }
  download(await packProject(), 'project.modsampler', 'application/octet-stream');
  say('Saved the project file.');
}
async function shareProjectFile() {
  if (!isUnlocked()) return offerUnlock('Sharing projects comes with the unlock.');
  try { await sampler('projectShare', { name: projectName || 'Project', data: bytesToB64(await packProject()) }); } catch (e) { say(e.message || 'Could not share the project.', true); }
}
async function openProject(file) {
  return openProjectBytes(await file.arrayBuffer(), file.name);
}
async function openProjectBytes(bytes, name) {
  try {
    const { project, audio: list } = unpack(bytes);
    stop();
    for (const [id, s] of Object.entries(list)) {
      if (isUnlocked()) await store.saveAudio(id, s);
      sounds.set('user:' + id, s);
      buffers.set('user:' + id, toBuffer(s));
      await nativeLoad('user:' + id, s);
    }
    if (!isUnlocked()) { project.bank = 0; project.selected = Math.min(project.selected, 15); }
    P = project;
    engine?.setMix(P.mix, P.bpm);
    syncStrips();
    changed();
    await loadAll();
    gc();
    projectName = String(name || '').replace(/\.modsampler$/i, '');
    openProjectBytes.last = { name: projectName, pads: P.pads.filter(p => p.src).length };
    say('Opened ' + (projectName || 'the project') + '.');
  } catch (e) {
    say(e.message.startsWith('This is not') ? e.message : 'That project file could not be opened.', true);
  }
}

// Recordings nothing points at any more are removed from this browser.
async function gc() {
  try {
    const used = new Set(userAudio(P));
    for (const id of await store.audioIds()) if (!used.has(id)) {
      await store.deleteAudio(id);
      if (NATIVE) sampler('drop', { key: 'user:' + id }).catch(() => {});
      sounds.delete('user:' + id);
      buffers.delete('user:' + id);
    }
  } catch {}
}

// ---------- the app: unlock, Ableton Link ----------
// The app's free tier: bank A, every factory sound, the sequencer and effects, and recording to
// try (a recording plays but is not kept). The unlock adds bank B (so chopping, whose slices land
// there), keeping recordings, and saving projects and WAVs. On modriff.com the page
// has the same limits (assets/web-free.js), and the sheet offers the app.
function offerUnlock(why) {
  if (!NATIVE) return window.ModFree.offer(why.replace(/the unlock/, 'the app'));
  $('unlockWhy').textContent = why || '';
  paintUnlock();
  $('unlockDlg').showModal();
}
function paintUnlock() {
  const open = isUnlocked();
  $('unlockBtn').hidden = !NATIVE || open;
  const price = unlockPrice();
  $('unlockBuy').querySelector('span').textContent = open ? 'Unlocked' : price ? 'Unlock for ' + price : 'Unlock';
  $('unlockBuy').disabled = open;
}
function setupUnlock() {
  if (!NATIVE) return;
  // Links leave for the site: the app holds this page alone.
  document.querySelectorAll('a[href^="../"]').forEach(a => { a.href = 'https://modriff.com/' + a.getAttribute('href').slice(3); });
  $('keepHelp').textContent = 'Work saves itself in the app.';
  $('unlockBtn').onclick = () => offerUnlock('');
  $('unlockBuy').onclick = async () => {
    $('unlockBuy').disabled = true;
    try {
      const s = await buyUnlock();
      if (s.error) say(s.error === 'unavailable' ? 'The App Store did not answer. Try again in a moment.' : 'The purchase did not go through.', true);
      else if (s.pending) say('Waiting for approval. mõdSämpler unlocks when it is approved.');
    } catch { say('The purchase did not go through.', true); }
    paintUnlock();
    if (isUnlocked()) { $('unlockDlg').close(); say('Unlocked. Thank you.'); }
  };
  $('unlockRestore').onclick = async () => {
    try { await restoreUnlock(); } catch {}
    paintUnlock();
    say(isUnlocked() ? 'Your purchase is restored.' : 'No purchase was found for this Apple account.', !isUnlocked());
    if (isUnlocked()) $('unlockDlg').close();
  };
  onUnlockChange(() => { paintUnlock(); keepAfterUnlock(); });
  billingStatus();
}
// Bought while recordings were on the pads: keep them now.
async function keepAfterUnlock() {
  if (!isUnlocked()) return;
  for (const id of userAudio(P)) {
    const s = sounds.get('user:' + id);
    if (s) try { await store.saveAudio(id, s); } catch {}
  }
  changed();
}
// Free tier on launch: recordings were not kept, so pads that pointed at one are emptied, and
// the page opens on bank A.
async function dropUnkept() {
  if (isUnlocked()) return;
  for (let i = 0; i < PADS; i++) {
    const id = P.pads[i].src?.user;
    if (id && !sounds.has('user:' + id) && !(await store.loadAudio(id).catch(() => null))) P.pads[i] = blankPad();
  }
  P.bank = 0;
  P.selected = Math.min(P.selected, 15);
}
// Ableton's licence asks for exactly this: the row says "Ableton Link" and Enabled or Disabled,
// and opens their own pane.
function paintLink(p) {
  if (!NATIVE || !p) return;
  const on = !!(p.linkEnabled ?? p.enabled);
  const peers = p.linkPeers ?? p.peers ?? 0;
  const text = on ? 'Enabled' + (peers ? ' · ' + peers + (peers === 1 ? ' app' : ' apps') : '') : 'Disabled';
  if ($('linkState').textContent !== text) $('linkState').textContent = text;
}
// The project the app was opened with (Files, AirDrop), and any that arrives while it runs.
async function nativeDocuments() {
  if (!NATIVE) return;
  listen('ModSampler', 'document', d => { if (d && d.data) openProjectBytes(b64ToBytes(d.data).buffer, d.name); });
  try {
    const d = await sampler('pendingDocument');
    if (d && d.data) await openProjectBytes(b64ToBytes(d.data).buffer, d.name);
  } catch {}
}

// ---------- dialogs, views ----------
function ask(title, text, yes, then) {
  $('askTitle').textContent = title;
  $('askText').textContent = text;
  $('askYes').textContent = yes;
  $('askYes').onclick = () => { $('askDlg').close(); then(); };
  $('askDlg').showModal();
}
function setView(v) {
  view = v;
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === v));
  for (const name of ['pads', 'sound', 'seq', 'mix']) $('view-' + name).hidden = name !== v;
  $('keyboard').hidden = v === 'seq' || v === 'mix';
  paintAll();
}
function paintAll() {
  paintTransport();
  paintPads();
  paintKeys();
  if (view === 'sound') paintSound();
  if (view === 'seq') paintSteps();
  if (view === 'mix') paintMix();
}

function setup() {
  document.querySelectorAll('[data-view]').forEach(b => { b.onclick = () => setView(b.dataset.view); });
  document.querySelectorAll('[data-bank]').forEach(b => {
    b.onclick = () => {
      if (Number(b.dataset.bank) === 1 && !isUnlocked()) return offerUnlock('Bank B, sixteen more pads, comes with the unlock.');
      P.bank = Number(b.dataset.bank); P.selected = P.bank * 16 + (P.selected % 16); changed(); paintAll();
    };
  });
  document.querySelectorAll('[data-bars]').forEach(b => {
    b.onclick = () => { P.patterns[P.pattern] = seq.resize(P.patterns[P.pattern], Number(b.dataset.bars)); changed(); paintSteps(); };
  });
  document.querySelectorAll('dialog [data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
  $('helpBtn').onclick = () => $('helpDlg').showModal();
  $('swing').oninput = () => { P.swing = Number($('swing').value); changed(); };
  $('clearPat').onclick = () => ask('Clear pattern ' + (P.pattern + 1) + '?', 'Every step in this pattern is removed.', 'Clear', () => { P.patterns[P.pattern] = { ...P.patterns[P.pattern], notes: [] }; changed(); paintSteps(); });
  $('copyPat').onclick = () => {
    const to = (P.pattern + 1) % PATTERNS;
    const go = () => { P.patterns[to] = structuredClone(P.patterns[P.pattern]); P.pattern = to; changed(); paintAll(); say('Copied to pattern ' + (to + 1) + '.'); };
    if (P.patterns[to].notes.length) ask('Replace pattern ' + (to + 1) + '?', 'Pattern ' + (to + 1) + ' already has steps.', 'Replace', go); else go();
  };
  $('addChain').onclick = () => { if (P.song.length < 64) { P.song.push(P.pattern); changed(); paintSteps(); } };
  $('clearChain').onclick = () => { P.song = [P.pattern]; changed(); paintSteps(); };
  buildGrid();
  buildKeys();
  setupKeys();
  buildSteps();
  buildTransport();
  setupSound();
  setupRecorder();
  buildMix();
  setupUnlock();
  // Unlock audio on the first touch anywhere, so the first pad hit is not lost on phones.
  addEventListener('pointerdown', () => { wake().catch(() => {}); }, { once: true, capture: true });
  requestAnimationFrame(frame);
}

async function boot() {
  setup();
  try {
    const saved = await store.loadProject();
    if (saved) P = upgrade(saved);
  } catch {
    say('This browser cannot store work, so nothing will be kept after you leave.', true);
  }
  if (NATIVE || window.ModFree) await dropUnkept();
  audio();
  engine.setMix(P.mix, P.bpm);
  syncStrips();
  syncSeq();
  setView('pads');
  paintUnlock();
  await loadAll();
  gc();
  window.modsampler = { get project() { return P; }, engine: () => engine, buffers, sounds, start, stop };
  if (NATIVE) {
    await nativeDocuments();
    // What the app's debug self-test drives (ios/apps/modsampler, AppViewController): the same
    // functions the buttons call. Object.assign would read the getters once and freeze them at their first values.
    Object.defineProperties(window.modsampler, Object.getOwnPropertyDescriptors({
      native: true, unlocked: isUnlocked, debugUnlock: () => { const ok = debugUnlock(); paintUnlock(); return ok; },
      select, trigger, setBank: b => document.querySelector('[data-bank="' + b + '"]').click(),
      get bank() { return P.bank; }, setSource: s => { recSource = s; }, startRecording, stopRecording,
      get recording() { return !!rec; }, chop: () => chop(), get chopNative() { return chop.native || 0; },
      saveProject: name => { projectName = name; return saveProjectFile(); }, get saved() { return saveProjectFile.last; },
      get opened() { return openProjectBytes.last; }, newProject: () => { P = defaultProject(); projectName = ''; syncStrips(); syncSeq(); return loadAll(); },
      soundOf: i => sounds.get(keyOf(P.pads[i])), position: () => sampler('position'),
    }));
  }
}
boot();
