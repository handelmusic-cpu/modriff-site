import { BarClock, Looper, clipFor, tempoFor } from './engine.js';
import { groove, wav } from './audio.js';
import { buildPads } from './pads.js';
import { buildLanes } from './lanes.js';
import { setupPedals } from './midi.js';
import { sets, render as renderSounds, keys } from './sounds.js';
import { isApp, NativePort, FREE_PADS, FREE_BARS, unlocked, onUnlock, billing, buy, restore,
  micOn, micOff, linkState, linkSettings, linkTempo, nativeMidi } from './native.js';

const $ = id => document.getElementById(id);
const pads = buildPads(perform, edit, mix);
const lanes = buildLanes($('lanes'), pads);
const lights = [...document.querySelectorAll('.lights i')];
const taking = t => ['armed', 'record', 'overdub'].includes(t.state);
let state = new Looper(48000, pads.length, Number($('bpm').value)).state();
let ctx, node, starting, mic, source, pending = null, generation = 0;
let message = '', timer, editIndex, controls;
const taps = [];
// The looper in the app's native engine doesn't have these yet: open takes, layers
// until a tap, Catch, scenes, the sounds, and changes to a whole loop.
const more = !isApp;
const letters = 'ABCD', scenes = [null, null, null, null];
let bpm = Number($('bpm').value), playIn = false, fitting = false, missed = 0, passSent = 0, setting = false;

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
  const loose = state.loose ?? null;
  const time = loose !== null ? loose.toFixed(1) : position < 0 ? String(countdown) : (1 + Math.floor(beat / 4)) + '.' + (beat % 4 + 1);
  if ($('bar').value !== time) $('bar').value = time;
  lights.forEach((light, i) => light.classList.toggle('lit', running && loose === null && (beat + 4) % 4 === i));
  const solo = pads.some(p => p.solo);
  tracks.forEach((track, i) => pads[i].paint(track, solo, bar, loose));
  lanes(state);
  const meter = $('mic').querySelector('meter');
  if (mic || meter.value) meter.value = mic ? Math.min(1, Math.sqrt(state.peak || 0)) : 0;
  // The rings move every frame. Avoid repeatedly invalidating the controls
  // and announcing the same button labels to assistive technology.
  const next = [running, filled, busy, state.undo, !!mic, pending, pass, tracks[pass]?.state,
    pass < 0 ? 0 : Math.ceil(tracks[pass].wait * 4 / bar), pads[pass]?.name, message, state.redo, state.catching, tracks[pass]?.open, tracks[pass]?.closing,
    fitting, playIn, scenes.map(s => s && on(s)).join()].join('|');
  if (controls === next) return;
  controls = next;
  document.body.classList.toggle('taking', busy);
  document.body.classList.toggle('running', running);
  $('play').setAttribute('aria-pressed', running);
  $('play').disabled = running || pending !== null;
  $('bpm').disabled = $('tap').disabled = busy || fitting || (!more && (running || filled));
  $('bpm').title = $('bpm').disabled ? 'Tempo is set for this session' : more && filled ? bpm.toFixed(1) + ' BPM. Change it and the loops follow.' : 'Tempo in beats per minute';
  $('undo').disabled = more ? state.undo < 0 && pass < 0 : state.undo < 0 || busy;
  const back = more && pass >= 0 ? 'Discard' : 'Undo';
  $('undo').setAttribute('aria-label', back);
  $('undo').querySelector('span').textContent = back;
  $('redo').hidden = !more || !(state.redo >= 0) || pass >= 0;
  $('catch').disabled = busy || fitting || state.catching >= 0 || (!mic && !playIn);
  document.querySelectorAll('.scenes button').forEach((b, i) => {
    b.setAttribute('aria-pressed', !!scenes[i] && running && on(scenes[i]));
    b.classList.toggle('kept', !!scenes[i]);
    b.disabled = busy || (!scenes[i] && !tracks.some(t => t.active));
    b.title = scenes[i] ? 'Play scene ' + letters[i] + '. Hold to replace it.' : 'Keep what is playing as scene ' + letters[i];
  });
  $('demo').hidden = filled || busy;
  $('save').hidden = $('new').hidden = !filled;
  $('save').disabled = $('new').disabled = busy;
  $('mic').setAttribute('aria-pressed', !!mic);
  const micLabel = mic ? 'Mic on' : pending !== null ? 'Cancel' : 'Mic off';
  $('mic').setAttribute('aria-label', micLabel);
  $('mic').querySelector('span').textContent = micLabel;
  let text = playIn ? 'Tap a ring, then play the sounds.' : 'Tap a ring to record. Use headphones.';
  if (filled) text = running ? more ? 'Tap a playing loop to layer on it.' : 'Tap a playing loop to overdub.' : 'Press play for all loops, or tap one to start it.';
  else if (running) text = 'Tap an empty ring to record.';
  if (pending !== null) text = 'Allow microphone access to continue.';
  if (pass >= 0) {
    const track = tracks[pass];
    const action = track.wait ? 'Starts in ' + Math.ceil(track.wait * 4 / bar)
      : track.state === 'record' ? 'Recording' : 'Overdubbing';
    text = pads[pass].name + ' · ' + action + ' · Tap to cancel';
    if (track.closing) text = pads[pass].name + ' · Closing on the bar';
    else if (track.open && !track.wait) text = track.state === 'overdub' ? 'Layering on ' + pads[pass].name + ' · Tap it when you are done'
      : loose !== null ? 'Recording · Tap again on the first beat of the repeat' : 'Recording · Tap to end on the bar';
  }
  if (state.catching >= 0) text = 'Catching the bar you are playing';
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
    bpm, delay:delay(), click:$('click').getAttribute('aria-pressed') === 'true',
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
  if (isApp) { if (mic) micOff().catch(() => {}); }
  else mic?.getTracks().forEach(track => track.stop());
  mic = source = null;
  if (state.tracks.some(taking)) send('cancel');
  if (more) send('deaf');
  paint();
}

