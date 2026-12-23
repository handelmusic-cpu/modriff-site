export const MIN_ZOOM = 0.25;
export const maxZoom = style => style === 'Julia' ? 1_000_000 : 8;
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const home = () => ({ z: 1, x: 0, y: 0, spin: 0, lean: 0, yaw: 0, pitch: 0, depth: 0, rotation: 0, opacity: 1 });
export const TURN = 180, TILT = 88, LEAN = 88;
export const POSE = ['spin', 'lean', 'yaw', 'pitch', 'depth'];

const curves = {
  linear: u => u,
  in: u => u * u,
  out: u => 1 - (1 - u) ** 2,
  'in/out': u => u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2,
  hold: () => 0
};

// The cut at the end of a hold belongs to the next key, including on a backward seek.
export function keyAtOrBefore(keys, index) {
  let lo = 0, hi = keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (keys[mid].index <= index) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

export function camera(frameIndex, { keys, view }, style, hit = 0) {
  const limit = maxZoom(style);
  const i = keyAtOrBefore(keys, frameIndex);
  const a = keys[Math.max(0, i)] ?? view;
  const b = i < 0 ? a : (keys[i + 1] ?? a);
  const u = a === b ? 0 : curves[a.ease]((frameIndex - a.index) / (b.index - a.index));
  // Keep the full Julia keys intact when auditioning a style with a shorter lens.
  const start = clamp(a.z, MIN_ZOOM, limit), end = clamp(b.z, MIN_ZOOM, limit);
  const rate = Math.log(end / start);
  // Move the centre with 1/zoom, not with time. Moving it evenly while the zoom is
  // logarithmic would swing the target far out of frame before bringing it back.
  const v = Math.abs(rate) < 1e-9 ? u : Math.expm1(-rate * u) / Math.expm1(-rate);
  return {
    z: Math.min(limit, start * Math.exp(rate * u) * (1 + hit * 0.08)),
    x: a.x + (b.x - a.x) * v,
    y: a.y + (b.y - a.y) * v,
    // The 3D pose moves with the same easing as time, so a turn reads as a steady swing.
    ...Object.fromEntries(POSE.map(k => [k, (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * u])),
    // Keep authored turns unwrapped: 0 → 360 is a spin, not two identical poses.
    rotation: (a.rotation ?? 0) + ((b.rotation ?? 0) - (a.rotation ?? 0)) * u,
    opacity: (a.opacity ?? 1) + ((b.opacity ?? 1) - (a.opacity ?? 1)) * u
  };
}

// Pointer coordinates are in short-side units, independent of display density.
export function zoomAt(view, z, point) {
  const shift = 1 / view.z - 1 / z;
  return { ...view, z, x: view.x + point.x * shift, y: view.y + point.y * shift };
}

export function retime(keys, selected, index, lastFrame, hits) {
  const pos = keys.indexOf(selected);
  const first = pos ? keys[pos - 1].index + 1 : 0;
  const last = keys[pos + 1] ? keys[pos + 1].index - 1 : lastFrame;
  let closest = clamp(index, first, last), distance = Infinity;
  for (const hit of hits) {
    if (hit >= first && hit <= last && Math.abs(hit - index) < distance) {
      distance = Math.abs(hit - index);
      closest = hit;
    }
  }
  selected.index = closest;
  return closest;
}
