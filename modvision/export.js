'use strict';
const destinations = {
  YouTube: { mode: 'share', caption: (title, text) => [title, text].filter(Boolean).join('\n\n') },
  Instagram: { mode: 'share', caption: (title, text) => [text || title, '#music #reels'].join('\n\n') },
  TikTok: { mode: 'share', caption: (title, text) => [text || title, '#music #newmusic'].join('\n\n') },
  Facebook: { mode: 'share', caption: (title, text) => text || title },
};
const destination = (name) => destinations[name.split(' ')[0]];
// The free page on modriff.com (assets/web-free.js) exports short previews with a watermark.
const PREVIEW = 15;
const isPreview = () => !!window.ModFree;
function watermark(ctx) {
  const { width, height } = ctx.canvas,
    size = Math.min(width, height) / 20;
  ctx.save();
  ctx.font = '700 ' + size + 'px Outfit, system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(0,0,0,.7)';
  ctx.shadowBlur = size / 3;
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.fillText('mõdVïd · modriff.com', width - size, size);
  ctx.restore();
}
let running = false,
  cancelled = false,
  audioConfig,
  jobs = [],
  queueVersion = 0;
function checkCancelled() {
  if (cancelled) throw new DOMException('Cancelled', 'AbortError');
}
async function soundConfig() {
  const base = {
    sampleRate: rate,
    numberOfChannels: buffer.numberOfChannels,
    bitrate: buffer.numberOfChannels * 128000,
  };
  for (const codec of ['mp4a.40.2', 'opus']) {
    const config = { ...base, codec };
    if ((await AudioEncoder.isConfigSupported(config)).supported) return config;
  }
  throw Error('No supported audio encoder found on this device.');
}
async function pictureConfig(width, height, fps) {
  const pixels = width * height;
  const level = pixels > 2100000 ? (fps === 60 ? '34' : '33') : fps === 60 ? '2a' : '28';
  for (const profile of ['6400', '4d00', '4200']) {
    const config = {
      codec: 'avc1.' + profile + level,
      width,
      height,
      framerate: fps,
      bitrate: Math.round(pixels * (fps === 60 ? 10 : 7)),
      avc: { format: 'avc' },
      latencyMode: 'realtime',
    };
    if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
  }
  throw Error('H.264 unavailable at this size. Try 1080p at 30 fps on a device with video encoding.');
}

// Canvas-backed frames can encode as full-range yuvj420p. Supply limited-range
// BT.709 explicitly, averaging each 2×2 block for the two chroma planes.
function makeFrameReader(context, width, height) {
  const pixels = width * height;
  const data = new Uint8Array(pixels * 1.5);
  return (timestamp, duration) => {
    const rgba = context.getImageData(0, 0, width, height).data;
    let cb = pixels,
      cr = pixels * 1.25;
    for (let row = 0; row < height; row += 2) {
      for (let x = 0; x < width; x += 2) {
        let red = 0,
          green = 0,
          blue = 0;
        for (let dy = 0; dy < 2; dy++) {
          let p = (row + dy) * width + x;
          for (let dx = 0; dx < 2; dx++, p++) {
            const r = rgba[p * 4],
              g = rgba[p * 4 + 1],
              b = rgba[p * 4 + 2];
            data[p] = 16 + ((47 * r + 157 * g + 16 * b + 128) >> 8);
            red += r;
            green += g;
            blue += b;
          }
        }
        data[cb++] = 128 + ((-26 * red - 87 * green + 113 * blue + 512) >> 10);
        data[cr++] = 128 + ((113 * red - 103 * green - 10 * blue + 512) >> 10);
      }
    }
    return new VideoFrame(data, {
      format: 'I420',
      codedWidth: width,
      codedHeight: height,
      colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false },
      timestamp,
      duration,
    });
  };
}

