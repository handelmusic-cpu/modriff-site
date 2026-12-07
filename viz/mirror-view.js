"use strict";

const radians = Math.PI / 180;
const mirrorColors = ["#b46bff", "#2ad4c8", "#ffd23f", "#ff9a3c"];
const mirrorAxes = ["x", "y", "z"];
const mirrorBounds = [4.6, 2.3, 1.8];
let draggedEndpoint;

function limit(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function interpolatePoint(start, end, progress) {
  return start.map((value, axis) => value + (end[axis] - value) * progress);
}

function hallMirrors() {
  return [
    { a: [-1.68, -1.32, -0.25], b: [-1.55, 1.25, 0.15], tilt: -11 },
    { a: [1.68, -1.32, -0.25], b: [1.55, 1.25, 0.15], tilt: 11 },
    { a: [-1.12, -1.02, 0.16], b: [1.12, -1.02, 0.16], tilt: 18 },
    { a: [-1.12, 1.43, 0.11], b: [1.12, 1.43, 0.11], tilt: -17 },
  ];
}

const lens = { enabled: true, folds: 6, angle: 0, panX: 0, panY: 0 };
const hall = {
  enabled: false, defaults: hallMirrors, mirrors: hallMirrors(), count: 3, guides: false, selected: 0, revision: 0, images: null,
};

function activeMirrorRoom() {
  return hall.enabled ? hall : null;
}

function reflectionMatrix(mirror) {
  const [dx, dy, dz] = mirror.b.map((value, axis) => value - mirror.a[axis]);
  const lengthXY = Math.hypot(dx, dy);
  const length = Math.hypot(dx, dy, dz);
  const flatNormal = [-dy / lengthXY, dx / lengthXY, 0];
  const tiltedNormal = [-dx * dz / (lengthXY * length), -dy * dz / (lengthXY * length), lengthXY / length];
  const turn = mirror.tilt * radians + Math.atan2(dz, lengthXY);
  const normal = flatNormal.map((value, axis) => value * Math.cos(turn) + tiltedNormal[axis] * Math.sin(turn));
  const offset = normal.reduce((sum, value, axis) => sum + value * mirror.a[axis], 0);
  return normal.map((component, row) => [
    ...normal.map((other, column) => (row === column ? 1 : 0) - 2 * component * other),
    2 * offset * component,
  ]);
}

function reflectPoint(matrix, [x, y, z]) {
  return matrix.map(([a, b, c, offset]) => a * x + b * y + c * z + offset);
}

function hallReflectionPlanes() {
  if (hall.images?.revision !== hall.revision) {
    hall.images = { revision: hall.revision, planes: hall.mirrors.slice(0, hall.count).map(reflectionMatrix) };
  }
  return hall.images.planes;
}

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

// Successive apertures cover the near reflections and share one vanishing point.
function drawCorridor(target, source, seconds) {
  const vx = width * (0.50 + 0.045 * Math.sin(state.camera.yaw));
  const vy = height * (0.47 + 0.04 * Math.sin(state.camera.pitch));
  target.save();
  target.translate(vx, vy);
  const frame = (factor) => {
    const x = -vx * factor;
    const y = -vy * factor;
    const w = width * factor;
    const h = height * factor;
    const rim = target.createLinearGradient(x, y, x + w, y + h);
    rim.addColorStop(0, "#b58aff");
    rim.addColorStop(0.52, "#3b4987");
    rim.addColorStop(1, "#49e7d2");
    target.strokeStyle = rim;
    target.strokeRect(x, y, w, h);
  };
  for (let depth = 0; depth <= 5; depth++) {
    const factor = 0.64 ** depth;
    if (depth) {
      target.globalAlpha = 0.86;
      target.fillStyle = "#0b1020";
      target.fillRect(-vx * factor, -vy * factor, width * factor, height * factor);
    }
    target.save();
    target.scale(depth % 2 ? -factor : factor, factor);
    target.globalAlpha = 0.84 ** depth;
    target.drawImage(source, depth % 2 ? vx - width : -vx, -vy, width, height);
    target.restore();
    if (depth) {
      target.globalAlpha = 0.72 ** depth * (0.85 + 0.12 * Math.cos(seconds * 0.5));
      target.lineWidth = 1.2;
      frame(factor);
    }
  }
  target.restore();
}

function drawMirrorHall(project, drawScene) {
  const copies = hallReflectionPlanes();
  for (let index = copies.length - 1; index >= 0; index--) {
    const matrix = copies[index];
    const center = project(reflectPoint(matrix, [0, 0, 0]));
    if (center.depth < -8 || center.x < -width || center.x > 2 * width || center.y < -height || center.y > 2 * height) continue;
    const reflected = (point) => {
      const result = project(reflectPoint(matrix, point));
      const behind = result.depth < -10;
      return {
        x: behind ? -width * 4 : result.x,
        y: behind ? -height * 4 : result.y,
        depth: result.depth,
        scale: behind ? 1 : limit(result.scale, 1, scale * 4),
      };
    };
    reflected.cacheSlot = `hall-${index}`;
    reflected.cacheRevision = hall.revision;
    ctx.save();
    ctx.globalAlpha = 0.62;
    drawScene(reflected);
    ctx.restore();
  }
}

function drawMirrorGuides(room, project) {
  if (!room.guides) return;
  const handles = $("#mirror-handles").children;
  const place = (handle, point) => {
    handle.style.left = limit(point.x, 20, width - 20) + "px";
    handle.style.top = limit(point.y, 20, height - 20) + "px";
  };
  room.mirrors.slice(0, room.count).forEach((mirror, index) => {
    const endpoints = [project(mirror.a), project(mirror.b)];
    const tint = mirrorColors[index];
    path(endpoints, tint + "45", index === room.selected ? 7 : 5, stageCtx);
    path(endpoints, tint, index === room.selected ? 1.5 : 1, stageCtx);
    endpoints.forEach((point, end) => {
      place(handles[index * 2 + end], point);
    });
  });
  const center = mirrorMidpoint(room.mirrors[room.selected]);
  place(handles[room.count * 2], project(center));
}

function mirrorPlanePoint(x, y, z) {
  const project = projector();
  const origin = project([0, 0, z]);
  const axisX = project([1, 0, z]);
  const axisY = project([0, 1, z]);
  const u = x - origin.x;
  const v = y - origin.y;
  const column = (axis) => {
    const depth = origin.scale / axis.scale;
    return [(axis.x - origin.x) * depth - u * (depth - 1), (axis.y - origin.y) * depth - v * (depth - 1)];
  };
  const [xx, yx] = column(axisX);
  const [xy, yy] = column(axisY);
  const determinant = xx * yy - xy * yx;
  if (Math.abs(determinant) < scale * scale * 0.035) return null;
  return [(u * yy - v * xy) / determinant, (v * xx - u * yx) / determinant];
}

function mirrorMidpoint(mirror) {
  return interpolatePoint(mirror.a, mirror.b, 0.5);
}

function centerLimit(mirror, axis) {
  const halfSpan = Math.abs(mirror.b[axis] - mirror.a[axis]) / 2;
  return Math.max(0, mirrorBounds[axis] - halfSpan);
}

function handlePoint(room, index, end) {
  const mirror = room.mirrors[index];
  return end === "center" ? mirrorMidpoint(mirror) : mirror[end];
}

function moveEndpoint(room, index, end, point) {
  const mirror = room.mirrors[index];
  const target = point.map((value, axis) => limit(value, -mirrorBounds[axis], mirrorBounds[axis]));
  const other = mirror[end === "a" ? "b" : "a"];
  if (Math.hypot(target[0] - other[0], target[1] - other[1]) < 0.16) return;
  mirror[end] = target;
  room.revision++;
  frameDirty = true;
}

function moveMirrorCenter(room, index, position) {
  const mirror = room.mirrors[index];
  const current = mirrorMidpoint(mirror);
  const shift = position.map((value, axis) => {
    const boundary = centerLimit(mirror, axis);
    return limit(value, -boundary, boundary) - current[axis];
  });
  mirror.a = mirror.a.map((value, axis) => value + shift[axis]);
  mirror.b = mirror.b.map((value, axis) => value + shift[axis]);
  room.revision++;
  frameDirty = true;
}

function moveMirrorHandle(room, index, end, point) {
  if (end === "center") moveMirrorCenter(room, index, point);
  else moveEndpoint(room, index, end, point);
}

function updateMirrorEditor(room) {
  $("#mirror-select").value = room.selected;
  const mirror = room.mirrors[room.selected];
  const center = mirrorMidpoint(mirror);
  mirrorAxes.forEach((axis, index) => {
    const slider = $(`#mirror-${axis}`);
    const boundary = centerLimit(mirror, index);
    slider.min = -boundary;
    slider.max = boundary;
    slider.value = center[index];
    slider.disabled = boundary < 0.0001;
    slider.style.setProperty("--fill", (slider.disabled ? 50 : 50 * (1 + center[index] / boundary)) + "%");
    $(`#mirror-${axis}-value`).textContent = center[index].toFixed(2);
  });
  for (const end of ["a", "b"]) {
    const slider = $(`#mirror-${end}-depth`);
    const depth = mirror[end][2];
    slider.value = depth;
    slider.style.setProperty("--fill", (depth + 1.8) / 3.6 * 100 + "%");
    $(`#mirror-${end}-value`).textContent = depth.toFixed(2);
  }
  const tilt = $("#mirror-tilt");
  tilt.value = mirror.tilt;
  tilt.style.setProperty("--fill", (mirror.tilt + 65) / 130 * 100 + "%");
  $("#mirror-tilt-value").textContent = mirror.tilt + "°";
  const handles = $("#mirror-handles");
  const centerHandle = handles.lastElementChild;
  centerHandle.dataset.mirrorIndex = room.selected;
  centerHandle.style.setProperty("--mirror-color", mirrorColors[room.selected]);
  centerHandle.setAttribute("aria-label", `Move all of mirror ${room.selected + 1}. Use the arrow keys or Shift and the arrow keys for depth.`);
  for (const handle of handles.children) {
    handle.classList.toggle("selected", Number(handle.dataset.mirrorIndex) === room.selected);
  }
}

function createMirrorHandle(index, end) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "mirror-handle";
  button.dataset.mirrorIndex = index;
  button.dataset.mirrorEnd = end;
  button.style.setProperty("--mirror-color", mirrorColors[index]);
  if (end === "center") {
    button.classList.add("mirror-center");
    button.title = "Drag to move the whole mirror";
    button.textContent = "+";
  } else {
    button.setAttribute("aria-label", `Mirror ${index + 1} end ${end.toUpperCase()}. Use the arrow keys to move or Shift and the arrow keys for depth.`);
    button.textContent = `${index + 1}${end.toUpperCase()}`;
  }
  return button;
}

