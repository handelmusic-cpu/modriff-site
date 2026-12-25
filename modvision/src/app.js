import { frameAt } from './analysis.js?v=913a268c';
import { decodeFile } from './audiofile.js?v=dd57e56c';
import { camera, clamp, home, keyAtOrBefore, maxZoom, MIN_ZOOM, POSE } from './camera.js?v=f7997471';
import { palettes } from './colour.js?v=5a426882';
import { demoTrack } from './demo.js?v=daf704c9';
import { autoCut, direct } from './direct.js?v=0d7b4f03';
import { dress, eras } from './eras.js?v=ba00ec36';
import { exportQueue } from './export.js?v=37f3d4f9';
import { formats } from './formats.js?v=15cb2a06';
import { finishes } from './gpu.js?v=d1d671ea';
import { cameraGestures } from './gestures.js?v=9e29174d';
import { clearFrom, lyricLines, nextLine, parseLyrics, stampNext } from './lyrics.js?v=5b719dc7';
import { Player } from './player.js?v=31ab79f9';
import { renderFrame, settingsFor } from './render.js?v=d85ed5bc';
import { sceneAt } from './scenes.js?v=56637a15';
import { forget, restore, save, songKey } from './store.js?v=71701bb7';
import { categories, styles } from './styles.js?v=98c025b4';
import { Timeline, timecode } from './timeline.js?v=b60a4915';
import { watcher } from './watch.js?v=d77702c7';

const el = id => document.getElementById(id);
const preview = el('preview');
const ctx = preview.getContext('2d', { alpha: false });
const context = new AudioContext();
const player = new Player(context, () => watch.running ? watch.ended() : refresh(true));
const lane = new Timeline(el('lane'), {
  pause, play, seek, changed, track: () => activeTrack(), curve: () => el('curve').value, snap: () => el('snap').checked
});
let settings = settingsFor('Golden Hour', 'Demo track');
let table, buffer, worker, loadId = 0, index = 0, animation, defaultEase = 'in/out';
let format = formats[0], revision = 0, storeKey = null, saveTimer, directSeed = 1, category = 'All';
let quality = 1, drawCost = 0, drawCount = 0;
const fps = () => Number(el('fps').value);
const sceneIndex = () => sceneAt(settings.scenes, index, table.fps).i;
const currentScene = () => settings.scenes[sceneIndex()];
let editingArt = false;
const activeTrack = () => editingArt ? settings.background : settings;
const currentView = () => camera(index, activeTrack(), editingArt ? undefined : currentScene().style);
const zoomLimit = () => editingArt ? 8 : maxZoom(currentScene().style);
const keyIndex = () => keyAtOrBefore(activeTrack().keys, index);
const currentKey = () => activeTrack().keys[keyIndex()]?.index === index ? activeTrack().keys[keyIndex()] : null;

function status(message = '') {
  el('status').textContent = message;
  el('status').hidden = !message;
}

function buttonIcon(id, icon, label, shortcut = '') {
  const button = el(id);
  button.querySelector('use').setAttribute('href', '#' + icon);
  button.setAttribute('aria-label', label);
  button.title = label + shortcut;
}

function analyse(audio, rate, id, label) {
  // Only copies are transferred. Playback keeps the original decoded channels.
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i).slice());
  worker?.terminate();
  return new Promise((resolve, reject) => {
    worker = new Worker(new URL('./worker.js?v=7157cf69', import.meta.url), { type: 'module' });
    worker.onerror = () => reject(Error('Analysis failed. Try opening the track again.'));
    worker.onmessage = ({ data }) => {
      if (id !== loadId) return;
      if (!data.table) {
        if (label) status(label + Math.round(data.progress * 100) + '%');
        return;
      }
      worker.terminate();
      worker = null;
      resolve(data.table);
    };
    worker.postMessage({ channels, sampleRate: audio.sampleRate, fps: rate }, channels.map(c => c.buffer));
  });
}

// A locally packaged demo can supply media without putting recordings in source control.
function songDemo(title, artist, art, duration, rate) {
  const edit = settingsFor(title, artist, 'Field');
  edit.art = art;
  edit.artName = artist + ' · Cover';
  edit.motion = 0;
  edit.dim = 0;
  edit.palette = ['#70f5ed', '#9b82ef', '#f5aa66', '#040507'];
  const at = second => Math.round(second * rate);
  const pose = (time, z, rotation, opacity, ease = 'in/out') =>
    ({ ...home(), index: at(time), z, rotation, opacity, ease });
  edit.background.keys = [
    pose(0, 1, 0, 0.92), pose(5, 1.15, 0, 0.78), pose(9, 0.62, 180, 0.45),
    pose(13, 1, 360, 0.9), pose(15, 1.32, 360, 0), pose(26, 0.78, 360, 0),
    pose(30, 1, 360, 0.9), pose(42, 1.14, 353, 0.44), pose(48, 0.72, 360, 0),
    pose(57, 1.22, 360, 0), pose(61, 1, 360, 0.94), pose(69, 0.64, 180, 0.48),
    pose(77, 1, 0, 0.98), pose(82, 1.05, 0, 0.95), pose(85.9, 1.17, 0, 0)
  ].filter(key => key.index < duration * rate);
  edit.keys = [pose(0, 1, 0, 1), pose(15, 1.25, 90, 1), pose(30, 1, 360, 1),
    pose(48, 1.4, 400, 1), pose(61, 1, 360, 1), pose(77, 1.1, 540, 1)]
    .filter(key => key.index < duration * rate);
  for (const [time, style] of [[14, 'Halo'], [29, 'Tide'], [45, 'Bloom'], [60, 'Waveform'], [76, 'Field']]) {
    if (time < duration) edit.scenes.push({ index: at(time), style, morph: 1 });
  }
  return edit;
}

