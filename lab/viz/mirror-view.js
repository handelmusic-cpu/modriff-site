"use strict";

const radians = Math.PI / 180;

// Off by default: the app opens on the plain scene (the kaleidoscope used to be on at
// first load, which hid what the rings were doing).
const lens = { enabled: false, folds: 6, angle: 0, panX: 0, panY: 0 };

const wedgeImage = document.createElement("canvas");
const wedgeCtx = wedgeImage.getContext("2d");
// Fold one live slice of the stage around the optical axis. Alternate wedges
// share a mirror edge. The reversed outer tile fills wide and tall stages.
function drawKaleidoscope(target, source, seconds) {
  const step = Math.PI / lens.folds;
  const reach = Math.hypot(width, height) / 2 + 2;
  const tile = Math.min(width, height) * 0.62;
  const turn = lens.angle * radians + Math.sin(seconds * 0.13) * 0.24;
  const originX = width * (0.08 + 0.05 * Math.sin(turn));
  const originY = height * (0.55 + lens.panY + 0.16 * Math.sin(turn + 0.5));
  const band = tile * Math.tan(step) * 1.8;
  const offsetX = (lens.panX - 0.45) * tile;
  const start = -Math.PI / 2 + 0.15 * Math.sin(seconds * 0.1) + lens.angle * radians * 0.4;
  const dpr = source.width / width;
  const span = reach * Math.tan(step) + 1;
  const w = Math.ceil(reach * dpr);
  const h = Math.ceil(span * dpr);
  if (wedgeImage.width !== w || wedgeImage.height !== h) {
    wedgeImage.width = w;
    wedgeImage.height = h;
  }
  wedgeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  wedgeCtx.clearRect(0, 0, w / dpr, h / dpr);
  const top = -(originY / height) * band;
  for (let col = Math.floor(-offsetX / tile); col * tile + offsetX < reach; col++) {
    const x = col * tile + offsetX;
    const right = Math.min(x + tile, reach);
    for (let row = Math.floor(-top / band); row * band + top < right * Math.tan(step) + 1; row++) {
      const flipX = col % 2 !== 0;
      const flipY = row % 2 !== 0;
      wedgeCtx.save();
      wedgeCtx.translate(x + (flipX ? tile : 0), top + (row + Number(flipY)) * band);
      wedgeCtx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
      wedgeCtx.drawImage(source, originX / width * source.width, 0, source.width * 0.84, source.height, 0, 0, tile, band);
      wedgeCtx.restore();
    }
  }
  for (let wedge = 0; wedge < lens.folds * 2; wedge++) {
    const flip = wedge % 2;
    target.save();
    target.translate(width / 2, height / 2);
    target.rotate(start + (wedge + flip) * step);
    if (flip) target.scale(1, -1);
    target.beginPath();
    target.moveTo(0, 0);
    target.lineTo(reach, -0.35);
    target.lineTo(reach, reach * Math.tan(step) + 0.35);
    target.closePath();
    target.clip();
    target.drawImage(wedgeImage, 0, 0, w / dpr, h / dpr);
    target.restore();
  }
}


// The mirror room: you and the device stand inside a real room lined with mirrors, as in
// a fitting room or an infinity room. Every reflection is drawn in 3D: the device seen
// again through one mirror, through two, through three, each further away along the
// line of sight, a little darker and greener, with the metal frames where the mirrors
// meet running off to a vanishing point. It replaced a flat tiling of the stage (each
// cell the same size, flipped), which looked like wallpaper, not a room: in a real
// mirror room the reflections recede in perspective and change as you turn your head.
//   walls 6: walls, floor and ceiling are all mirrors.
//   walls 4: the four walls only.
//   walls 2: two facing mirrors, left and right.
// Dragging turns your view (look) or the device (state.camera, the same turn the plain
// stage uses, so a device turned in the room stays turned outside it).
const room = { enabled: false, walls: 6, size: 0.5, drag: "look", view: { yaw: 0, pitch: 0 } };
const roomFloor = -1.75;
// How many scene copies one frame can afford, learned from how long the last frames took:
// four lanes of rings cost almost nothing, 64 lanes of traces cost a lot, and dropping
// the farthest (and darkest) reflections first is what the eye misses least.
const roomBudget = { allowed: 24, images: 0, drawn: [], last: 0 };

