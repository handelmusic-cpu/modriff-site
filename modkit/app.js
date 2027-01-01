// mõdKït's page: it holds the project, draws it and sends it to the player (engine.js). It never makes a sound
// itself, and it never decides when a hit happened: what you play is timed by the player and read back (onHits).
import { Roll } from './roll.js';
import { Steps } from './steps.js';
import { RATES, DIRS, MAX_STEPS, laneOf, stepsOf, isPlain, makeLane, dropLane, settle, flat, hasHits, placeIn, timeOf } from './lanes.js';
import { Wave } from './wave.js';
import { setupMidi } from './midi.js';
import { Keys, SPAN, typedKey, lowest } from './keys.js';
import * as store from './store.js';
import * as N from './notes.js';
import { T16, BEAT, BAR, GRIDS, clipTicks } from './notes.js';
import { CATEGORIES, LIBRARY, byFile } from './library.js';
import { PACKS, KITS, kitById, packById, packOf } from './packs.js';
import * as shop from './shop.js';
import { makeHitPanel } from './hitpanel.js';
import { PADS, CLIPS, MAX_KITS, OTHER_KITS, blankPad, libraryPad, padsFor, putKit, removeKit, kitTitle, kitHeard, layBeat, newProject, upgrade, userAudio, pack, unpack } from './project.js';
import { GROOVES } from './grooves-list.js';
import { STYLES, grooveFrom, seats, layGroove, shelf } from './grooves.js';
import { OP, EV, DELAY_BEATS, stepOf, packPads, packMix, packSeq } from './wire.js';
import { makePlayer, renderWav } from './engine.js';
import { NATIVE, call, kit as native, listen, bytesToB64, b64ToBytes } from './native.js';
import { noteName, levelGain, tidy, detectPitch, onsets, evenCuts, regions, fitTempo, encodeWav, slice, reverse, normalize } from './dsp.js';

const $ = id => document.getElementById(id);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const COLORS = ['#ff5a5f', '#ff9a3c', '#ffd23f', '#5fdc6a', '#2ad4c8', '#4aa5ff', '#bd7dff'];
const SCALES = { 'Every note': [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], Major: [0, 2, 4, 5, 7, 9, 11], Minor: [0, 2, 3, 5, 7, 8, 10], 'Minor, 5 notes': [0, 3, 5, 7, 10], 'Major, 5 notes': [0, 2, 4, 7, 9], Blues: [0, 3, 5, 6, 7, 10], Dorian: [0, 2, 3, 5, 7, 9, 10] };
const MAX_RECORD = 60;

let P = newProject();
let view = 'pads', padMode = 'pads', octave = 0, repeating = false, rate = '1/16', recording = false, fileName = '';
const stored = () => { try { return JSON.parse(localStorage.getItem('modkit-prefs') || '{}'); } catch { return {}; } };   // storage may be shut off
const prefs = { snap: true, touchVel: true, scale: 'Minor', ...stored() };
const savePrefs = () => { try { localStorage.setItem('modkit-prefs', JSON.stringify(prefs)); } catch {} };

let sayTimer;
function say(text) {
  clearTimeout(sayTimer);
  $('status').textContent = text;
  $('status').classList.add('show');
  sayTimer = setTimeout(() => $('status').classList.remove('show'), 1500 + text.length * 45);
}

// ---------- the player ----------
let ctx, player, starting;
let pos = { playing: false, clip: 0, beat: 0, tempo: 90, songPos: 0, hits: [], at: 0 };
function start() {
  return (starting ||= (async () => {
    session('playback');
    ctx = new AudioContext({ latencyHint: 'interactive' });   // in the app it only decodes files
    player = makePlayer(ctx);
    player.onposition = onPosition;
    await player.start();
    for (const [key, id] of ids) player.sound(id, sounds.get(key));
    dirty('pads', 'mix', 'seq');
  })());
}
// On an iPhone's browser, sound plays past the silent switch, and the microphone needs its own say. The app sets its own session.
function session(type) { try { if (!NATIVE && navigator.audioSession) navigator.audioSession.type = type; } catch {} }
// Browsers keep sound off until the first touch; the player is already loaded by then, so that touch is heard.
function wake() { if (ctx && !NATIVE && ctx.state !== 'running') ctx.resume(); kick(); }

// What changed goes to the player once, however many times it changed before the page next breathes.
const stale = new Set();
function dirty(...what) {
  if (!stale.size) queueMicrotask(flush);
  for (const w of what) stale.add(w);
}
function flush() {
  if (!player || (!NATIVE && !player.node)) return stale.clear();
  if (stale.has('mix')) player.send(OP.MIX, packMix(P.mix));
  if (stale.has('pads')) player.send(OP.PADS, packPads(P, playable));
  if (stale.has('seq')) player.send(OP.SEQ, packSeq({ ...P, click: prefs.click }));
  stale.clear();
}

// ---------- sounds ----------
const sounds = new Map(), ids = new Map(), loading = new Map();   // by key: the sound, its number in the player
let nextId = 1;
const keyOf = pad => (pad.src?.lib ? 'lib:' + pad.src.lib : pad.src?.user ? 'user:' + pad.src.user : null);
const idOf = pad => ids.get(keyOf(pad)) || 0;
// A pad from a pack that is neither bought nor being tried keeps its place and its settings, and is silent.
const locked = pad => !shop.isOpen(pad.pack);
const playable = pad => (locked(pad) ? 0 : idOf(pad));
const soundOf = pad => sounds.get(keyOf(pad));
const endOf = pad => pad.end ?? soundOf(pad)?.channels[0].length ?? 1;
function putSound(key, s) {
  sounds.set(key, s);
  if (!ids.has(key)) ids.set(key, nextId++);
  if (player && (NATIVE || player.node)) player.sound(ids.get(key), s);
}
async function decode(bytes) {
  const b = await ctx.decodeAudioData(bytes);
  return { rate: b.sampleRate, channels: Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, i) => b.getChannelData(i).slice()) };
}
function ensure(key) {
  if (!key || sounds.has(key)) return Promise.resolve();
  if (!loading.has(key)) loading.set(key, (async () => {
    if (key.startsWith('lib:')) {
      const file = key.slice(4), res = await fetch(file.startsWith('machines/') ? file : 'sounds/' + file);
      // The app serves its files with status 0, not 200; one that is really missing fails when it is decoded.
      if (!res.ok && !(NATIVE && res.status === 0)) throw new Error('A sound did not load. Check the connection and open the kit again.');
      const s = await decode(await res.arrayBuffer()), g = levelGain(s);   // files are kept as made; levels are evened out here
      for (const ch of s.channels) for (let i = 0; i < ch.length; i++) ch[i] *= g;
      putSound(key, s);
    } else {
      const s = await store.loadAudio(key.slice(5));
      if (!s) throw new Error('A recording is missing from this device.');
      putSound(key, s);
    }
  })().finally(() => loading.delete(key)));
  return loading.get(key);
}
async function loadAll() {
  const done = await Promise.allSettled([...new Set(P.pads.map(keyOf).filter(Boolean))].map(ensure));
  const bad = done.find(r => r.status === 'rejected');
  if (bad) say(bad.reason.message);
  dirty('pads');
  paint();
}

// ---------- changes, Undo, saving ----------
let past = [], future = [], lastTag = null, saveTimer;
const LIGHT = p => structuredClone(p);
// Call before a change. A drag passes one tag for all of its steps, so it undoes in one go.
function before(tag = null) {
  if (tag && tag === lastTag) return;
  past.push(LIGHT(P));
  if (past.length > 80) past.shift();
  future = [];
  lastTag = tag;
}
function after(...what) {
  dirty(...what);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 500);
  paint();
}
function save() { store.saveProject(P).catch(() => { if (!save.told) { save.told = true; say('This browser is not keeping your work. Save the project to keep it.'); } }); }
function step(from, to) {
  if (!from.length) return;
  to.push(LIGHT(P));
  const { clip, selected, bank } = P, many = P.kits.length;
  P = from.pop();
  Object.assign(P, { clip, selected, bank });   // Undo takes back the music, not where you are looking
  if (P.kits.length !== many) kitsMoved();
  lastTag = null;
  roll.sel.clear();
  after('pads', 'mix', 'seq');
  loadAll();
}
const editClip = (fn, tag) => { before(tag); fn(P.clips[P.clip]); after('seq'); };
const editPad = (change, tag, i = P.selected) => { before(tag && tag + i); Object.assign(P.pads[i], change); after('pads'); };

// ---------- playing ----------
const colorOf = i => COLORS[P.pads[i].c] || COLORS[5];
const tagOf = i => (i >> 4) + 1 + '-' + (i % 16 + 1);   // kit, then pad
const held = new Map();   // pad:note -> what the hit became, for its length
function hit(i, note = 0, vel = 0.9) {
  wake();
  if (!player) return;
  if (locked(P.pads[i])) return offerPack(P.pads[i].pack);
  if (repeating) player.event(EV.REPEAT, i, P.pads[i].root + note, vel, GRIDS[rate] / BEAT);
  else player.event(EV.ON, i, P.pads[i].root + note, vel);
}
function lift(i, note = 0) {
  if (!player) return;
  player.event(EV.REPEAT, i, P.pads[i].root + note, 0, 0);
  player.event(EV.OFF, i, P.pads[i].root + note);
}
// A sound for an edit, not a performance: it is neither recorded nor kept.
const previews = new Map();
function preview(i, note = 0, vel = 0.9) {
  if (pos.playing) return;
  wake();
  const id = i + ':' + note;
  previews.set(id, performance.now() + 400);
  if (locked(P.pads[i])) return;
  player?.event(EV.ON, i, P.pads[i].root + note, vel);
  setTimeout(() => player?.event(EV.OFF, i, P.pads[i].root + note), 220);
}
function togglePlay() {
  wake();
  if (pos.playing || pos.wanted) { player.event(EV.STOP); pos.playing = pos.wanted = false; setRec(false); }
  else { player.event(EV.PLAY); pos.wanted = true; }
  paintTransport();
}
function setRec(on) {
  recording = on;
  if (on && !pos.playing && !pos.wanted) togglePlay();
  paintTransport();
}

