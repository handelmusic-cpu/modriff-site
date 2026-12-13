import { BarClock, Looper } from './engine.js';
import { groove, wav } from './audio.js';
import { buildPads } from './pads.js';
import { setupPedals } from './midi.js';

const $ = id => document.getElementById(id);
const pads = buildPads(perform, edit, mix);
const lights = [...document.querySelectorAll('.lights i')];
const taking = t => ['armed', 'record', 'overdub'].includes(t.state);
let state = new Looper(48000, pads.length, Number($('bpm').value)).state();
let ctx, node, starting, mic, source, pending = null, generation = 0;
let message = '', timer, editIndex, controls;
const taps = [];

function notice(text, error = false) {
  clearTimeout(timer);
  message = text;
  document.body.classList.toggle('error', error);
  timer = setTimeout(() => {
    message = '';
    document.body.classList.remove('error');
    paint();
  }, error ? 9000 : 3500);
  paint();
}

function paint() {
  const { running, tracks, position, bar } = state;
  const pass = tracks.findIndex(taking);
  const filled = tracks.some(t => t.hasClip);
  const busy = pass >= 0 || pending !== null;
  const beat = Math.floor(position * 4 / bar);
  const countdown = Math.ceil(-position * 4 / bar);
  const time = position < 0 ? String(countdown) : (1 + Math.floor(beat / 4)) + '.' + (beat % 4 + 1);
  if ($('bar').value !== time) $('bar').value = time;
  lights.forEach((light, i) => light.classList.toggle('lit', running && (beat + 4) % 4 === i));
  const solo = pads.some(p => p.solo);
  tracks.forEach((track, i) => pads[i].paint(track, solo, bar));
  const meter = $('mic').querySelector('meter');
  if (mic || meter.value) meter.value = mic ? Math.min(1, Math.sqrt(state.peak || 0)) : 0;
  // The rings move every frame. Avoid repeatedly invalidating the controls
  // and announcing the same button labels to assistive technology.
  const next = [running, filled, busy, state.undo, !!mic, pending, pass, tracks[pass]?.state,
    pass < 0 ? 0 : Math.ceil(tracks[pass].wait * 4 / bar), pads[pass]?.name, message].join('|');
  if (controls === next) return;
  controls = next;
  document.body.classList.toggle('taking', busy);
  document.body.classList.toggle('running', running);
  $('play').setAttribute('aria-pressed', running);
  $('play').disabled = running || pending !== null;
  $('bpm').disabled = $('tap').disabled = running || filled || busy;
  $('bpm').title = $('bpm').disabled ? 'Tempo is set for this session' : 'Tempo in beats per minute';
  $('undo').disabled = state.undo < 0 || busy;
  $('demo').hidden = filled || busy;
  $('save').hidden = $('new').hidden = !filled;
  $('save').disabled = $('new').disabled = busy;
  $('mic').setAttribute('aria-pressed', !!mic);
  const micLabel = mic ? 'Mic on' : pending !== null ? 'Cancel' : 'Mic off';
  $('mic').setAttribute('aria-label', micLabel);
  $('mic').querySelector('span').textContent = micLabel;
  let text = 'Tap a ring to record. Use headphones.';
  if (filled) text = running ? 'Tap a playing ring to overdub.' : 'Press play for all loops, or tap one to start it.';
  else if (running) text = 'Tap an empty ring to record.';
  if (pending !== null) text = 'Allow microphone access to continue.';
  if (pass >= 0) {
    const track = tracks[pass];
    const action = track.wait ? 'Starts in ' + Math.ceil(track.wait * 4 / bar)
      : track.state === 'record' ? 'Recording' : 'Overdubbing';
    text = pads[pass].name + ' · ' + action + ' · Tap to cancel';
  }
  if (message && !busy) text = message;
  if ($('status').textContent !== text) $('status').textContent = text;
}

function send(type, props = {}, transfers = []) {
  node?.port.postMessage({ type, ...props }, transfers);
}

function settings() {
  $('side').hidden = $('route').value === 'both';
  $('side').textContent = $('route').value;
  send('settings', {
    bpm:Number($('bpm').value), click:$('click').getAttribute('aria-pressed') === 'true',
    route:$('route').value, clickLevel:Number($('clickLevel').value) / 100
  });
}

