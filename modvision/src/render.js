import { readFrame } from './analysis.js?v=913a268c';
import { camera, home } from './camera.js?v=f7997471';
import { inks, palettes } from './colour.js?v=5a426882';
import { deepStyles } from './deep.js?v=d6ddf28f';
import { finish } from './gpu.js?v=d1d671ea';
import { lyricAt } from './lyrics.js?v=5b719dc7';
import { morph } from './morph.js?v=13958261';
import { flat, orbit } from './orbit.js?v=69d89dcb';
import { sceneAt } from './scenes.js?v=56637a15';
import { styles } from './styles.js?v=98c025b4';

export function settingsFor(title, artist = '', style = 'Bloom') {
  return {
    title, artist, seed: 11, view: home(), keys: [], background: { view: home(), keys: [] }, punch: false,
    scenes: [{ index: 0, style, morph: 0 }], palette: [...palettes.Studio], lyrics: [],
    reaction: 1, art: null, blur: 0, dim: 0.55, motion: 0.3,
    era: null, finish: 'Clean', glow: 0, chaos: 0
  };
}

// 9:16 posts are seen under the platform's buttons and captions, so text sits higher there.
export const isTall = (w, h) => h / w > 1.5;

const ownCamera = new Set(['Julia', 'Fern', ...Object.keys(deepStyles)]);
const layers = {};
function layer(name, w, h) {
  let surface = layers[name];
  if (surface?.canvas.width !== w || surface.canvas.height !== h) {
    surface = layers[name] = new OffscreenCanvas(w, h).getContext('2d', { alpha: false });
  }
  return surface;
}

// Reaction scales how hard the music pushes every style, from still to wild. Styles
// read whole stretches of the table (trails, flocks, history), so the table itself is
// scaled, once per setting, and the running bass total rebuilt from the scaled values.
const scaled = new WeakMap();
function react(table, amount) {
  if (amount === 1) return table;
  const cached = scaled.get(table);
  if (cached?.amount === amount) return cached.table;
  const curve = v => amount ? v ** (1 / amount) : 0;
  const level = column => column.map(v => Math.min(1, v * amount));
  const out = {
    ...table, peak: level(table.peak), rms: level(table.rms), hit: level(table.hit), left: level(table.left), right: level(table.right),
    bass: table.bass.map(curve), mids: table.mids.map(curve), highs: table.highs.map(curve),
    spectrum: table.spectrum.map(curve), wave: table.wave.map(v => v * amount), drive: new Float32Array(table.count)
  };
  let drive = 0;
  for (let i = 0; i < table.count; i++) {
    drive += (0.12 * Math.min(1, amount) + out.bass[i] ** 2 + 0.6 * out.hit[i]) / table.fps;
    out.drive[i] = drive;
  }
  scaled.set(table, { amount, table: out });
  return out;
}

function drawStyle(ctx, frame, style, settings, ink) {
  const { width: w, height: h } = ctx.canvas;
  const side = Math.min(w, h);
  const view = camera(frame.index, settings, style, settings.punch ? frame.hit : 0);
  ctx.save();
  try {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = settings.palette[3];
    ctx.fillRect(0, 0, w, h);
    if (!ownCamera.has(style)) {
      ctx.translate(w / 2, h / 2);
      ctx.scale(view.z, view.z);
      ctx.translate(-w / 2 - view.x * side, -h / 2 - view.y * side);
    }
    styles[style](ctx, frame, frame.index / frame.table.fps, { w, h, side, camera: view, ink, tall: isTall(w, h) }, settings);
  } finally {
    ctx.restore();
  }
}

let filterWorks;
function canFilter() {
  if (filterWorks === undefined) {
    const probe = new OffscreenCanvas(9, 1).getContext('2d', { willReadFrequently: true });
    probe.filter = 'blur(2px)';
    probe.fillStyle = '#fff';
    probe.fillRect(4, 0, 1, 1);
    filterWorks = probe.getImageData(2, 0, 1, 1).data[3] > 0;
  }
  return filterWorks;
}