let kept = [];   // what was played and not recorded, until Keep or something else is played
function onPosition(p) {
  const was = pos;
  pos = { ...p, at: performance.now(), wanted: p.playing ? false : was.wanted && performance.now() - (was.since ||= performance.now()) < 1500, since: p.playing ? 0 : was.since };
  if (p.playing !== was.playing) paintTransport();
  if (p.clip !== was.clip || p.songPos !== was.songPos) { paintClips(); if (P.songMode) paintChain(); }
  if (p.linkEnabled) {
    if (Math.abs(p.tempo - P.bpm) > 0.05) { P.bpm = Math.round(p.tempo * 10) / 10; paintTransport(); }
  }
  if (NATIVE && p.linkEnabled !== was.linkEnabled) paintLink();
  for (const h of p.hits) onHit(h);
}
function onHit(h) {
  const pad = P.pads[h.pad], note = Math.round(h.note - pad.root), id = h.pad + ':' + note;
  if (previews.has(id)) { if (previews.get(id) > performance.now()) { if (h.on) glow(h.pad, note); else previews.delete(id); return; } previews.delete(id); }
  if (!h.on) {
    const was = held.get(id);
    held.delete(id);
    if (!was) return;
    const len = Math.max(6, Math.round((h.clock - was.clock) * BEAT));
    if (was.kept) was.kept.len = len;
    else if (pad.hold && len > T16) { was.note.len = len; after('seq'); }
    return;
  }
  glow(h.pad, note);
  // A repeat is the player's own and is on time; a finger follows what it hears, which is late by the latency.
  const late = repeating ? 0 : player.latency * pos.tempo / 60, beat = h.beat - late;
  if (recording && h.playing) {
    const clip = P.clips[h.clip], grid = prefs.snap ? roll.grid : 0;
    const lane = laneOf(clip, h.pad);
    if (lane) {
      const to = placeIn(lane, h.lane - late, P.swing, prefs.snap);
      before('rec' + recording);
      const n = N.add(lane, { pad: h.pad, note, vel: h.vel, at: to.at, len: T16 });
      if (to.ahead) player.event(EV.SKIP, h.pad + PADS, stepOf(timeOf(lane, to.k)));
      held.set(id, { note: n, clock: h.clock });
      return after('seq');
    }
    const { at, pass } = N.placeHit(beat, clip, P.swing, grid);
    before('rec' + recording);
    const n = N.add(clip, { pad: h.pad, note, vel: h.vel, at, len: T16 });
    // Written ahead of the playhead, it would sound again a moment after the finger did.
    if (pass > 0 || (pass === 0 && at >= N.beatToTick(h.beat, P.swing))) player.event(EV.SKIP, h.pad, stepOf(at + (pass > 0 ? clipTicks(clip) : 0)));
    held.set(id, { note: n, clock: h.clock });
    after('seq');
  } else {
    const k = { pad: h.pad, note, vel: h.vel, clock: h.clock, beat, lane: h.lane - late, playing: h.playing, clip: h.clip, len: T16 };
    if (kept.length && kept[0].playing !== k.playing) kept = [];
    kept.push(k);
    if (kept.length > 2000) kept.shift();
    held.set(id, { kept: k, clock: h.clock });
    $('keep').disabled = false;
  }
}
function keep() {
  if (!kept.length) return;
  const last = kept[kept.length - 1];
  before();
  if (last.playing) {
    // The last time round, and nothing older: what was tried out before it is not wanted.
    const clip = P.clips[last.clip], span = clip.bars * 4, grid = prefs.snap ? roll.grid : 0;
    const list = kept.filter(k => k.clip === last.clip && k.clock > last.clock - span + 0.05);
    for (const k of list) {
      const lane = laneOf(clip, k.pad), n = { pad: k.pad, note: k.note, vel: k.vel, len: k.len };
      N.add(lane || clip, { ...n, at: lane ? placeIn(lane, k.lane, P.swing, prefs.snap).at : N.placeHit(k.beat, clip, P.swing, grid).at });
    }
    say('Kept ' + list.length + (list.length === 1 ? ' hit.' : ' hits.'));
  } else {
    let from = kept.length - 1;
    while (from > 0 && (kept[from].clock - kept[from - 1].clock) * 60 / P.bpm < 3.5) from--;
    const secs = kept.slice(from).map(k => ({ ...k, time: k.clock * 60 / P.bpm, len: k.len / BEAT * 60 / P.bpm }));
    const fresh = !P.clips.some(hasHits);
    let to = P.clip;
    if (hasHits(P.clips[to])) { const free = P.clips.findIndex(c => !hasHits(c)); if (free >= 0) to = free; }
    const made = N.clipFromHits(secs, { bpm: fresh ? 0 : P.bpm, prefer: P.bpm, grid: prefs.snap ? roll.grid : 0 });
    P.clips[to] = made.clip;
    P.clip = to;
    P.bpm = made.bpm;
    say('Kept in clip ' + (to + 1) + (fresh ? ' at ' + made.bpm + ' BPM.' : '.'));
  }
  kept = [];
  $('keep').disabled = true;
  after('seq');
}

