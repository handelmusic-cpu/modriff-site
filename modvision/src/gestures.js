import { MIN_ZOOM, clamp, zoomAt } from './camera.js';

export function cameraGestures(canvas, { read, write, limit }) {
  const pointers = new Map();
  let start;

  function point(event) {
    const box = canvas.getBoundingClientRect();
    const side = Math.min(box.width, box.height);
    return {
      x: (event.clientX - box.left - box.width / 2) / side,
      y: (event.clientY - box.top - box.height / 2) / side
    };
  }

  function gesture() {
    const [a, b] = pointers.values();
    if (!b) return { ...a, distance: 1 };
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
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

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, point(event));
    start = { view: read(), ...gesture() };
  });
  canvas.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, point(event));
    const now = gesture();
    const z = clamp(start.view.z * now.distance / start.distance, MIN_ZOOM, limit());
    const view = zoomAt(start.view, z, start);
    view.x += (start.x - now.x) / z;
    view.y += (start.y - now.y) / z;
    write(view);
  });
  canvas.addEventListener('lostpointercapture', event => {
    pointers.delete(event.pointerId);
    if (pointers.size) start = { view: read(), ...gesture() };
  });
}