function update({ data }) {
  if (data.pcm) return copies.get(data.pcm)?.(data);
  if (data.clips) return download(data.clips);
  state = data;
  if (more) {
    // An overdub that goes round and round needs a fresh buffer for each pass.
    if (data.spare && data.spare.pass !== passSent) {
      passSent = data.spare.pass;
      const buffer = new Float32Array(data.spare.frames);
      send('spare', { pass:passSent, data:buffer }, [buffer.buffer]);
    }
    if (data.bpm !== bpm && !fitting && data.tracks.some(t => t.hasClip)) {
      bpm = data.bpm;
      $('bpm').value = Math.round(bpm);
      if (setting) notice('Your loop set the tempo: ' + bpm.toFixed(1) + ' BPM. Counted wrong? Tap its name.');
    }
    // True until the take that sets the tempo has closed, a moment after its last tap.
    setting = data.loose !== null || (setting && data.tracks.some(taking));
    if (data.missed > missed) { missed = data.missed; notice('Nothing to catch: the last bars were silent.'); }
  }
  paint();
}

async function ready() {
  if (isApp) {
    // The app: the looper is the native engine's (native.js), not a worklet.
    if (!starting) {
      const port = new NativePort(pads.length, data => update({ data }), (text, error) => text && notice(text, error),
        () => pads.map(p => p.name));
      starting = port.start().then(kept => {
        if (kept) reopen(kept);
        node = port;
        ctx = { sampleRate:port.sampleRate };
        settings();
        pads.forEach((_, i) => mix(i));
      }).catch(error => { starting = null; throw error; });
    }
    return starting;
  }
  if (!ctx) ctx = new AudioContext({ latencyHint:'interactive' });
  if (!ctx.audioWorklet) throw new Error('Audio worklets need a secure connection and a current browser.');
  await ctx.resume();
  if (!starting) {
    starting = ctx.audioWorklet.addModule('./worklet.js').then(() => {
      node = new AudioWorkletNode(ctx, 'modloop', {
        outputChannelCount:[2], channelCount:1, channelCountMode:'explicit',
        processorOptions:{ count:pads.length, bpm }
      });
      node.port.onmessage = update;
      node.onprocessorerror = () => {
        disconnect();
        notice('Audio stopped. Reload to start a new session.', true);
      };
      node.connect(ctx.destination);
      settings();
      pads.forEach((_, i) => mix(i));
      const ring = new Float32Array(Math.round(ctx.sampleRate * 66));   // 16 bars at 60 BPM
      send('listen', { data:ring }, [ring.buffer]);
      send('sounds', { sounds:renderSounds(ctx.sampleRate) });
    }).catch(error => { starting = null; throw error; });
  }
  await starting;
}