// ---------- pads ----------
const degree = k => { const s = SCALES[prefs.scale] || SCALES.Minor; return s[k % s.length] + 12 * Math.floor(k / s.length) + 12 * octave; };
// What pad `k` of the sixteen on screen plays: [pad, note, fixed level or 0].
function plays(k) {
  if (padMode === 'levels') return [P.selected, 0, (k + 1) / 16];
  if (padMode === 'notes') return [P.selected, clamp(degree(k), -48, 48), 0];
  return [P.bank * 16 + k, 0, 0];
}
function glow(i, note) {
  roll.flash(i, note);
  steps.flash(i);
  stage().draw();
  if (padMode === 'keys' && i === P.selected) keys.flash(P.pads[i].root + note);
  const els = [];
  if (i >> 4 !== P.bank && $('kits').children[i >> 4]) els.push($('kits').children[i >> 4]);   // a kit that plays off the screen
  for (const el of $('grid').children) { const [p, n, v] = plays(Number(el.dataset.k)); if (p === i && n === note && (!v || el.classList.contains('down'))) els.push(el); }
  if (view === 'sound' && $('strip').children[i % 16] && i >> 4 === P.bank) els.push(stripPad(i % 16));
  for (const el of els) { el.classList.add('hit'); clearTimeout(el.off); el.off = setTimeout(() => el.classList.remove('hit'), 120); }
}
function padElement(k) {
  const el = document.createElement('button');
  el.className = 'pad';
  el.dataset.k = k;
  el.innerHTML = '<small></small><b></b>';
  return el;
}
const ROWS = [12, 13, 14, 15, 8, 9, 10, 11, 4, 5, 6, 7, 0, 1, 2, 3];   // pad 1 is bottom left
function buildPads() {
  for (const k of ROWS) {
    const el = padElement(k), down = new Map();
    const vel = e => { const r = el.getBoundingClientRect(); return prefs.touchVel ? clamp(1 - 0.6 * clamp((e.clientY - r.top) / r.height, 0, 1) ** 1.4, 0.4, 1) : 0.9; };
    el.onpointerdown = e => {
      if (e.button > 0) return;
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch {}
      const [i, note, fixed] = plays(k);
      el.classList.add('down', 'hit');
      down.set(e.pointerId, [i, note, fixed]);
      hit(i, note, fixed || vel(e));
      if (padMode === 'pads' && P.selected !== i) select(i);
    };
    el.onpointermove = e => { const d = down.get(e.pointerId); if (d && repeating && !d[2]) hit(d[0], d[1], vel(e)); };
    el.onpointerup = el.onpointercancel = e => {
      const d = down.get(e.pointerId);
      if (!d) return;
      down.delete(e.pointerId);
      el.classList.remove('down', 'hit');
      lift(d[0], d[1]);
    };
    // Enter from a keyboard or a screen reader arrives as a click with no pointer behind it.
    el.onclick = e => { if (e.detail === 0) { const [i, note, fixed] = plays(k); if (padMode === 'pads') select(i); hit(i, note, fixed || 0.9); setTimeout(() => lift(i, note), 150); } };
    el.oncontextmenu = e => e.preventDefault();
    $('grid').append(el);
  }
  for (let k = 0; k < 16; k++) {
    const el = padElement(k);
    el.onpointerdown = e => { e.preventDefault(); select(P.bank * 16 + k); preview(P.selected); };
    el.onclick = e => { if (e.detail === 0) { select(P.bank * 16 + k); preview(P.selected); } };
    $('strip').append(el);
  }
}
let keys;
const keyNote = n => clamp(n - P.pads[P.selected].root, -SPAN, SPAN);
function buildKeys() {
  const on = new Map();   // the pad and pitch a key started, should another pad be chosen while it is down
  keys = new Keys($('piano'), {
    down: (n, vel) => { const t = [P.selected, keyNote(n)]; on.set(n, t); hit(t[0], t[1], vel); },
    up: n => { const t = on.get(n); on.delete(n); if (t) lift(...t); },
    soft: () => prefs.touchVel,
  });
}
const stripPad = k => $('strip').children[k];
function select(i) {
  if (P.selected === i) return;
  P.selected = i;
  if (roll.mode === 'notes') { roll.sel.clear(); roll.centre(); }
  paint();
}
function paintPad(el, i, big, small, on) {
  const pad = P.pads[i];
  el.style.setProperty('--c', colorOf(i));
  el.classList.toggle('empty', !pad.src);
  el.classList.toggle('muted', pad.mute || !kitHeard(P.kits, i >> 4) || (!pad.solo && P.pads.some(p => p.solo)));
  el.classList.toggle('sel', on);
  if (el.lastChild.textContent !== big) el.lastChild.textContent = big;
  if (el.firstChild.textContent !== small) el.firstChild.textContent = small;
}
function paintPads() {
  for (const el of $('grid').children) {
    const k = Number(el.dataset.k), [i, note, fixed] = plays(k);
    if (padMode === 'pads') paintPad(el, i, P.pads[i].name || 'Empty', locked(P.pads[i]) ? '🔒' : String(k + 1), i === P.selected);
    else paintPad(el, i, fixed ? Math.round(fixed * 127) + '' : noteName(P.pads[i].root + note), k ? '' : P.pads[i].name, note === 0 && !fixed);
    el.setAttribute('aria-label', el.lastChild.textContent);
  }
  paintKitRow();
  document.querySelectorAll('[data-padmode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.padmode === padMode));
  $('repeatBtn').setAttribute('aria-pressed', repeating);
  $('rates').hidden = !repeating;
  for (const b of $('rates').children) b.setAttribute('aria-pressed', b.dataset.rate === rate);
  const piano = padMode === 'keys', pad = P.pads[P.selected];
  $('grid').hidden = piano;
  $('piano').hidden = !piano;
  if (piano) keys.paint({ root: pad.root, octave, color: colorOf(P.selected), empty: !pad.src });
  $('scaleRow').hidden = padMode !== 'notes' && !piano;
  $('scaleSel').hidden = piano;
  $('keysName').hidden = !piano;
  $('keysName').textContent = pad.src ? pad.name : 'This pad is empty';
  $('scaleSel').value = prefs.scale;
}

// ---------- clips ----------
function drawClip(cv, clipped, { playTick = -1, big = false } = {}) {
  const w = cv.clientWidth, h = cv.clientHeight, dpr = devicePixelRatio || 1;
  if (!w || !h) return;
  const clip = flat(clipped, P.swing);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'), end = clipTicks(clip), pad = big ? 6 : 4, H = h - pad * 2;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  if (big) {
    g.fillStyle = '#0c0d11'; g.fillRect(0, 0, w, h);
    for (let t = 0; t < end; t += BEAT) { g.fillStyle = t % BAR ? '#20222b' : '#3a3e4a'; g.fillRect(Math.round(t / end * w), 0, 1, h); }
  }
  // Only the rows that are used, so a beat of three sounds fills the picture.
  const rows = [...new Set(clip.notes.map(n => n.pad * 128 + n.note))].sort((a, b) => a - b), at = new Map(rows.map((r, i) => [r, i]));
  const rh = Math.min(big ? 16 : 6, H / Math.max(1, rows.length)), top = (h + rh * rows.length) / 2;
  for (const n of clip.notes) {
    const x = n.at / end * w, on = playTick >= n.at && playTick < n.at + T16 * 1.5;
    g.globalAlpha = on ? 1 : 0.4 + 0.6 * n.vel;
    g.fillStyle = on ? '#fff' : colorOf(n.pad);
    g.fillRect(x + 0.5, top - (at.get(n.pad * 128 + n.note) + 1) * rh, Math.max(big ? 4 : 1.5, Math.min(n.len, P.pads[n.pad].hold ? n.len : T16) / end * w - 1), Math.max(1, rh - 1));
  }
  g.globalAlpha = 1;
  if (big && !clip.notes.length) { g.fillStyle = '#a3a8b5'; g.font = '14px Outfit, system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('Play something, then tap Keep. Or tap here to draw it.', w / 2, h / 2 + 5); }
  if (playTick >= 0) { g.fillStyle = '#fff'; g.fillRect(playTick / end * w, 0, 2, h); }
}
function buildClips() {
  for (let i = 0; i < CLIPS; i++) {
    const b = document.createElement('button');
    b.className = 'clip';
    b.innerHTML = '<canvas></canvas><b>' + (i + 1) + '</b>';
    b.onclick = () => (P.clip === i ? openClip() : chooseClip(i));
    $('clips').append(b);
    $('clipSel').append(new Option('Clip ' + (i + 1), i));
  }
  $('clipSel').onchange = () => chooseClip(Number($('clipSel').value));
}
function chooseClip(i) {
  P.clip = i;
  roll.sel.clear();
  roll.fit();
  if (roll.mode === 'notes') roll.centre();
  after('seq');
}
function openClip() {
  $('clipTitle').textContent = 'Clip ' + (P.clip + 1);
  const free = P.clips.findIndex((c, i) => i !== P.clip && !hasHits(c));
  $('copyClip').textContent = free < 0 ? 'No empty clip to copy to' : 'Copy to clip ' + (free + 1);
  $('copyClip').disabled = free < 0 || !hasHits(P.clips[P.clip]);
  $('copyClip').onclick = () => { before(); P.clips[free] = structuredClone(P.clips[P.clip]); $('clipDlg').close(); chooseClip(free); say('This is the copy, clip ' + (free + 1) + '.'); };
  $('emptyClip').disabled = !hasHits(P.clips[P.clip]);
  for (const b of $('barsSeg').children) {
    b.setAttribute('aria-pressed', Number(b.textContent) === P.clips[P.clip].bars);
    b.onclick = () => { editClip(c => N.setBars(c, Number(b.textContent))); roll.fit(); openClip(); };
  }
  if (!$('clipDlg').open) $('clipDlg').showModal();
}
function paintClips() {
  [...$('clips').children].forEach((b, i) => {
    b.setAttribute('aria-pressed', i === P.clip);
    b.setAttribute('aria-label', 'Clip ' + (i + 1) + (hasHits(P.clips[i]) ? '' : ', empty'));
    b.classList.toggle('next', pos.playing && !P.songMode && i === P.clip && pos.clip !== i);
    drawClip(b.firstChild, P.clips[i]);
  });
  $('clipSel').value = P.clip;
}

// ---------- where the beat is ----------
function playTick() {
  if (!pos.playing || pos.clip !== P.clip || !player) return null;
  const span = P.clips[P.clip].bars * 4;
  const b = pos.beat + ((performance.now() - pos.at) / 1000 - player.latency) * pos.tempo / 60;
  return N.beatToTick(((b % span) + span) % span, P.swing);
}
let ticking = false, busyUntil = 0;
// The loop runs only while something moves, so an idle page costs nothing.
function kick() { busyUntil = performance.now() + 2500; if (!ticking) { ticking = true; requestAnimationFrame(frame); } }
function frame() {
  if (NATIVE) player?.poll();
  if (!$('view-pads').hidden) { const t = playTick(); drawClip($('mini'), P.clips[P.clip], { big: true, playTick: t ?? -1 }); }
  if (view === 'roll') roll.draw();
  if (view === 'steps') steps.draw();
  if (pos.playing || pos.wanted || performance.now() < busyUntil) requestAnimationFrame(frame); else ticking = false;
}

// ---------- the roll ----------
const roll = new Roll($('roll'), {
  clip: () => P.clips[P.clip], pads: () => P.pads, colorOf, selected: () => P.selected, bank: () => P.bank,
  edit: editClip,
  // Pulled shorter and back again in one drag, nothing is lost: each step starts from the clip as it was.
  setBars: (bars, tag) => { before(tag); P.clips[P.clip] = structuredClone(past[past.length - 1].clips[P.clip]); N.setBars(P.clips[P.clip], bars); after('seq'); },
  editing: () => panel.isOpen, openHit: n => { if (P.selected !== n.pad) select(n.pad); panel.open(n); },
  bankName: () => 'Kit ' + (P.bank + 1), nextBank: () => setBank((P.bank + 1) % P.kits.length),
  ghosts: () => { const c = P.clips[P.clip]; return c.lanes && Object.keys(c.lanes).length ? flat(c, P.swing).notes.slice(c.notes.length) : []; },
  laneOf: pad => laneOf(P.clips[P.clip], pad), toSteps: pad => { select(pad); say(P.pads[pad].name + ' runs on its own steps. Change it here.'); setView('steps'); }, settle,
  select, play: hit, stop: lift, preview, beat: playTick, changed: () => { paintRoll(); paintPads(); },
});
// ---------- steps ----------
const steps = new Steps($('steps'), {
  clip: () => P.clips[P.clip], pads: () => P.pads, colorOf, selected: () => P.selected, bank: () => P.bank,
  edit: editClip, editing: () => panel.isOpen, openHit: n => panel.open(n),
  bankName: () => 'Kit ' + (P.bank + 1), nextBank: () => setBank((P.bank + 1) % P.kits.length),
  select, play: i => hit(i), stop: i => lift(i), preview, where: stepNow, changed: () => paintSteps(),
});
// Where a row is now: { step, at }, or null when it is not playing.
function stepNow(lane) {
  if (!lane) { const t = playTick(); return t === null ? null : { step: Math.floor(t / T16), at: t }; }
  if (!pos.playing || pos.clip !== P.clip || !player) return null;
  const b = pos.lane + ((performance.now() - pos.at) / 1000 - player.latency) * pos.tempo / 60;
  if (b < 0) return null;
  const w = placeIn(lane, b, P.swing);
  return { step: w.step, at: w.back ? (w.step + 1) * T16 - w.into : w.at };
}
// A change to how the chosen pad's row runs. Put back to the clip's own length and speed, it is the clip's again.
function editLane(fn, tag) {
  editClip(c => {
    const l = makeLane(c, P.selected);
    fn(l);
    if (isPlain(l) && l.bars === c.bars) dropLane(c, P.selected, P.swing);
  }, tag && tag + P.selected);
  steps.prune();
}
function paintSteps() {
  steps.prune();
  const clip = P.clips[P.clip], lane = laneOf(clip, P.selected), from = steps.first + 1;
  $('stepPage').textContent = from + '–' + Math.min(steps.longest, from + steps.cols - 1) + ' of ' + steps.longest;
  $('stepPrev').disabled = steps.page === 0;
  $('stepNext').disabled = steps.page >= steps.pages - 1;
  if (document.activeElement !== $('laneSteps')) $('laneSteps').value = stepsOf(lane || clip);
  $('laneRate').value = lane ? lane.rate : '1/16';
  $('laneDir').value = lane ? lane.dir : 0;
  const swing = lane && lane.swing != null ? Math.round(lane.swing * 100) : '';
  if (swing !== '' && ![...$('laneSwing').options].some(o => o.value === String(swing))) $('laneSwing').append(new Option(swing + '%', swing));
  $('laneSwing').value = swing;
  $('laneReset').disabled = !lane;
  $('laneClear').disabled = !(lane || clip).notes.some(n => n.pad === P.selected);
  panel.paint();
  steps.draw();
}
function setupSteps() {
  for (const r of Object.keys(RATES)) $('laneRate').append(new Option(r, r));
  DIRS.forEach((d, i) => $('laneDir').append(new Option(d, i)));
  $('laneSwing').append(new Option('Song', ''));
  for (let s = 0; s <= 60; s += 10) $('laneSwing').append(new Option(s + '%', s));
  const count = (n, tag) => editLane(l => { l.bars = clamp(Math.round(n), 1, MAX_STEPS) / 16; }, tag);
  const now = () => stepsOf(laneOf(P.clips[P.clip], P.selected) || P.clips[P.clip]);
  $('laneLess').onclick = () => count(now() - 1, 'steps');
  $('laneMore').onclick = () => count(now() + 1, 'steps');
  $('laneSteps').onchange = () => { const n = Number($('laneSteps').value); if (n >= 1) count(n); paintSteps(); };
  $('laneRate').onchange = () => editLane(l => { l.rate = $('laneRate').value; });
  $('laneDir').onchange = () => editLane(l => { l.dir = Number($('laneDir').value); });
  $('laneSwing').onchange = () => editLane(l => { l.swing = $('laneSwing').value === '' ? null : Number($('laneSwing').value) / 100; });
  $('laneReset').onclick = () => editClip(c => dropLane(c, P.selected, P.swing));
  $('laneClear').onclick = () => editClip(c => { const b = laneOf(c, P.selected) || c; b.notes = b.notes.filter(n => n.pad !== P.selected); });
  $('stepPrev').onclick = () => steps.turn(-1);
  $('stepNext').onclick = () => steps.turn(1);
  $('stepSplit').onclick = () => panel.open();
}
// The hit panel works on whichever of the two is on screen, and there on whatever holds the chosen pad's hits.
const stage = () => (view === 'steps' ? steps : roll);
const onStage = new Proxy({}, { get: (_, k) => { const s = stage(), v = s[k]; return typeof v === 'function' ? v.bind(s) : v; }, set: (_, k, v) => { stage()[k] = v; return true; } });
const holding = c => (view === 'steps' && laneOf(c, P.selected)) || c;
const paintStage = () => (view === 'steps' ? paintSteps() : paintRoll());
const panel = makeHitPanel($, { roll: onStage, edit: (fn, tag) => editClip(c => fn(holding(c)), tag), clip: () => holding(P.clips[P.clip]), preview, playing: () => pos.playing, say, done: () => paintStage() });
// The row of kits: a tap looks at one, a tap on the one in view changes it, + adds another to play along.
const KIT_COLORS = ['#ffb03a', '#2ad4c8', '#bd7dff', '#5fdc6a', '#ff5a5f', '#4aa5ff'];
function buildKitRow() {
  for (let k = 0; k <= MAX_KITS; k++) {
    const b = document.createElement('button');
    b.className = 'kit';
    b.innerHTML = '<b></b><span></span>';
    b.style.setProperty('--c', KIT_COLORS[k]);
    b.onclick = () => (k >= P.kits.length ? openKits(P.kits.length) : k === P.bank ? openKits() : setBank(k));
    $('kits').append(b);
  }
}
function paintKitRow() {
  const n = P.kits.length;
  [...$('kits').children].forEach((b, k) => {
    const title = k < n ? kitTitle(P.kits[k]) : '';
    b.hidden = k > n || k >= MAX_KITS;
    b.classList.toggle('add', k === n);
    b.classList.toggle('muted', k < n && !kitHeard(P.kits, k));
    b.setAttribute('aria-pressed', k === P.bank);
    b.setAttribute('aria-label', k < n ? 'Kit ' + (k + 1) + ', ' + title : 'Add a kit');
    b.title = k < n ? title : 'Another kit to play along, up to ' + MAX_KITS;
    b.firstChild.textContent = k < n ? k + 1 : '+';
    b.lastChild.textContent = k === n && n < 4 ? 'Kit' : title;
  });
}
// Pads have new numbers: nothing that was held, played or waiting to be kept may be read by the old ones.
function kitsMoved() {
  player?.event(EV.ALL_OFF);
  for (let i = 0; i < PADS; i++) player?.event(EV.REPEAT, i, 60, 0, 0);
  held.clear(); previews.clear();
  kept = [];
  $('keep').disabled = true;
  P.bank = Math.min(P.bank, P.kits.length - 1);
  P.selected = P.bank * 16 + P.selected % 16;
}
function setBank(b) {
  P.bank = b;
  P.selected = b * 16 + P.selected % 16;
  roll.sel.clear();
  paint();
}
const targets = () => (roll.sel.size ? roll.selection() : P.clips[P.clip].notes.filter(n => roll.shown(n)));
function paintRoll() {
  roll.prune();
  const n = roll.sel.size;
  document.querySelectorAll('[data-rollmode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.rollmode === roll.mode));
  document.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === roll.tool));
  $('delBtn').textContent = n ? 'Delete' : 'Clear';
  $('dupBtn').textContent = n ? 'Repeat' : 'Double';
  $('dupBtn').title = n ? 'Copy the selected hits right after themselves' : 'Twice as long, played twice';
  $('selInfo').textContent = n ? n + ' selected' : roll.mode === 'notes' ? P.pads[P.selected].name : kitTitle(P.kits[P.bank]);
  $('hitBtn').setAttribute('aria-pressed', panel.isOpen);
  panel.paint();
  roll.draw();
}
function doubleUp() {
  if (roll.sel.size) {
    let made = [];
    editClip(c => { made = N.duplicate(c, roll.selection()); });
    if (made.length) roll.sel = new Set(made); else say('A clip holds 16 bars.');
  } else { let ok; editClip(c => { ok = N.double(c); }); if (!ok) say('A clip holds 16 bars.'); }
  roll.fit();
  paintRoll();
}
const nudge = ticks => { const list = targets(); if (list.length) editClip(c => N.moveBy(c, list, ticks), 'nudge' + list.length); };
const deleteNotes = () => { const list = targets(); if (list.length) editClip(c => N.remove(c, list)); };
function setupRoll() {
  for (const g of Object.keys(GRIDS)) $('gridSel').append(new Option(g, g));
  $('gridSel').value = '1/16';
  $('gridSel').onchange = () => { roll.grid = GRIDS[$('gridSel').value]; roll.draw(); };
  document.querySelectorAll('[data-rollmode]').forEach(b => { b.onclick = () => roll.setMode(b.dataset.rollmode); });
  document.querySelectorAll('[data-tool]').forEach(b => { b.onclick = () => { roll.tool = b.dataset.tool; paintRoll(); }; });
  $('fitBtn').onclick = () => roll.fit();
  $('quantBtn').onclick = () => { const list = targets(); if (list.length) editClip(c => N.quantize(c, list, roll.grid)); say('On the ' + $('gridSel').value + ' grid.'); };
  $('dupBtn').onclick = doubleUp;
  $('nudgeL').onclick = () => nudge(-2);
  $('nudgeR').onclick = () => nudge(2);
  $('delBtn').onclick = deleteNotes;
  $('hitBtn').onclick = () => (panel.isOpen ? panel.close() : panel.open());
}

