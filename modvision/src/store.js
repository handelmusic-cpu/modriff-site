// Work is kept per song on this device, keyed by its name and length, so reopening
// the same file brings back its edits. The background image isn't kept: it can be large.
const PREFIX = 'modvision:';
const kept = ['title', 'artist', 'seed', 'view', 'keys', 'background', 'punch', 'scenes', 'palette', 'reaction', 'blur', 'dim', 'motion', 'era', 'finish', 'glow', 'chaos'];

export const songKey = (name, duration) => PREFIX + name + ':' + Math.round(duration * 10);

export function save(key, settings, extra) {
  if (!key) return;
  const data = Object.fromEntries(kept.map(k => [k, settings[k]]));
  try {
    localStorage.setItem(key, JSON.stringify({ ...data, ...extra, saved: Date.now() }));
  } catch {
    // Full or blocked storage only costs the convenience; the page keeps working.
  }
}

export function restore(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

export function forget(key) {
  try { localStorage.removeItem(key); } catch {}
}