function demoSettings() {
  const demo = settingsFor('Golden Hour', 'Demo track');
  demo.scenes.push({ index: 225, style: 'Halo', morph: 2.5 }, { index: 413, style: 'Murmuration', morph: 2.5 });
  demo.keys = [
    { index: 28, z: 1, x: 0, y: 0, ease: 'in/out' },
    { index: 196, z: 2.4, x: 0.08, y: -0.04, ease: 'in/out' },
    { index: 375, z: 0.78, x: 0, y: 0, ease: 'in/out' },
    { index: 553, z: 1.5, x: -0.06, y: 0, ease: 'out' }
  ];
  return demo;
}

// Frame numbers are the only time base in an edit, so a new frame rate moves them all.
function retimeAll(target, ratio) {
  for (const list of [target.keys, target.background.keys, target.scenes]) {
    let last = -1;
    for (const item of list) {
      item.index = Math.max(last + 1, Math.round(item.index * ratio));
      last = item.index;
    }
  }
  if (target.scenes[0]) target.scenes[0].index = 0;
}

function install(audio, next, { lyrics = '', at = 0, restored = false } = {}) {
  if (audio !== buffer) { player.load(audio); editingArt = false; el('curve').value = 'z'; }
  buffer = audio;
  table = next;
  index = 0;
  defaultEase = activeTrack().keys.at(-1)?.ease ?? 'in/out';
  el('title').value = settings.title;
  el('artist').value = settings.artist;
  el('punch').checked = settings.punch;
  showDials();
  el('lyrics').value = lyrics;
  el('restored').hidden = !restored;
  showLyrics();
  showArt();
  el('duration').textContent = timecode(table.duration);
  status();
  if (!el('styles').children.length) createStyles();
  else repaintTiles();
  showPalette();
  lane.load(table, settings);
  player.seek(at);
  refresh(true);
  enable(true);
  for (const button of el('eras').children) button.disabled = false;
  resetHistory();
}

function enable(on) {
  for (const id of ['fps', 'direct', 'surprise', 'watchOpen', 'autoCut', 'generate', 'open']) el(id).disabled = !on;
  updateFormats();
}

async function openFile(file) {
  if (!file) return;
  const id = ++loadId;
  pause();
  enable(false);
  status('Decoding audio…');
  try {
    const audio = await decodeFile(file);
    if (id !== loadId) return;
    const name = file.name.replace(/\.[^.]+$/, '');
    const key = songKey(file.name, audio.duration), saved = restore(key);
    if (saved?.fps && [...el('fps').options].some(o => o.value === String(saved.fps))) el('fps').value = saved.fps;
    const next = await analyse(audio, fps(), id, 'Analysing audio… ');
    if (id !== loadId) return;
    const fresh = settingsFor(name, '', table ? currentScene().style : 'Bloom');
    fresh.palette = [...settings.palette];
    settings = saved ? { ...fresh, ...pick(saved), art: null } : fresh;
    if (saved && saved.fps !== next.fps) retimeAll(settings, next.fps / saved.fps);
    storeKey = key;
    changedRevision();
    install(audio, next, { lyrics: saved?.lyricText ?? '', restored: !!saved });
    if (saved?.format) previewFormat(formats.find(f => f.id === saved.format) ?? format);
  } catch (error) {
    if (id !== loadId) return;
    enable(!!table);
    status(error.message?.startsWith('Analysis') ? error.message
      : 'Could not decode this file. Choose a WAV, AIFF, MP3, M4A, FLAC or OGG file.');
  }
}

const pick = saved => Object.fromEntries(Object.entries(saved).filter(([k]) => k in settingsFor('') && !['lyrics', 'art'].includes(k)));

el('fresh').onclick = () => {
  forget(storeKey);
  if (el('demoMedia') && storeKey?.startsWith('modvision:demo/')) { clearTimeout(saveTimer); location.reload(); return; }
  const fresh = settingsFor(settings.title, '', 'Bloom');
  settings = fresh;
  changedRevision();
  install(buffer, table);
};

el('fps').onchange = async () => {
  if (!table) return;
  const id = ++loadId, at = player.seconds, before = table.fps;
  pause();
  enable(false);
  try {
    const next = await analyse(buffer, fps(), id, 'Re-analysing at ' + fps() + ' fps… ');
    if (id !== loadId) return;
    retimeAll(settings, next.fps / before);
    changed();
    install(buffer, next, { lyrics: el('lyrics').value, at, restored: !el('restored').hidden });
  } catch (error) {
    if (id === loadId) { status(error.message); enable(true); }
  }
};

el('open').onclick = () => el('file').click();
el('file').onchange = event => {
  openFile(event.target.files[0]);
  event.target.value = '';
};
document.addEventListener('dragover', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
  el('drop').hidden = false;
});
document.addEventListener('dragleave', event => {
  if (!event.relatedTarget) el('drop').hidden = true;
});
document.addEventListener('drop', event => {
  event.preventDefault();
  el('drop').hidden = true;
  openFile(event.dataTransfer.files[0]);
});