function syncMirrorControls() {
  const room = activeMirrorRoom();
  const active = Boolean(room);
  $("#mirror-options").hidden = !active;
  $("#mirror-3d").hidden = !room?.guides;
  $("#kaleido-toggle").setAttribute("aria-pressed", String(lens.enabled));
  $("#lens-options").hidden = !lens.enabled;
  const editLens = lens.enabled && !room?.guides;
  $("#scene-hint").textContent = room?.guides ? "Drag handles to edit the unfolded scene" : editLens ? "Drag to move lens" : "Drag to rotate";
  canvas.setAttribute("aria-label", editLens ? "Move the kaleidoscope lens using the arrow keys. Hold Shift to rotate the scene." : "Rotate the visualization using the arrow keys.");
  $("#hall-toggle").setAttribute("aria-pressed", String(hall.enabled));
  $("#view-guide-hall").hidden = room !== hall;
  $("#view-guide-mirrors").hidden = !active;
  const handles = $("#mirror-handles");
  handles.hidden = !room?.guides;

  if (!active) {
    draggedEndpoint = undefined;
    handles.replaceChildren();
    return;
  }
  const guides = $("#mirror-guides");
  guides.textContent = room.guides ? "Finish editing" : "Edit mirrors";
  guides.dataset.mirrorsHidden = String(!room.guides);
  $("#mirror-count").value = room.count;
  const mirrorNames = Array.from({ length: room.count }, (_, index) => new Option(`Mirror ${index + 1}`, index));
  $("#mirror-select").replaceChildren(...mirrorNames);

  if (handles.children.length !== room.count * 2 + 1) {
    draggedEndpoint = undefined;
    const endpoints = Array.from({ length: room.count }, (_, index) =>
      [createMirrorHandle(index, "a"), createMirrorHandle(index, "b")],
    ).flat();
    handles.replaceChildren(...endpoints, createMirrorHandle(room.selected, "center"));
  }
  updateMirrorEditor(room);
}