// ---------- knobs ----------
// { label, min, max, def, step, get, set, show, two } : `two` fills from the middle.
function knob(k) {
  const el = document.createElement('div');
  el.className = 'knob';
  el.innerHTML = '<div class="dial"></div><span></span><output></output>';
  el.children[1].textContent = k.label;
  el.tabIndex = 0;
  el.setAttribute('role', 'slider');
  el.setAttribute('aria-label', k.label);
  el.setAttribute('aria-valuemin', k.min);
  el.setAttribute('aria-valuemax', k.max);
  let from = null, tag;
  const put = v => { const s = k.step || 0.01, x = clamp(Math.round(v / s) * s, k.min, k.max); if (x !== k.get()) k.set(x, tag); };
  el.onpointerdown = e => { if (e.button > 0) return; e.preventDefault(); el.focus({ preventScroll: true }); el.setPointerCapture(e.pointerId); from = { y: e.clientY, x: e.clientX, v: k.get() }; tag = 'knob' + performance.now(); };
  el.onpointermove = e => { if (from) put(from.v + (from.y - e.clientY + (e.clientX - from.x) * 0.5) / (e.shiftKey ? 700 : 170) * (k.max - k.min)); };
  el.onpointerup = el.onpointercancel = () => { from = null; };
  el.ondblclick = () => { tag = null; put(k.def); };
  el.onkeydown = e => {
    const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key];
    if (d) { e.preventDefault(); e.stopPropagation(); tag = 'key' + k.label; put(k.get() + d * (k.step || (k.max - k.min) / 50)); }
  };
  el.paint = () => {
    const v = k.get(), x = (v - k.min) / (k.max - k.min), dial = el.firstChild, text = k.show(v);
    dial.style.setProperty('--v', x);
    dial.style.setProperty('--lo', k.two ? Math.min(x, 0.5) : 0);
    dial.style.setProperty('--hi', k.two ? Math.max(x, 0.5) : x);
    el.lastChild.textContent = text;
    el.setAttribute('aria-valuenow', v);
    el.setAttribute('aria-valuetext', text);
  };
  return el;
}
const pct = v => Math.round(v * 100) + '%', signed = v => (v > 0 ? '+' : '') + v;
const padKnob = (field, label, min, max, def, show, more = {}) => ({ label, min, max, def, show, ...more, get: () => P.pads[P.selected][field], set: (v, tag) => { editPad({ [field]: v }, tag); if (!pos.playing) hearSoon(); } });
let hearTimer;
// Stopped, a knob plays the pad as it settles, so its effect is heard without a second hand.
function hearSoon() { clearTimeout(hearTimer); hearTimer = setTimeout(() => preview(P.selected), 90); }
const KNOBS = [
  padKnob('pitch', 'Pitch', -24, 24, 0, signed, { step: 1, two: true }), padKnob('fine', 'Fine', -100, 100, 0, signed, { step: 1, two: true }),
  padKnob('gain', 'Level', 0, 1, 0.8, pct), padKnob('pan', 'Pan', -1, 1, 0, v => (Math.abs(v) < 0.01 ? 'Middle' : (v < 0 ? 'L ' : 'R ') + Math.round(Math.abs(v) * 100)), { two: true }),
  padKnob('punch', 'Punch', 0, 1, 0, pct), padKnob('drive', 'Drive', 0, 1, 0, pct),
  padKnob('attack', 'Attack', 0, 1, 0, v => (v ? Math.round(v * v * 1000) + ' ms' : 'Off')), padKnob('decay', 'Decay', 0, 1, 1, v => (v >= 0.995 ? 'Whole' : (t => (t < 1 ? Math.round(t * 1000) + ' ms' : t.toFixed(1) + ' s'))(0.02 * 200 ** v))),
  padKnob('filter', 'Filter', -1, 1, 0, v => (P.pads[P.selected].band ? 'Band ' + Math.round((v + 1) * 50) : Math.abs(v) < 0.03 ? 'Open' : (v < 0 ? 'Low ' : 'High ') + Math.round(Math.abs(v) * 100)), { two: true }), padKnob('reso', 'Edge', 0, 1, 0.1, pct),
  padKnob('delay', 'Delay', 0, 1, 0, pct), padKnob('reverb', 'Reverb', 0, 1, 0, pct),
];
const mixKnob = (field, label, min, max, def, show, more = {}) => ({ label, min, max, def, show, ...more, get: () => P.mix[field], set: (v, tag) => { before(tag); P.mix[field] = v; after('mix'); } });
const TIMES = Object.keys(DELAY_BEATS);
const MIX_KNOBS = [
  mixKnob('volume', 'Volume', 0, 1.2, 0.85, pct), mixKnob('glue', 'Glue', 0, 1, 0.35, pct),
  { label: 'Swing', min: 0, max: 0.6, def: 0, show: pct, get: () => P.swing, set: (v, tag) => { before(tag); P.swing = v; after('seq'); } },
  { label: 'Delay time', min: 0, max: TIMES.length - 1, step: 1, def: 2, show: v => TIMES[v].replace('.', ' dotted').replace('1/8 dotted', '1/8 dot').replace('1/4 dotted', '1/4 dot'), get: () => Math.max(0, TIMES.indexOf(P.mix.delayTime)), set: (v, tag) => { before(tag); P.mix.delayTime = TIMES[v]; after('mix'); } },
  mixKnob('delayFeedback', 'Echoes', 0, 0.9, 0.35, pct), mixKnob('reverbSize', 'Room', 0, 1, 0.4, pct),
];

// ---------- one sound ----------
let wave;
async function placeSound(i, sound, { name, root = 60, fine = 0, c = 5, more = {} }) {
  const m = await addSample(sound, { name, root, fine, c });
  before();
  P.pads[i] = { ...samplePad(m, i), ...more };
  after('pads');
}
const samplePad = (m, i) => ({ ...blankPad(), choke: P.pads[i].choke, name: m.name, src: { user: m.id }, root: m.root, fine: m.fine, c: m.c });

// ---------- My samples ----------
// Every file loaded and every take recorded, newest first, for any pad of any project until it is deleted here.
let mine = [];
// The same file loaded again is the same sample. A name and a length are not enough: an edited file keeps both.
function markOf(s) {
  let h = s.rate;
  for (const ch of s.channels) for (let i = 0; i < ch.length; i++) h = (Math.imul(h, 31) + (ch[i] * 8388608 | 0)) | 0;
  return s.channels.length + ':' + s.channels[0].length + ':' + h;
}
async function addSample(sound, { name, root = 60, fine = 0, c = 5 }) {
  const mark = markOf(sound), had = mine.find(m => m.mark === mark && m.name === name);
  if (had) { putSound('user:' + had.id, sound); return had; }
  const id = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const m = { id, name, root, fine, c, mark, secs: sound.channels[0].length / sound.rate, added: Date.now() };
  mine.unshift(m);
  putSound('user:' + id, sound);
  // Not kept on this device: it still plays until the page closes, and save() says so.
  try { await store.saveAudio(id, sound); await store.saveMine(m); } catch { save(); }
  return m;
}
// What a project brought with it joins the list too.
function adoptSamples() {
  for (const p of P.pads) {
    const id = p.src?.user, s = id && sounds.get('user:' + id);
    if (!s || mine.some(m => m.id === id)) continue;
    const m = { id, name: p.name || 'Sample', root: p.root, fine: p.fine, c: p.c, mark: markOf(s), secs: s.channels[0].length / s.rate, added: Date.now() };
    mine.unshift(m);
    store.saveMine(m).catch(() => {});
  }
}
function pitchOf(sound) {
  const t = sound.channels[0].length > sound.rate * 0.25 && detectPitch(sound);
  return t && t.clarity > 0.85 ? { root: t.midi, fine: -t.cents, c: 6 } : {};
}
const MAX_FILES = 64;
let picking = null;   // the new kit the files being picked are for, or null for the chosen pad
function pickFiles(bank = null) { picking = bank; $('fileIn').click(); }
// One file goes on the chosen pad. Several fill the pads from there up in the order of their names; what does not fit
// in the kit waits in My samples.
async function loadFiles(files, bank = null) {
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), list = sorted.slice(0, MAX_FILES);
  if (!list.length) return;
  const from = bank === null ? P.selected : 0, got = [];
  let failed = 0, why = '';
  for (const [n, file] of list.entries()) {
    if (list.length > 1) say('Loading ' + (n + 1) + ' of ' + list.length + '.');
    try {
      if (file.size > 60e6) throw new Error('That file is too big. Up to 60 MB works.');
      let s = await decode(await file.arrayBuffer());
      if (s.channels[0].length > MAX_RECORD * 4 * s.rate) s = slice(s, 0, MAX_RECORD * 4 * s.rate);
      got.push(await addSample(s, { name: file.name.replace(/\.[^.]+$/, '').slice(0, 24), ...pitchOf(s) }));
    } catch (e) { failed++; why = e.message.startsWith('That file') ? e.message : 'That file could not be read as sound.'; }
  }
  if (!got.length) return say(list.length > 1 ? 'None of those files could be read as sound.' : why);
  before();
  let first = from;
  if (bank !== null && P.kits.length < MAX_KITS) { first = P.kits.length * 16; putKit(P, 'empty', P.kits.length); }
  else if (bank !== null || first >= P.kits.length * 16) first = P.selected;   // the kits changed while the files came in
  const placed = got.slice(0, 16 - first % 16);
  placed.forEach((m, k) => { P.pads[first + k] = samplePad(m, first + k); });
  P.bank = first >> 4;
  P.selected = first;
  after('pads');
  if (list.length > 1 || bank !== null) {
    const rest = got.length - placed.length, lost = failed + sorted.length - list.length;
    say(placed.length + (placed.length === 1 ? ' sample' : ' samples') + ' on kit ' + ((first >> 4) + 1) + '.' + (rest ? ' ' + rest + ' more in Sounds, under My samples.' : '') + (lost ? ' ' + lost + ' not loaded.' : ''));
  }
  hearSoon();
}
function setupSound() {
  wave = new Wave($('wave'), {
    onTrim: (a, b) => { const len = soundOf(P.pads[P.selected]).channels[0].length; editPad({ start: a, end: b >= len ? null : b }); hearSoon(); },
    onTap: () => preview(P.selected),
  });
  for (const k of KNOBS) $('knobs').append(knob(k));
  $('padName').oninput = () => editPad({ name: $('padName').value }, 'name');
  $('padName').onkeydown = e => { if (e.key === 'Enter') $('padName').blur(); };
  $('muteBtn').onclick = () => editPad({ mute: !P.pads[P.selected].mute });
  $('soloBtn').onclick = () => editPad({ solo: !P.pads[P.selected].solo });
  $('holdBtn').onclick = () => editPad({ hold: !P.pads[P.selected].hold });
  $('revBtn').onclick = () => { editPad({ reverse: !P.pads[P.selected].reverse }); hearSoon(); };
  $('chokeBtn').onclick = () => editPad({ choke: (P.pads[P.selected].choke + 1) % 5 });
  setupMore();
  $('clearPad').onclick = () => { $('moreDlg').close(); before(); P.pads[P.selected] = blankPad(); after('pads'); say('Pad ' + tagOf(P.selected) + ' is empty. Undo brings it back.'); };
  $('loadBtn').onclick = () => pickFiles();
  // Read before the field is emptied: emptying it empties the list as well.
  $('fileIn').onchange = () => { const list = [...$('fileIn').files]; $('fileIn').value = ''; loadFiles(list, picking); };
  $('libFiles').onclick = () => { $('libDlg').close(); pickFiles(); };
  $('libBtn').onclick = openLibrary;
  $('recordBtn').onclick = () => { $('recPad').textContent = 'pad ' + tagOf(P.selected); paintRecorder(); $('recState').textContent = ''; $('recDlg').showModal(); };
  $('chopBtn').onclick = openChop;
}
// A pack's sound leaves the app as a file, or becomes a sample of yours, only once the pack is bought.
function owned(pad, why) { if (shop.owns(pad.pack)) return true; $('moreDlg').close(); offerPack(pad.pack, why); return false; }
const trimmed = pad => { const s = soundOf(pad); return slice(s, pad.start, endOf(pad)); };
function paintMore() {
  const pad = P.pads[P.selected], s = soundOf(pad);
  $('moreTitle').textContent = tagOf(P.selected) + ' ' + (pad.name || 'Empty');
  $('rootNote').textContent = noteName(pad.root);
  $('monoPad').checked = pad.mono;
  $('bandPad').checked = pad.band;
  for (const id of ['normPad', 'wavPad', 'rootDown', 'rootUp']) $(id).disabled = !s;
}
function setupMore() {
  $('moreBtn').onclick = () => { paintMore(); $('moreDlg').showModal(); };
  const edit = (change, tag) => { editPad(change, tag); paintMore(); hearSoon(); };
  for (const [id, d] of [['rootDown', -1], ['rootUp', 1]]) $(id).onclick = () => edit({ root: clamp(P.pads[P.selected].root + d, 12, 108) }, 'root');
  $('monoPad').onchange = () => edit({ mono: $('monoPad').checked });
  $('bandPad').onchange = () => edit({ band: $('bandPad').checked });
  $('normPad').onclick = async () => {
    const i = P.selected, pad = P.pads[i];
    if (!owned(pad, 'Normalize makes a new sample out of this sound.')) return;
    const m = await addSample(normalize(trimmed(pad)), { name: pad.name || 'Sample', root: pad.root, fine: pad.fine, c: pad.c });
    before();
    Object.assign(P.pads[i], { src: { user: m.id }, pack: '', start: 0, end: null });
    after('pads');
    $('moreDlg').close();
    say(m.name + ' is as loud as it goes.');
    hearSoon();
  };
  $('wavPad').onclick = () => {
    const pad = P.pads[P.selected];
    if (!owned(pad, 'Trying a pack does not cover saving a WAV.')) return;
    const part = pad.reverse ? reverse(trimmed(pad)) : trimmed(pad), ch = part.channels;
    $('moreDlg').close();
    download(encodeWav(ch.length === 1 ? [ch[0], ch[0]] : ch, part.rate), safeName(pad.name) + '.wav', 'audio/wav');
    say('Saved.');
  };
}
function paintSound() {
  const i = P.selected, pad = P.pads[i], s = soundOf(pad);
  $('padTag').textContent = tagOf(i);
  $('padTag').style.background = colorOf(i);
  if (document.activeElement !== $('padName')) $('padName').value = pad.name;
  $('muteBtn').setAttribute('aria-pressed', pad.mute);
  $('soloBtn').setAttribute('aria-pressed', pad.solo);
  $('holdBtn').setAttribute('aria-pressed', pad.hold);
  $('revBtn').setAttribute('aria-pressed', pad.reverse);
  $('chokeBtn').setAttribute('aria-pressed', !!pad.choke);
  $('chokeBtn').textContent = pad.choke ? 'Choke ' + pad.choke : 'Choke off';
  $('chopBtn').disabled = !s;
  wave.set(s || null, pad.start, s ? endOf(pad) : 0, { color: colorOf(i) });
  for (const k of $('knobs').children) { k.style.setProperty('--accent', colorOf(i)); k.paint(); }
  for (let k = 0; k < 16; k++) paintPad(stripPad(k), P.bank * 16 + k, P.pads[P.bank * 16 + k].name, '', P.bank * 16 + k === i);
}

