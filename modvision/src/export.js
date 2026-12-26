import { renderFrame } from './render.js?v=e28bed82';

// The export queue from the first mõdVision (now mõdVïd): every ticked shape renders offline,
// frame by frame, into an MP4 with the untouched audio, then shares with a caption
// adapted per platform. Times come from frame numbers, never from a clock.
const destinations = {
  YouTube: (title, text) => [title, text].filter(Boolean).join('\n\n'),
  Instagram: (title, text) => [text || title, '#music #reels'].join('\n\n'),
  TikTok: (title, text) => [text || title, '#music #newmusic'].join('\n\n'),
  Facebook: (title, text) => text || title
};
const caption = name => destinations[name.split(' ')[0]];
const el = id => document.getElementById(id);

// A native app wrapping this page can set globalThis.modvisionHost to take over the parts a
// browser handles in memory: { sink(info), share(output, name, text), overlay(ctx, frame, info) }.
// sink(info) returns { video(chunk, meta), audio(chunk, meta), finish(seconds), cancel() }, and
// whatever finish resolves to is handed back to share. Without a host, the MP4 is built here.
// A host that sets rawAudio: true gets the song as samples instead of encoded chunks, through
// sink.pcm(channels, from, count) (one Float32Array per channel, from counted in samples from
// the start of the clip), and makes the sound track itself. Then no audio encoder is needed,
// which older iPhone browsers lack, and there is no encoder start-up delay to correct.
const host = () => globalThis.modvisionHost ?? {};
function memorySink({ width, height, fps, codec, channels, sampleRate }) {
  const mux = new Mp4Muxer.Muxer({
    target: new Mp4Muxer.ArrayBufferTarget(), fastStart: false, firstTimestampBehavior: 'offset',
    video: { codec: 'avc', width, height, frameRate: fps },
    audio: { codec: codec === 'opus' ? 'opus' : 'aac', numberOfChannels: channels, sampleRate }
  });
  return {
    video: (chunk, meta) => mux.addVideoChunk(chunk, meta),
    audio: (chunk, meta) => mux.addAudioChunk(chunk, meta),
    finish: seconds => { mux.finalize(seconds); return new Blob([mux.target.buffer], { type: 'video/mp4' }); },
    cancel: () => {}
  };
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

async function soundConfig(buffer) {
  const base = { sampleRate: buffer.sampleRate, numberOfChannels: buffer.numberOfChannels, bitrate: buffer.numberOfChannels * 128000 };
  for (const codec of ['mp4a.40.2', 'opus']) {
    const config = { ...base, codec };
    if ((await AudioEncoder.isConfigSupported(config)).supported) return { config, delay: await encoderDelay(config) };
  }
  throw Error('No supported audio encoder found on this device.');
}

// AAC encoders put a few thousand samples of start-up silence before the sound, and an
// MP4 written here has no edit list to hide them, so players hear the music late
// (2112 samples, 44 ms, on some devices). Measure this encoder's delay once with a click.
async function encoderDelay(config) {
  try {
    const rate = config.sampleRate, at = 3000, length = 8192, chunks = [];
    let description;
    const encoder = new AudioEncoder({
      output: (chunk, meta) => { chunks.push(chunk); description ??= meta?.decoderConfig?.description; },
      error: () => {}
    });
    encoder.configure(config);
    const data = new Float32Array(length * config.numberOfChannels);
    for (let c = 0; c < config.numberOfChannels; c++) data[c * length + at] = 0.9;
    encoder.encode(new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfChannels: config.numberOfChannels, numberOfFrames: length, timestamp: 0, data }));
    await encoder.flush();
    encoder.close();
    const decoded = [];
    const decoder = new AudioDecoder({ output: d => { const v = new Float32Array(d.numberOfFrames); d.copyTo(v, { planeIndex: 0, format: 'f32-planar' }); decoded.push(v); d.close(); }, error: () => {} });
    decoder.configure({ codec: config.codec, sampleRate: rate, numberOfChannels: config.numberOfChannels, description });
    for (const chunk of chunks) decoder.decode(chunk);
    await decoder.flush();
    decoder.close();
    let best = 0, where = at;
    let i = 0;
    for (const block of decoded) for (const v of block) { if (Math.abs(v) > best) { best = Math.abs(v); where = i; } i++; }
    const delay = where - at;
    return delay > 0 && delay < rate / 4 ? delay : 0;
  } catch {
    return 0;
  }
}

