'use strict';
const icons = {
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 15v2',
  out: 'M12 15V3m-5 7 5 5 5-5M4 15v5h16v-5',
  in: 'M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5',
  music:
    'M9 17V5l11-2v12M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M20 15a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0M9 9l11-2',
  expand: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  back: 'M5 5v14M19 5 8 12l11 7z',
  play: 'M6 4v16l13-8z',
  pause: 'M6 5h4v14H6zM15 5h4v14h-4z',
  volume: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q6 7 0 14',
  muted: 'M3 9h4l5-5v16l-5-5H3zM16 10l5 5m0-5-5 5',
  sliders:
    'M3 7h3m4 0h11M3 17h11m4 0h3M6 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  text: 'M5 7V4h14v3m-7-3v16m-4 0h8',
  picture: 'M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4M16 8h.5v.5H16z',
  formats: 'M3 5h18v14H3zM7 5v14M17 5v14',
};
function icon(el, name) {
  el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + icons[name] + '"/></svg>';
}
document.querySelectorAll('[data-icon]').forEach((el) => icon(el, el.dataset.icon));
const formats = [
  { name: 'YouTube', ratio: '16:9', w: 1920, h: 1080, platforms: ['YouTube'] },
  { name: 'Square', ratio: '1:1', w: 1080, h: 1080, platforms: ['Instagram', 'Facebook'] },
  {
    name: 'Tall',
    ratio: '9:16',
    w: 1080,
    h: 1920,
    platforms: ['TikTok', 'Instagram Reels', 'YouTube Shorts'],
  },
  { name: 'Facebook', ratio: '4:5', w: 1080, h: 1350, platforms: ['Facebook'] },
];
let buffer,
  track,
  audio,
  gain,
  source,
  started,
  animation,
  art = null,
  version = 0,
  noticeTimer;
let style = 'Ribbon',
  position = 0,
  format = formats[0],
  revision = 0;
const canvas = $('preview'),
  ctx = canvas.getContext('2d', { alpha: false });
const fps = () => parseInt($('fps').value);
const selected = () => formats.filter((f) => f.check.checked);
const clock = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
function notify(message) {
  clearTimeout(noticeTimer);
  $('notice').textContent = message;
  $('notice').hidden = !message;
  noticeTimer = setTimeout(() => ($('notice').hidden = true), 5000);
}
function settings() {
  return {
    style,
    lyrics,
    first: $('first').value,
    second: $('second').value,
    seed: 731,
    reaction: $('reaction').value / 100,
    art,
    blur: +$('blur').value,
    dim: $('dim').value / 100,
    motion: $('motion').value / 100,
    title: $('title').value.trim(),
    artist: $('artist').value.trim(),
  };
}
function paint() {
  if (!track) return;
  draw(ctx, track, Math.floor(position * track.fps), settings());
  $('elapsed').textContent = clock(position);
  $('seek').value = position;
  const x = (800 * position) / track.duration;
  $('played').setAttribute('width', x);
  $('cursor').setAttribute('x', Math.min(797, x));
}
function changed() {
  revision++;
  // Drop stale video buffers when a new edit invalidates the queue.
  for (const f of formats) f.output = null;
  jobs = [];
  paint();
}
function preview(f) {
  format = f;
  canvas.width = f.w;
  canvas.height = f.h;
  for (const item of formats) item.button.setAttribute('aria-pressed', item === f);
  paint();
}
function updateFormats() {
  $('count').textContent = selected().length;
  $('export').disabled = !selected().length || !track || $('play').disabled;
}
for (const [i, f] of formats.entries()) {
  const row = document.createElement('div');
  row.className = 'format';
  row.innerHTML =
    '<input type="checkbox" aria-label="Export ' +
    f.name +
    '"><button title="Preview ' +
    f.name +
    '"><span class="shape"><i></i></span>' +
    f.name +
    '<span class="ratio">' +
    f.ratio +
    '</span></button>';
  f.check = row.firstChild;
  f.check.checked = i === 0 || i === 2;
  f.check.onchange = updateFormats;
  f.button = row.lastChild;
  f.button.onclick = () => preview(f);
  const shape = row.querySelector('i').style;
  shape.width = (20 * f.w) / Math.max(f.w, f.h) + 'px';
  shape.height = (20 * f.h) / Math.max(f.w, f.h) + 'px';
  $('formats').append(row);
}
for (const name of [...Object.keys(palettes), 'Custom']) $('palette').add(new Option(name, name));
$('palette').onchange = () => {
  const pair = palettes[$('palette').value];
  if (pair) [$('first').value, $('second').value] = pair;
  changed();
};
$('palette').onchange();
for (const id of ['first', 'second'])
  $(id).oninput = () => {
    $('palette').value = 'Custom';
    changed();
  };