function mix(index) {
  const { mute, solo, level } = pads[index];
  send('mix', { index, mute, solo, level });
  paint();
}

function disconnect() {
  generation++;
  pending = null;
  source?.disconnect();
  mic?.getTracks().forEach(track => track.stop());
  mic = source = null;
  if (state.tracks.some(taking)) send('cancel');
  paint();
}

function update({ data }) {
  if (data.clips) return download(data.clips);
  state = data;
  paint();
}

async function ready() {
  if (!ctx) ctx = new AudioContext({ latencyHint:'interactive' });
  if (!ctx.audioWorklet) throw new Error('Audio worklets need a secure connection and a current browser.');
  await ctx.resume();
  if (!starting) {
    starting = ctx.audioWorklet.addModule('./worklet.js').then(() => {
      node = new AudioWorkletNode(ctx, 'modloop', {
        outputChannelCount:[2], channelCount:1, channelCountMode:'explicit',
        processorOptions:{ count:pads.length, bpm:Number($('bpm').value) }
      });
      node.port.onmessage = update;
      node.onprocessorerror = () => {
        disconnect();
        notice('Audio stopped. Reload to start a new session.', true);
      };
      node.connect(ctx.destination);
      settings();
      pads.forEach((_, i) => mix(i));
    }).catch(error => { starting = null; throw error; });
  }
  await starting;
}

// Stop and Mic off invalidate a pending permission prompt. A late grant
// must never arm a pad, or leave the device recording after the player left.
async function input(index) {
  if (mic) return true;
  if (pending !== null) return false;
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access needs a secure browser connection.');
  const token = generation;
  pending = index;
  paint();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio:{ echoCancellation:false, noiseSuppression:false, autoGainControl:false, channelCount:1 }
    });
    if (token !== generation) {
      stream.getTracks().forEach(track => track.stop());
      return false;
    }
    mic = stream;
    source = ctx.createMediaStreamSource(stream);
    source.connect(node);
    stream.getAudioTracks()[0].onended = () => {
      if (mic !== stream) return;
      disconnect();
      notice('Microphone disconnected. Tap Mic to reconnect.', true);
    };
    return true;
  } finally {
    if (token === generation) {
      pending = null;
      paint();
    }
  }
}

function framesPerBar() {
  return new BarClock(ctx.sampleRate, Number($('bpm').value)).bar;
}

async function perform(action, index) {
  const token = generation;
  const track = state.tracks[index];
  const grid = Number($('grid').value);
  message = '';
  document.body.classList.remove('error');
  if (action === 'stop') {
    send('stop');
    disconnect();
    return;
  }
  if (action === 'click') {
    $('click').setAttribute('aria-pressed', $('click').getAttribute('aria-pressed') !== 'true');
    settings();
    return;
  }
  if (action === 'undo') {
    if (!$('undo').disabled) {
      send('undo');
      notice('Undid last change to ' + pads[state.undo].name);
    }
    return;
  }
  if (action === 'mic' && (mic || pending !== null)) return disconnect();
  if (track && taking(track)) return send('cancel', { index });
  if (pending !== null) {
    if (pending === index) disconnect();
    return;
  }
  try {
    await ready();
    if (token !== generation) return;
    if (action === 'mic') return await input(-1);
    if (action === 'play') return send('play');
    if (action === 'demo') {
      if (state.tracks.some(t => t.hasClip || taking(t))) return;
      const parts = groove(ctx.sampleRate, framesPerBar());
      send('demo', { parts }, parts.map(p => p.clip.samples.buffer));
      notice('Demo · Mute a part or record on an empty pad.');
      return;
    }
    if (action === 'stopPad' || ['stopped','stopping','queued'].includes(track.state)) {
      if (action === 'stopPad' && track.state === 'stopped') return;
      return send('launch', { index, grid });
    }
    if (state.tracks.some(taking)) return;
    if (!(await input(index)) || token !== generation) return;
    const bars = track.bars || Number($('length').value);
    const data = new Float32Array(framesPerBar() * bars);
    const delay = Math.round(ctx.sampleRate * Math.max(0, Math.min(300, Number($('delay').value))) / 1000);
    send('record', { index, data, delay, grid, countIn:$('count').value === '1' }, [data.buffer]);
  } catch (error) {
    if (token !== generation) return;
    disconnect();
    const text = error.name === 'NotAllowedError' ? 'Allow the mic in site settings or play the demo.'
      : error.name === 'NotFoundError' ? 'No microphone found. Connect one or play the demo.'
      : error.message || 'Audio could not start. Try again.';
    notice(text, true);
  }
}