async function pictureConfig(width, height, fps) {
  const pixels = width * height;
  const level = pixels > 2100000 ? (fps === 60 ? '34' : '33') : fps === 60 ? '2a' : '28';
  for (const profile of ['6400', '4d00', '4200']) {
    const config = {
      codec: 'avc1.' + profile + level, width, height, framerate: fps,
      bitrate: Math.round(pixels * (fps === 60 ? 10 : 7)), avc: { format: 'avc' }
    };
    if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
  }
  throw Error('H.264 unavailable at this size. Try 1080p at 30 fps.');
}

// Canvas-backed frames can encode as full-range video, which players show washed out.
// Supply limited-range BT.709 explicitly, averaging each 2×2 block for the colour planes.
function frameReader(context, width, height) {
  const pixels = width * height, data = new Uint8Array(pixels * 1.5);
  return (timestamp, duration) => {
    const rgba = context.getImageData(0, 0, width, height).data;
    let cb = pixels, cr = pixels * 1.25;
    for (let row = 0; row < height; row += 2) {
      for (let x = 0; x < width; x += 2) {
        let red = 0, green = 0, blue = 0;
        for (let dy = 0; dy < 2; dy++) {
          let p = (row + dy) * width + x;
          for (let dx = 0; dx < 2; dx++, p++) {
            const r = rgba[p * 4], g = rgba[p * 4 + 1], b = rgba[p * 4 + 2];
            data[p] = 16 + ((47 * r + 157 * g + 16 * b + 128) >> 8);
            red += r; green += g; blue += b;
          }
        }
        data[cb++] = 128 + ((-26 * red - 87 * green + 113 * blue + 512) >> 10);
        data[cr++] = 128 + ((113 * red - 103 * green - 10 * blue + 512) >> 10);
      }
    }
    return new VideoFrame(data, {
      format: 'I420', codedWidth: width, codedHeight: height, timestamp, duration,
      colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false }
    });
  };
}

