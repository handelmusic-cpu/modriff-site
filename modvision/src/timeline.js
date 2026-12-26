import { camera, clamp, maxZoom, retime } from './camera.js?v=f7997471';
import { sceneAt } from './scenes.js?v=56637a15';

export function timecode(seconds, precise = true) {
  const ticks = Math.round(seconds * 100);
  const pad = n => String(n).padStart(2, '0');
  return pad(Math.floor(ticks / 6000)) + ':' + pad(Math.floor(ticks / 100) % 60)
    + (precise ? '.' + pad(ticks % 100) : '');
}

export class Timeline {
  constructor(canvas, transport) {
    this.canvas = canvas;
    this.transport = transport;
    this.background = document.createElement('canvas');
    this.ctx = canvas.getContext('2d');
    this.drag = null;
    const observer = new ResizeObserver(() => this.rebuild());
    observer.observe(canvas);

    canvas.addEventListener('pointerdown', event => {
      if (!this.table || event.button !== 0 || this.drag) return;
      canvas.setPointerCapture(event.pointerId);
      const key = this.nearbyKey(event) ?? this.nearbyScene(event);
      this.drag = { key, original: key?.index, id: event.pointerId, resume: transport.pause() && !key };
      if (key) transport.seek(key.index);
      else this.move(event);
    });
    canvas.addEventListener('pointermove', event => {
      if (!this.table) return;
      if (this.drag?.id === event.pointerId) this.move(event);
      else canvas.style.cursor = this.nearbyKey(event) ?? this.nearbyScene(event) ? 'ew-resize' : 'crosshair';
    });
    canvas.addEventListener('lostpointercapture', event => {
      if (this.drag?.id !== event.pointerId) return;
      const { resume, key } = this.drag;
      if (key && key.index !== this.drag.original) transport.changed();
      this.drag = null;
      if (resume && this.index < this.table.count - 1) transport.play();
    });
    canvas.addEventListener('keydown', event => {
      if (!this.table) return;
      const step = event.shiftKey ? this.table.fps : 1;
      const target = {
        ArrowLeft: this.index - step, ArrowRight: this.index + step,
        Home: 0, End: this.table.count - 1
      }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      transport.pause();
      transport.seek(clamp(target, 0, this.table.count - 1));
    });
  }

  load(table, settings) {
    this.table = table;
    this.settings = settings;
    this.index = 0;
    this.drag = null;
    this.canvas.setAttribute('aria-valuemax', table.count - 1);
    this.rebuild();
  }

  x(index) {
    return this.left + this.span * index / Math.max(1, this.table.count - 1);
  }

  get track() {
    return this.transport.track();
  }

  get limit() {
    if (this.track !== this.settings) return 8;
    return Math.max(...this.settings.scenes.map(scene => maxZoom(scene.style)));
  }

  y(pose) {
    if (this.curve !== 'z') {
      const value = pose[this.curve] ?? (this.curve === 'opacity' ? 1 : 0);
      return this.bottom - (value - this.low) / (this.high - this.low) * (this.bottom - this.top);
    }
    const z = pose.z;
    const max = this.limit;
    // Keep a useful log scale when a Julia edit uses only a small part of its range.
    return this.bottom - Math.log2(4 * Math.min(max, z)) / this.octaves * (this.bottom - this.top);
  }

  nearbyKey(event) {
    const bounds = this.canvas.getBoundingClientRect();
    const px = event.clientX - bounds.left, py = event.clientY - bounds.top;
    let distance = event.pointerType === 'touch' ? 20 : 11, nearest;
    for (const key of this.track.keys) {
      const d = Math.hypot(this.x(key.index) - px, this.y(key) - py);
      if (d < distance) {
        distance = d;
        nearest = key;
      }
    }
    return nearest;
  }