// Stop and Mic off invalidate a pending permission prompt. A late grant
// must never arm a pad, or leave the device recording after the player left.
async function input(index) {
  if (mic) return true;
  if (pending !== null) return false;
  if (!isApp && !navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access needs a secure browser connection.');
  const token = generation;
  pending = index;
  paint();
  if (isApp) {
    try {
      if (!window.__modloopTestInput) await micOn();
      if (token !== generation) { micOff().catch(() => {}); return false; }
      mic = true;
      return true;
    } finally {
      if (token === generation) { pending = null; paint(); }
    }
  }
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

// The app keeps the session: its loops, tempo, names and mix come back at the next launch.
function reopen({ bpm:kept, names, mix }) {
  bpm = kept;
  $('bpm').value = bpm;
  pads.forEach((p, i) => {
    if (names?.[i]) p.name = names[i];
    if (mix?.[i]) p.set(mix[i]);
  });
}

function framesPerBar() {
  if (more && state.tracks.some(t => t.hasClip)) return state.bar;
  return new BarClock(ctx.sampleRate, bpm).bar;
}
// Left empty, the offset is what the browser says: how late the loops are heard, and
// how late the microphone comes in.
function delay() {
  if (!ctx) return 0;
  const typed = $('delay').value, input = mic?.getAudioTracks?.()[0]?.getSettings().latency;
  const ms = typed !== '' || !more ? Number(typed) : 1000 * ((ctx.outputLatency || ctx.baseLatency || 0) + (input || 0));
  return Math.round(ctx.sampleRate * Math.max(0, Math.min(300, ms)) / 1000);
}
const on = scene => state.tracks.every((t, i) => t.active === (scene[i] && t.hasClip));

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
  if (action === 'undo' && more && state.tracks.some(taking)) { send('cancel'); return; }
  if (action === 'undo' || action === 'redo') {
    if (action === 'redo' ? state.redo >= 0 : !$('undo').disabled) {
      send(action);
      notice((action === 'redo' ? 'Redid' : 'Undid') + ' last change to ' + pads[state[action]].name);
    }
    return;
  }
  if (action === 'mic' && (mic || pending !== null)) return disconnect();
  if (action === 'clear') {
    if (!track.hasClip || state.tracks.some(taking)) return;
    send('clear', { index });
    return notice('Cleared ' + pads[index].name + ' · Undo to restore.');
  }
  if (action === 'scene') return scene(index);
  if (action === 'catch') return catchIt();
  if (action === 'toggle') {
    if (!track.hasClip || taking(track)) return;
    action = track.active && track.state !== 'stopping' ? 'stopPad' : 'pad';
  }
  const open = more && state.tracks.find(t => taking(t) && t.open && !t.wait && !t.closing);
  if (open && action === 'pad') return send('finish');
  if (track?.closing) return;
  if (track && taking(track)) return send('cancel', { index });
  if (fitting && action !== 'play') return;
  if (!unlocked() && index >= FREE_PADS && !(track?.hasClip)) return upsell('Pads 3 to 8');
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
    if (!unlocked() && index >= FREE_PADS) return upsell('Pads 3 to 8');
    const cold = !mic && !playIn;
    if (!playIn && !(await input(index)) || token !== generation) return;
    const bars = track.bars || Number($('length').value);
    if (!unlocked() && bars > FREE_BARS) return upsell('Loops of 4 to 16 bars');
    const layer = track.hasClip && more && $('layer').value === '1';
    const free = !track.hasClip && !bars, maxBars = unlocked() ? 16 : FREE_BARS;
    const click = $('click').getAttribute('aria-pressed') === 'true';
    const tempo = free && !click && !state.tracks.some(t => t.hasClip);
    // The first tap opened the microphone, which takes a moment: the next one is the downbeat.
    if (tempo && cold) return notice('The mic is on. Tap the ring again as you start to play.');
    const data = new Float32Array(tempo ? Math.round(ctx.sampleRate * 64 * maxBars / 16)
      : track.hasClip ? Math.round(framesPerBar() * bars) : framesPerBar() * (bars || maxBars));
    send('record', { index, data, delay:delay(), grid:layer ? 0 : grid, countIn:$('count').value === '1',
      open:layer || free, tempo, maxBars }, [data.buffer]);
  } catch (error) {
    if (token !== generation) return;
    disconnect();
    const text = error.name === 'NotAllowedError' ? 'Allow the mic in site settings or play the demo.'
      : error.name === 'NotFoundError' ? 'No microphone found. Connect one or play the demo.'
      : error.message || 'Audio could not start. Try again.';
    notice(text, true);
  }
}

