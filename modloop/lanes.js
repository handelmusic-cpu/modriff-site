// The timeline: one row a loop on the same bars, so a one-bar loop is seen repeating
// under a four-bar one. The first pass is bright and its repeats are dimmer, as on
// mõdRïff's mõdLoop page.
import { cycle } from './audio.js';

const COLUMNS = 192;
const wrap = (a, n) => ((a % n) + n) % n;
const running = t => ['playing', 'overdub', 'stopping'].includes(t.state);

// The bars across: a whole number of every loop, and never fewer than four.
export function spanOf(tracks) {
  const bars = tracks.filter(t => t.state !== 'empty' && t.bars).map(t => Math.ceil(t.bars));
  // Three bars under four come round together after twelve.
  const all = cycle(bars.concat(1), 16);
  return Math.min(32, all < 4 ? all === 3 ? 6 : 4 : all);
}

// Which of COLUMNS columns sound: [height 0-1, first pass or a repeat].
export function columns(track, place, span) {
  const { peaks, bars, state } = track;
  if (!peaks || !bars) return [];
  const top = Math.max(.08, ...peaks), step = peaks.length * span / (bars * COLUMNS);
  return Array.from({ length:COLUMNS }, (_, j) => {
    const at = wrap(j * span / COLUMNS - place, span), first = at < bars;
    if (!first && state === 'record') return [0, false];   // a first take is one pass until it is a loop
    const from = Math.floor(at % bars / bars * peaks.length + 1e-6);
    let v = 0;
    for (let k = from; k < Math.max(from + 1, from + step); k++) v = Math.max(v, peaks[k] || 0);
    v /= top;
    return [v < .03 ? 0 : Math.sqrt(v), first];
  });
}

export function buildLanes(host, pads) {
  const ruler = document.createElement('div'), head = document.createElement('div');
  ruler.className = 'ruler'; head.className = 'head';
  ruler.setAttribute('aria-hidden', 'true'); head.setAttribute('aria-hidden', 'true');
  head.innerHTML = '<i></i>';
  host.prepend(ruler);
  host.append(head);
  const line = head.firstChild;
  let anchor = null, shown = 0;

  return state => {
    const { tracks, position, bar } = state;
    // Bar 1 of the timeline is where the first loop to sound began.
    if (!state.running) anchor = null;
    else if (anchor === null) {
      const first = tracks.find(t => running(t) || t.state === 'record');
      if (first) anchor = Math.floor(first.origin + 1e-6);
    }
    if (!host.offsetWidth) return;
    const span = spanOf(tracks);
    if (span !== shown) {
      shown = span;
      ruler.innerHTML = Array.from({ length:span }, (_, i) => '<span>' + (i + 1) + '</span>').join('');
      host.style.setProperty('--span', span);
    }
    head.hidden = anchor === null || position < 0;
    if (!head.hidden) line.style.left = wrap(position / bar - anchor, span) / span * 100 + '%';
    tracks.forEach((track, i) => {
      const pad = pads[i], canvas = pad.lane.querySelector('canvas');
      const place = anchor !== null && (running(track) || track.state === 'record') ? wrap(track.origin - anchor, span) : 0;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
      let sum = 0;
      if (track.peaks) for (const p of track.peaks) sum += p;
      const key = [w, h, span, place.toFixed(3), track.bars, track.state === 'record', sum.toFixed(3)].join();
      if (key === pad.laneKey) return;
      pad.laneKey = key;
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = track.state === 'record' ? '#ff7577' : pad.color;
      const each = w / COLUMNS;
      columns(track, place, span).forEach(([v, first], j) => {
        if (!v) return;
        ctx.globalAlpha = first ? 1 : .42;
        ctx.fillRect(j * each, h / 2 - v * h * .44, Math.max(1, each * .68), v * h * .88);
      });
    });
  };
}
