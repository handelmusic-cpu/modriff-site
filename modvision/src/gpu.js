import { BANDS, WAVE } from './analysis.js?v=913a268c';

// One graphics context for every shader scene and for the finish. Browsers allow only a
// handful of contexts, and the page already holds three. Programs are built when first used.
const SPAN = 64, TRAIL = 48;      // the history a scene can look back on, in thirtieths of a second
const COLS = 56;                  // 48 bands, then bass, mids, highs, hit, rms, centroid, drive, seconds

const screen = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(2.0 * p - 1.0, 0.0, 1.0);
}`;

// Shared by every scene. Positions are in short sides from the centre, y up.
export const common = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D waves, spectra;
uniform vec2 size;
uniform vec3 view;            // centre x, centre y, zoom
uniform vec4 beat;            // bass, mids, highs, hit
uniform float time, drive, level, chaos, seed;
uniform vec3 inkA, inkB, inkC, back;
#define TAU 6.2831853
float row(int col, int ago) { return texelFetch(spectra, ivec2(col, clamp(ago, 0, ${SPAN - 1})), 0).r; }
float band(float u, int ago) {
  float x = clamp(u, 0.0, 1.0) * ${BANDS - 1}.0;
  int k = int(x);
  return mix(row(k, ago), row(min(k + 1, ${BANDS - 1}), ago), fract(x));
}
// Round a circle the trace has to meet itself, so its end is eased back into its start.
float wave(float u, int ago) {
  float x = clamp(u, 0.0, 1.0) * ${WAVE - 1}.0;
  int k = int(x), j = clamp(ago, 0, ${TRAIL - 1});
  return mix(texelFetch(waves, ivec2(k, j), 0).r, texelFetch(waves, ivec2(min(k + 1, ${WAVE - 1}), j), 0).r, fract(x));
}
float ring(float turn, int ago) { return mix(wave(turn, ago), wave(0.0, ago), smoothstep(0.85, 1.0, turn)); }
mat2 spin(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 hash3(float n) { vec3 q = fract(vec3(n) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; }
  return v;
}
// The three inks as a loop, so any running number becomes a colour of the song's own palette.
vec3 ink(float u) {
  u = fract(u) * 3.0;
  return u < 1.0 ? mix(inkA, inkB, smoothstep(0.0, 1.0, u)) : u < 2.0 ? mix(inkB, inkC, smoothstep(0.0, 1.0, u - 1.0)) : mix(inkC, inkA, smoothstep(0.0, 1.0, u - 2.0));
}
// Light adds up past white. Folding each channel back on its own washes every colour to pastel, so
// the brightest one is folded, the others keep their share, and only real excess turns white.
vec3 film(vec3 c) {
  c = max(c, 0.0);
  float m = max(c.r, max(c.g, c.b)) + 1e-5, v = 1.0 - exp(-m * 1.35);
  return mix(c / m * v, vec3(v), 0.55 * smoothstep(1.1, 3.2, m));
}
`;

let device;
function open() {
  const canvas = new OffscreenCanvas(16, 16);
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  if (!gl) throw new Error('This style needs WebGL 2. Try another style or enable graphics acceleration.');
  gl.disable(gl.DITHER);
  const made = { gl, canvas, programs: new Map(), history: null };
  // Units 0 and 1 hold the sound, unit 2 the picture being finished.
  for (const [unit, w, h] of [[0, WAVE, TRAIL], [1, COLS, SPAN]]) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [name, value] of [['MIN_FILTER', 'NEAREST'], ['MAG_FILTER', 'NEAREST'], ['WRAP_S', 'CLAMP_TO_EDGE'], ['WRAP_T', 'CLAMP_TO_EDGE']]) {
      gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + name], gl[value]);
    }
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, w, h);
  }
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return made;
}

// The canvas only ever grows. Scenes, tiles and the finish ask for different sizes within
// one frame, and giving each its own size would rebuild the canvas several times a frame.
function start(w, h) {
  if (!device || device.gl.isContextLost()) device = open();
  const { canvas, gl } = device;
  if (canvas.width < w || canvas.height < h) {
    canvas.width = Math.max(canvas.width, w);
    canvas.height = Math.max(canvas.height, h);
  }
  gl.viewport(0, 0, w, h);
  return device;
}
const show = (ctx, w, h, W = w, H = h) => ctx.drawImage(device.canvas, 0, device.canvas.height - h, w, h, 0, 0, W, H);

function use(code, vertex = screen) {
  const { gl, programs } = device;
  let entry = programs.get(code);
  if (!entry) {
    const program = gl.createProgram();
    for (const [stage, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, code]]) {
      const shader = gl.createShader(stage);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Could not start this style. Try another one.');
    const names = new Map();
    programs.set(code, entry = { program, at: name => {
      if (!names.has(name)) names.set(name, gl.getUniformLocation(program, name));
      return names.get(name);
    } });
  }
  gl.useProgram(entry.program);
  return entry.at;
}

