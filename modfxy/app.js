/* mõdFXY's page: the pad, the patches, the song and the microphone. The sound is audio.js. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const audio = window.ModFxyAudio(), native = window.ModFxyNative || {};
  // The tables only, for the menus: nothing is built until the first touch.
  const { PARAMS, PRESETS } = window.ModFxyEngine(null, null, null);
  const KEYS = Object.keys(PARAMS).filter(k => !PARAMS[k].src);      // the src ones move a sampler clip, which mõdFXY has no use for
  const KNOB_KEYS = KEYS.filter(k => k !== 'iso');                   // Isolate has no "off" to rest at
  const FACTORY = PRESETS.filter(p => PARAMS[p.x] && PARAMS[p.y] && !PARAMS[p.x].src && !PARAMS[p.y].src && KEYS.includes(p.x));
  const HUES = [358, 28, 47, 125, 176, 210, 268];                    // the suite's seven part colours, left to right
  const clamp = v => Math.max(0, Math.min(1, v));
  const rest = k => PARAMS[k].base == null ? 0 : PARAMS[k].base;

  // ── What is remembered between visits ──
  const S = { patch: 'Filter Sweep', x: 'cutoff', y: 'reso', filter: 0, mix: 1, release: 0.42, bpm: 120,
    knobs: [{ k: 'dtime', v: rest('dtime') }, { k: 'reverb', v: 0 }], mine: [],
    songLevel: 0.8, micLevel: 0.8, songFx: true, micFx: true, repeat: true };
  try {
    const o = JSON.parse(localStorage.getItem('modfxy') || '{}');
    const num = (k, lo, hi) => { if (typeof o[k] === 'number' && isFinite(o[k])) S[k] = Math.max(lo, Math.min(hi, o[k])); };
    const good = p => p && KEYS.includes(p.x) && KEYS.includes(p.y);
    if (good(o)) { S.x = o.x; S.y = o.y; }
    num('filter', 0, 2); num('mix', 0, 1); num('release', 0, 2.5); num('bpm', 40, 240); num('songLevel', 0, 1); num('micLevel', 0, 1.5);
    ['songFx', 'micFx', 'repeat'].forEach(k => { if (typeof o[k] === 'boolean') S[k] = o[k]; });
    if (typeof o.patch === 'string' || o.patch === null) S.patch = o.patch;
    if (Array.isArray(o.knobs)) o.knobs.slice(0, 2).forEach((n, i) => { if (n && KNOB_KEYS.includes(n.k) && isFinite(n.v)) S.knobs[i] = { k: n.k, v: clamp(+n.v) }; });
    if (Array.isArray(o.mine)) S.mine = o.mine.filter(p => good(p) && typeof p.name === 'string').slice(0, 60);
  } catch (e) {}
  let saveT = 0;
  function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem('modfxy', JSON.stringify(S)); } catch (e) {} }, 200); }

  let statusT = 0;
  function say(text, ms) { $('status').textContent = text; clearTimeout(statusT); if (ms !== 0) statusT = setTimeout(() => { $('status').textContent = ''; }, ms || 3500); }
  const pressed = (id, on) => $(id).setAttribute('aria-pressed', String(!!on));

  // ── The pad's state, handed to the effects whole on every change ──
  const pos = { x: 0.5, y: 0.5 };
  let engaged = false, tail = false, hold = false;
  function push() {
    audio.setState({
      sends: { main: { rev: 0, dly: 0, drv: 0, lmode: 0, lcut: 1, lres: 0, ldrv: 0, mix: S.mix } },
      pad: { x: S.x, y: S.y, targets: ['main'], engaged, tail, pos, flt: S.filter },
      stat: S.knobs, release: S.release
    });
  }
  function setPos(x, y) { pos.x = clamp(x); pos.y = clamp(y); push(); capture(); readout(); }
  function touchDown() { engaged = true; tail = false; push(); readout(); wakeFrame(); }
  function letGo(lift) { engaged = false; tail = lift; push(); readout(); }
  function wake() { return audio.start().catch(e => { console.error(e); say('Sound could not start.'); }); }

  function readout() {
    const X = PARAMS[S.x], Y = PARAMS[S.y];
    $('x-name').textContent = X.label; $('y-name').textContent = Y.label;
    $('x-value').textContent = engaged ? X.fmt(pos.x) : ''; $('y-value').textContent = engaged ? Y.fmt(pos.y) : '';
    $('pad').classList.toggle('live', engaged);
  }
  let spokenT = 0;
  function speak() { clearTimeout(spokenT); spokenT = setTimeout(() => { $('pad-values').textContent = PARAMS[S.x].label + ' ' + PARAMS[S.x].fmt(pos.x) + ', ' + PARAMS[S.y].label + ' ' + PARAMS[S.y].fmt(pos.y); }, 300); }

  // ── A recorded move: one touch, rounded up to whole bars, then looped (as mõdRïff's pad does) ──
  const move = { armed: false, taking: false, playing: false, frames: [], length: 0, t0: 0 };
  const now = () => { const c = audio.context(); return c ? c.currentTime : performance.now() / 1000; };
  function capture() { if (move.taking) move.frames.push({ t: now() - move.t0, x: pos.x, y: pos.y }); }
  function moveStop() { if (!move.playing) return; move.playing = false; if (!hold) letGo(true); moveButtons(); }
  function movePlay() { if (move.frames.length < 2) return; move.playing = true; move.t0 = now(); touchDown(); moveButtons(); }
  function moveEnd() {
    move.taking = false;
    const raw = now() - move.t0, bar = 240 / S.bpm;
    if (move.frames.length < 3) { move.frames = []; move.armed = true; moveButtons(); say('Nothing recorded. Touch the pad and move.'); return; }
    move.length = Math.max(1, Math.ceil(raw / bar - 0.1)) * bar;
    if (raw > move.length) move.frames.forEach(f => { f.t *= move.length / raw; });
    movePlay();
  }
  function moveStep() {
    const f = move.frames, last = f[f.length - 1], p = (now() - move.t0) % move.length;
    let a, b;
    if (p >= last.t) { a = last; b = { t: move.length, x: f[0].x, y: f[0].y }; }     // travel home over what is left of the bar
    else { let i = 0; while (i < f.length - 1 && f[i + 1].t <= p) i++; a = f[i]; b = f[Math.min(i + 1, f.length - 1)]; }
    const k = clamp((p - a.t) / Math.max(1e-4, b.t - a.t));
    setPos(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k);
  }
  function moveButtons() {
    pressed('move', move.armed || move.taking);
    $('move').textContent = move.taking ? 'Recording' : move.armed ? 'Touch the pad' : 'Record a move';
    $('loop-move').hidden = move.frames.length < 2 || move.taking || move.armed; pressed('loop-move', move.playing);
  }
  $('move').onclick = () => { if (move.armed) move.armed = false; else { moveStop(); move.armed = true; } moveButtons(); };
  $('loop-move').onclick = () => { wake(); if (move.playing) moveStop(); else movePlay(); };

  // ── The pad ──
  const pad = $('pad');
  let box = null, finger = null, buzz = 0;
  const place = e => { box = box || pad.getBoundingClientRect(); setPos((e.clientX - box.left) / box.width, 1 - (e.clientY - box.top) / box.height); };
  pad.addEventListener('pointerdown', e => {
    if (finger !== null || e.button > 0) return;
    e.preventDefault(); pad.focus({ preventScroll: true });
    finger = e.pointerId; box = null;
    try { pad.setPointerCapture(e.pointerId); } catch (err) {}
    wake();
    if (move.playing) { move.playing = false; moveButtons(); }
    if (move.armed) { move.armed = false; move.taking = true; move.frames = []; move.t0 = now(); moveButtons(); }
    place(e); touchDown();
    if (native.haptic) native.haptic('kaoss');
  });
  pad.addEventListener('pointermove', e => {
    if (e.pointerId !== finger) return;
    place(e);
    if (native.haptic && e.timeStamp - buzz > 90) { buzz = e.timeStamp; native.haptic('kaoss'); }
  });
  const up = e => {
    if (e.pointerId !== finger) return;
    finger = null; box = null;
    if (move.taking) { moveEnd(); return; }
    if (!hold) letGo(true);
  };
  pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
  pad.addEventListener('keydown', e => {
    const s = e.shiftKey ? 0.01 : 0.05, d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] }[e.key];
    if (e.key === 'Escape') { moveStop(); letGo(false); }
    else if (e.key === ' ' || e.key === 'Enter') { wake(); if (engaged) { moveStop(); letGo(true); } else touchDown(); }
    else if (d) { wake(); if (!engaged) touchDown(); setPos(pos.x + d[0], pos.y + d[1]); }
    else return;
    e.preventDefault(); speak();
  });
  $('hold').onclick = () => { hold = !hold; pressed('hold', hold); if (!hold && finger === null && !move.playing) letGo(true); };
  $('clear').onclick = () => {
    hold = false; pressed('hold', false); move.playing = move.armed = move.taking = false; move.frames = []; moveButtons();
    S.knobs.forEach(n => { n.v = rest(n.k); }); S.mix = 1; letGo(false); controls(); save();
  };

  // ── Drawing: the grid, the last second of travel, and a glow that breathes with the sound ──
  const cv = $('pad-canvas'), g = cv.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)');
  let trail = [], level = 0, samples = null;
  function hue(x) { const f = clamp(x) * (HUES.length - 1), i = Math.min(HUES.length - 2, Math.floor(f)), a = HUES[i] - (i ? 0 : 360); return a + (HUES[i + 1] - a) * (f - i); }
  function drawPad(t) {
    const w = pad.clientWidth, h = pad.clientHeight, r = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(170,179,216,.13)'; g.lineWidth = 1; g.beginPath();
    for (let i = 1; i < 8; i++) { g.moveTo(w * i / 8, 0); g.lineTo(w * i / 8, h); g.moveTo(0, h * i / 8); g.lineTo(w, h * i / 8); }
    g.stroke();
    if (engaged) trail.push({ t, x: pos.x, y: pos.y });
    trail = trail.filter(p => t - p.t < 900);
    if (!still.matches) for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1], b = trail[i], k = 1 - (t - b.t) / 900;
      if (b.t - a.t > 120) continue;
      g.strokeStyle = `hsla(${hue(b.x)},90%,65%,${k * 0.7})`; g.lineWidth = 2 + k * 10; g.lineCap = 'round';
      g.beginPath(); g.moveTo(a.x * w, (1 - a.y) * h); g.lineTo(b.x * w, (1 - b.y) * h); g.stroke();
    }
    if (!engaged) return;
    const x = pos.x * w, y = (1 - pos.y) * h, c = hue(pos.x), size = Math.max(w, h) * (0.25 + 0.35 * level);
    const glow = g.createRadialGradient(x, y, 0, x, y, size);
    glow.addColorStop(0, `hsla(${c},90%,62%,.5)`); glow.addColorStop(1, `hsla(${c},90%,62%,0)`);
    g.fillStyle = glow; g.fillRect(0, 0, w, h);
    g.strokeStyle = `hsla(${c},90%,72%,.6)`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
    g.beginPath(); g.arc(x, y, 13, 0, 7); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
  }
  // The loop runs only while something on screen can change: a finger or a move on the pad, its trail
  // fading, a song playing or a recording's clock. It used to run for as long as the page was open,
  // which cost battery with nothing happening. Any input starts it again (wakeFrame).
  let looping = false;
  function wakeFrame() { if (!looping) { looping = true; requestAnimationFrame(frame); } }
  ['pointerdown', 'pointermove', 'keydown', 'click', 'input', 'change'].forEach(n => addEventListener(n, wakeFrame, { capture: true, passive: true }));
  addEventListener('resize', wakeFrame);
  function frame(t) {
    const an = audio.meter();
    let peak = 0;
    if (an) { samples = samples || new Float32Array(an.fftSize); an.getFloatTimeDomainData(samples); for (const v of samples) peak = Math.max(peak, Math.abs(v)); }
    level = Math.max(peak, level * 0.9);
    if (move.playing) moveStep();
    drawPad(t);
    if (audio.hasSong()) drawWave();
    if (audio.recording()) { const s = Math.floor((performance.now() - recT0) / 1000); $('record-label').textContent = clock(s); }
    if (engaged || trail.length || move.playing || audio.playing() || audio.recording()) requestAnimationFrame(frame);
    else looping = false;
  }

  // ── Song ──
  const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const wave = $('wave'); let peaks = null, drawn = '';
  function measurePeaks(b) {
    const n = 400, out = new Float32Array(n), d = b.getChannelData(0), step = d.length / n, hop = Math.max(1, Math.floor(step / 400));
    for (let i = 0; i < n; i++) for (let k = Math.floor(i * step); k < (i + 1) * step && k < d.length; k += hop) out[i] = Math.max(out[i], Math.abs(d[k]));
    const top = Math.max(0.01, ...out); return out.map(v => v / top);
  }
  function drawWave() {
    const w = wave.clientWidth, h = wave.clientHeight, r = Math.min(2, devicePixelRatio || 1), at = audio.position(), len = audio.duration();
    const key = w + ':' + h + ':' + Math.round(at / len * w * r);
    if (!w || key === drawn) return; drawn = key;
    wave.width = w * r; wave.height = h * r;
    const c = wave.getContext('2d'); c.scale(r, r);
    const bars = Math.floor(w / 4);
    for (let i = 0; i < bars; i++) {
      const v = Math.max(0.04, peaks[Math.floor(i / bars * peaks.length)]), x = i * 4, played = x / w < at / len;
      c.fillStyle = played ? `hsl(${hue(i / bars)} 85% 65%)` : '#465088'; c.fillRect(x, h / 2 - v * h / 2, 2.5, v * h);
    }
    const s = Math.floor(at);
    if (+wave.getAttribute('aria-valuenow') !== s || !$('song-time').textContent) {
      wave.setAttribute('aria-valuenow', s); wave.setAttribute('aria-valuetext', clock(at) + ' of ' + clock(len));
      $('song-time').textContent = clock(at) + ' / ' + clock(len);
    }
  }
  function playButton() {
    wakeFrame();
    const on = audio.playing();
    $('play-shape').setAttribute('d', on ? 'M7 5h4v14H7zM13 5h4v14h-4z' : 'M8 5v14l11-7z'); $('play').setAttribute('aria-label', on ? 'Pause' : 'Play');
    if (native.awake) native.awake(on || audio.micLive());
  }
  async function openFile(file) {
    if (!file) return;
    say('Opening…', 0);
    try {
      const b = await audio.open(await file.arrayBuffer());
      peaks = measurePeaks(b); drawn = '';
      $('song-name').textContent = file.name.replace(/\.[^.]+$/, ''); $('song-time').textContent = '';
      wave.setAttribute('aria-valuemax', Math.floor(b.duration));
      $('play').disabled = false; wave.hidden = $('song-more').hidden = false; $('empty').hidden = true;
      $('open').textContent = 'Change'; $('open').classList.remove('main');
      await audio.play(); playButton();
      const found = audio.findTempo(b);
      if (found) { setTempo(found); say('Tempo set to ' + found + '. Tap to change it.'); } else say('Tap the tempo so echoes land in time.');
    } catch (e) { console.warn(e); say('That file can’t be opened. Try an MP3, M4A or WAV that isn’t copy-protected.', 7000); }
  }
  $('open').onclick = () => { wake(); $('file').click(); };
  $('file').onchange = e => { openFile(e.target.files[0]); e.target.value = ''; };
  $('play').onclick = async () => { if (audio.playing()) audio.pause(); else await audio.play(); playButton(); };
  audio.onended = playButton;
  let seeking = false;
  const seek = e => { const b = wave.getBoundingClientRect(); audio.seek(clamp((e.clientX - b.left) / b.width) * audio.duration()); };
  wave.addEventListener('pointerdown', e => { seeking = true; try { wave.setPointerCapture(e.pointerId); } catch (err) {} seek(e); });
  wave.addEventListener('pointermove', e => { if (seeking) seek(e); });
  ['pointerup', 'pointercancel'].forEach(n => wave.addEventListener(n, () => { seeking = false; }));
  wave.addEventListener('keydown', e => {
    const d = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 }[e.key]; if (!d) return;
    e.preventDefault(); audio.seek(audio.position() + d);
  });
  addEventListener('dragover', e => { if (![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); $('drop').hidden = false; });
  addEventListener('dragleave', e => { if (!e.relatedTarget) $('drop').hidden = true; });
  addEventListener('drop', e => { e.preventDefault(); $('drop').hidden = true; openFile(e.dataTransfer.files[0]); });

  // ── Microphone ──
  function micButton() {
    const on = audio.micLive();
    pressed('mic-on', on); $('mic-more').hidden = !on; if (on) $('empty').hidden = true; else if (!audio.hasSong()) $('empty').hidden = false;
    playButton();
  }
  $('mic-on').onclick = async () => {
    if (audio.micLive()) { audio.micOff(); if (native.listening) native.listening(false); micButton(); return; }
    try { if (native.listening) native.listening(true); await audio.micOn(); }
    catch (e) {
      console.warn(e); if (native.listening) native.listening(false);
      say(e.name === 'NotAllowedError' ? 'The microphone is off for mõdFXY. Allow it in your settings.' : 'No microphone found.', 7000);
    }
    micButton();
  };
  audio.onmiclost = () => { micButton(); say('The microphone was unplugged.'); };

  [['song', 'songLevel', 'songFx'], ['mic', 'micLevel', 'micFx']].forEach(([id, lev, fx]) => {
    $(id + '-level').value = S[lev]; audio.setLevel(id, S[lev]);
    $(id + '-level').oninput = e => { S[lev] = +e.target.value; audio.setLevel(id, S[lev]); save(); };
    pressed(id + '-fx', S[fx]); audio.setThrough(id, S[fx]);
    $(id + '-fx').onclick = () => { S[fx] = !S[fx]; pressed(id + '-fx', S[fx]); audio.setThrough(id, S[fx]); save(); };
  });
  pressed('song-loop', S.repeat); audio.setLoop(S.repeat);
  $('song-loop').onclick = () => { S.repeat = !S.repeat; pressed('song-loop', S.repeat); audio.setLoop(S.repeat); save(); };

  // ── Recording what you hear ──
  let recT0 = 0;
  async function deliver(blob, name) {
    if (native.share) return native.share(blob, name);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  $('record').onclick = async () => {
    try {
      if (!audio.recording()) { await audio.recordStart(); recT0 = performance.now(); wakeFrame(); pressed('record', true); $('record').setAttribute('aria-label', 'Stop recording'); return; }
      const blob = await audio.recordStop();
      pressed('record', false); $('record').removeAttribute('aria-label'); $('record-label').textContent = 'Record';
      const d = new Date(), two = n => String(n).padStart(2, '0');
      if (blob) await deliver(blob, `modFXY ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}.wav`);
    } catch (e) { console.warn(e); pressed('record', audio.recording()); say('Could not save the recording.'); }
  };

  // ── Patches and settings ──
  function patches() {
    const list = $('patch-list'); list.textContent = '';
    const add = (p, mine) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn'; b.textContent = p.name; b.setAttribute('aria-pressed', String(S.patch === p.name));
      b.onclick = () => {
        S.patch = p.name; S.x = p.x; S.y = p.y;
        if (mine) { S.filter = p.filter || 0; S.release = p.release == null ? S.release : p.release; if (p.knobs) S.knobs = p.knobs.map(n => ({ k: n.k, v: n.v })); }
        controls(); push(); save();
      };
      if (!mine) { list.append(b); return; }
      const wrap = document.createElement('span'), x = document.createElement('button');
      wrap.className = 'mine'; x.type = 'button'; x.className = 'btn'; x.textContent = '×'; x.setAttribute('aria-label', 'Delete ' + p.name);
      x.onclick = () => { S.mine = S.mine.filter(q => q !== p); if (S.patch === p.name) S.patch = null; save(); patches(); say('Deleted ' + p.name); };
      wrap.append(b, x); list.append(wrap);
    };
    S.mine.forEach(p => add(p, true)); FACTORY.forEach(p => add(p, false));
  }
  $('save-patch').onclick = () => {
    let n = 1; while (S.mine.some(p => p.name === 'My patch ' + n)) n++;
    const p = { name: 'My patch ' + n, x: S.x, y: S.y, filter: S.filter, release: S.release, knobs: S.knobs.map(k => ({ k: k.k, v: k.v })) };
    S.mine.unshift(p); S.patch = p.name; save(); patches(); $('patch-list').scrollLeft = 0; say('Saved as ' + p.name);
  };
  function options(sel, keys) { keys.map(k => [PARAMS[k].label, k]).sort((a, b) => a[0].localeCompare(b[0])).forEach(([label, k]) => sel.add(new Option(label, k))); }
  options($('x-axis'), KEYS); options($('y-axis'), KEYS); options($('knob-0-key'), KNOB_KEYS); options($('knob-1-key'), KNOB_KEYS);
  function controls() {
    $('x-axis').value = S.x; $('y-axis').value = S.y; $('filter').value = S.filter; $('bpm').value = S.bpm;
    $('mix').value = S.mix; $('mix-value').textContent = Math.round(S.mix * 100) + '%';
    $('release').value = S.release; $('release-value').textContent = S.release < 0.02 ? 'off' : S.release.toFixed(2) + ' s';
    S.knobs.forEach((n, i) => { $('knob-' + i + '-key').value = n.k; $('knob-' + i).value = n.v; $('knob-' + i + '-value').textContent = PARAMS[n.k].fmt(n.v); });
    patches(); readout();
  }
  const changed = () => { push(); save(); };
  $('x-axis').onchange = e => { S.x = e.target.value; S.patch = null; controls(); changed(); };
  $('y-axis').onchange = e => { S.y = e.target.value; S.patch = null; controls(); changed(); };
  $('filter').onchange = e => { S.filter = +e.target.value; changed(); };
  $('mix').oninput = e => { S.mix = +e.target.value; $('mix-value').textContent = Math.round(S.mix * 100) + '%'; changed(); };
  $('release').oninput = e => { S.release = +e.target.value; $('release-value').textContent = S.release < 0.02 ? 'off' : S.release.toFixed(2) + ' s'; changed(); };
  [0, 1].forEach(i => {
    $('knob-' + i + '-key').onchange = e => { S.knobs[i] = { k: e.target.value, v: rest(e.target.value) }; controls(); changed(); };
    $('knob-' + i).oninput = e => { S.knobs[i].v = +e.target.value; $('knob-' + i + '-value').textContent = PARAMS[S.knobs[i].k].fmt(S.knobs[i].v); changed(); };
  });

  function setTempo(v) { S.bpm = Math.max(40, Math.min(240, Math.round(v * 2) / 2)); $('bpm').value = S.bpm; audio.setTempo(S.bpm); save(); }
  $('bpm').onchange = e => setTempo(+e.target.value || S.bpm);
  let taps = [];
  $('tap').onclick = () => {
    const t = performance.now(); if (taps.length && t - taps[taps.length - 1] > 2000) taps = [];
    taps.push(t); taps = taps.slice(-8);
    if (taps.length > 2) setTempo(60000 * (taps.length - 1) / (t - taps[0]));
  };

  audio.setTempo(S.bpm); controls(); moveButtons(); push(); wakeFrame();
  // For the checks (test/play.test.cjs).
  window.modFXY = { audio, state: S, pos, openFile, engaged: () => engaged };
})();
