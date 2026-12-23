const stamps = /^\s*((?:\[\d+:\d{1,2}(?:[.:]\d{1,3})?\]\s*)+)/;
const LONGEST = 8;

// The text box is the only copy of the timing, in the common [mm:ss.xx] form, so
// a file from another program can be pasted in and any time can be fixed by hand.
export function parseLyrics(text) {
  const lines = [];
  for (const raw of text.split('\n')) {
    const found = raw.match(stamps);
    if (!found) continue;
    for (const [, m, s, f = ''] of found[1].matchAll(/\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)) {
      lines.push({ time: m * 60 + Number(s) + Number('0.' + (f || 0)), text: raw.slice(found[0].length).trim() });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

// [ar:...] style headers are notes about the file, not words to sing.
const untimed = line => line.trim() && !stamps.test(line) && !/^\s*\[[a-z#]+:.*\]\s*$/i.test(line);
export function nextLine(text) {
  return text.split('\n').find(untimed)?.trim() ?? null;
}

export function stampNext(text, seconds) {
  const lines = text.split('\n'), i = lines.findIndex(untimed);
  if (i < 0) return text;
  // Round up, so the time shown never lands on the frame before the tap.
  const ticks = Math.ceil(seconds * 100 - 1e-6), pad = n => String(n).padStart(2, '0');
  lines[i] = `[${pad(Math.floor(ticks / 6000))}:${pad(Math.floor(ticks / 100) % 60)}.${pad(ticks % 100)}] ${lines[i].trim()}`;
  return lines.join('\n');
}

export function clearFrom(text, seconds) {
  return text.split('\n').map(line => {
    const [timed] = parseLyrics(line);
    return timed && timed.time >= seconds - 1e-6 ? timed.text : line;
  }).join('\n');
}

export function lyricAt(lines, t) {
  let i = lines.length - 1;
  while (i >= 0 && lines[i].time > t + 1e-6) i--;
  if (i < 0 || !lines[i].text) return null;
  const { time, text } = lines[i], end = Math.min(time + LONGEST, lines[i + 1]?.time ?? Infinity);
  if (t >= end) return null;
  // Full strength by the third frame: a slow fade in reads as a late line.
  return { text, alpha: Math.min(1, 0.4 + (t - time) * 9, Math.max(0.15, (end - t) * 6)) };
}

const stamp = seconds => {
  const ticks = Math.round(seconds * 100), pad = n => String(n).padStart(2, '0');
  return `[${pad(Math.floor(ticks / 6000))}:${pad(Math.floor(ticks / 100) % 60)}.${pad(ticks % 100)}]`;
};

// Recognised words become lines the way a singer phrases them: a new line after
// punctuation, a pause, about four seconds or a long run of words. A pause also gets
// an empty time, so the last line clears instead of hanging over the gap.
export function lyricLines(chunks, duration) {
  const words = chunks.filter(({ timestamp: [start], text }) => start != null && start < duration && text.trim());
  const lines = [];
  let phrase = '', begin = 0;
  for (let i = 0; i < words.length; i++) {
    const { timestamp: [start, end], text } = words[i], next = words[i + 1];
    if (!phrase) begin = start;
    phrase += text;
    const until = next?.timestamp[0] ?? duration;
    const gap = end != null && until - end > 0.65;
    if (!next || gap || until - begin > 4 || phrase.length + next.text.length > 42 || /[,.!?。！？]$/.test(phrase)) {
      lines.push(stamp(begin) + ' ' + phrase.trim());
      if (gap) lines.push(stamp(end + 0.2));
      phrase = '';
    }
  }
  return lines;
}
