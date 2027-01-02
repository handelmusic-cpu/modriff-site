"use strict";

const fullMotionHz = 5;
const vibrationHz = 9;

function legibleMotion(hz) {
  // Fade detail over a range of speeds. A lane at twice the rate still
  // leaves a visible path, even when individual strikes merge into a band.
  return 1 / Math.hypot(1, Math.max(0, hz - fullMotionHz) / 10);
}

function pendulumTrail(phase, hz, peak, projectAngle) {
  const detail = legibleMotion(hz);
  const travel = peak * (0.19 + 0.81 * detail);
  // Retain about 60 ms of travel. Once the shutter contains a complete
  // swing, additional turns would cover exactly the same arc.
  const span = Math.min(1, Math.max(0.12, hz * 0.06));
  return Array.from({ length: 13 }, (_, i) =>
    projectAngle(travel * Math.sin(TAU * (phase - (1 - i / 12) * span))));
}

function drawSwingTrail(points, lane, radius) {
  ctx.save();
  ctx.lineCap = ctx.lineJoin = "round";
  path(points, rgba(lane, 0.18), Math.max(3, radius * 1.45));
  path(points, rgba(lane, 0.34), Math.max(1.25, radius * 0.32));
  path(points.slice(5), rgba(lane, 0.46), Math.max(1.25, radius * 0.50));
  ctx.restore();
  for (const sample of [4, 8]) {
    const ghost = points[sample];
    circle(ghost.x, ghost.y, radius * 0.8, rgba(lane, sample * 0.021));
  }
}

function vibrate(now, lane) {
  return Math.sin(TAU * 5.3 * now + lane * 0.61);
}

function strikeGlow(phase, hz) {
  return Math.exp(-phase * Math.max(8, 7 / Math.max(hz, 0.000001)));
}

const ringCache = new Map();
function ringGeometry(project, laneCount) {
  const slot = project.cacheSlot ?? "original";
  const key = [width, height, state.camera.yaw, state.camera.pitch, laneCount, project.cacheRevision].join("/");
  const cached = ringCache.get(slot);
  if (cached?.key === key) return cached;
  const maxRadius = Math.min(1.92, (width / scale) * 0.35);
  const spacing = Math.min(0.47, maxRadius * 0.79 / laneCount);
  const marker = Math.min(5, Math.max(1.2, scale * spacing * 0.23));
  const rings = Array.from({ length: laneCount }, (_, lane) => {
    const radius = maxRadius - lane * spacing;
    const at = (turn) => {
      const angle = TAU * turn;
      return project([radius * Math.sin(angle), radius * Math.cos(angle), 0]);
    };
    return { at, outline: Array.from({ length: 73 }, (_, tick) => at(tick / 72)), gate: at(0) };
  });
  const geometry = { key, marker, rings, axis: [project([0, 0, 0]), project([0, maxRadius + 0.12, 0])] };
  ringCache.set(slot, geometry);
  return geometry;
}

function drawPulseRings(cycle, project, rates, speed, now) {
  const { marker, rings, axis } = ringGeometry(project, rates.length);
  path(axis, "#d6daf0a0", 1.1);
  rings.forEach(({ at, outline, gate }, lane) => {
    const hz = rates[lane] * speed;
    const motion = legibleMotion(hz);
    const phase = mod(cycle * rates[lane], 1);
    const energize = (1 - motion) * (0.64 + 0.12 * vibrate(now, lane));
    if (energize > 0.03) path(outline, rgba(lane, energize * 0.24), marker * 3);
    path(outline, rgba(lane, 0.38 + 0.48 * energize), rates.length < 8 ? 1.4 : 0.9);
    const hit = strikeGlow(phase, state.playing ? hz : Infinity) * motion;
    if (hit > 0.12) glow(gate.x, gate.y, marker * 6.5, rgba(lane, hit * 0.8));
    circle(gate.x, gate.y, marker * (0.65 + hit * 0.42), rgba(lane, 0.7 + hit * 0.3));
    const arc = Math.min(1, Math.max(0.18, hz * 0.055));
    const trail = Array.from({ length: 25 }, (_, i) => at(phase - arc * (1 - i / 24)));
    for (let i = 1; i < trail.length; i++) {
      const fade = (i / (trail.length - 1)) ** 2 * motion;
      path([trail[i - 1], trail[i]], rgba(lane, fade * 0.72), marker * (0.65 + fade));
    }
    const head = trail.at(-1);
    glow(head.x, head.y, marker * 4.4, rgba(lane, 0.72 * motion));
    circle(head.x, head.y, marker * 1.13, rgba(lane, motion));
    circle(head.x, head.y, marker * 0.46, `rgba(255,255,255,${motion})`);
  });
}