// ── Catch: the last bars of the input, in the first empty pad ──
function catchIt() {
  if ($('catch').disabled) return;
  const index = state.tracks.findIndex((t, i) => !t.hasClip && (unlocked() || i < FREE_PADS));
  if (index < 0) return notice(unlocked() ? 'Every pad is full. Clear one first.' : 'Both free pads are full. Clear one first.', true);
  const bar = framesPerBar(), ready = (state.heard - delay()) / bar;
  const bars = Number($('length').value) || [4, 2, 1].find(b => b <= ready && (unlocked() || b <= FREE_BARS)) || 1;
  if (ready < bars) return notice('Play for ' + (bars === 1 ? 'a bar' : bars + ' bars') + ' first, then tap Catch.');
  const data = new Float32Array(bar * bars);
  send('catch', { index, data, bars, delay:delay() }, [data.buffer]);
  notice('Caught ' + (bars === 1 ? 'a bar' : bars + ' bars') + ' on ' + pads[index].name);
}

// ── Scenes: which loops play together ──
function scene(i, replace) {
  if (!more) return;
  if (!scenes[i] || replace) {
    if (!state.tracks.some(t => t.active)) return notice('Play the loops you want in scene ' + letters[i] + ' first.');
    scenes[i] = state.tracks.map(t => t.active);
    return notice('Scene ' + letters[i] + ' keeps what is playing. Hold it to replace it.');
  }
  if (!state.tracks.some((t, k) => scenes[i][k] && t.hasClip)) { scenes[i] = null; return notice('Scene ' + letters[i] + ' had only cleared loops, so it is empty again.'); }
  send('scene', { on:scenes[i], grid:Number($('grid').value) });
}

// ── Whole-loop changes: copies come from the audio thread, a worker does the sums ──
const copies = new Map();
let copied = 0, worker;
function pcm(props) {
  return new Promise(done => {
    const id = ++copied;
    copies.set(id, data => { copies.delete(id); done(data); });
    send('pcm', { id, ...props });
  });
}
function work(jobs) {
  worker ||= new Worker(new URL('./shape.js', import.meta.url), { type:'module' });
  return new Promise((done, fail) => {
    worker.onmessage = ({ data }) => data.error ? fail(new Error(data.error)) : done(data.out);
    worker.onerror = e => { worker = null; fail(new Error(e.message || 'That did not work. Try again.')); };
    worker.postMessage({ id:0, jobs, rate:ctx.sampleRate }, jobs.filter(Boolean).filter(j => !j.keep).map(j => j.samples.buffer));
  });
}
async function fit(job) {
  if (fitting || state.tracks.some(taking)) return;
  fitting = true;
  paint();
  try { await job(); } catch (error) { notice(error.message, true); }
  fitting = false;
  paint();
}
const sent = clip => [clip.samples.buffer, ...(clip.src ? [clip.src.buffer] : [])];

const shape = (index, name, by) => fit(async () => {
  const { bars } = state.tracks[index];
  if (name === 'half' && bars > 8) return notice('Half speed would run past 16 bars.', true);
  if (name === 'double' && bars % 2) return notice('Double speed needs a loop of 2, 4, 8 or 16 bars.', true);
  const { clips, rev } = await pcm({ index });
  if (!clips[index]) return;
  const [samples] = await work([{ shape:name, samples:clips[index].samples, by }]);
  const clip = clipFor(samples);
  send('replace', { index, was:rev, clip }, sent(clip));
  notice({ reverse:'Reversed ', half:'Half speed: ', double:'Double speed: ', pitch:by > 0 ? 'Up a semitone: ' : 'Down a semitone: ' }[name] + pads[index].name);
});