export function exportQueue({ formats, state, stop, status }) {
  let running = false, cancelled = false, audioConfig, audioDelay = 0, jobs = [], version = 0;
  const check = () => { if (cancelled) throw new DOMException('Cancelled', 'AbortError'); };

  async function encode(job, { buffer, table, settings }, videoConfig) {
    const { width, height } = videoConfig, { fps } = table, count = job.last - job.first;
    const surface = new OffscreenCanvas(width, height);
    const context = surface.getContext('2d', { alpha: false, willReadFrequently: true });
    const read = frameReader(context, width, height), opus = audioConfig.codec === 'opus';
    const info = { width, height, fps, codec: opus ? 'opus' : 'aac', channels: buffer.numberOfChannels, sampleRate: buffer.sampleRate, format: job.f.id };
    const sink = await (host().sink ?? memorySink)(info), overlay = host().overlay;
    let finished = false;
    let failure = null, written = 0;
    const error = e => { failure = e; };
    const video = new VideoEncoder({ error, output: (chunk, meta) => { try { sink.video(chunk, meta); written++; } catch (e) { error(e); } } });
    const raw = !!host().rawAudio;
    if (raw && !sink.pcm) throw Error('The app asked for raw audio but its writer has no pcm method.');
    const sound = raw ? null : new AudioEncoder({ error, output: (chunk, meta) => { try { sink.audio(chunk, meta); } catch (e) { error(e); } } });
    const ok = () => { check(); if (failure) throw failure; };
    const drain = async encoder => { while (encoder.encodeQueueSize > 4) { ok(); await tick(); } ok(); };
    const rate = buffer.sampleRate, stride = rate / fps;
    // Feed the sound that much later, so after the encoder's silence it lines up with the
    // picture. The video's first few hundredths of a second play over that silence.
    const shift = raw ? 0 : Math.round(audioDelay * rate / audioConfig.sampleRate);
    const start = Math.round(job.first * stride) + shift, end = Math.min(buffer.length, Math.round(job.last * stride));
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
    const us = i => Math.round(i * 1e6 / fps);
    let cursor = start;
    try {
      video.configure(videoConfig);
      sound?.configure(audioConfig);
      for (let i = 0; i < count; i++) {
        await drain(video);
        renderFrame(context, table, job.first + i, settings);
        overlay?.(context, job.first + i, info);
        const frame = read(us(i), us(i + 1) - us(i));
        try { video.encode(frame, { keyFrame: i % (fps * 2) === 0 }); } finally { frame.close(); }
        while (raw && cursor < Math.min(end, start + Math.round((i + 1) * stride))) {
          const n = Math.min(end, start + Math.round((i + 1) * stride)) - cursor;
          await sink.pcm(channels.map(samples => samples.subarray(cursor, cursor + n)), cursor - start, n);
          ok();
          cursor += n;
        }
        while (!raw && cursor < Math.min(end, start + Math.round((i + 1) * stride))) {
          await drain(sound);
          const n = Math.min(opus ? 960 : 1024, end - cursor), data = new Float32Array(n * channels.length);
          channels.forEach((samples, c) => data.set(samples.subarray(cursor, cursor + n), n * c));
          const block = new AudioData({
            format: 'f32-planar', sampleRate: rate, numberOfChannels: channels.length, numberOfFrames: n,
            timestamp: Math.round((cursor - start) * 1e6 / rate), data
          });
          try { sound.encode(block); } finally { block.close(); }
          cursor += n;
        }
        if (i % 3 === 0) {
          job.progress.value = written / count;
          await tick();
        }
      }
      await Promise.all([video.flush(), sound?.flush()]);
      ok();
      if (written !== count) throw Error('The encoder dropped frames. Try a lower frame rate.');
      const output = await sink.finish((end - start + shift) / rate);
      finished = true;
      return output;
    } finally {
      if (!finished) try { await sink.cancel(); } catch {}
      for (const encoder of [video, sound]) if (encoder && encoder.state !== 'closed') encoder.close();
      surface.width = surface.height = 1;
    }
  }

  function download(file) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  function share(job) {
    const platform = job.platform.value;
    const name = (job.title + ' – ' + platform + ' ' + job.f.ratio.replace(':', 'x') + '.mp4').replace(/[\\/:*?"<>|]/g, '-');
    const text = job.message.value;
    if (host().share) {
      host().share(job.blob, name, text);
      return;
    }
    const file = new File([job.blob], name, { type: 'video/mp4' });
    const copied = navigator.clipboard?.writeText(text).then(() => true, () => false) ?? Promise.resolve(false);
    if (navigator.canShare?.({ files: [file] })) {
      navigator.share({ files: [file], text, title: job.title }).catch(e => { if (e.name !== 'AbortError') download(file); });
    } else download(file);
    copied.then(done => {
      el('queueStatus').textContent = done ? 'Caption copied.' : 'Select and copy the caption above. Clipboard access is unavailable.';
    });
  }

  function showResult(job) {
    job.result.innerHTML = '<div class="result"><select aria-label="Destination"></select><button>Share</button></div><textarea rows="2" aria-label="Adapted caption"></textarea>';
    job.platform = job.result.querySelector('select');
    job.message = job.result.querySelector('textarea');
    for (const p of job.f.platforms) job.platform.add(new Option(p, p));
    job.platform.onchange = () => { job.message.value = caption(job.platform.value)(job.title, el('caption').value.trim()); };
    job.platform.onchange();
    job.result.querySelector('button').onclick = () => share(job);
  }
  el('caption').oninput = () => jobs.forEach(j => { if (j.blob) j.platform.onchange(); });

  function makeJob(f, { buffer, size, revision }) {
    const row = document.createElement('div'), w = f.w * size, h = f.h * size;
    row.className = 'job';
    row.innerHTML = `<span>${f.name}<span class="dims">${w} × ${h}</span></span>`
      + '<label>Start (s)<input type="number"></label><label>End (s)<input type="number"></label><div></div>';
    const [from, to] = row.querySelectorAll('input');
    for (const field of [from, to]) Object.assign(field, { min: 0, max: buffer.duration, step: 'any' });
    from.value = f.start ?? 0;
    to.value = f.end ?? +buffer.duration.toFixed(2);
    el('jobs').append(row);
    const key = [revision, size, from.value, to.value].join('/');
    const job = { f, w, h, from, to, result: row.lastChild, blob: null };
    from.oninput = to.oninput = () => {
      if (!job.blob) return;
      job.blob = null;
      job.result.textContent = 'Export again to apply the new times.';
    };
    if (f.output?.key === key) {
      Object.assign(job, f.output);
      showResult(job);
    }
    return job;
  }

  async function open() {
    stop();
    const id = ++version, now = state();
    el('jobs').replaceChildren();
    jobs = formats.filter(f => f.check.checked).map(f => makeJob(f, now));
    el('queue').showModal();
    el('queueStatus').textContent = 'Times are in seconds and snap to video frames. Share copies your caption and saves the file where sharing is unavailable.';
    el('warning').textContent = '';
    el('render').disabled = true;
    try {
      const raw = !!host().rawAudio;
      if (!window.VideoEncoder || !(raw || window.AudioEncoder) || !window.OffscreenCanvas) {
        throw Error('Export needs a browser with built-in video and audio encoding, on a secure page.');
      }
      const { config, delay } = raw
        ? { config: { codec: 'mp4a.40.2', sampleRate: now.buffer.sampleRate, numberOfChannels: now.buffer.numberOfChannels }, delay: 0 }
        : await soundConfig(now.buffer);
      if (id !== version) return;
      audioConfig = config;
      audioDelay = delay;
      if (config.codec === 'opus') el('warning').textContent = 'AAC is unavailable here. These MP4 files will use Opus audio, which some platforms may refuse.';
      el('render').disabled = false;
    } catch (e) {
      el('warning').textContent = e.message;
    }
  }

  function cancel() {
    cancelled = true;
    el('queueStatus').textContent = 'Cancelling…';
  }
  el('queue').oncancel = e => {
    if (!running) return;
    e.preventDefault();
    cancel();
  };
  el('close').onclick = () => el('queue').close();
  el('render').onclick = async () => {
    if (running) return cancel();
    const now = state(), { buffer, table } = now;
    for (const j of jobs) {
      const start = j.from.valueAsNumber, end = j.to.valueAsNumber;
      j.first = Math.round(start * table.fps);
      j.last = end >= buffer.duration - 1e-3 ? table.count : Math.round(end * table.fps);
      if (!Number.isFinite(start + end) || start < 0 || end > buffer.duration + 1e-3 || j.last <= j.first) {
        el('queueStatus').textContent = `Check the ${j.f.name} times. Choose at least one frame within the song.`;
        return;
      }
    }
    running = true;
    cancelled = false;
    el('close').disabled = true;
    el('render').textContent = 'Cancel export';
    for (const j of jobs) {
      j.from.disabled = j.to.disabled = true;
      j.f.start = j.from.valueAsNumber;
      j.f.end = j.to.valueAsNumber;
      j.blob = j.f.output = null;
      j.result.innerHTML = `<progress value="0" max="1" aria-label="${j.f.name}"></progress>`;
      j.progress = j.result.firstChild;
    }
    let complete = 0;
    try {
      for (const [i, job] of jobs.entries()) {
        if (cancelled) break;
        el('queueStatus').textContent = `Rendering ${job.f.name} · ${i + 1} of ${jobs.length}`;
        try {
          const config = await pictureConfig(job.w, job.h, table.fps);
          job.blob = await encode(job, now, config);
          job.title = (now.settings.title || 'Untitled').slice(0, 100);
          job.f.output = { key: [now.revision, now.size, job.from.value, job.to.value].join('/'), blob: job.blob, title: job.title };
          showResult(job);
          complete++;
        } catch (e) {
          job.result.textContent = cancelled ? 'Cancelled' : e.message;
        }
      }
      el('queueStatus').textContent = `${cancelled ? 'Cancelled. ' : ''}${complete} of ${jobs.length} ready. Share copies the caption and opens sharing or saves the file.`;
    } finally {
      for (const j of jobs) {
        j.from.disabled = j.to.disabled = false;
        if (cancelled && j.progress.isConnected) j.result.textContent = 'Cancelled';
      }
      el('render').textContent = 'Start export';
      el('close').disabled = false;
      running = false;
      status();
    }
  };
  return { open, get running() { return running; } };
}