function edit(i) {
  editIndex = i;
  $('name').value = pads[i].name;
  $('clear').disabled = !state.tracks[i].hasClip || state.tracks.some(taking);
  $('edit').showModal();
}

function download(clips) {
  const data = wav(clips, ctx.sampleRate);
  if (!data) return notice('Unmute a loop and raise its level first.', true);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data], { type:'audio/wav' }));
  link.download = 'modLoop-' + state.bpm + 'bpm.wav';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  notice('WAV ready · One cycle without the click.');
}

for (const id of ['play','stop','demo','mic','click','undo']) $(id).onclick = () => perform(id);
for (const id of ['loops','mixer']) $(id).onclick = () => {
  $('loops').setAttribute('aria-pressed', id === 'loops');
  $('mixer').setAttribute('aria-pressed', id === 'mixer');
  $('pads').hidden = id !== 'loops';
  $('mix').hidden = id !== 'mixer';
};
$('save').onclick = () => send('export');
$('new').onclick = () => $('confirm').showModal();
$('reset').onclick = () => {
  send('reset');
  disconnect();
  pads.forEach(p => p.reset());
  $('confirm').close();
  notice('New session · Set a tempo and tap a ring.');
};
$('rename').onclick = () => {
  pads[editIndex].name = $('name').value.trim() || pads[editIndex].name;
  $('edit').close();
  paint();
};
$('name').onkeydown = event => { if (event.key === 'Enter') $('rename').click(); };
$('clear').onclick = () => {
  send('clear', { index:editIndex });
  $('edit').close();
  notice('Cleared ' + pads[editIndex].name + ' · Undo to restore.');
};
$('settings').onclick = () => $('config').showModal();
$('guide').onclick = $('help').onclick = () => {
  $('config').close();
  $('instructions').showModal();
};
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
$('expand').hidden = !document.fullscreenEnabled;
$('expand').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())
  .catch(() => notice('Full screen is unavailable here.', true));
document.onfullscreenchange = () => $('expand').setAttribute('aria-label', document.fullscreenElement ? 'Exit full screen' : 'Full screen');

function tempo(value) {
  $('bpm').value = Math.max(30, Math.min(300, Math.round(value || 108)));
  settings();
}
$('bpm').onchange = () => tempo(Number($('bpm').value));
$('bpm').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
$('tap').onclick = () => {
  const now = performance.now();
  if (now - taps.at(-1) > 2050) taps.length = 0;
  taps.push(now);
  if (taps.length > 5) taps.shift();
  if (taps.length > 1) tempo(60000 * (taps.length - 1) / (now - taps[0]));
};
$('clickLevel').oninput = settings;
$('route').onchange = () => {
  settings();
  try { localStorage.setItem('modloop-route', $('route').value); } catch {}
};
try {
  const route = localStorage.getItem('modloop-route');
  if (['left','right'].includes(route)) $('route').value = route;
} catch {}

document.addEventListener('keydown', e => {
  if (e.repeat || e.altKey || e.metaKey || e.ctrlKey || document.querySelector('dialog[open]') ||
      e.target.matches('input, select') || (e.code === 'Space' && e.target.matches('button:focus-visible'))) return;
  if (/^Digit[1-8]$/.test(e.code)) perform(e.shiftKey ? 'stopPad' : 'pad', Number(e.code.at(-1)) - 1);
  else if (e.code === 'Space') perform(state.running ? 'stop' : 'play');
  else if (e.code === 'KeyC') perform('click');
  else if (e.code === 'KeyZ') perform('undo');
  else return;
  e.preventDefault();
});
window.addEventListener('pagehide', () => perform('stop'));
window.addEventListener('beforeunload', e => {
  if (state.tracks.some(t => t.recorded || taking(t))) {
    e.preventDefault();
    e.returnValue = true;
  }
});
setupPedals(perform, pads);
settings();
paint();
