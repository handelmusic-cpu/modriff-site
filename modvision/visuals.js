'use strict';
const palettes = {
  Aurora: ['#9661ff', '#39e1ff'],
  Ember: ['#ff4572', '#ffb343'],
  Glacier: ['#287aff', '#76ffdc'],
  Orchid: ['#ff57bb', '#9571ff'],
  Solar: ['#ff8645', '#fff09f'],
  Lagoon: ['#41f0aa', '#369aff'],
  Candy: ['#f85faf', '#49dcff'],
  Twilight: ['#5759fd', '#f88cff'],
};
const styles = [
  'Ribbon',
  'Halo',
  'Scope',
  'Meter bridge',
  'Tape',
  'Field',
  'Pulse',
  'Prism',
  'Orbit',
  'Waveform',
];
function layout(w, h) {
  const tall = h / w > 1.5;
  return {
    w,
    h,
    x: w * (tall ? 0.46 : 0.5),
    y: h * (tall ? 0.4 : 0.48),
    unit: Math.min(w * (tall ? 0.86 : 1), h),
    tall,
  };
}
function draw(ctx, track, index, s) {
  const i = Math.min(track.frames.length - 1, Math.max(0, index));
  const f = track.frames[i],
    t = i / track.fps;
  const { width, height } = ctx.canvas;
  const scale = Math.min(width, height) / 720;
  const l = layout(width / scale, height / scale);
  const { w, h, x, y, unit: u, tall } = l;
  const { first: a, second: b } = s;
  const kick = s.reaction * f.hit,
    level = s.reaction * f.rms,
    progress = t / track.duration;
  const rand = randomStream(s.seed);
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = '#050610';
  ctx.fillRect(0, 0, w, h);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, a);
  grad.addColorStop(1, b);
  function glow(cx, cy, rx, ry, color, alpha) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, color + '00');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  function line(color, size, opacity = 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.globalAlpha = Math.min(1, opacity);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  function path(n, point) {
    ctx.beginPath();
    for (let j = 0; j <= n; j++) ctx.lineTo(...point(j / n, j));
  }
  function dot(px, py, r, color, alpha) {
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, tau);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  const pulse = s.style === 'Pulse';
  if (s.art) {
    const image = s.art,
      blur = (s.blur * u) / 720;
    const movement = (kick + 0.65 * level) * (pulse ? 0.65 + s.motion : s.motion);
    const fit =
      Math.max((w + blur * 6) / image.width, (h + blur * 6) / image.height) * (1 + movement * 0.14);
    const iw = image.width * fit,
      ih = image.height * fit;
    ctx.save();
    ctx.translate(
      w / 2 + movement * u * 0.012 * Math.sin(t * 53),
      h / 2 + movement * u * 0.012 * Math.cos(t * 43),
    );
    if (blur && 'filter' in ctx) ctx.filter = 'blur(' + blur * scale + 'px)';
    ctx.drawImage(image, -iw / 2, -ih / 2, iw, ih);
    ctx.restore();
    ctx.fillStyle = 'rgba(0,0,10,' + s.dim + ')';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.globalCompositeOperation = 'lighter';
  glow(w * 0.22, y, w * 0.62, h * 0.61, a, s.art ? 0.08 : 0.17);
  glow(w * 0.82, y, w * 0.6, h * 0.58, b, s.art ? 0.07 : 0.13);
  if (!s.art || !pulse) {
    for (let j = 0; j < 620; j++) {
      const px = rand() * w,
        py = (rand() * h + h - ((t * (1 + rand() * 3)) % h)) % h;
      dot(
        px,
        py,
        0.25 + rand() ** 4 * 1.55,
        rand() < 0.65 ? '#ffffff' : px < w / 2 ? a : b,
        rand() ** 2 * (0.45 + level),
      );
    }
  }
  const peak = (p) =>
    track.peaks[Math.max(0, Math.min(track.peaks.length - 1, Math.floor(p * track.peaks.length)))];
  const strength = 0.75 + level * 0.8 + kick * 0.21;
  const span = tall ? w * 0.82 : w * 0.9;
  switch (s.style) {
    case 'Ribbon': {
      const pos = progress * w,
        amp = u * 0.19 * strength;
      // Interleaved strands describe a twisting surface around the song envelope.
      function wave(p, d) {
        const q = tau * p,
          phase = t * 0.55;
        return (
          y +
          amp *
            (Math.sin(q * 1.62 + phase + d * 0.92) * 0.7 +
              Math.sin(q * 3.15 - phase * 0.72 + d * 1.28) * 0.46 +
              Math.sin(5 * q + phase * 0.53 + d * 2) * 0.17 +
              d * 0.3)
        );
      }
      for (let j = 0; j < 17; j++) {
        const p = j / 16;
        glow(p * w, wave(p, 0), w * 0.18, amp * 1.38, p < 0.5 ? a : b, 0.105);
      }
      for (let j = -24; j <= 24; j++) {
        const d = j / 24;
        path(260, (p) => [p * w, wave(p, d)]);
        line(grad, j % 8 === 0 ? 1.8 : 0.95, 0.14 + 0.22 * (1 - Math.abs(d)));
      }
      for (let j = 0; j < 2300; j++) {
        const p = rand(),
          d = (rand() - 0.5) * 2;
        dot(
          p * w,
          wave(p, d) + (rand() - 0.5) * u * 0.28,
          0.25 + rand() ** 3 * 1.65,
          p < 0.48 ? a : b,
          rand() * 0.85,
        );
      }
      ctx.beginPath();
      for (let j = 0; j < 850; j++) {
        const p = j / 850,
          cy = wave(p, 0),
          size = peak(p) * u * 0.075 * strength;
        ctx.moveTo(p * w, cy - size);
        ctx.lineTo(p * w, cy + size);
      }
      line(grad, 1, 0.62);
      path(480, (p) => [p * w, wave(p, 0)]);
      line(grad, 16, 0.09);
      line(grad, 6, 0.47);
      line('#ffffff', 1.8, 0.93);
      const cy = wave(progress, 0);
      glow(pos, cy, 42, u * 0.38, '#daeaff', 0.38);
      glow(pos, cy, 27, 27, '#ffffff', 0.92);
      path(1, (p) => [pos, cy + (p - 0.5) * u * 0.47]);
      line('#ffffff', 1.7, 0.9);
      dot(pos, cy, 5, '#ffffff', 1);
      break;
    }
    case 'Halo':
    case 'Pulse': {
      const r = u * (0.232 + kick * 0.045 + level * 0.083);
      if (pulse && s.art) {
        glow(x, y, w * 0.7, h * 0.68, b, 0.18 * kick);
        break;
      }
      glow(x - r, y, r * 1.6, r * 1.6, a, 0.38);
      glow(x + r, y, r * 1.6, r * 1.6, b, 0.36);
      for (let j = 0; j < 7; j++) {
        path(480, (p, k) => {
          const q = tau * p;
          const radius =
            r +
            u * 0.02 * Math.sin(6 * q + t + j * 0.6) +
            (pulse
              ? u * 0.032 * j
              : u * 0.085 * strength * f.trace[k % 320] * Math.sin(q * 2) ** 2 * (1 + j * 0.2));
          return [x + radius * Math.sin(q), y + radius * Math.cos(q)];
        });
        line(grad, j === 0 ? 4 : 1.35, pulse ? 0.68 - j * 0.08 : 0.7);
      }
      if (!pulse) {
        for (let j = 0; j < 200; j++) {
          const q = (j * tau) / 200,
            length = f.bands[Math.floor(Math.abs(Math.sin(q)) * 47)] * u * 0.105 * strength;
          path(1, (p) => [
            x + Math.sin(q) * (r + 22 + p * length),
            y + Math.cos(q) * (r + 22 + p * length),
          ]);
          line(grad, 2.3, 0.8);
        }
      }
      break;
    }
    case 'Scope':
    case 'Waveform':
    case 'Tape': {
      const scope = s.style === 'Scope',
        tape = s.style === 'Tape';
      const n = scope ? 319 : 400;
      const width = tape ? w : span;
      const head = tape ? 0.5 : progress;
      if (scope || tape) {
        ctx.beginPath();
        for (let j = -10; j <= 10; j++) {
          ctx.moveTo(x + (j * width) / 20, y - u * 0.28);
          ctx.lineTo(x + (j * width) / 20, y + u * 0.28);
          if (Math.abs(j) <= 5) {
            ctx.moveTo(x - width / 2, y + j * u * 0.056);
            ctx.lineTo(x + width / 2, y + j * u * 0.056);
          }
        }
        line(grad, 1, 0.18);
      }
      glow(x, y, width * 0.6, u * 0.36, a, 0.23);
      if (scope) {
        for (const sign of [-1, 1]) {
          path(n, (p, j) => [x + (p - 0.5) * width, y + sign * f.trace[j] * u * 0.36 * strength]);
          line(grad, 11, 0.13);
          line(grad, 3);
          line('#ffffff', 1, 0.85);
        }
      } else {
        for (let j = 0; j < n; j++) {
          const p = j / n,
            k = tape ? progress + ((p - 0.5) * 8) / track.duration : p;
          if (k < 0 || k > 1) continue;
          const size = Math.max(1, peak(k) * u * 0.32 * strength);
          path(1, (z) => [x + width * (p - 0.5), y + size * (2 * z - 1)]);
          line(grad, (width / n) * 0.6, p < head ? 1 : 0.53);
        }
        const px = x + (head - 0.5) * width;
        path(1, (p) => [px, y + u * 0.64 * (p - 0.5)]);
        line('#ffffff', 2);
        glow(px, y, 26, u * 0.37, b, 0.55);
      }
      break;
    }
    case 'Meter bridge': {
      const meter = ctx.createLinearGradient(0, y + u * 0.23, 0, y - u * 0.26);
      meter.addColorStop(0, a);
      meter.addColorStop(1, b);
      for (let j = 0; j < 48; j++) {
        const value = Math.min(24, 1 + Math.round(f.bands[j] * 24 * strength));
        ctx.fillStyle = meter;
        for (let k = 0; k < 24; k++) {
          ctx.globalAlpha = k < value ? 0.91 : 0.08;
          ctx.fillRect(x + span * (j / 48 - 0.5), y + u * (0.23 - k * 0.021), span / 65, u * 0.016);
        }
      }
      ctx.globalAlpha = 1;
      break;
    }
    case 'Field': {
      for (let j = 0; j < 2800; j++) {
        const q = rand() * tau + t * 0.09,
          r = rand() ** 0.55;
        const px = x + Math.sin(q) * r * span * 0.58 * (1 + kick * 0.19);
        const py = y + u * (Math.cos(q) * r * 0.25 + Math.sin(q * 4 + r * 5 + t) * 0.14) * strength;
        const size = 0.5 + rand() ** 5 * 4;
        const c = Math.sin(q + r * 4) > 0 ? a : b;
        dot(px, py, size, c, 0.28 + rand() * 0.6 + f.bands[38] * s.reaction);
        if (j % 20 === 1) glow(px, py, 22, 22, c, 0.28);
      }
      break;
    }
    case 'Prism':
    case 'Orbit': {
      const prism = s.style === 'Prism';
      for (let j = 0; j < 56; j++) {
        const d = j / 56,
          angle = t * 0.26 + d * 2.8 + kick * 0.22;
        const r = u * (0.055 + 0.33 * d) * (0.86 + level * 0.65 + f.bands[j % 48] * 0.14 * s.reaction);
        path(prism ? 3 : 128, (p) => {
          const q = p * tau;
          const dx = r * Math.cos(q),
            dy = r * Math.sin(q) * (prism ? 1 : 0.42);
          return [
            x + dx * Math.cos(angle) - dy * Math.sin(angle),
            y + dy * Math.cos(angle) + dx * Math.sin(angle),
          ];
        });
        line(grad, 1.65, 0.75 - d * 0.45);
      }
      glow(x, y, u * 0.32, u * 0.32, b, 0.3 + kick * 0.16);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  if (s.title || s.artist) {
    const base = tall ? h * 0.73 : h * 0.89;
    const shade = ctx.createLinearGradient(0, base - u * 0.22, 0, base + u * 0.1);
    shade.addColorStop(0, '#03040a00');
    shade.addColorStop(1, '#03040abb');
    ctx.fillStyle = shade;
    ctx.fillRect(0, base - u * 0.22, w, h - base + u * 0.22);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold ' + u * 0.053 + 'px Arial,sans-serif';
    ctx.fillText(s.title, w * 0.055, base - (s.artist ? u * 0.024 : 0), w * 0.8);
    ctx.fillStyle = '#cbcdda';
    ctx.font = u * 0.032 + 'px Arial,sans-serif';
    ctx.fillText(s.artist, w * 0.055, base + u * 0.027, w * 0.8);
  }
  drawLyrics(ctx, s.lyrics, t, l);
  ctx.restore();
}