function paintTile(tile, style) {
  const sample = { ...settingsFor('', '', style), palette: settings.palette };
  renderFrame(tile.getContext('2d'), table, Math.floor(table.count * 0.75), sample);
}
function repaintTiles() {
  for (const button of el('styles').children) {
    if (!button.disabled) paintTile(button.querySelector('canvas'), button.dataset.style);
  }
}

function createStyles() {
  for (const [n, style] of Object.keys(styles).entries()) {
    const button = document.createElement('button');
    const tile = document.createElement('canvas');
    tile.width = 288;
    tile.height = 176;
    tile.setAttribute('aria-hidden', 'true');
    button.append(tile, style, document.createElement('kbd'));
    button.dataset.style = style;
    try {
      paintTile(tile, style);
    } catch (error) {
      button.disabled = true;
      button.title = error.message;
      button.setAttribute('aria-label', error.message);
    }
    button.onclick = () => chooseStyle(style);
    el('styles').append(button);
  }
  showCategory();
}

// The number keys play whichever tiles are on screen, so each group is its own set of ten.
const visibleTiles = () => [...el('styles').children].filter(b => !b.hidden);
function showCategory() {
  for (const button of el('cats').children) button.setAttribute('aria-pressed', button.dataset.cat === category);
  for (const button of el('styles').children) {
    button.hidden = category !== 'All' && !categories[category].includes(button.dataset.style);
  }
  for (const button of el('styles').children) button.querySelector('kbd').hidden = true;
  visibleTiles().slice(0, 10).forEach((button, n) => {
    const key = button.querySelector('kbd');
    key.hidden = false;
    key.textContent = (n + 1) % 10;
    if (!button.disabled) button.title = button.dataset.style + ' (' + key.textContent + ' while playing)';
  });
}
for (const button of el('cats').children) {
  button.onclick = () => { category = button.dataset.cat; showCategory(); };
}

function meter() {
  const canvas = el('meter'), m = canvas.getContext('2d');
  const volume = player.playing ? player.output.gain.value : 0;
  const peak = table.peak[index] * volume, rms = table.rms[index] * volume;
  for (let i = 0; i < 32; i++) {
    const ink = i >= 29 ? '#e07d57' : i >= 24 ? '#eab451' : '#62b9a7';
    m.fillStyle = i < peak * 32 ? ink : '#383b34';
    m.fillRect(i * 9, 1, 6, 12);
    m.fillStyle = i < rms * 32 ? ink : '#383b34';
    m.fillRect(i * 9, 19, 6, 12);
  }
}

function updateSlider(input) {
  input.style.setProperty('--value', (input.value - input.min) / (input.max - input.min) * 100 + '%');
}

function updateScene() {
  const i = sceneIndex(), { scenes } = settings, scene = scenes[i];
  for (const button of el('styles').children) button.setAttribute('aria-pressed', button.dataset.style === scene.style);
  el('partName').textContent = scenes.length > 1 ? `Part ${i + 1} of ${scenes.length}` : 'Whole song';
  el('split').disabled = scene.index === index && !player.playing;
  el('join').disabled = el('morph').disabled = i === 0;
  el('morph').value = i ? scene.morph : 0;
  el('morphTime').textContent = i ? (scene.morph ? scene.morph.toFixed(1) + ' s' : 'Cut') : 'None';
  updateSlider(el('morph'));
}

function updateCamera() {
  const { z, x, y, rotation, opacity } = currentView();
  const pose = currentView();
  el('roll').value = rotation;
  updateSlider(el('roll'));
  el('opacity').value = opacity * 100;
  el('opacityValue').textContent = Math.round(opacity * 100) + '%';
  updateSlider(el('opacity'));
  for (const id of POSE) {
    const value = pose[id] ?? 0;
    el(id).value = id === 'depth' ? value * 100 : value;
    el(id + 'Value').textContent = id === 'depth' ? (value ? Math.round(value * 100) + '%' : 'Flat') : Math.round(value) + '°';
    updateSlider(el(id));
  }
  const slider = el('magnify');
  slider.max = Math.log2(zoomLimit());
  slider.value = Math.log2(z);
  slider.setAttribute('aria-valuetext', z.toFixed(2) + ' times');
  updateSlider(slider);
  el('zoom').max = zoomLimit();
  const digits = Math.min(9, 3 + Math.max(0, Math.ceil(Math.log10(z)) - 1));
  for (const [id, value] of [['rotation', Number(rotation.toFixed(3))], ['zoom', z.toFixed(z < 100 ? 2 : 0)], ['x', x.toFixed(digits)], ['y', y.toFixed(digits)]]) {
    if (document.activeElement !== el(id)) el(id).value = value;
  }

  const pos = keyIndex(), key = currentKey(), count = activeTrack().keys.length;
  el('keyCount').textContent = key ? `Keyframe ${pos + 1} of ${count}` :
    (count ? `${count} keyframe${count === 1 ? '' : 's'}` : 'No keyframes');
  el('prevKey').disabled = pos < (key ? 1 : 0);
  el('nextKey').disabled = pos + 1 >= count;
  el('add').disabled = !!key && !player.playing;
  el('remove').disabled = !key;
  const ease = activeTrack().keys[Math.max(0, pos)]?.ease ?? defaultEase;
  for (const button of el('easing').children) {
    button.setAttribute('aria-pressed', button.dataset.ease === ease);
  }
}

