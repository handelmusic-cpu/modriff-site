import { audible } from './engine.js';

const instruments = ['Percussion', 'Bass', 'Keys', 'Guitar', 'Vocals', 'Shaker', 'Winds', 'Mallets'];
const colors = ['#ff816c','#ffbf56','#63e7bd','#6eb3ff','#f58bbb','#b197ff','#56d7ee','#c4e76d'];
const actions = { empty:'Record', armed:'Cancel', record:'Cancel', playing:'Overdub', overdub:'Cancel',
  stopped:'Play', stopping:'Cancel stop', queued:'Cancel launch' };
const captions = { empty:'Record', armed:'Ready', record:'Recording', playing:'Playing', overdub:'Overdub',
  stopped:'Stopped', stopping:'Stopping', queued:'Queued' };
const tau = Math.PI * 2;

function draw(canvas, color, track, muted) {
  const ctx = canvas.getContext('2d');
  const size = canvas.width;
  const angle = Math.max(0, track.fraction) * tau;
  ctx.setTransform(size / 220, 0, 0, size / 220, size / 2, size / 2);
  ctx.clearRect(-110, -110, 220, 220);
  ctx.rotate(-Math.PI / 2);
  const arc = (r, width, opacity, end = tau) => {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, end);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.globalAlpha = opacity;
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  arc(88, 18, .045);
  arc(88, 8, track.hasClip ? .52 : .25);
  arc(88, 2, .76);
  ctx.lineCap = 'butt';
  for (let i = 0; i < 48; i++) {
    const major = i % 12 === 0;
    ctx.beginPath();
    ctx.moveTo(97, 0);
    ctx.lineTo(major ? 105 : 101, 0);
    ctx.strokeStyle = color;
    ctx.globalAlpha = major ? .94 : .4;
    ctx.lineWidth = major ? 3 : 1.6;
    ctx.stroke();
    ctx.rotate(tau / 48);
  }
  if (track.peaks) {
    const scale = 1 / Math.max(.08, ...track.peaks);
    ctx.beginPath();
    // 96 marks round the ring, whatever the loop keeps: more run together.
    const each = track.peaks.length / 96;
    for (let i = 0; i < 96; i++) {
      let value = 0;
      for (let k = Math.floor(i * each); k < (i + 1) * each; k++) value = Math.max(value, track.peaks[k]);
      ctx.moveTo(76, 0);
      ctx.lineTo(74 - 20 * Math.sqrt(value * scale), 0);
      ctx.rotate(tau / 96);
    }
    ctx.globalAlpha = muted ? .45 : .9;
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  if (angle > 0) {
    ctx.lineCap = 'round';
    arc(88, 9, 1, angle);
    ctx.beginPath();
    ctx.arc(Math.cos(angle) * 88, Math.sin(angle) * 88, 5, 0, tau);
    ctx.fillStyle = '#fff';
    ctx.fill();
  }
}

// On a ring: a tap plays, a flick up edits, a flick sideways clears, two fingers
// stop or start it. Everything happens as the finger lifts, as a tap does.
function gestures(ring, { tap, up, side, two }) {
  const down = new Map();
  let most = 0, moved = null, skip = false;
  ring.addEventListener('pointerdown', e => {
    if (e.button) return;
    if (!down.size) { most = 0; moved = null; skip = false; }
    down.set(e.pointerId, [e.clientX, e.clientY]);
    most = Math.max(most, down.size);
    ring.setPointerCapture(e.pointerId);
  });
  const lift = e => {
    const from = down.get(e.pointerId);
    if (!from) return;
    down.delete(e.pointerId);
    const x = e.clientX - from[0], y = e.clientY - from[1];
    if (Math.hypot(x, y) > 34) moved = Math.abs(x) > Math.abs(y) ? 'side' : y < 0 ? 'up' : 'none';
    if (down.size || e.type === 'pointercancel') return;
    skip = most > 1 || !!moved;
    if (most > 1) two();
    else if (moved === 'up') up();
    else if (moved === 'side') side();
  };
  ring.addEventListener('pointerup', lift);
  ring.addEventListener('pointercancel', lift);
  ring.onclick = e => { if (skip && e.detail) { skip = false; return; } tap(); };
}

export function buildPads(perform, edit, mix) {
  const byId = id => document.getElementById(id);
  const pads = instruments.map((name, i) => {
    const panel = document.createElement('article');
    const row = document.createElement('div');
    const lane = document.createElement('div');
    const title = '<button class="title"><small>0' + (i + 1) + '</small><span></span></button>';
    const buttons = '<button class="mute"><svg><use href="#i-speaker"/></svg><span>Mute</span></button>' +
      '<button class="solo">Solo</button><button class="stop"><svg><use href="#i-stop"/></svg></button>';
    panel.className = 'track';
    panel.innerHTML = title +
      '<button class="ring"><canvas width="480" height="480"></canvas>' +
      '<span class="face"><strong></strong><span></span></span></button>' +
      '<div class="strip">' + buttons + '</div>';
    byId('pads').append(panel);
    row.className = 'row';
    row.innerHTML = title + '<input type="range" min="0" max="100" value="80"><output>80%</output>' + buttons;
    row.querySelector('.mute svg').remove();
    byId('mix').append(row);
    lane.className = 'lane';
    lane.innerHTML = title + '<button class="bed"><canvas></canvas><span></span></button>' + buttons;
    lane.querySelector('.title').append(document.createElement('small'));
    byId('lanes').append(lane);
    const pad = { name, mute: false, solo: false, level: .8, color: colors[i], panel, row, lane };
    const ring = panel.querySelector('.ring'), bed = lane.querySelector('.bed');
    bed.onclick = () => perform('pad', i);
    gestures(ring, { tap:() => perform('pad', i), up:() => edit(i), side:() => perform('clear', i), two:() => perform('toggle', i) });
    for (const el of [panel, row, lane]) {
      el.style.setProperty('--c', colors[i]);
      el.querySelector('.title').onclick = () => edit(i);
      el.querySelector('.stop').onclick = () => perform('stopPad', i);
      for (const key of ['mute', 'solo']) {
        el.querySelector('.' + key).onclick = () => {
          pad[key] = !pad[key];
          mix(i);
        };
      }
    }
    const range = row.querySelector('input');
    range.oninput = () => {
      pad.level = Number(range.value) / 100;
      row.querySelector('output').textContent = range.value + '%';
      mix(i);
    };
    pad.set = ({ mute, solo, level }) => {
      Object.assign(pad, { mute:!!mute, solo:!!solo, level });
      range.value = Math.round(level * 100);
      row.querySelector('output').textContent = range.value + '%';
    };
    pad.reset = () => {
      pad.name = name;
      pad.set({ level:.8 });
    };
    pad.paint = (track, solo, bar, loose = null) => {
      const { state, fraction, bars, wait, open, closing } = track;
      const silent = !audible(pad, solo);
      const taking = ['armed','record','overdub'].includes(state);
      const readout = state === 'empty' ? '+' : wait ? Math.ceil(wait * 4 / bar)
        : loose !== null && state === 'record' ? loose.toFixed(1) + ' s'
        : open && !closing && state === 'overdub' ? '+'
        : open && state === 'record' ? String(bars)
        : taking ? Math.min(bars, Math.floor(fraction * bars) + 1) + '/' + bars
        : bars + (bars === 1 ? ' bar' : ' bars');
      const key = [state, readout, silent, pad.mute, pad.solo, pad.name, open, closing].join('|');
      const changed = key !== pad.last;
      if (changed) {
        const goes = open && !closing && !wait;
        const action = goes ? 'Finish' : actions[state];
        const caption = goes ? state === 'record' ? 'Tap to end' : 'Layering' : closing ? 'Closing' : captions[state];
        for (const el of [panel, row, lane]) {
          el.querySelector('.title span').textContent = pad.name;
          el.querySelector('.title').setAttribute('aria-label', 'Edit ' + pad.name);
          for (const prop of ['mute','solo','stop']) {
            const b = el.querySelector('.' + prop);
            b.setAttribute('aria-label', prop[0].toUpperCase() + prop.slice(1) + ' ' + pad.name);
            if (prop === 'stop') b.disabled = state === 'empty' || state === 'stopped';
            else b.setAttribute('aria-pressed', pad[prop]);
          }
        }
        range.setAttribute('aria-label', pad.name + ' level');
        for (const el of [panel, lane]) {
          el.classList.toggle('silent', silent);
          el.classList.toggle('live', track.active);
          el.classList.toggle('recording', taking);
          el.dataset.state = state;
        }
        for (const el of [ring, bed]) {
          el.setAttribute('aria-label', action + ' ' + pad.name);
          el.title = action + ' ' + pad.name + ' (' + (i + 1) + ')';
        }
        lane.querySelector('.title small:last-child').textContent = silent && track.active && !taking ? 'Muted'
          : state === 'empty' ? 'Empty' : ['playing', 'stopped'].includes(state) ? readout : caption;
        bed.querySelector('span').textContent = state === 'empty' ? '+ Record' : state === 'armed'
          ? (track.hasClip ? 'Layer in ' : 'Starts in ') + readout : state === 'queued' ? 'Starts on the bar'
          : state === 'stopping' ? 'Stops on the bar' : '';
        const center = panel.querySelector('.face strong');
        center.classList.toggle('plus', state === 'empty');
        center.textContent = readout;
        panel.querySelector('.face span').textContent = silent && track.active && !taking ? 'Muted' : caption;
        pad.last = key;
      }
      if (changed || fraction !== pad.fraction || taking) {
        draw(panel.querySelector('canvas'), taking ? '#ff7577' : colors[i], track, silent);
        pad.fraction = fraction;
      }
    };
    return pad;
  });
  return pads;
}