// Every loop is fitted from the sound as it was recorded, so that trying tempos does not wear it out.
const retime = to => fit(async () => {
  const bar = new BarClock(ctx.sampleRate, to).bar;
  notice('Fitting the loops to ' + to + ' BPM');
  const { clips, rev } = await pcm({ source:true });
  const out = await work(clips.map(c => c && { shape:'fit', samples:c.samples, by:Math.round(c.bars * bar), keep:true }));
  const made = clips.map((c, i) => c && { ...clipFor(out[i]), src:c.samples });
  send('retime', { was:rev, bar, bpm:to, clips:made }, made.filter(Boolean).flatMap(sent));
  const { rev:now } = await pcm({ index:-1 });   // the engine has answered, so it has taken it or not
  if (now === rev) { $('bpm').value = Math.round(bpm); return notice('The loops changed meanwhile. Set the tempo again.', true); }
  bpm = to;
  notice('The loops follow at ' + to + ' BPM');
});

async function importAudio(index, file) {
  if (!file) return;
  if (!unlocked() && index >= FREE_PADS) return upsell('Pads 3 to 8');
  try { await ready(); } catch (error) { return notice(error.message, true); }
  await fit(async () => {
    notice('Reading ' + file.name);
    let sound;
    try { sound = await ctx.decodeAudioData(await file.arrayBuffer()); } catch { throw new Error('That file could not be read as audio.'); }
    let samples = new Float32Array(sound.length);
    for (let c = 0; c < sound.numberOfChannels; c++) {
      const from = sound.getChannelData(c);
      for (let i = 0; i < samples.length; i++) samples[i] += from[i] / sound.numberOfChannels;
    }
    const most = unlocked() ? 16 : FREE_BARS, filled = state.tracks.some(t => t.hasClip);
    const told = Number(/(\d{2,3})\s*bpm/i.exec(file.name)?.[1]);
    let bar = framesPerBar(), set;
    if (!filled) {
      const named = told >= 30 && told <= 300 ? Math.round(ctx.sampleRate * 240 / told / 16) * 16 : 0;
      const whole = named && samples.length / named, found = tempoFor(samples.length, ctx.sampleRate, most);
      if (whole > .9 && Math.abs(whole - Math.round(whole)) < .1 * Math.round(whole)) set = named;
      else if (found) set = found.bar;
      else set = Math.round(bar / 16) * 16;
      bar = set;
    }
    // The nearest whole length. A whole song gives its first bars.
    const near = [1, 2, 3, 4, 6, 8, 12, 16].filter(b => b <= most)
      .reduce((a, b) => Math.abs(Math.log(b * bar / samples.length)) < Math.abs(Math.log(a * bar / samples.length)) ? b : a);
    if (samples.length > near * bar * 1.2) samples = samples.slice(0, near * bar);
    if (samples.length !== near * bar) [samples] = await work([{ shape:'fit', samples, by:near * bar }]);
    const clip = clipFor(samples);
    send('replace', { index, clip, bar:set }, sent(clip));
    pads[index].name = file.name.replace(/\.[^.]+$/, '').slice(0, 20) || pads[index].name;
    notice(pads[index].name + ' · ' + near + (near === 1 ? ' bar' : ' bars') + (filled ? ', fitted to the tempo' : ''));
  });
}