function refresh(force = false) {
  if (!table || queue.running || watch.running) return;
  const seconds = player.seconds;
  const next = frameAt(table, seconds);
  if (!force && next === index) return;
  const missed = next - index;
  index = next;
  const started = performance.now();
  renderFrame(ctx, table, index, settings);
  // The GPU works on after the call returns, so its slowness shows only as frames that never came.
  if (player.playing && !force) adapt(Math.max(performance.now() - started, missed > 1 && missed < 10 ? 1000 / table.fps : 0));
  lane.draw(index);
  meter();
  updateCamera();
  updateScene();
  el('now').textContent = timecode(seconds);
  if (force) {
    const playing = player.playing;
    buttonIcon('toggle', playing ? 'pause' : 'play', playing ? 'Pause' : 'Play', ' (Space)');
  }
}

function play() {
  if (!table || player.playing) return;
  player.play();
  refresh(true);
  cancelAnimationFrame(animation);
  function tick() {
    if (!player.playing) return;
    refresh();
    animation = requestAnimationFrame(tick);
  }
  animation = requestAnimationFrame(tick);
}

function pause() {
  if (!player.playing) return false;
  cancelAnimationFrame(animation);
  player.pause();
  refresh(true);
  return true;
}

function seek(frame) {
  if (!table) return;
  player.seek(frame / table.fps);
  refresh(true);
}

el('toggle').onclick = () => player.playing ? pause() : play();
el('rewind').onclick = () => seek(0);
let unmuted = 85;
function volume() {
  const value = Number(el('volume').value);
  if (value) unmuted = value;
  player.output.gain.value = value / 100;
  buttonIcon('sound', value ? 'speaker' : 'mute', value ? 'Mute' : 'Unmute');
  updateSlider(el('volume'));
  if (table) meter();
}
el('sound').onclick = () => {
  el('volume').value = Number(el('volume').value) ? 0 : unmuted;
  volume();
};
el('volume').oninput = volume;
volume();

const monitor = el('monitor');
function updateFullscreen() {
  const active = document.fullscreenElement || monitor.classList.contains('expanded');
  buttonIcon('fullscreen', active ? 'shrink' : 'expand', active ? 'Exit expanded preview' : 'Expand preview');
}
el('fullscreen').onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else if (monitor.classList.contains('expanded')) monitor.classList.remove('expanded');
  else {
    try { await monitor.requestFullscreen(); }
    catch { monitor.classList.add('expanded'); }
  }
  updateFullscreen();
};
document.addEventListener('fullscreenchange', updateFullscreen);

// Any edit makes earlier exports stale, and is kept for this song on this device.
function changedRevision() {
  revision++;
  for (const f of formats) f.output = null;
}
function changed() {
  changedRevision();
  track();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => save(storeKey, settings, {
    fps: table.fps, lyricText: el('lyrics').value, format: format.id
  }), 400);
}
function edited() {
  changed();
  lane.rebuild();
  refresh(true);
}

// Paused, a tile restyles the part under the playhead. Playing, it performs: the
// change is cut in at the moment of the press, like switching a live feed.
function chooseStyle(style) {
  if (!table) return;
  if (!player.playing) {
    currentScene().style = style;
    edited();
    return;
  }
  const at = frameAt(table, player.seconds), { scenes } = settings;
  const i = Math.max(0, keyAtOrBefore(scenes, at));
  if (scenes[i].index === at || scenes[i].style === style) {
    if (scenes[i].index === at) scenes[i].style = style;
  } else scenes.splice(i + 1, 0, { index: at, style, morph: 0.6 });
  edited();
}

el('direct').onclick = () => {
  if (!table) return;
  pause();
  Object.assign(settings, direct(table, directSeed++ * 7919 + settings.seed, settings.era));
  el('punch').checked = settings.punch;
  showPalette();
  repaintTiles();
  edited();
  status(`Directed ${settings.scenes.length} part${settings.scenes.length === 1 ? '' : 's'}. Press again for another cut.`);
};

// An era dresses the whole song in one press; Surprise me picks one, or keeps to the one chosen.
function wear(name) {
  if (!table) return;
  pause();
  const seed = Math.floor(Math.random() * 1e9), { palette, ...look } = dress(name, seed);
  Object.assign(settings, direct(table, seed, name), look, { palette: [...palettes[palette]] });
  el('punch').checked = settings.punch;
  showPalette();
  showDials();
  repaintTiles();
  edited();
  status('');
}
let surprised = null;
for (const name of Object.keys(eras)) {
  const button = document.createElement('button');
  button.dataset.era = button.textContent = name;
  button.onclick = () => { surprised = null; wear(name); };
  el('eras').append(button);
}
el('surprise').onclick = () => {
  // A press on an era is a choice; one that Surprise me made itself isn't, so it moves on.
  const others = Object.keys(eras).filter(name => name !== settings.era);
  const chosen = settings.era && settings.era !== surprised;
  const name = chosen ? settings.era : others[Math.floor(Math.random() * others.length)];
  if (!chosen) surprised = name;
  wear(name);
};
function showDials() {
  for (const id of ['reaction', 'chaos', 'glow']) {
    el(id).value = Math.round(settings[id] * 100);
    el(id + 'Value').textContent = el(id).value + '%';
    updateSlider(el(id));
  }
  el('finish').value = settings.finish;
  for (const button of el('eras').children) button.setAttribute('aria-pressed', button.dataset.era === settings.era);
}
for (const id of ['chaos', 'glow']) {
  el(id).oninput = () => { settings[id] = el(id).value / 100; showDials(); changed(); refresh(true); };
}
for (const name of Object.keys(finishes)) el('finish').add(new Option(name));
el('finish').onchange = () => { settings.finish = el('finish').value; changed(); refresh(true); };