// The pulses shown on a lane's ring: those within half a lap of the line. With whole
// pulse counts that is the same set of places every lap. In equal tuning a lap never
// closes, and each point moves while it is at the far side from the line.
function wheelPulses(cycle, rate) {
  const first = Math.floor((cycle - 0.5) * rate + 1e-9) + 1;
  const last = Math.floor((cycle + 0.5) * rate + 1e-9);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i);
}

const wheelCache = new Map();
function wheelGeometry(project, laneCount) {
  const slot = project.cacheSlot ?? "original";
  const key = [width, height, state.camera.yaw, state.camera.pitch, laneCount, project.cacheRevision].join("/");
  const cached = wheelCache.get(slot);
  if (cached?.key === key) return cached;
  const maxRadius = Math.min(1.72, (width / scale) * 0.4);
  const spacing = Math.min(0.42, maxRadius * 0.79 / laneCount);
  const place = (radius, turn) => project([radius * Math.sin(TAU * turn), radius * Math.cos(TAU * turn), 0]);
  const rings = Array.from({ length: laneCount }, (_, lane) => {
    const radius = maxRadius - lane * spacing;
    const at = (turn) => place(radius, turn);
    return { at, length: TAU * radius * scale, outline: Array.from({ length: 73 }, (_, tick) => at(tick / 72)) };
  });
  const geometry = {
    key, rings, center: project([0, 0, 0]), hand: (turn) => place(maxRadius + 0.12, turn),
    marker: Math.min(6.5, Math.max(1.2, scale * spacing * 0.23)),
  };
  wheelCache.set(slot, geometry);
  return geometry;
}

// Every pulse is a fixed point on its lane's ring; one line turns once a cycle.
function drawPulseWheel(cycle, project, rates, speed) {
  const { rings, center, hand, marker } = wheelGeometry(project, rates.length);
  const motion = legibleMotion(speed);
  // The line's afterimage: about 60 ms of travel, a full disc once it laps that fast.
  const sweep = Math.min(1, Math.max(0.05, speed * 0.06));
  const wedges = 12;
  for (let i = 0; i < wedges; i++) {
    const from = cycle - sweep * (1 - i / wedges);
    ctx.beginPath();
    ctx.moveTo(center.x, center.y);
    for (let step = 0; step <= 6; step++) {
      const edge = hand(from + sweep / wedges * step / 6);
      ctx.lineTo(edge.x, edge.y);
    }
    ctx.fillStyle = `rgba(214,218,240,${0.11 * ((i + 1) / wedges * motion + 0.5 * (1 - motion))})`;
    ctx.fill();
  }
  rings.forEach(({ at, length, outline }, lane) => {
    const rate = rates[lane];
    // Points shrink to fit a busy ring; closer than about 3 px they are a solid band.
    const gap = length / rate;
    const size = Math.min(marker, gap * 0.3);
    const separate = gap >= 3;
    path(outline, rgba(lane, separate ? 0.3 : 0.62), separate ? 1 : Math.max(1, marker));
    if (separate) {
      ctx.beginPath();
      for (const pulse of wheelPulses(cycle, rate)) {
        const point = at(pulse / rate);
        ctx.moveTo(point.x + size, point.y);
        ctx.arc(point.x, point.y, size, 0, TAU);
      }
      ctx.fillStyle = rgba(lane, 0.72);
      ctx.fill();
    }
    const hz = rate * speed;
    const pulse = Math.floor(cycle * rate + 1e-9);
    const hit = strikeGlow(Math.max(0, cycle * rate - pulse), state.playing ? hz : Infinity) * legibleMotion(hz);
    if (hit < 0.03) return;
    const struck = at(pulse / rate);
    glow(struck.x, struck.y, marker * 6.5, rgba(lane, hit * 0.8));
    circle(struck.x, struck.y, Math.max(size, marker * 0.6) * (1 + hit * 0.5), rgba(lane, 1));
    circle(struck.x, struck.y, marker * 0.55, `rgba(255,255,255,${hit})`);
  });
  path([center, hand(cycle)], `rgba(232,235,250,${0.15 + 0.75 * motion})`, 1.8);
  circle(center.x, center.y, 2.6, "#e8ebfa");
}