function edit(i) {
  editIndex = i;
  const busy = state.tracks.some(taking) || fitting;
  document.querySelectorAll('#tools [data-shape]').forEach(b => { b.disabled = busy || !state.tracks[i].hasClip; });
  $('import').disabled = busy;
  document.querySelectorAll('#counted button').forEach(b => { b.disabled = busy || !state.tracks.some(t => t.hasClip); });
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

for (const id of ['play','stop','demo','mic','click','undo','redo','catch']) $(id).onclick = () => perform(id);
// A window with room shows the rings above the timeline; the rest have a view each.
const views = { loops:'pads', timeline:'lanes', mixer:'mix' };
const roomy = matchMedia('(min-width:900px) and (min-height:' + (more ? 880 : 800) + 'px), (min-width:700px) and (min-height:1000px)');
function show(id) {
  const both = roomy.matches;
  if (both && id === 'timeline') id = 'loops';
  document.body.classList.toggle('both', both);
  $('timeline').hidden = both;
  for (const view in views) {
    $(view).setAttribute('aria-pressed', view === id);
    $(views[view]).hidden = view !== id && !(both && id === 'loops' && view === 'timeline');
  }
  paint();
}
for (const id in views) $(id).onclick = () => show(id);
roomy.onchange = () => show(Object.keys(views).find(v => $(v).getAttribute('aria-pressed') === 'true'));
$('save').onclick = () => {
  if (!unlocked()) return upsell('Saving the mix as a WAV');
  if (isApp) $('share').showModal();
  else send('export');
};
$('shareMix').onclick = () => { $('share').close(); send('export', { stems:false }); notice('Mixing one cycle…'); };
$('shareStems').onclick = () => { $('share').close(); send('export', { stems:true }); notice('Writing one file per pad…'); };
$('new').onclick = () => $('confirm').showModal();
$('reset').onclick = () => {
  send('reset');
  disconnect();
  scenes.fill(null);
  pads.forEach(p => p.reset());
  $('confirm').close();
  notice('New session · Set a tempo and tap a ring.');
};
$('rename').onclick = () => {
  pads[editIndex].name = $('name').value.trim() || pads[editIndex].name;
  node?.keep?.();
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

function tempo(value, fromLink, fromTap) {
  const to = Math.max(30, Math.min(300, Math.round(value || 108)));
  $('bpm').value = to;
  if (more && state.tracks.some(t => t.hasClip)) {
    clearTimeout(tempo.later);   // a tap tempo settles first
    if (to !== bpm) tempo.later = setTimeout(() => retime(to), fromTap ? 900 : 0);
    return;
  }
  bpm = to;
  if (isApp && !fromLink && link?.enabled) linkTempo(Number($('bpm').value));
  settings();
}
$('bpm').onchange = () => tempo(Number($('bpm').value));
$('bpm').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
$('tap').onclick = () => {
  const now = performance.now();
  if (now - taps.at(-1) > 2050) taps.length = 0;
  taps.push(now);
  if (taps.length > 5) taps.shift();
  if (taps.length > 1) tempo(60000 * (taps.length - 1) / (now - taps[0]), false, true);
};
$('clickLevel').oninput = $('delay').onchange = settings;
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
  else if (e.code === 'KeyZ') perform(e.shiftKey && more ? 'redo' : 'undo');
  else if (e.code === 'KeyX' && more) perform('catch');
  else if (playIn && keys.includes(e.code)) hit(keys.indexOf(e.code));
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
const midi = nativeMidi();
if (midi) navigator.requestMIDIAccess = midi.requestMIDIAccess;
setupPedals(perform, pads, () => unlocked() || (upsell('MIDI pedals'), false), midi?.bluetooth,
  more ? [['redo', null, 'Redo'], ['catch', null, 'Catch'], ...scenes.map((_, i) => ['scene', i, 'Scene ' + letters[i]])] : []);

// ── What only the page's own engine does, for now ──
document.documentElement.classList.toggle('more', more);
let set = 0;
async function hit(k) {
  const button = document.querySelectorAll('.keys button')[k];
  button.classList.add('hit');
  setTimeout(() => button.classList.remove('hit'), 110);
  if (!node) { try { await ready(); } catch (error) { return notice(error.message, true); } }
  send('hit', { sound:set * 10 + k });
}
function choose(i) {
  set = i;
  document.querySelectorAll('.sets button').forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  document.querySelectorAll('.keys button').forEach((b, k) => { b.textContent = sets[i].pads[k]; b.dataset.set = sets[i].id; });
}
if (more) {
  sets.forEach((s, i) => {
    const b = document.createElement('button');
    b.textContent = s.name;
    b.onclick = () => choose(i);
    document.querySelector('.sets').append(b);
  });
  for (let k = 0; k < 10; k++) {
    const b = document.createElement('button');
    b.onpointerdown = e => { if (!e.button) hit(k); };
    b.onclick = e => { if (!e.detail) hit(k); };   // Enter or Space on it
    document.querySelector('.keys').append(b);
  }
  choose(0);
  $('sounds').onclick = () => {
    playIn = $('play-in').hidden;
    $('play-in').hidden = !playIn;
    $('sounds').setAttribute('aria-pressed', playIn);
    if (playIn) ready().catch(error => notice(error.message, true));
    paint();
  };
  document.querySelectorAll('.scenes button').forEach((b, i) => {
    let held;
    b.onpointerdown = () => { held = false; b.timer = setTimeout(() => { held = true; if (scenes[i]) scene(i, true); }, 600); };
    b.onpointerup = b.onpointerleave = b.onpointercancel = () => clearTimeout(b.timer);
    b.onclick = () => { if (!held) perform('scene', i); held = false; };
    b.oncontextmenu = e => e.preventDefault();
    b.setAttribute('aria-label', 'Scene ' + letters[i]);
  });
  document.querySelectorAll('#tools [data-shape]').forEach(b => b.onclick = () => {
    if (b.dataset.shape !== 'pitch') $('edit').close();
    shape(editIndex, b.dataset.shape, Number(b.dataset.by));
  });
  $('import').onclick = () => $('file').click();
  $('file').onchange = () => { $('edit').close(); importAudio(editIndex, $('file').files[0]); $('file').value = ''; };
  document.querySelectorAll('#counted button').forEach(b => b.onclick = () => {
    send('regrid', { by:Number(b.dataset.by) });
    $('edit').close();
  });
  pads.forEach((p, i) => [p.panel, p.lane].forEach(el => {
    el.ondragover = e => e.preventDefault();
    el.ondrop = e => { e.preventDefault(); importAudio(i, e.dataTransfer.files[0]); };
  }));
} else {
  // Takes have a length, and the tempo is set before them.
  $('length').querySelector('[value="0"]').remove();
  $('length').value = '2';
  $('delay').value = '0';
}
settings();
show('loops');
if (isApp) app();
else if (window.ModFree) locks();

// ── The app: the unlock, Ableton Link, the links out ──
// var, not let: app() above runs before this line does.
var link = null;
function upsell(what) {
  if (!isApp) return window.ModFree.offer(what + ' come with the app.');
  $('upsellWhat').textContent = what + ' come with the unlock.';
  $('upsell').showModal();
}
function locks() {
  const free = unlocked();
  document.body.classList.toggle('free', !free);
  pads.forEach((p, i) => [p.panel, p.lane].forEach(el => el.classList.toggle('locked', !free && i >= FREE_PADS)));
  const tag = isApp ? ' (unlock)' : ' (app)';
  for (const o of $('length').options) {
    o.disabled = !free && Number(o.value) > FREE_BARS;
    o.textContent = o.textContent.replace(tag, '') + (o.disabled ? tag : '');
  }
  if ($('length').selectedOptions[0]?.disabled) $('length').value = String(FREE_BARS);
  $('unlockRow').hidden = free || !isApp;
}
function paintLink() {
  $('linkState').textContent = link?.enabled ? 'Enabled' : 'Disabled';
  if (link?.enabled && link.tempo && !state.running && !state.tracks.some(t => t.hasClip)) tempo(link.tempo, true);
}
async function app() {
  document.documentElement.classList.add('app');
  if (window.__modMacApp) document.documentElement.classList.add('mac-app');
  // Links leave the app for the site, not the app's own folder.
  document.querySelectorAll('a[href^="../"]').forEach(a => { a.href = 'https://modriff.com/' + a.getAttribute('href').slice(3); });
  $('keeps').textContent = 'Your loops are kept when you close the app, until you tap New.';
  $('linkRow').hidden = false;
  $('grid').closest('label').hidden = true;     // takes and launches land on the bar in the app
  $('count').closest('label').hidden = false;
  onUnlock(locks);
  locks();
  billing().then(locks);
  $('buy').onclick = async () => {
    $('buy').disabled = true;
    try { if (await buy()) { $('upsell').close(); notice('Unlocked · Thank you. mõdLoop in mõdRïff is open too.'); } }
    catch (e) { notice(e.message, true); }
    finally { $('buy').disabled = false; }
  };
  $('restore').onclick = async () => {
    try { notice(await restore() ? 'Restored · Everything is open.' : 'No purchase to restore on this Apple Account.'); $('upsell').close(); }
    catch (e) { notice(e.message, true); }
  };
  $('unlockOpen').onclick = () => upsell('Eight pads, 1 to 16 bars, WAV export and MIDI pedals');
  $('linkOpen').onclick = async () => { try { link = await linkSettings(); paintLink(); } catch {} };
  link = await linkState();
  paintLink();
  setInterval(async () => { link = await linkState(); paintLink(); }, 2000);
  try { await ready(); } catch {}
  if (window.__modloopSelfTest) import('./selftest.js').then(m => m.run({ perform, pads, $, state: () => state }));
}