const MINE = 'My samples';
let libTab = 'Kicks';
function openLibrary() {
  const now = P.pads[P.selected].src?.lib;
  if (now) libTab = byFile(now).cat;
  else if (P.pads[P.selected].src?.user) libTab = MINE;
  paintLibrary();
  $('libDlg').showModal();
}
function paintLibrary() {
  $('libTabs').replaceChildren(...[MINE, ...CATEGORIES].map(c => { const b = document.createElement('button'); b.textContent = c; b.setAttribute('aria-pressed', c === libTab); b.onclick = () => { libTab = c; paintLibrary(); }; return b; }));
  $('libFiles').hidden = libTab !== MINE;
  if (libTab === MINE) return paintMine();
  $('libList').replaceChildren(...LIBRARY.filter(s => s.cat === libTab).map(s => {
    const b = document.createElement('button');
    b.textContent = s.name;
    if (!shop.owns(packOf(s.file))) b.append(lock());
    b.setAttribute('aria-pressed', P.pads[P.selected].src?.lib === s.file);
    b.onclick = async () => {
      const i = P.selected, was = P.pads[i], fresh = libraryPad(s.file);
      if (!shop.isOpen(fresh.pack)) trying(fresh.pack);
      try { await ensure('lib:' + s.file); } catch (e) { return say(e.message); }
      before('lib' + i);
      // The knobs stay as they are: trying sounds in the same place is the point.
      P.pads[i] = { ...was, name: fresh.name, src: fresh.src, pack: fresh.pack, root: fresh.root, start: 0, end: null, fine: 0 };
      after('pads');
      paintLibrary();
      preview(i);
    };
    return b;
  }));
}

function paintMine() {
  const note = document.createElement('p');
  note.className = 'note wide';
  note.textContent = 'Files you load and sounds you record are kept here, for any pad of any project.';
  $('libList').replaceChildren(...(mine.length ? mine.map(m => {
    const line = document.createElement('div'), b = document.createElement('button'), text = document.createElement('span'), about = document.createElement('small'), x = document.createElement('button');
    line.className = 'mine';
    about.textContent = m.secs < 10 ? m.secs.toFixed(1) + ' s' : Math.floor(m.secs / 60) + ':' + String(Math.floor(m.secs % 60)).padStart(2, '0');
    text.append(m.name, about);
    b.append(text);
    b.setAttribute('aria-pressed', P.pads[P.selected].src?.user === m.id);
    b.onclick = async () => {
      const i = P.selected;
      try { await ensure('user:' + m.id); } catch (e) { return say(e.message); }
      before('lib' + i);
      P.pads[i] = { ...P.pads[i], name: m.name, src: { user: m.id }, pack: '', root: m.root, start: 0, end: null, fine: m.fine };
      after('pads');
      paintMine();
      preview(i);
    };
    x.className = 'danger';
    x.textContent = 'Delete';
    x.setAttribute('aria-label', 'Delete ' + m.name);
    // The sound itself is cleared out by tidyStore, once this project does not use it either.
    x.onclick = () => ask('Delete ' + m.name + '?', 'It leaves My samples. Pads in this project that use it keep it.', 'Delete', async () => {
      try { await store.deleteMine(m.id); } catch { return say(m.name + ' was not deleted. Try again.'); }
      mine = mine.filter(q => q !== m);
      paintMine();
    });
    line.append(b, x);
    return line;
  }) : [note]));
}

// ---------- kits and packs ----------
let kitBank = 0, kitSort = 'drums';
const lock = () => { const s = document.createElement('span'); s.className = 'lock'; s.textContent = '🔒'; s.setAttribute('aria-label', 'Locked'); return s; };
function openKits(at = P.bank) {
  kitBank = at;
  // Drums and something to play already: what is missing is most likely percussion.
  kitSort = at < P.kits.length ? (kitById(P.kits[at].id)?.aux ? 'aux' : 'drums') : P.kits.some(k => kitById(k.id)?.aux) ? 'drums' : 'aux';
  showKits();
  $('kitDlg').showModal();
  $('kitList').scrollTop = 0;
}
const kitIn = bank => kitById(P.kits[bank]?.id);
function showKits() {
  const c = flat(P.clips[P.clip], P.swing), kit = kitIn(kitBank), mine = c.notes.filter(n => n.pad >> 4 === kitBank);
  const own = kit && layBeat(c, kit, kitBank).notes.filter(n => n.pad >> 4 === kitBank);
  // A beat nobody has touched may be swapped with its kit; one that was edited is only replaced when asked.
  $('kitBeat').checked = !mine.length || JSON.stringify(mine) === JSON.stringify(own);
  paintKits();
}
function paintKits() {
  const bank = kitBank, now = kitIn(bank)?.id;
  $('kitTitle').textContent = bank < P.kits.length ? 'Kit ' + (bank + 1) : 'Add a kit';
  $('kitGone').hidden = bank >= P.kits.length;
  $('kitGone').disabled = P.kits.length < 2;
  $('kitGone').textContent = 'Take kit ' + (bank + 1) + ' out';
  document.querySelectorAll('[data-kitsort]').forEach(b => b.setAttribute('aria-pressed', b.dataset.kitsort === kitSort));
  const suits = k => !!k.aux === (kitSort === 'aux'), weight = p => (p.id === 'free' ? 0 : p.kits.some(id => suits(kitById(id))) ? 1 : 2);
  const keep = $('kitList').scrollTop;
  const other = document.createElement('div'), title = document.createElement('h3');
  other.className = 'pack';
  title.textContent = 'Other';
  other.append(title);
  const others = [other, ...['extras', 'empty'].map(id => {
    const b = document.createElement('button');
    b.textContent = id === 'empty' ? 'Empty pads' : OTHER_KITS[id];
    b.setAttribute('aria-pressed', P.kits[bank]?.id === id);
    b.onclick = () => loadKit({ id, pack: 'free' }, bank);
    return b;
  })];
  if (bank === P.kits.length) {
    const b = document.createElement('button');
    b.textContent = 'Your own files';
    b.onclick = () => { $('kitDlg').close(); pickFiles(bank); };
    others.push(b);
  }
  $('kitList').replaceChildren(...[...PACKS].sort((a, b) => weight(a) - weight(b)).flatMap(p => {
    const head = document.createElement('div'), name = document.createElement('h3');
    head.className = 'pack';
    name.textContent = p.name;
    head.append(name);
    if (!shop.owns(p.id)) {
      const b = document.createElement('button');
      b.className = 'small';
      b.textContent = shop.priceOf(p.id) || 'Get';
      b.setAttribute('aria-label', 'Get ' + p.name);
      b.onclick = () => offerPack(p.id);
      head.append(b);
    }
    const kits = p.kits.map(kitById).sort((a, b) => suits(b) - suits(a));
    return [head, ...kits.map(k => {
      const b = document.createElement('button');
      b.textContent = k.name;
      if (!shop.owns(p.id)) b.append(lock());
      b.setAttribute('aria-pressed', k.id === now);
      b.onclick = () => loadKit(k, bank);
      return b;
    })];
  }), ...others);
  $('kitList').scrollTop = keep;
}
async function loadKit(k, bank) {
  if (!shop.isOpen(k.pack)) trying(k.pack);
  const pads = padsFor(k.id);
  await Promise.allSettled(pads.map(p => ensure(keyOf(p))));
  if (bank > P.kits.length) return;   // two taps on + while the sounds came in
  before('kits' + bank + ':' + P.kits.length);
  putKit(P, k.id, bank, pads);
  if (P.bank !== bank) setBank(bank);
  if (k.beat && $('kitBeat').checked) {
    const alone = flat(P.clips[P.clip]).notes.every(n => n.pad >> 4 === bank);
    P.clips[P.clip] = layBeat(P.clips[P.clip], k, bank);
    // The first kit sets the tempo; one that joins a beat takes the tempo that is there.
    if (!bank || alone) { P.bpm = k.bpm; P.swing = k.swing; }
    roll.sel.clear();
    roll.fit();
  }
  after('pads', 'seq');
  paintKits();
  if (!pos.playing) preview(bank * 16);
}
// ---------- grooves ----------
async function openGrooves() {
  for (const d of ['menuDlg', 'clipDlg']) $(d).close();
  $('grooveSave').disabled = !grooveFrom(P, '', '');
  $('grooveNote').textContent = $('grooveSave').disabled ? 'Put some hits from a kit in clip ' + (P.clip + 1) + ' to save it as a groove.' : '';
  $('grooveDlg').showModal();
  $('grooveDlg').focus();   // not the name field: a phone would put its keyboard over the list
  await paintGrooves();
}
async function paintGrooves() {
  let mine = [];
  try { mine = await shelf.load(); } catch { $('grooveNote').textContent = 'Your saved grooves could not be read on this device.'; }
  const head = text => { const d = document.createElement('div'), h = document.createElement('h3'); d.className = 'pack'; h.textContent = text; d.append(h); return d; };
  const row = g => {
    const b = document.createElement('button'), text = document.createElement('span'), about = document.createElement('small');
    about.textContent = g.bars + (g.bars === 1 ? ' bar, ' : ' bars, ') + g.bpm + ' BPM';
    text.append(g.name, about);
    b.append(text);
    b.onclick = () => useGroove(g);
    return b;
  };
  $('grooveList').replaceChildren(
    ...(mine.length ? [head('Saved by you'), ...mine.map(g => {
      const line = document.createElement('div'), x = document.createElement('button');
      line.className = 'mine';
      x.className = 'danger';
      x.textContent = 'Delete';
      x.setAttribute('aria-label', 'Delete ' + g.name);
      x.onclick = () => ask('Delete ' + g.name + '?', 'Clips that already use it keep their hits.', 'Delete', async () => {
        try { await shelf.remove(g.name); } catch { say(g.name + ' was not deleted. Try again.'); }
        paintGrooves();
      });
      line.append(row(g), x);
      return line;
    })] : []),
    ...STYLES.flatMap(s => { const list = GROOVES.filter(g => g.style === s); return list.length ? [head(s), ...list.map(row)] : []; }));
}
async function saveGroove(e) {
  e.preventDefault();
  const name = $('grooveName').value.trim();
  if (!name) { $('grooveNote').textContent = 'Give it a name first.'; return $('grooveName').focus(); }
  const g = grooveFrom(P, name, $('grooveStyle').value);
  if (!g) return;
  $('grooveSave').disabled = true;
  try {
    await shelf.save(g);
    $('grooveName').value = '';
    $('grooveNote').textContent = 'Saved ' + name + '.';
  } catch { $('grooveNote').textContent = 'Not saved. This device is not keeping it.'; }
  $('grooveSave').disabled = false;
  paintGrooves();
}
async function useGroove(g) {
  const kits = seats(P, g).filter(s => s.load && s.at >= 0).map(s => kitById(s.load));
  await Promise.allSettled(kits.flatMap(k => padsFor(k.id)).map(p => ensure(keyOf(p))));
  const places = seats(P, g);   // again: the kits may have changed while the sounds came in
  const alone = flat(P.clips[P.clip]).notes.every(n => places.some(s => s.at === n.pad >> 4));
  before();
  for (const { at, load } of places) if (load && at >= 0) { if (!shop.isOpen(kitById(load).pack)) trying(kitById(load).pack); putKit(P, load, at); }
  P.clips[P.clip] = layGroove(P.clips[P.clip], g, places.map(s => s.at));
  // On its own it brings its tempo and swing; put beside other parts, it takes theirs.
  if (alone) { P.bpm = g.bpm; P.swing = g.swing; }
  kitsMoved();
  roll.sel.clear();
  roll.fit();
  $('grooveDlg').close();
  after('pads', 'seq');
  if (places.some(s => s.at < 0)) say('Six kits is the most, so part of ' + g.name + ' was left out.');
  else if (!pos.playing) togglePlay();
}
function trying(id) {
  shop.tryPack(id);
  say('Trying ' + packById(id).name + (shop.CAN_BUY ? '. It plays until you close the app.' : '. It plays until you close the page.'));
}
let offered = '';
function offerPack(id, why = '') {
  if ($('packDlg').open) return;
  offered = id;
  $('packWhy').textContent = why;
  $('packWhy').hidden = !why;
  paintPack();
  $('packDlg').showModal();
}
function paintPack() {
  const p = packById(offered);
  if (!p) return;
  $('packTitle').textContent = p.name;
  $('packKits').textContent = p.kits.map(id => kitById(id).name).join(', ') + '. ' + LIBRARY.filter(s => packOf(s.file) === p.id).length + ' sounds and a beat for each kit.';
  $('packBuy').hidden = $('packRestore').hidden = !shop.CAN_BUY;
  $('packWeb').hidden = shop.CAN_BUY;
  $('packBuy').disabled = shop.owns(p.id);
  $('packBuy').textContent = shop.owns(p.id) ? 'Yours' : shop.priceOf(p.id) ? 'Buy for ' + shop.priceOf(p.id) : 'Buy';
  $('packTry').hidden = shop.isOpen(p.id);
}
function setupShop() {
  $('packTry').onclick = () => { trying(offered); $('packDlg').close(); };
  $('packBuy').onclick = async () => {
    const id = offered;
    $('packBuy').disabled = true;
    try {
      const s = await shop.buy(id);
      if (shop.owns(id)) { $('packDlg').close(); say(packById(id).name + ' is yours.'); }
      else if (s.error) say(s.error === 'unavailable' ? 'The App Store did not answer. Try again in a moment.' : 'The purchase did not go through.');
      else if (s.pending) say('Waiting for approval. The pack opens when it is approved.');
    } catch { say('The purchase did not go through.'); }
    paintPack();
  };
  $('packRestore').onclick = async () => {
    try { await shop.restore(); } catch {}
    paintPack();
    const n = PACKS.filter(p => p.id !== 'free' && shop.owns(p.id)).length;
    say(n ? 'You own ' + n + (n === 1 ? ' pack.' : ' packs.') : 'No purchases were found for this Apple account.');
    if (shop.owns(offered)) $('packDlg').close();
  };
  shop.onShop(() => { dirty('pads'); if ($('kitDlg').open) paintKits(); if ($('packDlg').open) paintPack(); paint(); });
}