function roomBox() {
  const half = 4.5 + 4 * room.size;
  return { halfX: half, halfZ: half, floor: roomFloor, ceiling: 3.6 };
}

// The position of a point after `n` reflections between two parallel mirrors at lo and
// hi: even counts are the room shifted whole, odd ones are flipped across the nearer
// mirror first.
function mirrorAxis(value, n, lo, hi) {
  const span = hi - lo;
  if (n % 2 === 0) return value + n * span;
  return n > 0 ? 2 * hi - value + (n - 1) * span : 2 * lo - value + (n + 1) * span;
}

function roomCamera() {
  const box = roomBox();
  const eye = [0, 0.35, -box.halfZ + 1.2];
  const yaw = room.view.yaw;
  const pitch = room.view.pitch;
  const focal = scale * 4.2;
  const yc = Math.cos(yaw), ys = Math.sin(yaw), pc = Math.cos(pitch), ps = Math.sin(pitch);
  const toCamera = ([x, y, z]) => {
    const rx = x - eye[0], ry = y - eye[1], rz = z - eye[2];
    const cx = rx * yc - rz * ys;
    const cz0 = rx * ys + rz * yc;
    return [cx, ry * pc + cz0 * ps, cz0 * pc - ry * ps];
  };
  const toScreen = ([x, y, z]) => {
    const near = Math.max(z, 0.08);
    const k = focal / near;
    return { x: width / 2 + x * k, y: height * 0.5 - y * k, depth: z, scale: Math.min(k, scale * 6) };
  };
  return { box, eye, focal, toCamera, toScreen };
}

function deviceTurn() {
  const yc = Math.cos(state.camera.yaw), ys = Math.sin(state.camera.yaw);
  const pc = Math.cos(state.camera.pitch), ps = Math.sin(state.camera.pitch);
  return ([x, y, z]) => {
    const horizontal = x * yc - z * ys;
    const depth = x * ys + z * yc;
    return [horizontal, y * pc + depth * ps, depth * pc - y * ps];
  };
}

function roomImages(walls) {
  const reach = walls === 2 ? 6 : walls === 4 ? 4 : 3;
  const images = [];
  for (let i = -reach; i <= reach; i++) {
    for (let j = walls === 6 ? -reach : 0; j <= (walls === 6 ? reach : 0); j++) {
      for (let k = walls === 2 ? 0 : -reach; k <= (walls === 2 ? 0 : reach); k++) {
        const bounces = Math.abs(i) + Math.abs(j) + Math.abs(k);
        if (bounces <= reach) images.push({ i, j, k, bounces });
      }
    }
  }
  return images;
}