for (const id of ['reaction', 'motion', 'blur', 'dim']) {
  const field = $(id);
  field.oninput = () => {
    field.style.setProperty('--p', (field.value / (+field.max || 100)) * 100 + '%');
    $('amount').textContent = $('reaction').value + '%';
    changed();
  };
  field.oninput();
}
$('title').oninput = $('artist').oninput = $('size').onchange = changed;
function choose(name) {
  style = name;
  for (const button of $('choices').children)
    button.setAttribute('aria-pressed', button.textContent === style);
  changed();
  if (style === 'Pulse' && !art) notify('Add a background image to make it pulse with the beat.');
}
function thumbnails() {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 194;
  const context = c.getContext('2d');
  for (const [j, name] of styles.entries()) {
    const button = document.createElement('button'),
      img = new Image();
    const [first, second] = Object.values(palettes)[j % 8];
    draw(context, track, Math.floor(track.fps * 3.1), {
      ...settings(),
      first,
      second,
      style: name,
      title: '',
      artist: '',
    });
    img.src = c.toDataURL();
    img.alt = '';
    button.append(img, name);
    button.onclick = () => choose(name);
    $('choices').append(button);
  }
  choose(style);
}
function setArt(image) {
  art?.close();
  art = image;
  $('adjust').hidden = $('remove').hidden = !image;
  $('artName').textContent = image ? 'Change image' : 'Add image';
  changed();
}
$('image').onclick = () => $('art').click();
$('remove').onclick = () => setArt(null);
$('art').onchange = async () => {
  const file = $('art').files[0];
  if (!file) return;
  $('art').value = '';
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    // Freeze animated artwork so seeking never changes a frame.
    setArt(await createImageBitmap(image));
  } catch {
    notify('Could not open that image. Try a JPEG or PNG.');
  } finally {
    URL.revokeObjectURL(url);
  }
};
function toggleStage() {
  const big = $('stage').classList.toggle('big');
  $('expand').title = big ? 'Exit expanded preview' : 'Expand preview';
  $('expand').setAttribute('aria-label', $('expand').title);
}
$('expand').onclick = toggleStage;
canvas.onclick = () => togglePlay();
document.onkeydown = (e) => {
  if (document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape' && $('stage').classList.contains('big')) toggleStage();
  if (e.code === 'Space' && !e.target.closest('input,button,select,textarea')) {
    e.preventDefault();
    togglePlay();
  }
};
function stop() {
  if (source) {
    position = Math.min(buffer.duration, Math.max(0, audio.currentTime - started));
    source.onended = null;
    source.stop();
    source.disconnect();
    source = null;
  }
  cancelAnimationFrame(animation);
  icon($('play'), 'play');
  $('play').ariaLabel = 'Play';
}
function play() {
  if (position >= buffer.duration) position = 0;
  source = audio.createBufferSource();
  source.buffer = buffer;
  source.connect(gain);
  started = audio.currentTime - position;
  source.onended = () => {
    stop();
    position = buffer.duration;
    paint();
  };
  source.start(0, position);
  icon($('play'), 'pause');
  $('play').ariaLabel = 'Pause';
  let last = -1;
  function refresh() {
    position = Math.min(buffer.duration, audio.currentTime - started);
    const frame = Math.floor(position * track.fps);
    if (frame !== last) {
      paint();
      last = frame;
    }
    animation = requestAnimationFrame(refresh);
  }
  refresh();
}
function togglePlay() {
  if (!track || $('play').disabled) return;
  if (source) {
    stop();
    paint();
    return;
  }
  if (!audio) {
    audio = new AudioContext();
    gain = audio.createGain();
    gain.connect(audio.destination);
  }
  gain.gain.value = muted ? 0 : 1;
  audio.resume();
  play();
}
let muted = false;
$('mute').onclick = () => {
  muted = !muted;
  if (gain) gain.gain.value = muted ? 0 : 1;
  icon($('mute'), muted ? 'muted' : 'volume');
  $('mute').ariaLabel = muted ? 'Unmute' : 'Mute';
};
function seek(time) {
  if (!track) return;
  const resume = !!source;
  stop();
  position = time;
  if (resume && time < track.duration) play();
  else paint();
}
$('seek').oninput = () => seek(+$('seek').value);
$('restart').onclick = () => seek(0);
$('play').onclick = togglePlay;

function timeline() {
  let d = '';
  const peaks = track.peaks;
  for (let j = 0; j < 200; j++) {
    const start = Math.floor((peaks.length * j) / 200);
    const h = Math.max(
      1,
      Math.min(34, 36 * Math.max(...peaks.subarray(start, Math.ceil((peaks.length * (j + 1)) / 200)))),
    );
    d += 'M' + (2 + j * 4) + ' ' + (36 - h) + 'v' + h * 2;
  }
  $('peaks').innerHTML =
    '<defs><clipPath id="mask"><rect id="played" height="72"/></clipPath></defs><path stroke="#717581" stroke-width="2.4" d="' +
    d +
    '"/><path stroke="#71f4cf" stroke-width="2.4" clip-path="url(#mask)" d="' +
    d +
    '"/><rect id="cursor" height="72" width="3" fill="#71f4cf"/>';
  $('duration').textContent = clock(track.duration);
  $('seek').max = track.duration;
}
async function load(file, refresh = false) {
  const token = ++version;
  stop();
  $('lyrics').disabled = $('export').disabled = $('play').disabled = $('fps').disabled = true;
  if (file || refresh) notify('Analysing audio…');
  try {
    const data = refresh ? buffer : file ? await decode(file) : demoTrack();
    if (token !== version) return;
    const table = await analyse(data, fps(), () => token === version);
    if (!table || token !== version) return;
    buffer = data;
    track = table;
    if (!refresh) {
      setLyrics('', []);
      position = file ? 0 : 7.2;
      for (const f of formats) {
        f.start = 0;
        f.end = buffer.duration;
      }
      if (file) {
        $('filename').textContent = file.name;
        $('demo').hidden = true;
        $('title').value = file.name.replace(/\.[^.]+$/, '').slice(0, 100);
        $('artist').value = '';
        $('caption').value = '';
      }
    }
    timeline();
    if (!$('choices').children.length) thumbnails();
    preview(format);
    changed();
    notify('');
  } catch (error) {
    console.error(error);
    if (token === version) {
      if (track) $('fps').value = track.fps + ' fps';
      notify('Could not read this track. Try a WAV, MP3, AIFF or M4A file.');
    }
  } finally {
    if (token === version) {
      $('lyrics').disabled = $('play').disabled = $('fps').disabled = false;
      updateFormats();
    }
  }
}
$('fps').onchange = () => load(null, true);
$('load').onclick = () => $('file').click();
$('file').onchange = () => {
  if ($('file').files.length) load($('file').files[0]);
  $('file').value = '';
};
document.ondragover = (e) => {
  e.preventDefault();
  if (!document.querySelector('dialog[open]')) $('drop').hidden = false;
};
document.ondragleave = (e) => {
  if (!e.relatedTarget) $('drop').hidden = true;
};
document.ondrop = (e) => {
  e.preventDefault();
  $('drop').hidden = true;
  if (!document.querySelector('dialog[open]') && e.dataTransfer.files.length)
    load(e.dataTransfer.files[0]);
};
$('export').onclick = openQueue;
load();