// ---------- recording a sound ----------
let rec, capture;
function paintRecorder() {
  $('recGo').setAttribute('aria-pressed', !!rec);
  $('recGo').lastElementChild.textContent = rec ? 'Stop' : 'Record';
  $('recWait').disabled = !!rec;
}
async function startRecording() {
  if (pos.playing) togglePlay();   // the beat would come back in through the microphone
  const me = (rec = { left: [], right: [], frames: 0, rate: ctx.sampleRate });
  paintRecorder();
  $('recState').textContent = 'Allow the microphone to go on.';
  const take = (l, r) => { me.left.push(l); me.right.push(r); me.frames += l.length; if (me.frames / me.rate >= MAX_RECORD) stopRecording(); };
  const waiting = $('recWait').checked;
  const go = () => { $('recState').textContent = waiting ? 'Listening. Make a sound.' : 'Recording. Tap Stop when you are done.'; };
  try {
    if (NATIVE) {
      if (!(await call('ModEngine', 'micPermission')).granted) throw new Error('The microphone is off for mõdKït. Turn it on in Settings.');
      me.rate = (await call('ModEngine', 'micStart')).sampleRate;
      if (rec !== me) return void call('ModEngine', 'micStop').catch(() => {});
      let heard = !waiting;
      me.read = async () => {
        const d = await call('ModEngine', 'micRead'), n = d.frames | 0;
        if (rec !== me || !n) return;
        const all = new Float32Array(b64ToBytes(d.data).buffer), l = all.slice(0, n), r = all.slice(n, n * 2);
        me.rate = d.sampleRate || me.rate;
        let pk = 0;
        for (const v of l) pk = Math.max(pk, Math.abs(v));
        $('recMeter').value = Math.sqrt(pk);
        if (!heard && pk > 0.03) { heard = true; $('recState').textContent = 'Recording. Tap Stop when you are done.'; }
        if (heard) take(l, r.length ? r : l);
      };
      me.timer = setInterval(() => me.read().catch(() => {}), 100);
      me.end = () => { clearInterval(me.timer); call('ModEngine', 'micStop').catch(() => {}); };
      return go();
    }
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Recording needs a current browser on a secure connection.');
    wake();
    session('play-and-record');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    if (rec !== me) return stream.getTracks().forEach(t => t.stop());
    if (!capture) {
      await ctx.audioWorklet.addModule('capture.js');
      capture = new AudioWorkletNode(ctx, 'modkit-capture', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 2, channelCountMode: 'explicit' });
      const mute = ctx.createGain();   // it has to lead somewhere to be run
      mute.gain.value = 0;
      capture.connect(mute).connect(ctx.destination);
    }
    capture.port.onmessage = ({ data }) => {
      if (data.type === 'level') $('recMeter').value = Math.min(1, Math.sqrt(data.level));
      else if (data.type === 'heard') $('recState').textContent = 'Recording. Tap Stop when you are done.';
      else if (data.type === 'data') take(data.left, data.right);
      else if (data.type === 'done' && me.finish) me.finish();
    };
    const input = ctx.createMediaStreamSource(stream);
    input.connect(capture);
    me.end = () => { input.disconnect(); stream.getTracks().forEach(t => t.stop()); session('playback'); };
    me.flush = () => new Promise(ok => { me.finish = ok; capture.port.postMessage({ type: 'stop' }); setTimeout(ok, 500); });
    capture.port.postMessage({ type: 'start', wait: waiting, threshold: 0.03 });
    go();
  } catch (e) {
    if (rec === me) rec = null;
    session('playback');
    paintRecorder();
    $('recState').textContent = e.name === 'NotAllowedError' ? 'The microphone was refused. Allow it in the browser to record.' : e.name === 'NotFoundError' ? 'No microphone was found.' : e.message;
  }
}
async function stopRecording() {
  const r = rec;
  if (!r || r.stopping) return;
  r.stopping = true;
  if (r.flush) await r.flush(); else await r.read?.().catch(() => {});
  r.end?.();
  rec = null;
  paintRecorder();
  $('recMeter').value = 0;
  const join = list => { const out = new Float32Array(r.frames); let at = 0; for (const b of list) { out.set(b, at); at += b.length; } return out; };
  const l = join(r.left), rr = join(r.right), wide = l.some((v, i) => Math.abs(v - rr[i]) > 1e-4);
  const clean = r.frames && tidy({ rate: r.rate, channels: wide ? [l, rr] : [l] });
  if (!clean) { $('recState').textContent = 'That was silent. Check the microphone and try again.'; return; }
  const used = [...P.pads, ...mine].map(p => Number(/^Take (\d+)$/.exec(p.name)?.[1] || 0));
  await placeSound(P.selected, clean, { name: 'Take ' + (Math.max(...used) + 1), ...pitchOf(clean) });
  $('recDlg').close();
  hearSoon();
}
function setupRecorder() {
  $('recGo').onclick = () => (rec ? stopRecording() : startRecording());
  // Closing the sheet drops the take and lets go of the microphone.
  $('recDlg').addEventListener('close', () => { if (rec && !rec.stopping) { rec.end?.(); capture?.port.postMessage({ type: 'stop' }); rec = null; $('recMeter').value = 0; } });
}

// ---------- chop ----------
let chop;
function openChop() {
  const pad = P.pads[P.selected], s = soundOf(pad);
  chop = { pad, s, by: 'hits', start: pad.start, end: endOf(pad) };
  chop.fit = fitTempo((chop.end - chop.start) / s.rate);
  $('chopDlg').showModal();
  chop.wave ||= openChop.wave ||= new Wave($('chopWave'), { onTrim() {}, onTap() {} });
  $('chopWave').style.pointerEvents = 'none';
  $('chopTempo').closest('label').hidden = $('chopClip').closest('label').hidden = !chop.fit;
  if (chop.fit) {
    $('chopTempoLabel').textContent = 'Set the tempo to ' + chop.fit.bpm + ' BPM';
    $('chopClipLabel').textContent = 'Put the slices in clip ' + (freeClip() + 1) + ', in order';
  }
  paintChop();
}
const freeClip = () => { const i = P.clips.findIndex(c => !hasHits(c)); return i < 0 ? P.clip : i; };
function paintChop() {
  const { s, start, end } = chop;
  document.querySelectorAll('[data-chop]').forEach(b => b.setAttribute('aria-pressed', b.dataset.chop === chop.by));
  $('chopSensWrap').hidden = chop.by !== 'hits';
  $('chopCount').hidden = chop.by !== 'even';
  const cuts = chop.by === 'hits' ? onsets(slice(s, start, end), Number($('chopSens').value)).map(c => c + start) : evenCuts(start, end, Number($('chopCount').value));
  chop.parts = regions(cuts, start, end, 16);
  chop.wave.set(s, start, end, { markers: chop.parts.map(p => p[0]), color: colorOf(P.selected) });
  $('chopGo').textContent = 'Put ' + chop.parts.length + (chop.parts.length === 1 ? ' slice' : ' slices') + ' on kit ' + (sliceKit() + 1);
}
// Slices go on a kit of their own: the one the last chop made, or a new one, or with no room the last that is not in use here.
function sliceKit() {
  const here = P.selected >> 4, had = P.kits.findIndex((k, i) => k.id === 'slices' && i !== here);
  return had >= 0 ? had : P.kits.length < MAX_KITS ? P.kits.length : here === MAX_KITS - 1 ? MAX_KITS - 2 : MAX_KITS - 1;
}
function doChop() {
  const { pad, s, parts, start, fit } = chop, to = freeClip(), bank = sliceKit(), first = bank * 16;
  before();
  putKit(P, 'slices', bank, Array.from({ length: 16 }, (_, k) => {
    const p = parts[k];
    return p ? { ...structuredClone(pad), name: 'Slice ' + (k + 1), start: p[0], end: p[1], choke: 4, c: k % 7, mute: false, solo: false } : blankPad();
  }));
  if (fit && $('chopTempo').checked) P.bpm = fit.bpm;
  if (fit && $('chopClip').checked) {
    const clip = N.emptyClip(fit.bars), end = clipTicks(clip), span = chop.end - start;
    parts.forEach((p, k) => N.add(clip, { pad: first + k, at: Math.round(N.beatToTick((p[0] - start) / span * end / BEAT, P.swing)), vel: 0.9, len: Math.max(6, Math.round((p[1] - p[0]) / span * end)) }));
    P.clips[to] = clip;
    P.clip = to;
  }
  P.bank = bank;
  P.selected = first;
  roll.sel.clear();
  $('chopDlg').close();
  after('pads', 'seq');
  setView(wide.matches ? 'roll' : 'pads');
  say(parts.length + ' slices on kit ' + (bank + 1) + '.');
}
function setupChop() {
  document.querySelectorAll('[data-chop]').forEach(b => { b.onclick = () => { chop.by = b.dataset.chop; paintChop(); }; });
  $('chopSens').oninput = $('chopCount').onchange = paintChop;
  $('chopGo').onclick = doChop;
}