el('autoCut').onclick = () => {
  if (!table) return;
  pause();
  Object.assign(settings, autoCut(table, directSeed++ * 7919 + settings.seed, settings.era));
  repaintTiles();
  edited();
  status(`Cut ${settings.scenes.length - 1} times on the beat. Press again for another take.`);
};

// Undo keeps whole edits, not keystrokes: changes less than 0.7 s apart (a slider drag,
// typing a title) go back together. The image itself is not part of it.
const remembered = ['title', 'artist', 'view', 'keys', 'background', 'scenes', 'palette', 'punch', 'reaction', 'blur', 'dim', 'motion', 'seed', 'era', 'finish', 'glow', 'chaos'];
let past = [], future = [], present = null, lastEdit = 0, lastControl;
const snapshot = () => JSON.stringify({
  ...Object.fromEntries(remembered.map(k => [k, settings[k]])), lyricText: el('lyrics').value
});
function showHistory() {
  el('undoEdit').disabled = !past.length;
  el('redoEdit').disabled = !future.length;
}
function resetHistory() {
  past = [];
  future = [];
  present = snapshot();
  showHistory();
}
function track() {
  if (present === null) return;
  const now = snapshot();
  if (now === present) return;
  // Drags and typing arrive as many small events and go back as one; a press is its own step.
  const continuous = ['input', 'pointermove', 'wheel'].includes(globalThis.event?.type);
  const control = globalThis.event?.target;
  if (!continuous || control !== lastControl || !past.length || Date.now() - lastEdit > 700) {
    past.push(present);
    if (past.length > 200) past.shift();
  }
  lastControl = control;
  lastEdit = Date.now();
  present = now;
  future = [];
  showHistory();
}
function travel(from, to) {
  if (!from.length || !table) return;
  pause();
  to.push(present);
  present = from.pop();
  lastEdit = 0;
  const { lyricText, ...state } = JSON.parse(present), recolour = state.palette.join() !== settings.palette.join();
  Object.assign(settings, state);
  el('lyrics').value = lyricText;
  el('title').value = settings.title;
  el('artist').value = settings.artist;
  el('punch').checked = settings.punch;
  showDials();
  showLyrics();
  showArt();
  showPalette();
  if (recolour) repaintTiles();
  showHistory();
  changedRevision();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => save(storeKey, settings, { fps: table.fps, lyricText: el('lyrics').value, format: format.id }), 400);
  lane.rebuild();
  refresh(true);
}
el('undoEdit').onclick = () => travel(past, future);
el('redoEdit').onclick = () => travel(future, past);

function addKey() {
  if (!table) return;
  pause();
  if (currentKey()) return;
  const key = { ...currentView(), index, ease: defaultEase };
  activeTrack().keys.splice(keyIndex() + 1, 0, key);
  edited();
}

function removeKey() {
  if (!currentKey()) return;
  pause();
  if (!currentKey()) return;
  activeTrack().keys.splice(keyIndex(), 1);
  edited();
}

function splitScene() {
  if (!table) return;
  pause();
  const scene = currentScene();
  if (scene.index === index) return;
  settings.scenes.splice(sceneIndex() + 1, 0, { index, style: scene.style, morph: 2 });
  edited();
}

function joinScene() {
  const i = sceneIndex();
  if (!i) return;
  pause();
  settings.scenes.splice(i, 1);
  edited();
}

el('split').onclick = splitScene;
el('join').onclick = joinScene;
el('morph').oninput = event => {
  currentScene().morph = Number(event.target.value);
  edited();
};

const inkInputs = [...document.querySelectorAll('[data-ink]')];
function showPalette() {
  inkInputs.forEach((input, i) => { input.value = settings.palette[i]; });
  for (const button of el('presets').children) {
    button.setAttribute('aria-pressed', palettes[button.dataset.preset].join() === settings.palette.join());
  }
}
function setPalette(palette, repaint) {
  settings.palette = palette;
  showPalette();
  changed();
  refresh(true);
  if (repaint && table) repaintTiles();
}
for (const [name, palette] of Object.entries(palettes)) {
  const button = document.createElement('button');
  button.dataset.preset = name;
  button.innerHTML = '<svg viewBox="0 0 27 12" aria-hidden="true">'
    + palette.slice(0, 3).map((ink, i) => `<path fill="${ink}" d="M${i * 9} 0h9v12h-9z"/>`).join('') + '</svg>';
  button.append(name);
  button.onclick = () => setPalette([...palette], true);
  el('presets').append(button);
}
for (const [i, input] of inkInputs.entries()) {
  input.oninput = () => setPalette(settings.palette.with(i, input.value), false);
  // The style tiles wait for the final pick: redrawing twelve on every drag step stutters.
  input.onchange = () => setPalette(settings.palette.with(i, input.value), true);
}
showPalette();