// Row 0 is this frame and each row below is a thirtieth of a second earlier, at any frame rate.
const waves = new Float32Array(WAVE * TRAIL), spectra = new Float32Array(COLS * SPAN);
function sound(table, index) {
  const { gl, history } = device;
  if (history?.table === table && history.index === index) return;
  device.history = { table, index };
  waves.fill(0);
  spectra.fill(0);
  for (let k = 0; k < SPAN; k++) {
    const i = Math.max(0, index - Math.round(k * table.fps / 30));
    if (k < TRAIL) waves.set(table.wave.subarray(i * WAVE, (i + 1) * WAVE), k * WAVE);
    spectra.set(table.spectrum.subarray(i * BANDS, (i + 1) * BANDS), k * COLS);
    spectra.set([table.bass[i], table.mids[i], table.highs[i], table.hit[i], table.rms[i], table.centroid[i], table.drive[i], i / table.fps], k * COLS + BANDS);
  }
  gl.activeTexture(gl.TEXTURE0);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WAVE, TRAIL, gl.RED, gl.FLOAT, waves);
  gl.activeTexture(gl.TEXTURE1);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, COLS, SPAN, gl.RED, gl.FLOAT, spectra);
}

const unit = c => c.map(v => v / 255);
export function drawScene({ fragment, vertex, points, most = Infinity }, ctx, frame, t, { w: W, h: H, camera, ink }, settings) {
  // A ray-marched scene at 4K can hold the GPU for so long that the system resets it, so those
  // are drawn at up to `most` pixels and enlarged. Everything else is drawn at full size.
  const shrink = Math.min(1, Math.sqrt(most / (W * H))), w = Math.round(W * shrink), h = Math.round(H * shrink);
  const { gl } = start(w, h);
  sound(frame.table, frame.index);
  const at = use(fragment, vertex);
  gl.uniform1i(at('waves'), 0);
  gl.uniform1i(at('spectra'), 1);
  gl.uniform2f(at('size'), w, h);
  gl.uniform3f(at('view'), camera.x, -camera.y, camera.z);
  gl.uniform4f(at('beat'), frame.bass, frame.mids, frame.highs, frame.hit);
  gl.uniform1f(at('time'), t);
  gl.uniform1f(at('drive'), frame.drive);
  gl.uniform1f(at('level'), frame.rms);
  gl.uniform1f(at('chaos'), settings.chaos ?? 0);
  gl.uniform1f(at('seed'), settings.seed % 997);
  for (const [name, c] of [['inkA', ink.a], ['inkB', ink.b], ['inkC', ink.c], ['back', ink.bg]]) gl.uniform3f(at(name), ...unit(c));
  if (points) {
    gl.clearColor(...unit(ink.bg), 1);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.SCISSOR_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.POINTS, 0, points);
    gl.disable(gl.BLEND);
  } else gl.drawArrays(gl.TRIANGLES, 0, 3);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  show(ctx, w, h, W, H);
  ctx.restore();
}