// ---------- mix and song ----------
// The mix has two faces: a strip for each kit, or the sixteen faders of the kit in view.
let mixKits = true;
const editKit = (k, change, tag) => { before(tag && tag + k); Object.assign(P.kits[k], change); after('pads'); };
const panText = v => (Math.abs(v) < 0.02 ? 'Pan' : Math.round(Math.abs(v) * 100) + (v < 0 ? ' L' : ' R'));
function buildKitStrips() {
  for (let k = 0; k < MAX_KITS; k++) {
    const el = document.createElement('div'), name = document.createElement('span'), pan = knob({ label: 'Pan', min: -1, max: 1, def: 0, two: true, show: panText, get: () => P.kits[k]?.pan ?? 0, set: (v, tag) => editKit(k, { pan: v }, tag) });
    el.className = 'fader strip6';
    el.tabIndex = 0;
    el.setAttribute('role', 'slider');
    el.setAttribute('aria-valuemin', 0);
    el.setAttribute('aria-valuemax', 100);
    el.style.setProperty('--c', KIT_COLORS[k]);
    const foot = document.createElement('div'), mute = document.createElement('button'), solo = document.createElement('button');
    foot.className = 'ms';
    mute.textContent = 'M'; solo.textContent = 'S';
    mute.onclick = () => editKit(k, { mute: !P.kits[k].mute });
    solo.onclick = () => editKit(k, { solo: !P.kits[k].solo });
    foot.append(mute, solo);
    el.append(name, pan, foot);
    let from, tag;
    el.onpointerdown = e => { if (e.target.closest('button,.knob') || e.button > 0) return; e.preventDefault(); el.setPointerCapture(e.pointerId); from = { y: e.clientY, v: P.kits[k].vol }; tag = 'kitvol' + performance.now(); if (P.bank !== k) setBank(k); };
    el.onpointermove = e => { if (from) editKit(k, { vol: clamp(from.v + (from.y - e.clientY) / el.clientHeight, 0, 1) }, tag); };
    el.onpointerup = el.onpointercancel = () => { from = null; };
    el.ondblclick = e => { if (!e.target.closest('button,.knob')) editKit(k, { vol: 0.8 }); };
    el.onkeydown = e => { const d = { ArrowUp: 0.02, ArrowDown: -0.02 }[e.key]; if (d && e.target === el) { e.preventDefault(); e.stopPropagation(); editKit(k, { vol: clamp(P.kits[k].vol + d, 0, 1) }, 'kitvolkey'); } };
    el.paint = () => {
      const kit = P.kits[k];
      el.hidden = !kit;
      if (!kit) return;
      el.style.setProperty('--v', kit.vol);
      el.classList.toggle('muted', !kitHeard(P.kits, k));
      el.classList.toggle('sel', k === P.bank);
      name.textContent = k + 1 + ' ' + kitTitle(kit);
      el.setAttribute('aria-label', 'Kit ' + (k + 1) + ', ' + kitTitle(kit) + ', level');
      el.setAttribute('aria-valuenow', Math.round(kit.vol * 100));
      mute.setAttribute('aria-pressed', kit.mute); mute.setAttribute('aria-label', 'Mute kit ' + (k + 1));
      solo.setAttribute('aria-pressed', kit.solo); solo.setAttribute('aria-label', 'Solo kit ' + (k + 1));
      pan.paint();
    };
    $('kitFaders').append(el);
  }
  document.querySelectorAll('[data-mix]').forEach(b => { b.onclick = () => { mixKits = b.dataset.mix === 'kits'; paint(); }; });
}
function buildMix() {
  buildKitStrips();
  for (let k = 0; k < 16; k++) {
    const el = document.createElement('div'), i = () => P.bank * 16 + k;
    el.className = 'fader';
    el.tabIndex = 0;
    el.setAttribute('role', 'slider');
    el.setAttribute('aria-valuemin', 0);
    el.setAttribute('aria-valuemax', 100);
    el.innerHTML = '<span></span><button>M</button>';
    let from, tag;
    el.onpointerdown = e => { if (e.target.closest('button') || e.button > 0) return; e.preventDefault(); el.setPointerCapture(e.pointerId); from = { y: e.clientY, v: P.pads[i()].gain }; tag = 'fader' + performance.now(); if (P.selected !== i()) select(i()); };
    el.onpointermove = e => { if (from) editPad({ gain: clamp(from.v + (from.y - e.clientY) / el.clientHeight, 0, 1) }, tag, i()); };
    el.onpointerup = el.onpointercancel = () => { from = null; };
    el.ondblclick = e => { if (!e.target.closest('button')) editPad({ gain: 0.8 }, null, i()); };
    el.onkeydown = e => { const d = { ArrowUp: 0.02, ArrowDown: -0.02 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); editPad({ gain: clamp(P.pads[i()].gain + d, 0, 1) }, 'faderkey', i()); } };
    el.lastChild.onclick = () => editPad({ mute: !P.pads[i()].mute }, null, i());
    $('faders').append(el);
  }
  for (const k of MIX_KNOBS) $('master').append(knob(k));
  $('addChain').onclick = () => { if (P.song.length < 64) { before(); P.song.push(P.clip); after('seq'); $('chain').scrollLeft = 1e6; } };
  $('modeClip').onclick = () => { P.songMode = false; after('seq'); };
  $('modeSong').onclick = () => { P.songMode = true; after('seq'); };
}
function paintMix() {
  $('kitFaders').hidden = !mixKits;
  $('faders').hidden = mixKits;
  for (const b of document.querySelectorAll('[data-mix]')) b.setAttribute('aria-pressed', (b.dataset.mix === 'kits') === mixKits);
  $('mixPads').textContent = 'Kit ' + (P.bank + 1) + "'s pads";
  for (const el of $('kitFaders').children) el.paint();
  [...$('faders').children].forEach((el, k) => {
    const i = P.bank * 16 + k, pad = P.pads[i];
    el.style.setProperty('--c', colorOf(i));
    el.style.setProperty('--v', pad.gain);
    el.classList.toggle('muted', pad.mute);
    el.firstChild.textContent = pad.name;
    el.setAttribute('aria-label', (pad.name || 'Empty') + ' level');
    el.setAttribute('aria-valuenow', Math.round(pad.gain * 100));
    el.lastChild.setAttribute('aria-pressed', pad.mute);
    el.lastChild.setAttribute('aria-label', 'Mute ' + pad.name);
  });
  for (const k of $('master').children) k.paint();
  paintChain();
}
function paintChain() {
  $('addChain').textContent = 'Add clip ' + (P.clip + 1);
  $('modeClip').setAttribute('aria-pressed', !P.songMode);
  $('modeSong').setAttribute('aria-pressed', P.songMode);
  $('chain').replaceChildren(...P.song.map((c, at) => {
    const b = document.createElement('button');
    b.textContent = c + 1;
    b.title = 'Clip ' + (c + 1) + '. Tap to take it out.';
    b.setAttribute('aria-label', b.title);
    if (P.songMode && pos.playing && pos.songPos === at) b.className = 'now';
    b.onclick = () => { if (P.song.length > 1) { before(); P.song.splice(at, 1); after('seq'); } else say('A song needs one clip.'); };
    return b;
  }));
}