function showLyrics() {
  const text = el('lyrics').value, next = nextLine(text);
  settings.lyrics = parseLyrics(text);
  el('tap').disabled = next === null;
  el('untap').disabled = settings.lyrics.length === 0;
  el('nextLine').textContent = next !== null ? 'Next: ' + next : settings.lyrics.length ? 'Every line is timed.' : '';
}
function writeLyrics(text) {
  const box = el('lyrics'), { scrollTop } = box;
  box.value = text;
  box.scrollTop = scrollTop;
  showLyrics();
  changed();
  refresh(true);
}
function tapLyric() {
  // Use the clock itself, not the frame on screen, which can be a frame behind the ear.
  if (table && nextLine(el('lyrics').value) !== null) writeLyrics(stampNext(el('lyrics').value, player.seconds));
}
el('lyrics').oninput = () => { showLyrics(); changed(); refresh(true); };
el('tap').onclick = tapLyric;
el('untap').onclick = () => writeLyrics(clearFrom(el('lyrics').value, player.seconds));

function setView(view) {
  if (!table) return;
  pause();
  const layer = activeTrack();
  if (!layer.keys.length && index === 0) layer.view = view;
  else {
    // A first adjustment away from zero needs an anchor or it changes the entire song.
    if (!layer.keys.length) layer.keys.push({ ...layer.view, index: 0, ease: defaultEase });
    if (!currentKey()) layer.keys.splice(keyIndex() + 1, 0, { ...view, index, ease: defaultEase });
    else Object.assign(currentKey(), view);
  }
  edited();
}

el('add').onclick = addKey;
el('remove').onclick = removeKey;
el('prevKey').onclick = () => {
  pause();
  const key = activeTrack().keys[keyIndex() - (currentKey() ? 1 : 0)];
  if (key) seek(key.index);
};
el('nextKey').onclick = () => {
  pause();
  const key = activeTrack().keys[keyIndex() + 1];
  if (key) seek(key.index);
};
function showTrack() {
  el('cameraTrack').setAttribute('aria-pressed', !editingArt);
  el('artTrack').setAttribute('aria-pressed', editingArt);
  el('trackHeading').textContent = editingArt ? 'Background image' : 'Visual camera';
  el('lane').setAttribute('aria-label', editingArt ? 'Seek and edit background keyframes' : 'Seek and edit visual keyframes');
  el('trackHelp').textContent = editingArt ? 'Rotate 360° for a spin. Opacity 0% hides the image.' : 'Rotate turns flat in the frame. Spin turns the visual; Orbit walks round it.';
  el('fadeRow').hidden = !editingArt;
  for (const option of el('curve').options) {
    option.hidden = editingArt ? POSE.includes(option.value) : option.value === 'opacity';
  }
  if (el('curve').selectedOptions[0]?.hidden) el('curve').value = 'z';
  for (const id of POSE) el(id).parentElement.hidden = editingArt;
  el('punch').parentElement.hidden = editingArt;
}
function switchTrack(art) {
  if (!table) return;
  if (art && !settings.art) { el('artFile').click(); return; }
  pause();
  editingArt = art;
  defaultEase = activeTrack().keys.at(-1)?.ease ?? 'in/out';
  lastEdit = 0;
  showTrack();
  lane.rebuild();
  refresh(true);
}
el('curve').onchange = () => lane.rebuild();
el('cameraTrack').onclick = () => switchTrack(false);
el('artTrack').onclick = () => switchTrack(true);
el('animateArt').onclick = () => {
  document.querySelector('[data-show="timeline"]')?.click();
  switchTrack(true);
  el('lane').scrollIntoView({ block: 'center' });
};
el('roll').oninput = event => setView({ ...currentView(), rotation: Number(event.target.value) });
el('opacity').oninput = event => setView({ ...currentView(), opacity: Number(event.target.value) / 100 });
el('resetView').onclick = () => setView(home());
el('magnify').oninput = event => setView({ ...currentView(), z: 2 ** Number(event.target.value) });
for (const id of ['zoom', 'x', 'y', 'rotation']) {
  const input = el(id);
  input.onfocus = () => { pause(); input.select(); };
  input.onchange = () => {
    const value = input.valueAsNumber;
    if (!Number.isFinite(value)) return;
    const view = currentView();
    if (id === 'zoom') view.z = clamp(value, MIN_ZOOM, zoomLimit());
    else if (id === 'rotation') view.rotation = value;
    else view[id] = clamp(value, -10, 10);
    setView(view);
  };
  input.onkeydown = event => {
    if (event.key === 'Enter') input.blur();
  };
  input.onblur = () => updateCamera();
}
for (const id of POSE) {
  el(id).oninput = event => {
    const value = Number(event.target.value);
    setView({ ...currentView(), [id]: id === 'depth' ? value / 100 : value });
  };
}
// What a plain drag does is kept on this device; on a phone there is no Shift key,
// so the choice is the way to reach the other two.
const dragMode = el('dragMode');
dragMode.value = localStorage.getItem('modvision.drag') ?? 'spin';
dragMode.onchange = () => localStorage.setItem('modvision.drag', dragMode.value);
cameraGestures(preview, {
  read: () => { pause(); return editingArt ? { ...currentView(), background: true } : currentView(); },
  write: ({ background, ...view }) => setView(view), limit: zoomLimit, mode: () => dragMode.value
});