// Artwork has its own transform. Hit motion is additive, never baked into its keys.
function drawArt(ctx, frame, settings, w, h) {
  const { art, blur, dim, motion } = settings, side = Math.min(w, h);
  const t = frame.index / frame.table.fps, move = (frame.hit + 0.65 * frame.rms) * motion;
  const pose = camera(frame.index, settings.background ?? { view: home(), keys: [] });
  const soft = blur * side / 720;
  const fit = Math.max((w + soft * 6) / art.width, (h + soft * 6) / art.height) * (1 + move * 0.14) * pose.z;
  ctx.save();
  ctx.fillStyle = settings.palette[3];
  ctx.fillRect(0, 0, w, h);
  ctx.translate(w / 2 + move * side * 0.012 * Math.sin(t * 53), h / 2 + move * side * 0.012 * Math.cos(t * 43));
  ctx.globalAlpha = pose.opacity;
  ctx.translate(-pose.x * side * pose.z, -pose.y * side * pose.z);
  ctx.rotate(pose.rotation * Math.PI / 180);
  const dw = art.width * fit, dh = art.height * fit;
  if (soft && canFilter()) {
    ctx.filter = `blur(${soft}px)`;
    ctx.drawImage(art, -dw / 2, -dh / 2, dw, dh);
  } else if (soft) {
    // Without canvas filters (Safari), shrink the picture and let smoothing spread it back out.
    const base = Math.max(w / art.width, h / art.height) / soft / 1.5;
    const small = layer('soft', Math.max(2, Math.round(art.width * base)), Math.max(2, Math.round(art.height * base)));
    small.imageSmoothingQuality = 'high';
    small.drawImage(art, 0, 0, small.canvas.width, small.canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small.canvas, -dw / 2, -dh / 2, dw, dh);
  } else ctx.drawImage(art, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
  ctx.globalAlpha = dim;
  ctx.fillStyle = settings.palette[3];
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
}

// Both playback and the offline encoder need just the table and a frame number.
// There is deliberately no audio clock, wall clock or DOM state in this path.
export function renderFrame(ctx, table, index, settings) {
  const frame = readFrame(react(table, settings.reaction ?? 1), index), ink = inks(settings.palette);
  const { width: w, height: h } = ctx.canvas;
  const { style, from, u } = sceneAt(settings.scenes, index, table.fps);
  // With an image, every style is drawn on its own layer and screened over it: the
  // dark background drops away and only the light of the visual lands on the picture.
  // Orbit and roll only the visual, including styles that manage their own camera.
  const pose = camera(index, settings, style), spatial = !flat(pose);
  const target = settings.art || spatial || pose.rotation ? layer('visual', w, h) : ctx;
  if (from && from !== style) {
    const [before, after] = [from, style].map((name, i) => {
      const surface = layer('morph' + i, w, h);
      drawStyle(surface, frame, name, settings, ink);
      return surface.canvas;
    });
    morph(target, before, after, u);
  } else drawStyle(target, frame, style, settings, ink);
  if (target !== ctx) {
    let source = target;
    if (spatial) {
      source = layer('orbit', w, h);
      orbit(source, target.canvas, pose, { background: settings.palette[3], ink: settings.palette[1] });
    }
    ctx.save();
    if (settings.art) {
      drawArt(ctx, frame, settings, w, h);
      ctx.globalCompositeOperation = 'screen';
    } else {
      ctx.fillStyle = settings.palette[3];
      ctx.fillRect(0, 0, w, h);
    }
    ctx.translate(w / 2, h / 2);
    ctx.rotate(pose.rotation * Math.PI / 180);
    ctx.drawImage(source.canvas, -w / 2, -h / 2);
    ctx.restore();
  }
  // Before the words, so they stay sharp whatever the picture is seen through.
  finish(ctx, frame, settings);
  const tall = isTall(w, h);
  if (settings.title || settings.artist) drawTitles(ctx, w, h, settings, tall);
  const line = lyricAt(settings.lyrics, index / table.fps);
  if (line) drawLyric(ctx, w, h, line, settings.title || settings.artist, tall);
}

function drawTitles(ctx, w, h, { title, artist }, tall) {
  ctx.save();
  const side = Math.min(w, h), base = h * (tall ? 0.73 : 0.9);
  const scrim = ctx.createLinearGradient(0, base - side * 0.3, 0, base + side * 0.12);
  scrim.addColorStop(0, 'rgba(0,0,0,0)');
  scrim.addColorStop(1, 'rgba(0,0,0,0.72)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, base - side * 0.3, w, h);
  ctx.fillStyle = '#f0ecde';
  ctx.font = `600 ${0.052 * side * (tall ? 1.15 : 1)}px system-ui, sans-serif`;
  ctx.fillText(title, w * 0.055, base - (artist ? side * 0.035 : 0), w * 0.82);
  ctx.fillStyle = 'rgba(231,227,214,0.78)';
  ctx.font = `400 ${0.033 * side * (tall ? 1.15 : 1)}px system-ui, sans-serif`;
  ctx.fillText(artist, w * 0.055, base + side * 0.017, w * 0.82);
  ctx.restore();
}

function drawLyric(ctx, w, h, { text, alpha }, titled, tall) {
  ctx.save();
  const size = Math.min(w, h) * (tall ? 0.075 : 0.066), room = w * (tall ? 0.76 : 0.82);
  ctx.font = `650 ${size}px system-ui, sans-serif`;
  const rows = [''];
  for (const word of text.split(/\s+/)) {
    const longer = (rows.at(-1) + ' ' + word).trim();
    if (rows.at(-1) && ctx.measureText(longer).width > room) rows.push(word);
    else rows[rows.length - 1] = longer;
  }
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  // A dark edge as well as a shadow, so the words hold up over any style or colour.
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = size * 0.14;
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = size * 0.5;
  ctx.fillStyle = '#fbf8ee';
  const base = h * (tall ? 0.6 : titled ? 0.775 : 0.9), x = w * (tall ? 0.46 : 0.5);
  rows.forEach((row, i) => {
    const y = base - (rows.length - 1 - i) * size * 1.2;
    ctx.strokeText(row, x, y, room);
    ctx.fillText(row, x, y, room);
  });
  ctx.restore();
}