// ---------- files ----------
function download(data, name, type) {
  // The app's web view has no downloads: it hands the file to the share sheet, or a save panel on a Mac.
  if (NATIVE) return void call('ModEngine', 'shareFile', { name, data: bytesToB64(data) }).catch(e => say(e.message || 'The file was not saved.'));
  const url = URL.createObjectURL(new Blob([data], { type })), a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
const safeName = s => (s || '').replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'mõdKït';
async function rendered(song) {
  const used = song ? P.song.map(i => P.clips[i]) : [P.clips[P.clip]];
  const missing = new Set(used.flatMap(c => flat(c, P.swing).notes.map(n => P.pads[n.pad].pack)).filter(id => !shop.owns(id)));
  if (missing.size) { $('menuDlg').close(); offerPack([...missing][0], 'This uses sounds from ' + [...missing].map(id => packById(id).name).join(' and ') + '. Trying a pack does not cover saving a WAV.'); return null; }
  if (!used.some(hasHits)) { say(song ? 'The song is empty.' : 'Clip ' + (P.clip + 1) + ' is empty.'); return null; }
  say('Making the file.');
  await Promise.allSettled(P.pads.map(p => ensure(keyOf(p))));
  await new Promise(r => setTimeout(r, 30));   // lets the message show before the work holds the page
  return renderWav(P, new Map([...ids].map(([k, id]) => [id, sounds.get(k)])), idOf, { song });
}
async function saveWav(song) {
  const out = await rendered(song);
  if (!out) return;
  download(encodeWav(out, 44100), safeName(P.name) + (song ? '' : ' clip ' + (P.clip + 1)) + '.wav', 'audio/wav');
  say('Saved.');
}
async function bounce() {
  const out = await rendered(false), i = P.selected;
  if (!out) return;
  $('menuDlg').close();
  await placeSound(i, { rate: 44100, channels: out }, { name: 'Clip ' + (P.clip + 1), more: { gain: 0.894 } });   // 0.894 plays a sound as loud as it is
  say('Clip ' + (P.clip + 1) + ' is now a sound on pad ' + tagOf(i) + '.');
}
async function packed() {
  const audio = {};
  for (const id of userAudio(P)) { const s = sounds.get('user:' + id) || await store.loadAudio(id); if (s) audio[id] = s; }
  return pack(P, audio);
}
async function saveProjectFile() {
  try {
    const data = await packed();
    if (NATIVE) { const r = await native('projectSave', { name: fileName || safeName(P.name), data: bytesToB64(data), inPlace: true }); fileName = r.name; say('Saved ' + r.name + ' in ' + r.where + '.'); }
    else { download(data, safeName(P.name) + '.modkit', 'application/octet-stream'); say('Saved.'); }
  } catch (e) { say(e.message || 'The project was not saved.'); }
}
async function openBytes(buf, name = '') {
  try {
    const { project, audio, sampler } = unpack(buf, name.replace(/\.modsampler$/i, '') || undefined);
    for (const [id, s] of Object.entries(audio)) { putSound('user:' + id, s); await store.saveAudio(id, s).catch(() => {}); }
    before();
    P = project;
    kitsMoved();
    fileName = sampler ? '' : name.replace(/\.modkit$/i, '');
    roll.sel.clear();
    roll.fit();
    $('menuDlg').close();
    after('pads', 'mix', 'seq');
    await loadAll();
    adoptSamples();
    say('Opened ' + (fileName || P.name) + '.');
  } catch (e) { say(e.message.startsWith('This is not') ? e.message : 'That project could not be opened.'); }
}
// Sounds that neither the project nor My samples has are cleared out when the page opens, never while Undo could still
// want one. If the list could not be read, nothing is.
async function tidyStore() {
  const used = new Set([...userAudio(P), ...(await store.loadMine()).map(m => m.id)]);
  for (const id of await store.audioIds()) if (!used.has(id)) await store.deleteAudio(id);
}

// ---------- menu ----------
function ask(title, text, yes, then) {
  $('askTitle').textContent = title; $('askText').textContent = text; $('askYes').textContent = yes;
  $('askYes').onclick = () => { $('askDlg').close(); then(); };
  $('askDlg').showModal();
}
// Ableton's licence asks for exactly these words, on a row that opens their own pane.
function paintLink() { $('linkBtn').textContent = 'Ableton Link: ' + (pos.linkEnabled ? 'Enabled' : 'Disabled'); }
function setupMenu() {
  $('menuBtn').onclick = () => { $('projName').value = P.name; $('snapRec').checked = prefs.snap; $('touchVel').checked = prefs.touchVel; $('menuDlg').showModal(); };
  $('projName').oninput = () => { P.name = $('projName').value; clearTimeout(saveTimer); saveTimer = setTimeout(save, 500); };
  $('snapRec').onchange = () => { prefs.snap = $('snapRec').checked; savePrefs(); };
  $('touchVel').onchange = () => { prefs.touchVel = $('touchVel').checked; savePrefs(); };
  $('wavClip').onclick = () => saveWav(false);
  $('wavSong').onclick = () => saveWav(true);
  $('bounce').onclick = bounce;
  $('saveProj').onclick = saveProjectFile;
  $('openProj').onclick = async () => {
    if (!NATIVE) return $('projIn').click();
    try { const d = await native('projectOpen'); if (d?.data) openBytes(b64ToBytes(d.data).buffer, d.name); } catch (e) { say(e.message || 'That project could not be opened.'); }
  };
  $('projIn').onchange = async () => { const f = $('projIn').files[0]; $('projIn').value = ''; if (f) openBytes(await f.arrayBuffer(), f.name); };
  $('newProj').onclick = () => ask('Start a new project?', 'Your clips and pads are cleared. Save the project first to keep them.', 'Start new', () => {
    before(); P = newProject(P.kits[0].id, { beat: false }); fileName = ''; kitsMoved(); roll.sel.clear(); roll.fit(); $('menuDlg').close(); after('pads', 'mix', 'seq'); loadAll();
  });
  for (const s of STYLES) $('grooveStyle').append(new Option(s, s));
  $('grooveBtn').onclick = $('clipGroove').onclick = openGrooves;
  $('grooveForm').onsubmit = saveGroove;
  $('helpBtn').onclick = () => $('helpDlg').showModal();
  if (NATIVE) { $('linkBtn').hidden = false; paintLink(); $('linkBtn').onclick = () => native('linkSettings').catch(() => {}); }
  const lifts = new Map();   // a key let go of stops the pad it started, whichever is chosen by then
  const connect = setupMidi({
    pad: (k, vel) => { hit(P.bank * 16 + k, 0, vel); setTimeout(() => lift(P.bank * 16 + k), 60); },
    noteOn: (n, vel) => { lifts.get(n)?.(); const i = P.selected, note = keyNote(n); lifts.set(n, () => lift(i, note)); hit(i, note, vel); }, noteOff: n => { lifts.get(n)?.(); lifts.delete(n); },
    status: (text, ok) => { $('midiStatus').textContent = text; if (ok) $('midiBtn').hidden = true; },
  });
  if (connect) $('midiBtn').onclick = connect; else { $('midiBtn').hidden = true; $('midiStatus').textContent = ''; }
}

// ---------- transport, views, keys ----------
function setupTransport() {
  $('play').onclick = togglePlay;
  $('recSeq').onclick = () => { recording = recording ? false : performance.now(); setRec(recording); };
  $('keep').onclick = keep;
  $('undo').onclick = () => step(past, future);
  $('redo').onclick = () => step(future, past);
  $('click').onclick = () => { prefs.click = !prefs.click; savePrefs(); dirty('seq'); paintTransport(); };
  $('bpm').onchange = () => { const v = Number($('bpm').value); if (v >= 40 && v <= 240) { before('bpm'); P.bpm = Math.round(v * 10) / 10; after('seq'); } else $('bpm').value = P.bpm; };
  $('bpm').onkeydown = e => { if (e.key === 'Enter') $('bpm').blur(); };
}
function paintTransport() {
  const on = pos.playing || pos.wanted;
  $('play').querySelector('use').setAttribute('href', on ? '#i-stop' : '#i-play');
  $('play').setAttribute('aria-label', on ? 'Stop' : 'Play');
  $('recSeq').setAttribute('aria-pressed', !!recording);
  $('click').setAttribute('aria-pressed', !!prefs.click);
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
  if (document.activeElement !== $('bpm')) $('bpm').value = P.bpm;
}
const wide = matchMedia('(min-width:860px), (max-height:480px) and (orientation:landscape)');
function setView(v) {
  if (wide.matches && v === 'pads') v = 'roll';   // there the pads are always out
  if (v !== view) panel.close();
  view = v;
  if (v === 'steps' || v === 'roll') {   // one clip menu and one hit panel, on whichever is shown
    $('view-' + v).querySelector('.tools').prepend($('clipSel'));
    $('view-' + v).insertBefore($('hitPanel'), $('view-' + v).querySelector('.acts'));
  }
  document.querySelector('main').dataset.view = v;
  for (const name of ['steps', 'sound', 'roll', 'mix']) $('view-' + name).hidden = name !== v;
  $('view-pads').hidden = !wide.matches && v !== 'pads';
  document.querySelectorAll('nav [data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === v));
  kick();
  paint();
}
let painting = false;
function paint() {
  if (painting) return;
  painting = true;
  requestAnimationFrame(() => {
    painting = false;
    $('kitName').textContent = kitTitle(P.kits[P.bank]);
    $('kitBtn').firstChild.textContent = 'Kit ' + (P.bank + 1);
    paintTransport();
    paintPads();
    paintClips();
    if (!$('view-pads').hidden && !pos.playing) drawClip($('mini'), P.clips[P.clip], { big: true });
    if (view === 'sound') paintSound();
    if (view === 'roll') paintRoll();
    if (view === 'steps') paintSteps();
    if (view === 'mix') paintMix();
  });
}
const KEYS = { Digit1: 12, Digit2: 13, Digit3: 14, Digit4: 15, KeyQ: 8, KeyW: 9, KeyE: 10, KeyR: 11, KeyA: 4, KeyS: 5, KeyD: 6, KeyF: 7, KeyZ: 0, KeyX: 1, KeyC: 2, KeyV: 3 };
const typed = new Map();
function moveOctave(d) { octave = clamp(octave + d, -3, 2); paint(); }
function setupKeys() {
  addEventListener('keydown', e => {
    if (e.target.matches('input:not([type=checkbox]),select') || document.querySelector('dialog[open]')) return;
    if (e.metaKey || e.ctrlKey) {
      const k = e.key.toLowerCase();
      if (k === 'z') { e.preventDefault(); e.shiftKey ? step(future, past) : step(past, future); }
      if (k === 'd' && view === 'roll') { e.preventDefault(); doubleUp(); }
      if (k === 'a' && view === 'roll') { e.preventDefault(); roll.sel = new Set(P.clips[P.clip].notes.filter(n => roll.shown(n))); paintRoll(); }
      return;
    }
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) togglePlay(); return; }
    if (view === 'steps' && panel.isOpen && e.key === 'Escape') return panel.close();
    if (view === 'roll' && roll.sel.size) {
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return deleteNotes(); }
      if (e.key === 'Escape') { panel.close(); roll.sel.clear(); return paintRoll(); }
      const list = roll.selection();
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); return editClip(c => N.moveBy(c, list, (e.key === 'ArrowLeft' ? -1 : 1) * roll.grid), 'arrow'); }
      if (roll.mode === 'notes' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); const d = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 12 : 1); return editClip(() => { for (const n of list) n.note = clamp(n.note + d, -24, 47); }, 'arrow'); }
    }
    if (padMode === 'keys') {
      if ((e.code === 'KeyZ' || e.code === 'KeyX') && !e.repeat) return moveOctave(e.code === 'KeyZ' ? -1 : 1);
      const at = typedKey(e.code), i = P.selected;
      if (at < 0 || e.repeat || typed.has(e.code) || !P.pads[i].src) return;
      const n = lowest(P.pads[i].root, octave) + at, note = keyNote(n), el = keys.at(n);
      if (Math.abs(n - P.pads[i].root) > SPAN) return;
      typed.set(e.code, [i, note, el]);
      el.classList.add('down');
      return hit(i, note, 0.85);
    }
    const k = KEYS[e.code];
    if (k === undefined || e.repeat || typed.has(e.code)) return;
    const [i, note, fixed] = plays(k), el = [...$('grid').children].find(x => Number(x.dataset.k) === k);
    typed.set(e.code, [i, note, el]);
    el.classList.add('down', 'hit');
    if (padMode === 'pads') select(i);
    hit(i, note, fixed || 0.9);
  });
  const up = code => { const t = typed.get(code); if (!t) return; typed.delete(code); t[2].classList.remove('down', 'hit'); lift(t[0], t[1]); };
  addEventListener('keyup', e => up(e.code));
  addEventListener('blur', () => { for (const c of [...typed.keys()]) up(c); });   // a key let go of elsewhere is never heard of
}

function setup() {
  buildPads();
  buildKeys();
  buildKitRow();
  buildClips();
  document.querySelectorAll('[data-view]:not(main)').forEach(b => { b.onclick = () => setView(b.dataset.view); });
  document.querySelectorAll('[data-padmode]').forEach(b => { b.onclick = () => { padMode = b.dataset.padmode; paint(); }; });
  $('repeatBtn').onclick = () => { repeating = !repeating; if (!repeating) for (let i = 0; i < PADS; i++) player?.event(EV.REPEAT, i, P.pads[i].root, 0, 0); paint(); };
  for (const r of Object.keys(GRIDS).filter(r => r !== '1/4T' && GRIDS[r] % 1 === 0)) { const b = document.createElement('button'); b.textContent = r; b.dataset.rate = r; b.onclick = () => { rate = r; paint(); }; $('rates').append(b); }
  for (const s of Object.keys(SCALES)) $('scaleSel').append(new Option(s, s));
  $('scaleSel').onchange = () => { prefs.scale = $('scaleSel').value; savePrefs(); paint(); };
  $('octDown').onclick = () => moveOctave(-1);
  $('octUp').onclick = () => moveOctave(1);
  $('mini').onclick = () => setView('roll');
  $('kitBtn').onclick = () => openKits();
  document.querySelectorAll('[data-kitsort]').forEach(b => { b.onclick = () => { kitSort = b.dataset.kitsort; paintKits(); $('kitList').scrollTop = 0; }; });
  $('kitGone').onclick = () => {
    const title = kitTitle(P.kits[kitBank]);
    before(); removeKit(P, kitBank); kitsMoved(); roll.sel.clear(); $('kitDlg').close(); after('pads', 'seq');
    say(title + ' is out. Undo brings it back.');
  };
  $('emptyClip').onclick = () => { editClip(c => { c.notes = []; c.lanes = {}; }); $('clipDlg').close(); };
  document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
  document.querySelectorAll('dialog').forEach(d => { d.addEventListener('click', e => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); } }); });
  setupTransport(); setupRoll(); setupSteps(); setupSound(); setupRecorder(); setupChop(); setupShop(); buildMix(); setupMenu(); setupKeys();
  addEventListener('pointerdown', wake, true);
  wide.addEventListener('change', () => setView(view));
  addEventListener('resize', paint);
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return kick();
    save();
    if (!NATIVE && !pos.playing) ctx?.suspend();
  });
  // Files dropped on the page go to the chosen pad and the ones after it.
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', async e => { e.preventDefault(); const list = [...e.dataTransfer.files], f = list.find(x => /\.(modkit|modsampler)$/i.test(x.name)); if (f) openBytes(await f.arrayBuffer(), f.name); else loadFiles(list); });
}

async function boot() {
  setup();
  setView('pads');
  try { const saved = await store.loadProject(); if (saved) P = upgrade(saved); } catch { say('This browser is not keeping your work. Save the project to keep it.'); }
  setView(view);
  try { await start(); } catch (e) { say(e.message); }
  try { mine = [...mine, ...(await store.loadMine()).sort((a, b) => b.added - a.added)]; } catch {}
  if (ctx) await loadAll();
  if (!prefs.mine) { adoptSamples(); prefs.mine = true; savePrefs(); }   // work from before there was a list
  tidyStore().catch(() => {});
  shop.refresh();
  document.fonts?.ready.then(paint);
  if (NATIVE) {
    listen('ModKit', 'document', d => { if (d?.data) openBytes(b64ToBytes(d.data).buffer, d.name); });
    native('pendingDocument').then(d => { if (d?.data) openBytes(b64ToBytes(d.data).buffer, d.name); }, () => {});
  }
  // For the checks in modkit/test.
  window.modkit = { get project() { return P; }, get mine() { return mine; }, get pos() { return pos; }, get ctx() { return ctx; }, get player() { return player; }, sounds, roll, steps, panel, shop, setView, rendered, packed, openBytes };
}
boot();