// The metal frames where mirrors meet, and their reflections: every edge of every
// reflected room, out to a few rooms away, fading with distance.
function drawRoomFrames(target, camera, walls) {
  const { box, toCamera, toScreen } = camera;
  const reachX = 3;
  const reachZ = walls === 2 ? 0 : 3;
  const reachY = walls === 6 ? 2 : 0;
  const spanX = 2 * box.halfX, spanZ = 2 * box.halfZ, spanY = box.ceiling - box.floor;
  const xs = [], zs = [], ys = [];
  for (let i = -reachX; i <= reachX + 1; i++) xs.push(-box.halfX + i * spanX);
  for (let k = -reachZ; k <= reachZ + 1; k++) zs.push(-box.halfZ + k * spanZ);
  for (let j = -reachY; j <= reachY + 1; j++) ys.push(box.floor + j * spanY);
  const buckets = Array.from({ length: 6 }, () => new Path2D());
  const segment = (a, b) => {
    let p = toCamera(a), q = toCamera(b);
    const near = 0.12;
    if (p[2] < near && q[2] < near) return;
    if (p[2] < near || q[2] < near) {
      const t = (near - p[2]) / (q[2] - p[2]);
      const cut = p.map((value, axis) => value + (q[axis] - value) * t);
      if (p[2] < near) p = cut; else q = cut;
    }
    const distance = Math.hypot(...p.map((value, axis) => (value + q[axis]) / 2));
    const level = Math.min(5, Math.floor(distance / 9));
    const sp = toScreen(p), sq = toScreen(q);
    buckets[level].moveTo(sp.x, sp.y);
    buckets[level].lineTo(sq.x, sq.y);
  };
  const zEnds = walls === 2 ? [-box.halfZ, box.halfZ] : [zs[0], zs[zs.length - 1]];
  const xEnds = [xs[0], xs[xs.length - 1]];
  const yEnds = walls === 6 ? [ys[0], ys[ys.length - 1]] : [box.floor, box.ceiling];
  const zCuts = walls === 2 ? zEnds : zs;
  const yCuts = walls === 6 ? ys : yEnds;
  // Runs along each axis, split at every room so each piece fades on its own.
  for (const x of xs) for (const y of yCuts) {
    for (let n = 0; n + 1 < zCuts.length; n++) segment([x, y, zCuts[n]], [x, y, zCuts[n + 1]]);
  }
  for (const z of zCuts) for (const y of yCuts) {
    for (let n = 0; n + 1 < xs.length; n++) segment([xs[n], y, z], [xs[n + 1], y, z]);
  }
  for (const x of xs) for (const z of zCuts) {
    for (let n = 0; n + 1 < yCuts.length; n++) segment([x, yCuts[n], z], [x, yCuts[n + 1], z]);
  }
  buckets.forEach((frames, level) => {
    target.strokeStyle = `rgba(196, 212, 222, ${0.6 * 0.6 ** level})`;
    target.lineWidth = level ? 1 : 2.2;
    target.stroke(frames);
  });
}

// Draw the room into the scene layer: the dark glass, the frames, then every visible
// reflection of the device from the farthest to the nearest, with a sheet of shade laid
// over everything drawn so far after each bounce count, so a copy seen through n mirrors
// ends up with 0.86^n of its light. The scene views keep their own geometry caches per
// copy (cacheSlot), keyed on the room camera too (cacheRevision).
function drawMirrorRoom(target, drawScene) {
  const camera = roomCamera();
  const { box, toCamera, toScreen } = camera;
  const walls = room.walls;
  const turn = deviceTurn();
  const glass = target.createLinearGradient(0, 0, 0, height);
  glass.addColorStop(0, "#070a10");
  glass.addColorStop(0.5, "#0b1016");
  glass.addColorStop(1, "#05070b");
  target.fillStyle = glass;
  target.fillRect(0, 0, width, height);

  const reach = 4.8;
  const revision = ["room", width, height, room.view.yaw, room.view.pitch, box.halfX, walls].join("/");
  const visible = [];
  for (const image of roomImages(walls)) {
    const centre = [
      mirrorAxis(0, image.i, -box.halfX, box.halfX),
      walls === 6 ? mirrorAxis(0, image.j, box.floor, box.ceiling) : 0,
      mirrorAxis(0, image.k, -box.halfZ, box.halfZ),
    ];
    const seen = toCamera(centre);
    if (seen[2] < -reach) continue;
    const margin = reach * camera.focal;
    if (seen[2] > 0 && (Math.abs(seen[0]) * camera.focal - margin > seen[2] * width / 2
      || Math.abs(seen[1]) * camera.focal - margin > seen[2] * height / 2)) continue;
    visible.push({ ...image, distance: Math.hypot(...seen) });
  }
  visible.sort((a, b) => a.distance - b.distance);
  const allowed = Math.round(roomBudget.allowed);
  const drawn = visible.slice(0, allowed).sort((a, b) => b.bounces - a.bounces || b.distance - a.distance);
  roomBudget.images = drawn.length;
  roomBudget.drawn = drawn;

  drawRoomFrames(target, camera, walls);
  let group = drawn[0]?.bounces ?? 0;
  for (const image of drawn) {
    while (group > image.bounces) {
      shadeRoom(target);
      group--;
    }
    const place = (point) => {
      const [x, y, z] = turn(point);
      return toScreen(toCamera([
        mirrorAxis(x, image.i, -box.halfX, box.halfX),
        walls === 6 ? mirrorAxis(y, image.j, box.floor, box.ceiling) : y,
        mirrorAxis(z, image.k, -box.halfZ, box.halfZ),
      ]));
    };
    place.cacheSlot = `room-${image.i}-${image.j}-${image.k}`;
    place.cacheRevision = revision;
    target.save();
    drawScene(place);
    target.restore();
  }
  while (group > 0) {
    shadeRoom(target);
    group--;
  }
}

