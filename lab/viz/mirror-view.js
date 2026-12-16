"use strict";

const radians = Math.PI / 180;

// Off by default: the app opens on the plain scene (the kaleidoscope used to be on at
// first load, which hid what the rings were doing).
const lens = { enabled: false, folds: 6, angle: 0, panX: 0, panY: 0 };

// The mirror room: the stage stands in a small room lined with mirrors, and the
// reflections of reflections repeat without end, each a little darker and greener, as
// in a fitting room with mirrors on every side. It replaced a "hall of mirrors" that
// drew a corridor of shrinking frames; a real mirror room is flat: every reflection is
// the same size, and only the light fades.
//   walls 2: two facing mirrors (left and right), one endless row.
//   walls 4: a mirror box, reflections in every direction.
const room = { enabled: false, walls: 4, size: 0.5 };
const roomCell = document.createElement("canvas");
const roomCellCtx = roomCell.getContext("2d");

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


// Copy one view of the stage (backdrop and scene) into a cell, then lay the cell out in a
// grid where each neighbour is the mirror image of the one beside it: across a vertical
// mirror it flips left to right, across a horizontal one top to bottom. A cell's distance
// from the middle, counted in mirrors, is how many times its light has bounced.
function drawMirrorRoom(target, scene, backdropImage) {
  const dpr = scene.width / width;
  const cellW = width * room.size;
  const cellH = height * room.size;
  const pixelW = Math.max(1, Math.round(cellW * dpr));
  const pixelH = Math.max(1, Math.round(cellH * dpr));
  if (roomCell.width !== pixelW || roomCell.height !== pixelH) {
    roomCell.width = pixelW;
    roomCell.height = pixelH;
  }
  roomCellCtx.setTransform(1, 0, 0, 1, 0, 0);
  roomCellCtx.drawImage(backdropImage, 0, 0, pixelW, pixelH);
  roomCellCtx.drawImage(scene, 0, 0, pixelW, pixelH);

  target.fillStyle = "#04050a";
  target.fillRect(0, 0, width, height);
  const left = (width - cellW) / 2;
  const top = (height - cellH) / 2;
  const across = Math.ceil(left / cellW) + 1;
  const down = room.walls === 4 ? Math.ceil(top / cellH) + 1 : 0;
  for (let row = -down; row <= down; row++) {
    for (let col = -across; col <= across; col++) {
      const x = left + col * cellW;
      const y = top + row * cellH;
      if (x > width || y > height || x + cellW < 0 || y + cellH < 0) continue;
      const flipX = Math.abs(col) % 2 === 1;
      const flipY = Math.abs(row) % 2 === 1;
      target.save();
      target.translate(x + (flipX ? cellW : 0), y + (flipY ? cellH : 0));
      target.scale(flipX ? -1 : 1, flipY ? -1 : 1);
      target.drawImage(roomCell, 0, 0, cellW, cellH);
      target.restore();
      const bounces = Math.abs(col) + Math.abs(row);
      if (bounces) {
        // Mirror glass keeps about 85% of the light and tints it slightly green.
        target.fillStyle = `rgba(3, 12, 10, ${1 - 0.85 ** bounces})`;
        target.fillRect(x, y, cellW, cellH);
      }
    }
  }
  // The edges where two mirrors meet: faint, like the seams of a real mirror room.
  target.strokeStyle = "rgba(170, 200, 210, 0.16)";
  target.lineWidth = 1;
  target.beginPath();
  for (let col = -across; col <= across + 1; col++) {
    const x = Math.round(left + col * cellW) + 0.5;
    target.moveTo(x, room.walls === 4 ? 0 : top);
    target.lineTo(x, room.walls === 4 ? height : top + cellH);
  }
  if (room.walls === 4) {
    for (let row = -down; row <= down + 1; row++) {
      const y = Math.round(top + row * cellH) + 0.5;
      target.moveTo(0, y);
      target.lineTo(width, y);
    }
  }
  target.stroke();
}

function syncMirrorControls() {
  $("#kaleido-toggle").setAttribute("aria-pressed", String(lens.enabled));
  $("#lens-options").hidden = !lens.enabled;
  $("#room-toggle").setAttribute("aria-pressed", String(room.enabled));
  $("#room-options").hidden = !room.enabled;
  $("#view-guide-room").hidden = !room.enabled;
  $("#scene-hint").textContent = lens.enabled ? "Drag to move the lens" : "Drag to rotate";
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