  // The first part always starts with the song, so only later edges can be dragged.
  nearbyScene(event) {
    const bounds = this.canvas.getBoundingClientRect();
    const px = event.clientX - bounds.left, py = event.clientY - bounds.top;
    if (py < this.band || py > this.band + 24) return undefined;
    const slack = event.pointerType === 'touch' ? 18 : 8;
    return this.settings.scenes.slice(1).find(scene => Math.abs(this.x(scene.index) - px) < slack);
  }

  move(event) {
    const x = event.clientX - this.canvas.getBoundingClientRect().left - this.left;
    const last = this.table.count - 1;
    let index = Math.round(clamp(x / this.span, 0, 1) * last);
    if (this.drag.key) {
      const hits = this.transport.snap() ? this.table.hits : [];
      const { keys } = this.track, { scenes } = this.settings;
      index = retime(keys.includes(this.drag.key) ? keys : scenes, this.drag.key, index, last, hits);
      this.rebuild();
    }
    this.transport.seek(index);
  }

  rebuild() {
    if (!this.table) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.dpr = Math.min(3, devicePixelRatio);
    for (const surface of [this.canvas, this.background]) {
      if (surface.width !== Math.round(w * this.dpr)) surface.width = Math.round(w * this.dpr);
      if (surface.height !== Math.round(h * this.dpr)) surface.height = Math.round(h * this.dpr);
    }
    const ctx = this.background.getContext('2d');
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.left = w < 500 ? 51 : 68;
    this.span = w - this.left - 18;
    const divider = Math.round(h * 0.34);
    this.band = divider + 1;
    this.top = divider + 36;
    this.bottom = h - 26;
    this.curve = this.transport.curve();
    if (['rotation', 'spin', 'lean', 'yaw', 'pitch'].includes(this.curve)) {
      const angles = [this.track.view, ...this.track.keys].map(pose => pose[this.curve] ?? 0);
      this.low = Math.min(0, ...angles);
      this.high = Math.max(0, ...angles);
      if (this.low === this.high) { this.low = -90; this.high = 90; }
    } else { this.low = 0; this.high = 1; }
    const max = this.track.keys.reduce((z, key) => Math.max(z, key.z), this.track.view.z);
    this.octaves = Math.max(5, Math.ceil(Math.log2(Math.min(this.limit, max) * 4)));
    const { count, fps, hits, peak, rms, duration } = this.table;
    ctx.fillStyle = '#161715';
    ctx.fillRect(0, 0, w, h);
    ctx.font = '11px ui-monospace, Menlo, monospace';
    ctx.fillStyle = '#aeafa5';
    ctx.fillText('Audio', w < 500 ? 8 : 15, divider * 0.46 + 4);
    ctx.fillText('Style', w < 500 ? 8 : 15, divider + 17);
    ctx.fillText(({ z:'Zoom', rotation:'Rotate', opacity:'Fade', spin:'Spin', lean:'Lean', yaw:'Orbit', pitch:'Height', depth:'Depth' })[this.curve], w < 500 ? 8 : 15, (this.top + this.bottom) / 2 + 4);
    ctx.fillStyle = '#30312d';
    ctx.fillRect(0, divider, w, 1);
    ctx.fillRect(this.left - 8, 0, 1, h);

    const spacing = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600]
      .find(n => duration / n < this.span / 60) ?? Math.ceil(duration / 6);
    for (let tick = 0; tick * spacing < duration * 5; tick++) {
      const seconds = tick * spacing / 5;
      const x = Math.round(this.x(seconds * fps));
      if (x > this.left + this.span) break;
      ctx.fillStyle = '#43453c';
      ctx.fillRect(x, h - 21, 1, tick % 5 ? 3 : 6);
      if (tick % 5 || x > w - 40) continue;
      ctx.fillStyle = '#2a2c27';
      ctx.fillRect(x, 0, 1, h - 21);
      ctx.fillStyle = '#999b90';
      ctx.fillText(spacing >= 1 ? timecode(seconds, false) : seconds.toFixed(2) + 's', x - 1, h - 4);
    }