// Called with the time from the start of the room to the stage drawn, and once more
// through the gap between frames: the 2D canvas defers its drawing (on a phone, to the
// GPU), so timing only the scene calls saw a fraction of the cost and let 64 lanes of
// traces run at 300 ms a frame. A slow frame cuts the copies in proportion (at least a
// fifth); easy ones add half a copy back.
function learnRoomCost(ms, now = performance.now()) {
  const gap = now - roomBudget.last;
  roomBudget.last = now;
  const between = gap < 120 ? gap : 0;
  // The gap allows for a phone in Low Power Mode, held to 30 frames a second.
  const slowest = Math.max(ms, between > 40 ? between : 0);
  if (slowest > 22) {
    const cut = Math.min(0.8, Math.max(0.15, 16 / slowest));
    roomBudget.allowed = Math.max(1, Math.min(roomBudget.allowed, roomBudget.images) * cut);
  }
  else if (ms < 12 && between < 36) roomBudget.allowed = Math.min(140, roomBudget.allowed + 0.5);
}

function shadeRoom(target) {
  // Mirror glass keeps about 86% of the light and tints it slightly green.
  target.fillStyle = "rgba(4, 13, 12, 0.14)";
  target.fillRect(0, 0, width, height);
}

function turnRoomView(dx, dy) {
  room.view.yaw = mod(room.view.yaw + dx + Math.PI, TAU) - Math.PI;
  room.view.pitch = Math.min(1.3, Math.max(-1.3, room.view.pitch + dy));
  frameDirty = true;
}

// A phone has no Shift key: there the hint names only what a drag does, and the
// "Drag turns" menu is the switch.
function roomHint() {
  const shift = !matchMedia("(pointer: coarse)").matches;
  return room.drag === "look"
    ? "Drag to look around" + (shift ? " · Shift turns the device" : "")
    : "Drag to turn the device" + (shift ? " · Shift looks around" : "");
}

function syncMirrorControls() {
  $("#kaleido-toggle").setAttribute("aria-pressed", String(lens.enabled));
  $("#lens-options").hidden = !lens.enabled;
  $("#room-toggle").setAttribute("aria-pressed", String(room.enabled));
  $("#room-options").hidden = !room.enabled;
  $("#view-guide-room").hidden = !room.enabled;
  $("#room-drag").value = room.drag;
  $("#scene-hint").textContent = lens.enabled ? "Drag to move the lens"
    : room.enabled ? roomHint()
    : "Drag to rotate";
  canvas.setAttribute("aria-label", lens.enabled
    ? "Move the kaleidoscope lens using the arrow keys. Hold Shift to rotate the scene."
    : "Rotate the visualization using the arrow keys.");
}

function setupMirrorControls() {
  $("#kaleido-toggle").addEventListener("click", () => {
    lens.enabled = !lens.enabled;
    syncMirrorControls();
    frameDirty = true;
  });
  $("#lens-folds").addEventListener("change", (event) => {
    lens.folds = Number(event.target.value);
    frameDirty = true;
  });
  $("#lens-angle").addEventListener("input", (event) => {
    lens.angle = Number(event.target.value);
    event.target.style.setProperty("--fill", (lens.angle + 90) / 1.8 + "%");
    frameDirty = true;
  });
  $("#room-toggle").addEventListener("click", () => {
    room.enabled = !room.enabled;
    syncMirrorControls();
    frameDirty = true;
  });
  $("#room-drag").addEventListener("change", (event) => {
    room.drag = event.target.value;
    syncMirrorControls();
  });
  $("#room-walls").addEventListener("change", (event) => {
    room.walls = Number(event.target.value);
    frameDirty = true;
  });
  $("#room-size").addEventListener("input", (event) => {
    room.size = Number(event.target.value) / 100;
    event.target.style.setProperty("--fill", (Number(event.target.value) - 20) / 0.6 + "%");
    frameDirty = true;
  });
}