function setupMirrorControls() {
  $("#kaleido-toggle").addEventListener("click", () => {
    lens.enabled = !lens.enabled;
    hall.guides = false;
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
  $("#hall-toggle").addEventListener("click", () => {
    hall.enabled = !hall.enabled;
    hall.guides = false;
    syncMirrorControls();
    frameDirty = true;
  });
  $("#mirror-count").addEventListener("change", (event) => {
    const room = activeMirrorRoom();
    room.count = Number(event.currentTarget.value);
    room.selected = Math.min(room.selected, room.count - 1);
    room.revision++;
    syncMirrorControls();
    frameDirty = true;
  });
  $("#mirror-guides").addEventListener("click", () => {
    const room = activeMirrorRoom();
    room.guides = !room.guides;
    if (!room.guides) draggedEndpoint = undefined;
    syncMirrorControls();
    frameDirty = true;
  });
  $("#mirror-reset").addEventListener("click", () => {
    const room = activeMirrorRoom();
    room.mirrors = room.defaults();
    room.revision++;
    updateMirrorEditor(room);
    frameDirty = true;
  });
  $("#mirror-select").addEventListener("change", (event) => {
    const room = activeMirrorRoom();
    room.selected = Number(event.currentTarget.value);
    updateMirrorEditor(room);
    frameDirty = true;
  });

  mirrorAxes.forEach((axis, index) => {
    $(`#mirror-${axis}`).addEventListener("input", (event) => {
      const room = activeMirrorRoom();
      const position = mirrorMidpoint(room.mirrors[room.selected]);
      position[index] = Number(event.currentTarget.value);
      moveMirrorCenter(room, room.selected, position);
      updateMirrorEditor(room);
    });
  });

  for (const end of ["a", "b"]) {
    $(`#mirror-${end}-depth`).addEventListener("input", (event) => {
      const room = activeMirrorRoom();
      const point = room.mirrors[room.selected][end];
      moveEndpoint(room, room.selected, end, [point[0], point[1], Number(event.currentTarget.value)]);
      updateMirrorEditor(room);
    });
  }
  $("#mirror-tilt").addEventListener("input", (event) => {
    const room = activeMirrorRoom();
    room.mirrors[room.selected].tilt = Number(event.currentTarget.value);
    room.revision++;
    updateMirrorEditor(room);
    frameDirty = true;
  });

  const handles = $("#mirror-handles");
  const pointer = (event, depth) => {
    const bounds = viewport.getBoundingClientRect();
    return mirrorPlanePoint(event.clientX - bounds.left, event.clientY - bounds.top, depth);
  };
  handles.addEventListener("pointerdown", (event) => {
    const handle = event.target.closest(".mirror-handle");
    if (!handle || event.button !== 0 || draggedEndpoint) return;
    const room = activeMirrorRoom();
    const index = Number(handle.dataset.mirrorIndex);
    const end = handle.dataset.mirrorEnd;
    const [x, y, z] = handlePoint(room, index, end);
    const planePoint = pointer(event, z);
    if (!planePoint && !event.shiftKey) return;
    draggedEndpoint = { id: event.pointerId, room, index, end, z, startY: event.clientY, changeDepth: event.shiftKey,
      offsetX: planePoint ? x - planePoint[0] : 0, offsetY: planePoint ? y - planePoint[1] : 0 };
    room.selected = index;
    handle.setPointerCapture(event.pointerId);
    updateMirrorEditor(room);
    frameDirty = true;
  });
  handles.addEventListener("pointermove", (event) => {
    const room = activeMirrorRoom();
    if (event.pointerId !== draggedEndpoint?.id || room !== draggedEndpoint.room) return;
    const { index, end, z, startY, changeDepth, offsetX, offsetY } = draggedEndpoint;
    const [x, y] = handlePoint(room, index, end);
    if (changeDepth) {
      moveMirrorHandle(room, index, end, [x, y, z + (startY - event.clientY) / scale]);
    } else {
      const planePoint = pointer(event, z);
      if (!planePoint) return;
      moveMirrorHandle(room, index, end, [planePoint[0] + offsetX, planePoint[1] + offsetY, z]);
    }
    updateMirrorEditor(room);
  });
  handles.addEventListener("lostpointercapture", () => { draggedEndpoint = undefined; });

  const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  handles.addEventListener("keydown", (event) => {
    const handle = event.target.closest(".mirror-handle");
    const direction = directions[event.key];
    if (!handle || !direction) return;
    event.preventDefault();
    const room = activeMirrorRoom();
    const index = Number(handle.dataset.mirrorIndex);
    const end = handle.dataset.mirrorEnd;
    const [x, y, z] = handlePoint(room, index, end);
    const dx = event.shiftKey ? 0 : direction[0];
    const dy = event.shiftKey ? 0 : direction[1];
    const dz = event.shiftKey ? direction[1] || direction[0] : 0;
    moveMirrorHandle(room, index, end, [x + dx * 0.095, y + dy * 0.095, z + dz * 0.095]);
    room.selected = index;
    updateMirrorEditor(room);
  });
}