    const mid = Math.round(divider * 0.45), stride = w < 500 ? 2 : 3;
    for (let dx = 0; dx < this.span; dx += stride) {
      const start = Math.floor(dx / this.span * count);
      const end = Math.min(count, Math.max(start + 1, Math.floor((dx + stride) / this.span * count)));
      let a = 0, b = 0;
      for (let i = start; i < end; i++) {
        a = Math.max(a, peak[i]);
        b = Math.max(b, rms[i]);
      }
      const height = Math.max(0.6, Math.min(1, a) * mid * 0.88);
      const core = Math.min(height, b * mid * 1.6);
      ctx.fillStyle = '#346e63';
      ctx.fillRect(this.left + dx, mid - height, stride - 1, 2 * height);
      ctx.fillStyle = '#65c1ad';
      ctx.fillRect(this.left + dx, mid - core, stride - 1, 2 * core);
    }
    ctx.fillStyle = '#b98d44';
    for (const hit of hits) ctx.fillRect(Math.round(this.x(hit)), divider - 7, 1.5, 4);

    const { scenes } = this.settings;
    scenes.forEach((scene, i) => {
      const x = this.x(scene.index), end = i + 1 < scenes.length ? this.x(scenes[i + 1].index) : this.left + this.span;
      ctx.fillStyle = i % 2 ? '#2b2d28' : '#232520';
      ctx.fillRect(x, divider + 3, end - x, 20);
      if (i) {
        // The wedge shows how long the morph into this part really lasts.
        const frames = Math.min(scene.morph * fps, (scenes[i + 1]?.index ?? count) - scene.index);
        ctx.fillStyle = '#6d5529';
        ctx.beginPath();
        ctx.moveTo(x, divider + 23);
        ctx.lineTo(Math.min(end, this.x(scene.index + frames)), divider + 3);
        ctx.lineTo(Math.min(end, this.x(scene.index + frames)), divider + 23);
        ctx.fill();
        ctx.fillStyle = '#eab451';
        ctx.fillRect(x - 1, divider + 2, 2, 22);
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, divider, end - x - 3, 26);
      ctx.clip();
      ctx.fillStyle = '#d7d5cc';
      ctx.fillText(scene.style, x + 7, divider + 17);
      ctx.restore();
    });
    ctx.fillStyle = '#30312d';
    ctx.fillRect(0, divider + 25, w, 1);

    ctx.fillStyle = '#32352f';
    ctx.fillRect(this.left, Math.round(this.y({ z:1, opacity:1 })), this.span, 1);
    ctx.beginPath();
    const steps = Math.min(count - 1, this.span);
    for (let i = 0; i <= steps; i++) {
      const frame = i / Math.max(1, steps) * (count - 1);
      const style = this.track === this.settings ? sceneAt(this.settings.scenes, frame, fps).style : undefined;
      ctx.lineTo(this.x(frame), this.y(camera(frame, this.track, style)));
    }
    ctx.strokeStyle = '#eab451';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    this.draw(this.index);
  }

  draw(index) {
    this.index = index;
    if (!this.span) return;
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.background, 0, 0);
    ctx.scale(this.dpr, this.dpr);
    const x = this.x(index);
    ctx.fillStyle = '#f3efdc';
    ctx.fillRect(x - 0.75, 0, 1.5, this.canvas.clientHeight - 20);
    ctx.beginPath();
    ctx.moveTo(x - 5, 0);
    ctx.lineTo(x + 5, 0);
    ctx.lineTo(x, 7);
    ctx.fill();
    for (const key of this.track.keys) {
      const selected = key.index === index;
      ctx.save();
      ctx.translate(this.x(key.index), this.y(key));
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = selected ? '#edb755' : '#161715';
      ctx.strokeStyle = selected ? '#ffe0a3' : '#eab451';
      ctx.lineWidth = 1.8;
      ctx.fillRect(-5, -5, 10, 10);
      ctx.strokeRect(-5, -5, 10, 10);
      ctx.restore();
    }
    this.canvas.setAttribute('aria-valuenow', index);
    this.canvas.setAttribute('aria-valuetext', timecode(index / this.table.fps));
  }
}