function greatestCommonDivisor(a, b) {
  return b ? greatestCommonDivisor(b, a % b) : a;
}

const traceCache = new Map();
function drawTraces(cycle, project, rates, speed) {
  const axes = traceAxes.map((select) => Number(select.value));
  const counts = axes.map((lane) => rates[lane] ?? 0);
  const fastest = Math.max(...counts);
  const motion = state.playing ? legibleMotion(fastest * speed) : 1;
  const integral = !frequencyMode() || state.tuning === "pure";
  const periods = counts.filter(Boolean);
  const period = integral
    ? 1 / periods.map(Math.round).reduce(greatestCommonDivisor)
    : Math.min(1, 15 / fastest);
  const sweep = (time) => [
    Math.sin(TAU * counts[0] * time) * 2.75,
    Math.sin(TAU * counts[1] * time + Math.PI * 0.5) * 1.32,
    counts[2] ? Math.sin(TAU * counts[2] * time - Math.PI * 0.27) * 0.98 : 0,
  ];
  const routeStart = !integral && motion > 0.12 ? Math.floor(cycle / period) * period : 0;
  const slot = project.cacheSlot ?? "original";
  const geometryKey = [width, height, state.camera.yaw, state.camera.pitch, project.cacheRevision, routeStart, ...counts].join("/");
  let geometry = traceCache.get(slot);
  if (geometry?.key !== geometryKey) {
    // More points for the longer routes lanes up to 1,000 pulses make (it was 560), but
    // bounded: a thick stroke of 4,000 points took 200 ms a frame.
    const segments = Math.min(1500, Math.max(180, Math.ceil(fastest * period * 24)));
    geometry = {
      key: geometryKey,
      route: Array.from({ length: segments + 1 }, (_, i) => project(sweep(routeStart + period * i / segments))),
    };
    traceCache.set(slot, geometry);
  }
  const guide = geometry.route;
  const first = axes[0];
  const second = axes[1];
  const origin = project([0, 0, 0]);
  path([project([-3.1, 0, 0]), project([3.1, 0, 0])], rgba(first, 0.25));
  path([project([0, -1.58, 0]), project([0, 1.58, 0])], rgba(second, 0.25));
  glow(origin.x, origin.y, scale * 2.2, "rgba(87,74,177,.13)");
  const spectrum = ctx.createLinearGradient(origin.x - scale * 2.8, origin.y - scale, origin.x + scale * 2.8, origin.y + scale);
  spectrum.addColorStop(0, "#53efe1");
  spectrum.addColorStop(0.32, "#85a2ff");
  spectrum.addColorStop(0.63, "#cc81ff");
  spectrum.addColorStop(1, "#ffa3c2");
  // The soft wide glow under the route: only for routes short enough to afford it.
  if (guide.length <= 600) {
    ctx.save();
    ctx.globalAlpha *= 0.12 + 0.11 * (1 - motion);
    path(guide, spectrum, Math.max(4, scale * 0.13));
    ctx.restore();
  }
  path(guide, spectrum, Math.max(1.15, scale * 0.022));

  const trailLength = Math.min(period * (1 - 0.28 * motion), (3.1 + 3 * (1 - motion)) / fastest);
  const tail = lightPreview ? 30 : 91;
  const trail = Array.from({ length: tail + 1 }, (_, i) => project(sweep(cycle - trailLength * (1 - i / tail))));
  ctx.lineCap = "round";
  for (let i = 1; i < trail.length; i++) {
    const progress = i / (trail.length - 1);
    const lane = progress < 0.54 ? second : first;
    const brightness = progress ** 1.7 * (0.22 + 0.78 * motion);
    const segment = [trail[i - 1], trail[i]];
    if (!lightPreview) path(segment, rgba(lane, brightness * 0.18), Math.max(6, scale * 0.19) * (0.55 + progress / 2));
    path(segment, rgba(lane, brightness * 0.94), 1.4 + progress * 1.7);
  }
  ctx.lineCap = "butt";

  const head = trail.at(-1);
  const size = Math.max(3, scale * 0.072);
  axes.forEach((lane, axis) => {
    if (lane < 0) return;
    const strike = strikeGlow(mod(cycle * counts[axis], 1), state.playing ? counts[axis] * speed : Infinity);
    if (strike * motion < 0.23) return;
    ctx.beginPath();
    ctx.arc(head.x, head.y, size * (1.65 + axis * 0.53 + 1 - strike), 0, TAU);
    ctx.strokeStyle = rgba(lane, strike * motion * 0.84);
    ctx.lineWidth = 1.1;
    ctx.stroke();
  });
  glow(head.x, head.y, size * 4, rgba(first, 0.22 + 0.4 * motion));
  circle(head.x, head.y, size * (0.6 + 0.4 * motion), `rgba(248,244,255,${0.22 + 0.78 * motion})`);
}

