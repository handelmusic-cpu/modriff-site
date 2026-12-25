import { frameAt } from './analysis.js?v=913a268c';
import { palettes } from './colour.js?v=5a426882';
import { dress, eras } from './eras.js?v=ba00ec36';
import { listen, liveTable, liveWriter } from './live.js?v=3f21507c';
import { renderFrame, settingsFor } from './render.js?v=d85ed5bc';
import { styles } from './styles.js?v=98c025b4';

// Put it on and leave it on: full screen, changing scene every so often on a beat. It works on
// settings of its own, so nothing here touches the video being made.
const el = id => document.getElementById(id);
// These measure themselves against a whole song, which a microphone doesn't have.
const wholeSong = new Set(['Murmuration', 'Canopy', 'Waveform', 'Tape', 'Ribbon', 'Chladni', 'Pendulums', 'Fern']);
export const drifting = (era, live) => {
  const names = era === 'All' ? Object.values(eras).flatMap(e => e.moods.flat()) : eras[era].moods.flat();
  return [...new Set(names)].filter(name => styles[name] && !(live && wholeSong.has(name)));
};

export function watcher({ context, player, song, opened, closed }) {
  const box = el('watch'), canvas = el('watchPicture'), ctx = canvas.getContext('2d', { alpha: false });
  let running = false, loop, mic = null, write, table, settings, started = 0, index = -1, era = 'All', wake = null, hide;
  let quality = 1, slow = 0, smooth = 0, bag = [], asked = 0;

  function size() {
    // About 1440 lines at most: past that a phone gets hot for detail nobody sees from a sofa.
    const scale = Math.min(devicePixelRatio || 1, 1440 / Math.min(innerWidth, innerHeight)) * quality;
    canvas.width = Math.max(2, Math.round(innerWidth * scale));
    canvas.height = Math.max(2, Math.round(innerHeight * scale));
  }
  function deal() {
    const now = settings?.scenes.at(-1)?.style;
    if (!bag.length) {
      bag = drifting(era, table.live);
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
      if (bag.length > 1 && bag.at(-1) === now) bag.unshift(bag.pop());
    }
    return bag.pop();
  }
  function change(at, morph = 2.5) {
    const style = deal(), of = era === 'All' ? Object.keys(eras).filter(n => eras[n].moods.flat().includes(style)) : [era];
    const { palette, ...look } = dress(of[Math.floor(Math.random() * of.length)], Math.floor(Math.random() * 1e9));
    // The seed stays put: a new one in the middle of a morph would make the old scene jump.
    Object.assign(settings, look, { seed: settings.seed, palette: [...palettes[palette]] });
    if (settings.scenes.at(-1).index >= at) settings.scenes.pop();
    settings.scenes.push({ index: settings.scenes.length ? at : 0, style, morph });
    if (settings.scenes.length > 4) { settings.scenes.shift(); settings.scenes[0].index = 0; }
    el('watchName').textContent = style;
  }
  function begin() {
    settings = { ...settingsFor('', ''), seed: 1 + Math.floor(Math.random() * 997) };
    index = -1;
    bag = [];
    const first = deal();
    settings.scenes = [{ index: 0, style: first, morph: 0 }];
    bag.push(first);
    change(0, 0);
  }

  function frame() {
    if (!running) return;
    loop = requestAnimationFrame(frame);
    if (table.live && context.currentTime - started >= table.duration - 1) { startMic(); return; }
    const next = table.live ? Math.floor((context.currentTime - started) * table.fps) : frameAt(table, player.seconds);
    if (next === index) return;
    if (next < index) begin();                      // the song went round
    const missed = index >= 0 ? next - index : 1, last = settings.scenes.at(-1), age = (next - last.index) / table.fps;
    index = next;
    write?.(index);
    if (age > 26 || (age > 18 && table.hit[index] > 0.5)) change(index);
    try { renderFrame(ctx, table, index, settings); } catch { change(index, 0); }
    // Give up resolution, not smoothness: a scene that keeps missing frames is drawn smaller.
    slow = missed > 1 && missed < 10 ? slow + 1 : Math.max(0, slow - 0.2);
    smooth = missed === 1 ? smooth + 1 : 0;
    if (slow > 6 && quality > 0.35) { quality = Math.max(0.35, quality * 0.8); slow = 0; size(); }
    else if (smooth > 900 && quality < 1) { quality = Math.min(1, quality * 1.15); smooth = 0; size(); }
  }

  function say(text) { el('watchNote').textContent = text; el('watchNote').hidden = !text; }
  function wakeUp() {
    box.classList.remove('idle');
    clearTimeout(hide);
    hide = setTimeout(() => { if (!box.querySelector('.bar2 :focus-visible') && !el('watchNote').textContent) box.classList.add('idle'); }, 3200);
  }
  function stopMic() { mic?.stop(); mic = write = null; asked++; }
  function mark() {
    el('watchSong').setAttribute('aria-pressed', !table?.live);
    el('watchMic').setAttribute('aria-pressed', !!table?.live);
    for (const b of el('watchEras').children) b.setAttribute('aria-pressed', b.dataset.era === era);
  }
  function startSong() {
    stopMic();
    table = song();
    say('');
    player.play();
    begin();
    mark();
  }
  async function startMic() {
    if (!mic) {
      const mine = ++asked;
      let heard;
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Error();
        heard = await listen(context);
      } catch {
        say('The microphone is off. Allow it in Settings, or watch with your song.');
        wakeUp();
        return;
      }
      // Closed, or switched back to the song, while the permission question was still up.
      if (!running || mine !== asked) { heard.stop(); return; }
      mic = heard;
    }
    player.pause();
    say('');
    table = liveTable();
    write = liveWriter(mic.node, table);
    started = context.currentTime;
    begin();
    mark();
    wakeUp();
  }
  async function keepAwake() { try { wake = await navigator.wakeLock?.request('screen'); } catch { wake = null; } }

  function open() {
    if (running) return;
    opened();
    running = true;
    box.hidden = false;
    document.body.classList.add('watching');
    size();
    startSong();
    keepAwake();
    wakeUp();
    // An iPhone has no element full screen; there the box simply covers the page.
    box.requestFullscreen?.().catch(() => {});
    el('watchClose').focus({ preventScroll: true });
    loop = requestAnimationFrame(frame);
  }
  function close() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(loop);
    clearTimeout(hide);
    stopMic();
    player.pause();
    wake?.release().catch(() => {});
    wake = null;
    box.hidden = true;
    document.body.classList.remove('watching');
    if (document.fullscreenElement === box) document.exitFullscreen().catch(() => {});
    closed();
  }
  const skip = () => { if (running) change(Math.max(0, index), 1.2); };

  for (const name of ['All', ...Object.keys(eras)]) {
    const b = document.createElement('button');
    b.dataset.era = b.textContent = name;
    b.onclick = () => { era = name; bag = []; mark(); skip(); wakeUp(); };
    el('watchEras').append(b);
  }
  el('watchSong').onclick = () => { if (table.live || mic) startSong(); else { asked++; say(''); mark(); } wakeUp(); };
  el('watchMic').onclick = () => { if (!table.live) startMic(); };
  el('watchNext').onclick = () => { skip(); wakeUp(); };
  el('watchClose').onclick = close;
  canvas.onclick = () => { if (box.classList.contains('idle')) wakeUp(); else { skip(); wakeUp(); } };
  box.addEventListener('pointermove', event => { if (event.pointerType === 'mouse') wakeUp(); });
  addEventListener('resize', () => { if (running) size(); });
  document.addEventListener('visibilitychange', () => { if (running && !document.hidden) keepAwake(); });
  document.addEventListener('fullscreenchange', () => { if (running && !document.fullscreenElement && box.dataset.full) close(); box.dataset.full = document.fullscreenElement === box ? '1' : ''; });
  document.addEventListener('keydown', event => {
    if (!running) return;
    // The studio's own shortcuts would edit the video behind this.
    event.stopImmediatePropagation();
    if (event.key === 'Escape') close();
    else if (event.key === 'ArrowRight' || event.key === 'n') { skip(); wakeUp(); }
    else if (event.key === 'Tab') wakeUp();
  }, true);
  return {
    open, close, get running() { return running; },
    ended() { player.seek(0); player.play(); },
    get state() { return { index, live: !!table?.live, quality, style: settings?.scenes.at(-1)?.style, table, settings }; }
  };
}