async function encode(job, s, videoConfig) {
  const { width, height } = videoConfig,
    { fps } = track;
  const frameCount = job.last - job.first;
  const surface = new OffscreenCanvas(width, height);
  const context = surface.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!context) throw Error('Canvas unavailable at this resolution.');
  const readFrame = makeFrameReader(context, width, height);
  const opus = audioConfig.codec === 'opus';
  const mux = new Mp4Muxer.Muxer({
    target: new Mp4Muxer.ArrayBufferTarget(),
    fastStart: false,
    firstTimestampBehavior: 'offset',
    video: { codec: 'avc', width, height, frameRate: fps },
    audio: { codec: opus ? 'opus' : 'aac', numberOfChannels: buffer.numberOfChannels, sampleRate: rate },
  });
  let failure = null,
    written = 0;
  const error = (e) => {
    failure = e;
  };
  const video = new VideoEncoder({
    error,
    output: (chunk, meta) => {
      try {
        mux.addVideoChunk(chunk, meta);
        written++;
      } catch (e) {
        error(e);
      }
    },
  });
  const audioEncoder = new AudioEncoder({
    error,
    output: (chunk, meta) => {
      try {
        mux.addAudioChunk(chunk, meta);
      } catch (e) {
        error(e);
      }
    },
  });
  function check() {
    checkCancelled();
    if (failure) throw failure;
  }
  async function drain(encoder) {
    while (encoder.encodeQueueSize > 4) {
      check();
      await tick();
    }
    check();
  }
  const stride = rate / fps;
  const start = job.first * stride,
    end = Math.min(buffer.length, job.last * stride);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  let cursor = start;
  const us = (i) => Math.round((i * 1e6) / fps);
  try {
    video.configure(videoConfig);
    audioEncoder.configure(audioConfig);
    for (let i = 0; i < frameCount; i++) {
      await drain(video);
      draw(context, track, job.first + i, s);
      if (isPreview()) watermark(context);
      const frame = readFrame(us(i), us(i + 1) - us(i));
      try {
        video.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      } finally {
        frame.close();
      }
      while (cursor < Math.min(end, start + (i + 1) * stride)) {
        await drain(audioEncoder);
        const n = Math.min(opus ? 960 : 1024, end - cursor);
        const data = new Float32Array(n * channels.length);
        channels.forEach((samples, c) => data.set(samples.subarray(cursor, cursor + n), n * c));
        const block = new AudioData({
          format: 'f32-planar',
          sampleRate: rate,
          numberOfChannels: channels.length,
          numberOfFrames: n,
          timestamp: Math.round(((cursor - start) * 1e6) / rate),
          data,
        });
        try {
          audioEncoder.encode(block);
        } finally {
          block.close();
        }
        cursor += n;
      }
      if (i % 3 === 0) {
        job.progress.value = written / frameCount;
        await tick();
      }
    }
    await Promise.all([video.flush(), audioEncoder.flush()]);
    check();
    if (written !== frameCount) throw Error('The encoder dropped frames. Try a lower frame rate.');
    mux.finalize((end - start) / rate);
    return new Blob([mux.target.buffer], { type: 'video/mp4' });
  } finally {
    for (const enc of [video, audioEncoder]) if (enc.state !== 'closed') enc.close();
    surface.width = surface.height = 1;
  }
}

