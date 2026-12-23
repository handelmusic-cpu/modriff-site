import { keyAtOrBefore } from './camera.js?v=f7997471';

// Which style plays at a frame, and how far it has morphed from the one before.
// A morph never outlasts its own part, so the next change always starts clean.
export function sceneAt(scenes, index, fps) {
  const i = Math.max(0, keyAtOrBefore(scenes, index)), scene = scenes[i];
  const frames = i ? Math.min(Math.round(scene.morph * fps), (scenes[i + 1]?.index ?? Infinity) - scene.index) : 0;
  const u = frames > 0 ? Math.min(1, (index - scene.index + 1) / (frames + 1)) : 1;
  return { i, style: scene.style, from: u < 1 ? scenes[i - 1].style : null, u };
}