for (const button of el('easing').children) {
  button.onclick = () => {
    pause();
    defaultEase = button.dataset.ease;
    const key = activeTrack().keys[Math.max(0, keyIndex())];
    if (key) key.ease = defaultEase;
    edited();
  };
}
el('punch').onchange = () => {
  settings.punch = el('punch').checked;
  changed();
  refresh(true);
};
for (const name of ['title', 'artist']) {
  el(name).oninput = () => {
    settings[name] = el(name).value;
    changed();
    refresh(true);
  };
}
el('reaction').oninput = () => {
  settings.reaction = el('reaction').value / 100;
  el('reactionValue').textContent = el('reaction').value + '%';
  updateSlider(el('reaction'));
  changed();
  refresh(true);
};

function showArt() {
  if (!settings.art) editingArt = false;
  showTrack();
  el('artControls').hidden = el('dropArt').hidden = !settings.art;
  el('artName').textContent = settings.art ? settings.artName : 'Add image';
  for (const name of ['motion', 'blur', 'dim']) {
    el(name).value = name === 'blur' ? settings.blur : Math.round(settings[name] * 100);
    updateSlider(el(name));
  }
}
el('image').onclick = () => el('artFile').click();
el('artFile').onchange = async () => {
  const file = el('artFile').files[0];
  el('artFile').value = '';
  if (!file) return;
  try {
    // Big photos are scaled once to 4K, enough for the largest export, so drawing stays quick.
    const probe = await createImageBitmap(file);
    const fit = Math.min(1, 3840 / Math.max(probe.width, probe.height));
    settings.art = fit < 1
      ? await createImageBitmap(probe, { resizeWidth: Math.round(probe.width * fit), resizeHeight: Math.round(probe.height * fit), resizeQuality: 'high' })
      : probe;
    if (fit < 1) probe.close();
    settings.artName = file.name;
    switchTrack(true);
    showArt();
    changed();
    refresh(true);
  } catch {
    status('Could not open this image. Choose a PNG, JPEG, WebP or AVIF file.');
  }
};
el('dropArt').onclick = () => {
  settings.art?.close();
  settings.art = null;
  switchTrack(false);
  showArt();
  changed();
  refresh(true);
};
for (const name of ['motion', 'blur', 'dim']) {
  el(name).oninput = () => {
    settings[name] = name === 'blur' ? Number(el(name).value) : el(name).value / 100;
    updateSlider(el(name));
    changed();
    refresh(true);
  };
}

// The preview is drawn at the shape of the chosen format, at a size that plays smoothly.
// Export draws the same frames again at full size.
// A phone can't always draw a full-size preview in time. While playing, the preview
// steps its resolution down when frames run slow, and back up when there is room.
// Export always draws at full size, whatever the preview is doing.
function sizePreview() {
  preview.width = Math.round(format.preview[0] * quality);
  preview.height = Math.round(format.preview[1] * quality);
}
function adapt(cost) {
  drawCost = drawCount ? drawCost * 0.85 + cost * 0.15 : cost;
  if (++drawCount < 20) return;
  const budget = 1000 / table.fps;
  if (drawCost > budget * 0.7 && quality > 0.45) quality = Math.max(0.45, quality * 0.8);
  else if (drawCost < budget * 0.25 && quality < 1) quality = Math.min(1, quality * 1.15);
  else return;
  drawCount = 0;
  sizePreview();
}

function previewFormat(f) {
  format = f;
  sizePreview();
  el('frame').style.setProperty('--r', f.w / f.h);
  el('frame').classList.toggle('wide', f.w > f.h);
  for (const item of formats) item.button.setAttribute('aria-pressed', item === f);
  el('formatLabel').innerHTML = `${f.ratio} <b>·</b> ${fps()} fps`;
  if (table) refresh(true);
}
function updateFormats() {
  const count = formats.filter(f => f.check.checked).length;
  el('count').textContent = count ? '(' + count + ')' : '';
  el('export').disabled = !count || !table || el('direct').disabled;
  el('formatLabel').innerHTML = `${format.ratio} <b>·</b> ${fps()} fps`;
}
for (const [i, f] of formats.entries()) {
  const row = document.createElement('div');
  row.className = 'fmt';
  row.innerHTML = `<input type="checkbox" aria-label="Export ${f.name}"><button title="Preview ${f.name}">`
    + `<span class="shape"><i></i></span>${f.name}<span class="ratio">${f.ratio}</span></button>`;
  f.check = row.firstChild;
  f.check.checked = i === 0 || i === 2;
  f.check.onchange = updateFormats;
  f.button = row.lastChild;
  f.button.onclick = () => { previewFormat(f); changed(); };
  const shape = row.querySelector('i').style;
  shape.width = 18 * f.w / Math.max(f.w, f.h) + 'px';
  shape.height = 18 * f.h / Math.max(f.w, f.h) + 'px';
  el('formats').append(row);
}
el('size').onchange = changedRevision;
const queue = exportQueue({
  formats, stop: pause, status: () => refresh(true),
  state: () => ({ buffer, table, settings, size: Number(el('size').value), revision })
});
el('export').onclick = () => queue.open();
el('queue').onclose = () => refresh(true);
const watch = watcher({
  context, player, song: () => table, opened: pause,
  closed: () => { player.seek(index / table.fps); refresh(true); el('watchOpen').focus({ preventScroll: true }); }
});
el('watchOpen').onclick = () => { if (table && !queue.running) watch.open(); };
previewFormat(format);

document.body.dataset.tab = 'style';
for (const button of el('tabs').children) {
  button.onclick = () => {
    document.body.dataset.tab = button.dataset.show;
    for (const other of el('tabs').children) other.setAttribute('aria-pressed', other === button);
  };
}