function drawWave(cycle, project, rates, speed) {
  const spread = Math.max(2.25, Math.min(4.65, width / scale * 0.395));
  const spacing = rates.length === 1 ? 0 : 2 * spread / (rates.length - 1);
  const min = Math.min(...rates);
  const max = Math.max(...rates);
  const frame = [project([-spread - 0.22, 1.52, 0]), project([spread + 0.22, 1.52, 0])];
  path(frame, "#2b303b", 5);
  path(frame, "#b9c1d3", 0.9);

  const bobs = rates.map((count, lane) => {
    const x = (lane - (rates.length - 1) / 2) * spacing;
    const length = 2.34 - 0.68 * ((count - min) / Math.max(1, max - min));
    const phase = mod(cycle * count, 1);
    const hz = count * speed;
    const motion = legibleMotion(hz);
    const at = (theta) => project([x, 1.52 - Math.cos(theta) * length, Math.sin(theta) * length]);
    const anchor = project([x, 1.52, 0]);
    const trail = pendulumTrail(phase + 0.25, hz, 0.71, at);
    const bob = trail.at(-1);
    const ends = [at(-0.71), at(0.71)];
    const gate = at(0.71 * (0.19 + 0.81 * motion));
    const flash = strikeGlow(phase, state.playing ? count * speed : Infinity) * motion;
    return { anchor, at, bob, ends, flash, gate, lane, motion, trail };
  });

  bobs.sort((a, b) => b.bob.depth - a.bob.depth);
  for (const { anchor, at, bob, ends, flash, gate, lane, motion, trail } of bobs) {
    const size = Math.min(17, Math.max(3, bob.scale * (rates.length < 8 ? 0.24 : Math.min(0.145, spacing * 0.35))));
    if (motion > 0.05) {
      const guide = Array.from({ length: 11 }, (_, i) => at((i / 10 - 0.5) * 1.42));
      path(guide, rgba(lane, 0.14 * motion), 0.75);
      for (const end of ends) circle(end.x, end.y, 1.25, rgba(lane, 0.58 * motion));
    }
    path([anchor, bob], rgba(lane, 0.58), rates.length < 12 ? 1.21 : 0.88);
    drawSwingTrail(trail, lane, size);
    if (flash > 0.15) glow(gate.x, gate.y, size * 2.8, rgba(lane, flash * 0.85));
    glow(bob.x, bob.y, size * (2.65 + flash), rgba(lane, 0.3 + flash * 0.26));
    circle(anchor.x, anchor.y, 2, rgba(lane, 0.88));
    circle(bob.x, bob.y, size, laneColor(lane));
    glow(bob.x - size * 0.25, bob.y - size * 0.26, size, "rgba(255,255,255,.78)");
  }
}

