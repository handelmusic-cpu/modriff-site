import { LEAN, MIN_ZOOM, TILT, TURN, clamp, zoomAt } from './camera.js?v=f7997471';

// About half a degree per pixel, the feel of mõdPülsär's device: a drag across a
// laptop preview is roughly a full turn.
const DEGREES_PER_PIXEL = 0.52;
const wrap = angle => ((angle + TURN) % (2 * TURN) + 2 * TURN) % (2 * TURN) - TURN;

export function cameraGestures(canvas, { read, write, limit, mode = () => 'spin' }) {
  const pointers = new Map();
  let start, action;

  function point(event) {
    const box = canvas.getBoundingClientRect();
    const side = Math.min(box.width, box.height);
    return {
      x: (event.clientX - box.left - box.width / 2) / side,
      y: (event.clientY - box.top - box.height / 2) / side,
      px: event.clientX, py: event.clientY
    };
  }

  function gesture() {
    const [a, b] = pointers.values();
    if (!b) return { ...a, distance: 1 };
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      px: (a.px + b.px) / 2, py: (a.py + b.py) / 2,
      distance: Math.max(0.001, Math.hypot(a.x - b.x, a.y - b.y))
    };
  }

  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    const view = read();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
    const z = clamp(view.z * Math.exp(-delta * (event.ctrlKey ? 0.012 : 0.002)), MIN_ZOOM, limit());
    write(zoomAt(view, z, point(event)));
  }, { passive: false });

  // A plain drag does what the Drag menu says. Shift orbits the view, Option or the
  // right button moves the picture, and two fingers always pinch and move.
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  canvas.addEventListener('pointerdown', event => {
    if (![0, 2].includes(event.button) || pointers.size >= 2) return;
    if (!pointers.size) action = event.button === 2 || event.altKey ? 'move' : event.shiftKey ? 'orbit' : mode();
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, point(event));
    start = { view: read(), ...gesture() };
  });
  canvas.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, point(event));
    const now = gesture();
    const dx = (now.px - start.px) * DEGREES_PER_PIXEL, dy = (now.py - start.py) * DEGREES_PER_PIXEL;
    const { view } = start;
    // The background image only turns flat in the frame; it has no 3D pose.
    if (pointers.size === 1 && action !== 'move' && 'background' in view) {
      write({ ...view, rotation: (view.rotation ?? 0) + dx });
      return;
    }
    if (pointers.size === 1 && action === 'spin') {
      write({ ...view, spin: wrap((view.spin ?? 0) + dx), lean: clamp((view.lean ?? 0) - dy, -LEAN, LEAN) });
      return;
    }
    if (pointers.size === 1 && action === 'orbit') {
      write({ ...view, yaw: wrap((view.yaw ?? 0) - dx), pitch: clamp((view.pitch ?? 0) + dy, -TILT, TILT) });
      return;
    }
    const z = clamp(view.z * now.distance / start.distance, MIN_ZOOM, limit());
    const next = { ...view, ...zoomAt(view, z, start) };
    next.x += (start.x - now.x) / z;
    next.y += (start.y - now.y) / z;
    write(next);
  });
  canvas.addEventListener('lostpointercapture', event => {
    pointers.delete(event.pointerId);
    if (pointers.size) start = { view: read(), ...gesture() };
  });
}