let listener = null;
function endListening(message) {
  listener?.terminate();
  listener = null;
  el('generate').textContent = 'Generate lyrics';
  el('log').textContent = message;
  el('lyrics').readOnly = false;
  for (const id of ['import', 'language', 'tap', 'untap']) el(id).disabled = false;
  showLyrics();
}
el('generate').onclick = () => {
  if (listener) return endListening('Cancelled.');
  pause();
  el('generate').textContent = 'Cancel';
  el('log').textContent = 'Loading recognition files…';
  el('lyrics').readOnly = true;
  for (const id of ['import', 'language', 'tap', 'untap']) el(id).disabled = true;
  const failed = () => endListening('Could not run recognition here. Check free memory, or paste or import the lyrics.');
  const source = buffer, active = listener = new Worker(new URL('./recognize.js?v=cbbc5e80', import.meta.url), { type: 'module' });
  active.onerror = failed;
  active.onmessage = async ({ data }) => {
    if (active !== listener) return;
    if (data.error) return failed();
    if (data.log) el('log').textContent = data.log;
    if (data.ready) {
      el('log').textContent = 'Listening on this device. A song can take a few minutes.';
      const mono = new OfflineAudioContext(1, Math.ceil(source.duration * 16000), 16000);
      const node = mono.createBufferSource();
      node.buffer = source;
      node.connect(mono.destination);
      node.start();
      const pcm = (await mono.startRendering()).getChannelData(0).slice();
      if (active === listener) active.postMessage({ pcm, language: el('language').value.toLowerCase() }, [pcm.buffer]);
    }
    if (data.chunks) {
      const lines = lyricLines(data.chunks, source.duration);
      el('lyrics').readOnly = false;
      if (lines.length) replaceLyrics(lines.join('\n'));
      endListening(lines.length ? `Wrote ${lines.filter(l => !/\]$/.test(l)).length} lines. Check the words, then play to see them.`
        : 'No vocals found. You can paste or import lyrics.');
    }
  };
};
// Through the editing command, so one Undo in the box brings back what was there.
function replaceLyrics(text) {
  const box = el('lyrics');
  box.focus();
  box.select();
  if (!document.execCommand('insertText', false, text)) box.value = text;
  box.blur();
  showLyrics();
  changed();
  refresh(true);
}
el('import').onclick = () => el('lrc').click();
el('lrc').onchange = async () => {
  const file = el('lrc').files[0];
  el('lrc').value = '';
  if (file) replaceLyrics((await file.text()).replace(/\r\n?/g, '\n').trim());
};
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    monitor.classList.remove('expanded');
    updateFullscreen();
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && !event.altKey
    && !event.target.matches('textarea, input:not([type=range], [type=checkbox])')) {
    event.preventDefault();
    if (event.shiftKey) travel(future, past); else travel(past, future);
    return;
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'y' && !event.target.matches('textarea, input')) {
    event.preventDefault();
    travel(future, past);
    return;
  }
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  // Sliders keep focus after a drag, and K straight after setting the zoom is the main move.
  if (event.target.matches('textarea, input:not([type=range], [type=checkbox])')) return;
  if (event.code === 'Space' && event.target.type !== 'checkbox') {
    event.preventDefault();
    if (!event.repeat) el('toggle').click();
  } else if (event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (!event.repeat) addKey();
  } else if (event.key.toLowerCase() === 's') {
    event.preventDefault();
    if (!event.repeat) splitScene();
  } else if (event.key.toLowerCase() === 'l') {
    event.preventDefault();
    if (!event.repeat) tapLyric();
  } else if (/^Digit\d$/.test(event.code) && !event.shiftKey) {
    const tile = visibleTiles()[(Number(event.code[5]) + 9) % 10];
    if (tile && !tile.disabled && !event.repeat) {
      event.preventDefault();
      chooseStyle(tile.dataset.style);
    }
  } else if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault();
    if (event.repeat) return;
    if (currentKey()) removeKey();
    else if (currentScene().index === index) joinScene();
  }
});

(async () => {
  const id = loadId, media = el('demoMedia');
  try {
    if (media) {
      const { song, image, title, artist } = JSON.parse(media.textContent);
      const blob = data => new Blob([Uint8Array.from(atob(data), ch => ch.charCodeAt(0))]);
      status('Opening demo…');
      const [audio, art] = await Promise.all([decodeFile(blob(song)), createImageBitmap(blob(image))]);
      if (id !== loadId) return;
      storeKey = songKey('demo/' + title, audio.duration);
      const saved = restore(storeKey);
      if (saved?.fps) el('fps').value = saved.fps;
      const next = await analyse(audio, fps(), id, 'Analysing demo… ');
      if (id !== loadId) return;
      settings = songDemo(title, artist, art, audio.duration, next.fps);
      if (saved) Object.assign(settings, pick(saved));
      install(audio, next, { lyrics: saved?.lyricText ?? '', restored: !!saved });
      el('curve').value = 'rotation';
      switchTrack(true);
      if (saved?.format) previewFormat(formats.find(f => f.id === saved.format) ?? format);
      return;
    }
    const audio = demoTrack(context);
    const next = await analyse(audio, fps(), id);
    if (id !== loadId) return;
    settings = demoSettings();
    install(audio, next);
  } catch (error) {
    status(error.message);
  }
})();