function share(job) {
  const platform = job.platform.value;
  const name = (job.title + ' – ' + platform + ' ' + job.f.ratio.replace(':', 'x') + '.mp4').replace(
    /[\\/:*?"<>|]/g,
    '-',
  );
  const file = new File([job.blob], name, { type: 'video/mp4' });
  const text = job.message.value;
  const payload = { files: [file], text, title: job.title };
  const clipboard =
    navigator.clipboard?.writeText(text).then(
      () => true,
      () => false,
    ) ?? Promise.resolve(false);
  if (navigator.canShare?.({ files: [file] })) {
    navigator.share(payload).catch((e) => {
      if (e.name !== 'AbortError') download(file);
    });
  } else download(file);
  clipboard.then((ok) => {
    $('status').textContent = ok
      ? 'Caption copied.'
      : 'Select and copy the caption above. Clipboard access is unavailable.';
  });
}
function download(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function showResult(job) {
  job.result.innerHTML =
    '<div class="result"><select aria-label="Destination"></select><button>Share</button></div><textarea rows="2" aria-label="Adapted caption"></textarea>';
  job.platform = job.result.querySelector('select');
  job.message = job.result.querySelector('textarea');
  for (const p of job.f.platforms) job.platform.add(new Option(p, p));
  job.platform.onchange = () => {
    job.message.value = destination(job.platform.value).caption(job.title, $('caption').value.trim());
  };
  job.platform.onchange();
  job.result.querySelector('button').onclick = () => share(job);
}
$('caption').oninput = () =>
  jobs.forEach((j) => {
    if (j.blob) j.platform.onchange();
  });
function makeJob(f) {
  const element = document.createElement('div');
  element.className = 'job';
  const w = f.w * $('size').value,
    h = f.h * $('size').value;
  element.innerHTML =
    '<span>' +
    f.name +
    '<span class="dims">' +
    w +
    ' × ' +
    h +
    '</span></span>' +
    '<label>Start (s)<input type="number"></label><label>End (s)<input type="number"></label><div></div>';
  const [from, to] = element.querySelectorAll('input');
  for (const field of [from, to]) {
    field.min = 0;
    field.max = buffer.duration;
    field.step = 'any';
  }
  from.value = f.start;
  to.value = f.end;
  $('jobs').append(element);
  const key = [revision, f.start, f.end].join('/');
  const job = { f, w, h, from, to, result: element.lastChild, blob: null };
  from.oninput = to.oninput = () => {
    if (job.blob) {
      job.blob = null;
      job.result.textContent = 'Export again to apply the new times.';
    }
  };
  if (f.output?.key === key) {
    Object.assign(job, f.output);
    showResult(job);
  }
  return job;
}
async function openQueue() {
  stop();
  const id = ++queueVersion;
  $('jobs').replaceChildren();
  jobs = selected().map(makeJob);
  $('queue').showModal();
  $('status').textContent =
    (isPreview() ? 'The free page makes 15-second previews with a watermark. Whole songs come with the mõdVïd app. ' : '') +
    'Times are in seconds and snap to video frames. Share copies your caption and saves the file if sharing is unavailable.';
  $('warning').textContent = '';
  $('render').disabled = true;
  try {
    if (!window.VideoEncoder || !window.AudioEncoder || !window.OffscreenCanvas)
      throw Error('Export requires a secure page and a browser with built-in video and audio encoding.');
    const config = await soundConfig();
    if (id !== queueVersion) return;
    audioConfig = config;
    if (config.codec === 'opus')
      $('warning').textContent =
        'AAC is unavailable. These MP4 files will use Opus audio, which some platforms may refuse.';
    $('render').disabled = false;
  } catch (e) {
    $('warning').textContent = e.message;
  }
}
function cancel() {
  cancelled = true;
  $('status').textContent = 'Cancelling…';
}
$('queue').oncancel = (e) => {
  if (running) {
    e.preventDefault();
    cancel();
  }
};
$('close').onclick = () => $('queue').close();
$('render').onclick = async () => {
  if (running) {
    cancel();
    return;
  }
  for (const j of jobs) {
    const start = j.from.valueAsNumber,
      end = j.to.valueAsNumber;
    j.first = Math.round(start * track.fps);
    j.last = end >= buffer.duration ? track.frames.length : Math.round(end * track.fps);
    if (!Number.isFinite(start + end) || start < 0 || end > buffer.duration || j.last <= j.first) {
      $('status').textContent =
        'Check ' + j.f.name + ' times. Select at least one frame within the song.';
      return;
    }
    if (isPreview()) j.last = Math.min(j.last, j.first + PREVIEW * track.fps);
  }
  running = true;
  cancelled = false;
  $('close').disabled = true;
  $('render').textContent = 'Cancel export';
  const s = settings();
  for (const j of jobs) {
    j.from.disabled = j.to.disabled = true;
    j.f.start = j.from.valueAsNumber;
    j.f.end = j.to.valueAsNumber;
    j.blob = j.f.output = null;
    j.result.innerHTML = '<progress value="0" max="1" aria-label="' + j.f.name + '"></progress>';
    j.progress = j.result.firstChild;
  }
  let complete = 0;
  try {
    for (const [index, job] of jobs.entries()) {
      if (cancelled) break;
      $('status').textContent = 'Rendering ' + job.f.name + ' · ' + (index + 1) + ' of ' + jobs.length;
      try {
        const config = await pictureConfig(job.w, job.h, track.fps);
        job.blob = await encode(job, s, config);
        job.title = (s.title || $('filename').textContent.replace(/\.[^.]+$/, '') || 'Untitled').slice(
          0,
          100,
        );
        job.f.output = {
          key: [revision, job.f.start, job.f.end].join('/'),
          blob: job.blob,
          title: job.title,
        };
        showResult(job);
        complete++;
      } catch (e) {
        job.result.textContent = cancelled ? 'Cancelled' : e.message;
      }
    }
    $('status').textContent =
      (cancelled ? 'Cancelled. ' : '') +
      complete +
      ' of ' +
      jobs.length +
      ' ready. Share copies the caption and opens sharing or downloads the file.';
  } finally {
    for (const j of jobs) {
      j.from.disabled = j.to.disabled = false;
      if (cancelled && j.progress.isConnected) j.result.textContent = 'Cancelled';
    }
    $('render').textContent = 'Start export';
    $('close').disabled = false;
    running = false;
  }
};