// ---- The finish: what the whole picture is seen through ----
export const finishes = { Clean: 0, Film: 1, Tube: 2, Lens: 3 };
const finishing = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform vec2 size;
uniform float time, frame, glow, chaos, hit, bass;
uniform int kind;
out vec4 pixel;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 at(vec2 p) { return texture(picture, p).rgb; }
// Small copies of the picture, each read at four points so their square pixels don't show.
vec3 soft(vec2 p, float lod) {
  vec2 e = 0.5 * exp2(lod) / size;
  return 0.25 * (textureLod(picture, p + e * vec2(1, 0.4), lod).rgb + textureLod(picture, p + e * vec2(-0.4, 1), lod).rgb
    + textureLod(picture, p + e * vec2(-1, -0.4), lod).rgb + textureLod(picture, p + e * vec2(0.4, -1), lod).rgb);
}
void main() {
  vec2 uv = gl_FragCoord.xy / size, ratio = size / min(size.x, size.y), c = (uv - 0.5) * ratio;
  float unit = min(size.x, size.y), edge = 1.0;
  if (kind == 1) uv += vec2(hash(vec2(floor(time * 12.0), 3.0)) - 0.5, hash(vec2(floor(time * 12.0), 9.0)) - 0.5) * 0.0035;
  if (kind == 2) {
    vec2 b = uv * 2.0 - 1.0;
    b *= 1.0 + 0.045 * b.yx * b.yx;
    uv = b * 0.5 + 0.5;
    vec2 d = min(uv, 1.0 - uv);
    edge = smoothstep(0.0, 0.006, min(d.x, d.y));
  }
  // Chaos: each hit throws a ripple outwards and, higher up, tears the picture into bands.
  float r = length(c), kick = chaos * (0.15 * bass + hit);
  if (chaos > 0.0) {
    uv += normalize(c + 1e-5) / ratio * sin(r * 22.0 - time * 7.0) * kick * 0.018;
    uv += vec2(sin(uv.y * 9.0 + time * 1.7), cos(uv.x * 8.0 - time * 1.3)) * chaos * 0.012 * (0.4 + bass);
    float strip = floor(uv.y * 26.0), cut = hash(vec2(strip, floor(time * 15.0)));
    uv.x += step(1.0 - 0.45 * max(0.0, chaos - 0.35) * hit, cut) * (hash(vec2(cut, strip)) - 0.5) * 0.28 * chaos;
  }
  float split = (kind == 3 ? 0.0022 + 0.005 * r * r : kind == 2 ? 0.0011 : 0.0) + kick * 0.009;
  vec3 col = split > 0.0 ? vec3(at(uv + c / ratio * split * 2.0).r, at(uv).g, at(uv - c / ratio * split * 2.0).b) : at(uv);
  float light = glow + (kind == 3 ? 0.15 : 0.0);
  if (light > 0.0) {
    float base = log2(unit / 720.0);
    vec3 halo = 0.45 * soft(uv, 2.5 + base) + 0.35 * soft(uv, 4.0 + base) + 0.3 * soft(uv, 5.5 + base);
    halo *= smoothstep(0.03, 0.5, max(halo.r, max(halo.g, halo.b)));
    if (kind == 3) for (int i = -6; i <= 6; i++) halo += textureLod(picture, uv + vec2(float(i) * 0.03, 0.0), 4.0 + base).rgb
      * vec3(0.5, 0.7, 1.0) * exp(-float(i * i) * 0.08) * 0.035;
    halo *= light * (1.0 + 0.5 * hit);
    col = 1.0 - (1.0 - min(col, 1.0)) * exp(-1.6 * halo);
  }
  if (kind == 1) {
    float tick = floor(time * 18.0), y = dot(col, vec3(0.3, 0.59, 0.11));
    col = mix(col, y * vec3(1.12, 0.98, 0.76), 0.42);
    col = col * 0.93 + vec3(0.035, 0.026, 0.016);
    vec2 g = floor(gl_FragCoord.xy / max(1.0, unit / 900.0));
    col += (hash(g + tick * 17.0) - 0.5) * 0.11 * (1.0 - 0.6 * y);
    float x = hash(vec2(tick, 5.0));
    col += (1.0 - smoothstep(0.0, 0.0014, abs(gl_FragCoord.x / size.x - x))) * step(0.72, hash(vec2(tick, 8.0))) * 0.16;
    for (int i = 0; i < 4; i++) {
      vec2 spot = (vec2(hash(vec2(tick, float(i))), hash(vec2(float(i), tick))) - 0.5) * ratio;
      float reach = 0.001 + 0.005 * hash(vec2(tick, float(i) + 40.0));
      col *= 1.0 - 0.7 * (1.0 - smoothstep(reach * 0.5, reach, length(c - spot))) * step(0.6, hash(vec2(float(i) + 70.0, tick)));
    }
    col *= 1.0 - 0.5 * smoothstep(0.35, 0.95, r / length(ratio) * 1.9);
  } else if (kind == 2) {
    // Lines are counted from the picture's height, so they look the same at 720 and at 4K.
    float line = 0.5 + 0.5 * cos(uv.y * 270.0 * 6.2831853 * size.y / unit);
    col *= 0.76 + 0.34 * line;
    int k = int(mod(floor(gl_FragCoord.x / max(1.0, unit / 1080.0)), 3.0));
    col *= vec3(k == 0 ? 1.18 : 0.93, k == 1 ? 1.18 : 0.93, k == 2 ? 1.18 : 0.93);
    col *= (1.0 - 0.35 * smoothstep(0.3, 1.0, r / length(ratio) * 1.9)) * edge;
  } else if (kind == 3) col *= 1.0 - 0.3 * smoothstep(0.35, 1.0, r / length(ratio) * 1.9);
  pixel = vec4(col, 1.0);
}`;

export const plain = ({ finish = 'Clean', glow = 0, chaos = 0 }) => !finishes[finish] && !glow && !chaos;

export function finish(ctx, frame, settings) {
  if (plain(settings)) return;
  const { width: w, height: h } = ctx.canvas;
  let gl;
  // Without a GPU the picture is only left as it was, rather than lost.
  try { ({ gl } = start(w, h)); } catch { return; }
  const at = use(finishing);
  gl.activeTexture(gl.TEXTURE2);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ctx.canvas);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.uniform1i(at('picture'), 2);
  gl.uniform2f(at('size'), w, h);
  gl.uniform1f(at('time'), frame.index / frame.table.fps);
  gl.uniform1f(at('glow'), settings.glow ?? 0);
  gl.uniform1f(at('chaos'), settings.chaos ?? 0);
  gl.uniform1f(at('hit'), frame.hit);
  gl.uniform1f(at('bass'), frame.bass);
  gl.uniform1i(at('kind'), finishes[settings.finish] ?? 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  show(ctx, w, h);
  ctx.restore();
}