function drawRain(cycle, project, rates, speed, now) {
  const spread = Math.max(2, Math.min(4.4, width / scale * 0.38));
  const spacing = rates.length < 2 ? 0 : 2 * spread / (rates.length - 1);
  const bottom = -1.38;
  const top = 1.53;
  const landing = [];
  for (let lane = 0; lane < rates.length; lane++) {
    const x = (lane - (rates.length - 1) / 2) * spacing;
    const z = (mod(lane * 7, 13) - 6) * 0.095;
    const phase = mod(cycle * rates[lane], 1);
    const motion = state.playing ? legibleMotion(rates[lane] * speed) : 1;
    const fall = phase * phase * 0.6 + phase * 0.4;
    const y = top - (top - bottom) * (fall * motion + (0.61 + 0.035 * vibrate(now, lane)) * (1 - motion));
    const drop = project([x, y, z]);
    const strike = project([x, bottom, z]);
    landing.push(strike);
    const size = Math.max(2, Math.min(8, drop.scale * (rates.length < 8 ? 0.12 : 0.065)));
    const stream = project([x, Math.min(top, y + 0.56), z]);
    const column = [project([x, top, z]), strike];
    path(column, rgba(lane, 0.2), 0.65);
    if (motion < 0.99) path(column, rgba(lane, 0.28 * (1 - motion)), size * 1.5);
    path([stream, drop], rgba(lane, 0.56), size * 0.65);
    glow(drop.x, drop.y, size * 3.3, rgba(lane, 0.6));
    circle(drop.x, drop.y, size, laneColor(lane));
    const energy = strikeGlow(phase, state.playing ? rates[lane] * speed : Infinity) * motion;
    const radius = (0.05 + 0.34 * phase) * strike.scale;
    if (energy > 0.03) {
      ctx.beginPath();
      ctx.ellipse(strike.x, strike.y, radius, radius * 0.3, 0, 0, TAU);
      ctx.strokeStyle = rgba(lane, energy);
      ctx.lineWidth = 1.15;
      ctx.stroke();
      glow(strike.x, strike.y, radius + 6, rgba(lane, energy * 0.33));
    }
  }
  path(landing, "#77728459", 0.85);
}

// Draw one first-lane period, centered on the current sample. At audio rates
// trigger on a first-lane beat so the display behaves like an oscilloscope.
function drawInterference(cycle, project, rates, speed) {
  const first = rates[0];
  const trigger = state.playing && Math.max(...rates) * speed > vibrationHz
    ? Math.floor(cycle * first) / first : cycle;
  const half = 2.95;
  const samples = Math.min(720, Math.max(120, Math.ceil(16 * Math.max(...rates) / first)));
  const sum = new Float64Array(samples + 1);
  path([project([-half, 0, 0]), project([half, 0, 0])], "#98a3be55");
  path([project([0, -1.6, 0]), project([0, 1.6, 0])], "#e0e3ff75");
  rates.forEach((rate, lane) => {
    const wave = Array.from({ length: samples + 1 }, (_, i) => {
      const fraction = i / samples - 0.5;
      const y = 1.24 * Math.cos(TAU * (trigger + fraction / first) * rate);
      sum[i] += y;
      return project([2 * half * fraction, y, 0]);
    });
    path(wave, rgba(lane, 0.10), 6);
    path(wave, rgba(lane, 0.76), 1.6);
    const head = project([0, 1.24 * Math.cos(TAU * trigger * rate), 0]);
    circle(head.x, head.y, 3.2, laneColor(lane));
  });
  const combined = Array.from(sum, (y, i) => project([half * (2 * i / samples - 1), y / rates.length, 0]));
  path(combined, "rgba(237,244,255,.15)", 7);
  path(combined, "#f0f4ff", 2.2);
}
