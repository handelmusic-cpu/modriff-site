import { mulberry32 } from './random.js?v=2ff7d3c5';

const vertex = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(2.0 * p - 1.0, 0.0, 1.0);
}`;

const ORBIT = 1024;

// Adjacent pixels in a deep zoom differ by less than one float step, and splitting
// each number across two floats doesn't survive: some drivers (Metal among them)
// optimise the rounding terms away. So the orbit of the centre is computed on the
// CPU in doubles, and each pixel only follows its small distance from that orbit.
const fragment = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D orbits;   // row 0: the centre, row 1: the critical point 0
uniform ivec2 lengths;
uniform vec2 size;
uniform float scale;
uniform int limit;
uniform vec3 main1, second, back;
out vec4 pixel;

void main() {
  vec2 d = (gl_FragCoord.xy - 0.5 * size) * vec2(scale, -scale);
  int row = 0, n = 0, i = 0;
  vec2 ref = texelFetch(orbits, ivec2(0, 0), 0).xy;
  vec2 z = ref + d;
  while (i < limit && dot(z,z) < 16.0) {
    vec2 a = 2.0 * ref + d;
    d = vec2(a.x*d.x - a.y*d.y, a.x*d.y + a.y*d.x);
    ++i;
    ++n;
    ref = texelFetch(orbits, ivec2(n, row), 0).xy;
    z = ref + d;
    // Once the distance outgrows the point itself, the reference no longer helps.
    // The orbit of 0 is a valid one to restart from, with the point as the distance.
    if (n == lengths[row] - 1 || dot(z,z) < dot(d,d)) {
      d = z;
      ref = vec2(0.0);
      n = 0;
      row = 1;
    }
  }
  vec3 col = back;
  if (i < limit) {
    float sm = float(i) + 1.0 - log2(log(length(z)));
    float u = fract(sm * 0.045);
    vec3 hue = u < 0.5 ? mix(mix(back, second, 0.1), second, u * 2.0)
                       : mix(second, main1, (u - 0.5) * 2.0);
    col = mix(back, hue, clamp(sm / 40.0, 0.0, 1.0));
  }
  pixel = vec4(col / 255.0, 1.0);
}`;

function createRenderer(w, h) {
  const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  if (!gl) throw new Error('Julia needs WebGL 2. Try another style or enable graphics acceleration.');
  const program = gl.createProgram();
  for (const [stage, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(stage);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error('Could not initialise the Julia shader. Try another style.');
  }
  gl.useProgram(program);
  gl.disable(gl.DITHER);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG32F, ORBIT, 2);
  const uniforms = {};
  for (const name of ['orbits', 'lengths', 'size', 'scale', 'limit', 'main1', 'second', 'back']) {
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return { gl, canvas, uniforms };
}

// Only the compiled program and drawing surface are reused. No previous pixels
// or camera values enter the next call.
let renderer;
export function julia(ctx, frame, t, { w, h, side, camera, ink }, { seed }) {
  if (!renderer || renderer.gl.isContextLost()) renderer = createRenderer(w, h);
  const { gl, canvas, uniforms: u } = renderer;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const phase = mulberry32(seed)() * Math.PI * 2;
  // The music moves c by a fixed amount on screen, not in the plane. Unscaled, one
  // frame of drift at 1000x replaces the whole picture and a keyed target is lost.
  const reach = 1 / Math.max(1, camera.z);
  const re = -0.745 + reach * (0.03 * Math.cos(t * 0.07 + phase) + 0.01 * frame.hit);
  const im = 0.113 + reach * (0.03 * Math.sin(t * 0.05 + phase) + 0.008 * frame.bass);
  const limit = Math.min(ORBIT - 1, Math.round(136 + 120 * frame.rms + 22 * Math.max(0, Math.log2(camera.z))));
  const orbits = new Float32Array(ORBIT * 4);
  const lengths = [[camera.x * 3, camera.y * 3], [0, 0]].map(([x, y], row) => {
    let n = 0;
    do {
      orbits.set([x, y], 2 * (row * ORBIT + n++));
      [x, y] = [x * x - y * y + re, 2 * x * y + im];
    } while (n < 2 || (n <= limit && x * x + y * y < 1e6));
    return n;
  });
  gl.viewport(0, 0, w, h);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ORBIT, 2, gl.RG, gl.FLOAT, orbits);
  gl.uniform1i(u.orbits, 0);
  gl.uniform2i(u.lengths, ...lengths);
  gl.uniform2f(u.size, w, h);
  gl.uniform1f(u.scale, 3 / (side * camera.z));
  gl.uniform1i(u.limit, limit);
  gl.uniform3f(u.main1, ...ink.a);
  gl.uniform3f(u.second, ...ink.b);
  gl.uniform3f(u.back, ...ink.bg);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  ctx.drawImage(canvas, 0, 0);
}
