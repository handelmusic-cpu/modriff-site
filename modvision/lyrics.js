'use strict';
let lyrics = [],
  lyricSource = '',
  worker;
function setLyrics(text, cues) {
  lyrics = cues;
  lyricSource = text;
  $('lyrics').textContent = cues.length
    ? 'Edit lyrics · ' + cues.filter((c) => c.text).length
    : 'Add lyrics';
}
function stamp(time) {
  const cs = Math.round(time * 100);
  return (
    '[' +
    String(Math.floor(cs / 6000)).padStart(2, '0') +
    ':' +
    ((cs % 6000) / 100).toFixed(2).padStart(5, '0') +
    ']'
  );
}
function parseLyrics(text, duration) {
  const cues = [];
  for (const line of text.trim().split(/\r?\n/)) {
    const value = line.trim();
    if (!value || /^\[[a-z]+:/i.test(value)) continue;
    const times = [...value.matchAll(/\[(\d+):(\d{1,2}(?:\.\d+)?)\]/g)];
    if (!times.length) {
      if (value.startsWith('[')) throw Error('Check the timestamp on ' + value);
      cues.push({ text: value });
    }
    for (const match of times) {
      const time = Number(match[1]) * 60 + Number(match[2]);
      if (time > duration + 0.01) continue;
      cues.push({ time, text: value.replace(/^(\[[\d:.]+\]\s*)+/, '') });
    }
  }
  if (!cues.length && text.trim()) throw Error('No lyrics within this track. Check the timestamps.');
  // Fill only the untimed gaps, keeping any hand-aligned anchors.
  for (let i = 0; i < cues.length; ) {
    if (cues[i].time != null) {
      i++;
      continue;
    }
    let next = i;
    while (next < cues.length && cues[next].time == null) next++;
    const prev = i - 1,
      from = cues[prev]?.time ?? 0,
      to = cues[next]?.time ?? duration;
    for (; i < next; i++)
      cues[i].time = from + ((to - from) * (i - Math.max(prev, 0))) / (next - Math.max(prev, 0));
  }
  return cues.sort((a, b) => a.time - b.time);
}
function drawLyrics(ctx, cues, t, l) {
  const cue = cues?.findLast((c) => c.time <= t);
  if (!cue?.text) return;
  const { w, h, x, tall, unit } = l;
  const limit = w * (tall ? 0.76 : 0.86);
  let size = unit * 0.055;
  ctx.font = 'bold ' + size + 'px Arial,sans-serif';
  const words = cue.text.split(/\s+/),
    lines = [''];
  for (const word of words) {
    const current = lines.at(-1);
    if (current && ctx.measureText(current + ' ' + word).width > limit) lines.push(word);
    else lines[lines.length - 1] = (current + ' ' + word).trim();
  }
  size = Math.min(size, (unit * 0.17) / lines.length);
  ctx.font = 'bold ' + size + 'px Arial,sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'white';
  ctx.strokeStyle = 'rgba(0,0,0,.8)';
  ctx.lineWidth = size * 0.12;
  ctx.shadowBlur = 8;
  ctx.shadowColor = 'black';
  lines.forEach((line, i) => {
    const y = h * (tall ? 0.62 : 0.76) - (lines.length - 1 - i) * size * 1.2;
    ctx.strokeText(line, x, y, limit);
    ctx.fillText(line, x, y, limit);
  });
}

function lyricLines(chunks, byWord, duration) {
  const words = chunks.filter(
    ({ timestamp: [start], text }) => start != null && start < duration && text.trim(),
  );
  const lines = [];
  let phrase = '',
    begin = 0;
  for (let i = 0; i < words.length; i++) {
    const {
        timestamp: [start, end],
        text,
      } = words[i],
      next = words[i + 1];
    if (!phrase) begin = start;
    phrase += text;
    const until = next?.timestamp[0] ?? duration;
    const gap = end != null && until - end > 0.65;
    if (
      byWord ||
      !next ||
      gap ||
      until - begin > 4 ||
      phrase.length + next.text.length > 42 ||
      /[,.!?。！？]$/.test(phrase)
    ) {
      lines.push(stamp(begin) + ' ' + phrase.trim());
      if (gap) lines.push(stamp(end + 0.2));
      phrase = '';
    }
  }
  return lines;
}

function endRecognition(text) {
  worker?.terminate();
  worker = null;
  $('log').textContent = text;
  $('auto').textContent = 'Generate lyrics';
  $('words').readOnly = false;
  for (const id of ['apply', 'stamp', 'import', 'language', 'group']) $(id).disabled = false;
}
$('lyrics').onclick = () => {
  stop();
  $('words').value = lyricSource;
  $('log').textContent = '';
  $('editor').showModal();
};
$('editor').onclose = () => endRecognition('');
$('dismiss').onclick = () => $('editor').close();
$('apply').onclick = () => {
  try {
    const cues = parseLyrics($('words').value, buffer.duration);
    setLyrics(cues.map((c) => stamp(c.time) + ' ' + c.text).join('\n'), cues);
    changed();
    $('editor').close();
  } catch (e) {
    $('log').textContent = e.message;
  }
};
$('stamp').onclick = () => {
  const field = $('words');
  const start = field.value.lastIndexOf('\n', field.selectionStart - 1) + 1;
  const prefix = field.value.slice(start).match(/^\[[\d:.]+\][ \t]*/)?.[0] || '';
  field.setRangeText(stamp(position) + ' ', start, start + prefix.length, 'end');
  field.focus();
};
$('import').onclick = () => $('lrc').click();
$('lrc').onchange = async () => {
  const file = $('lrc').files[0];
  if (file) $('words').value = await file.text();
  $('lrc').value = '';
};
$('auto').onclick = () => {
  if (worker) {
    endRecognition('Cancelled.');
    return;
  }
  $('log').textContent = 'Loading recognition tools…';
  $('auto').textContent = 'Cancel';
  $('words').readOnly = true;
  for (const id of ['apply', 'stamp', 'import', 'language', 'group']) $(id).disabled = true;
  const failed = (e) => {
    console.warn(e);
    endRecognition(
      'Could not run recognition. Check your connection and available memory, or import a lyric file.',
    );
  };
  try {
    worker = new Worker('./recognize.js', { type: 'module' });
    worker.onerror = failed;
    worker.onmessage = async ({ data }) => {
      if (data.error) {
        failed(data.error);
        return;
      }
      if (data.log) $('log').textContent = data.log;
      if (data.ready) {
        $('log').textContent = 'Listening on this device… This can take several minutes.';
        const active = worker;
        try {
          const ctx = new OfflineAudioContext(1, Math.ceil(buffer.duration * 16000), 16000);
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.connect(ctx.destination);
          source.start();
          const pcm = (await ctx.startRendering()).getChannelData(0).slice();
          if (active === worker)
            worker.postMessage({ pcm, language: $('language').value.toLowerCase() }, [pcm.buffer]);
        } catch (e) {
          if (active === worker) failed(e);
        }
      }
      if (data.chunks) {
        const lines = lyricLines(data.chunks, $('group').value === 'word', buffer.duration);
        if (lines.length) $('words').value = lines.join('\n');
        endRecognition(
          lines.length
            ? 'Review the transcript before applying it.'
            : 'No vocals detected. You can paste or import lyrics.',
        );
      }
    };
  } catch (e) {
    failed(e);
  }
};
