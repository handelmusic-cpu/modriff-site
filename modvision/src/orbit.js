// The 3D stage. The finished flat picture is a panel standing on a floor. The panel
// itself can spin and lean like an object in your hand, and separately the camera can
// orbit the whole stage, so spinning the visual and walking round it look different:
// the floor and its grid stay put while the panel turns. Depth raises the panel's
// bright parts into relief. At rest the panel exactly fills the frame, so 3D can be
// switched on and off without a jump.
const panelVertex = `#version 300 es
uniform sampler2D picture;
uniform mat4 view, model;
uniform vec2 extent;
uniform float depth;
in vec2 grid;
out vec2 uv;
out float shade;
float height(vec2 p) {
  return dot(textureLod(picture, p, 3.0).rgb, vec3(0.3, 0.5, 0.2));
}
void main() {
  uv = grid;
  float e = 1.0 / 96.0, z = height(grid);
  vec2 slope = vec2(height(grid + vec2(e, 0.0)) - height(grid - vec2(e, 0.0)), height(grid + vec2(0.0, e)) - height(grid - vec2(0.0, e)));
  vec3 normal = normalize(mat3(model) * vec3(-slope * depth / (2.0 * e * 2.0 * extent), 1.0));
  float light = 0.6 + 0.55 * max(0.0, dot(normal, normalize(vec3(-0.4, 0.6, 0.7))));
  shade = mix(1.0, light, min(1.0, depth * 3.0));
  gl_Position = view * model * vec4((grid * 2.0 - 1.0) * extent, z * depth, 1.0);
}`;
const panelFragment = `#version 300 es
precision highp float;
uniform sampler2D picture;
uniform vec3 backdrop;
in vec2 uv;
in float shade;
out vec4 pixel;
void main() {
  vec3 front = texture(picture, uv).rgb * shade;
  // The back of the panel is its housing, with the picture faintly through it.
  vec3 back = mix(backdrop, vec3(1.0), 0.07) + 0.12 * texture(picture, vec2(1.0 - uv.x, uv.y)).rgb;
  pixel = vec4(gl_FrontFacing ? front : back, 1.0);
}`;
const floorVertex = `#version 300 es
uniform mat4 view;
uniform float level;
in vec2 grid;
out vec2 place;
void main() {
  place = (grid * 2.0 - 1.0) * 14.0;
  gl_Position = view * vec4(place.x, level, place.y, 1.0);
}`;
const floorFragment = `#version 300 es
precision highp float;
uniform vec3 backdrop, ink;
uniform vec2 footprint;
in vec2 place;
out vec4 pixel;
void main() {
  vec2 cell = abs(fract(place * 4.0 - 0.5) - 0.5) / fwidth(place * 4.0);
  float line = 1.0 - min(1.0, min(cell.x, cell.y));
  float fade = exp(-dot(place, place) * 0.05);
  float shadow = exp(-dot(place / footprint, place / footprint) * 1.5) * 0.55;
  vec3 floorColour = mix(backdrop, ink, 0.05 * fade) * (1.0 - shadow);
  pixel = vec4(mix(floorColour, ink, line * 0.22 * fade), 1.0);
}`;

function program(gl, vertex, fragment) {
  const made = gl.createProgram();
  for (const [stage, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(stage);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.bindAttribLocation(made, 0, 'grid');
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) return null;
  const uniforms = {};
  for (let i = 0; i < gl.getProgramParameter(made, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(made, i);
    uniforms[name] = gl.getUniformLocation(made, name);
  }
  return { made, uniforms };
}

// A grid of triangle strips, one per row, joined by repeated vertices into one draw.
function mesh(gl, cols, rows) {
  const points = [], order = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) points.push(c / cols, r / rows);
  for (let r = 0; r < rows; r++) {
    if (r) order.push(r * (cols + 1));
    for (let c = 0; c <= cols; c++) order.push(r * (cols + 1) + c, (r + 1) * (cols + 1) + c);
    order.push((r + 1) * (cols + 1) + cols);
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(order), gl.STATIC_DRAW);
  return { vao, count: order.length };
}

let renderer;
function create() {
  const canvas = new OffscreenCanvas(16, 16);
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true, preserveDrawingBuffer: true });
  if (!gl) return { gl: null };
  const panel = program(gl, panelVertex, panelFragment), floor = program(gl, floorVertex, floorFragment);
  if (!panel || !floor) return { gl: null };
  gl.enable(gl.DEPTH_TEST);
  // The grid rows run upward, which winds the panel clockwise as seen from the front.
  gl.frontFace(gl.CW);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return { gl, canvas, panel, floor, panelMesh: mesh(gl, 240, 240), floorMesh: mesh(gl, 1, 1) };
}

const FOV = 40 * Math.PI / 180, radians = Math.PI / 180;
function multiply(A, B) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += A[k * 4 + r] * B[c * 4 + k];
    out[c * 4 + r] = sum;
  }
  return out;
}
// Column-major, as WebGL reads them.
const aroundY = a => [Math.cos(a), 0, -Math.sin(a), 0, 0, 1, 0, 0, Math.sin(a), 0, Math.cos(a), 0, 0, 0, 0, 1];
const aroundX = a => [1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1];
const shift = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

export const flat = ({ spin = 0, lean = 0, yaw = 0, pitch = 0, depth = 0 }) => !spin && !lean && !yaw && !pitch && !depth;

function stage(w, h, { spin = 0, lean = 0, yaw = 0, pitch = 0, depth = 0 }) {
  const side = Math.min(w, h), ex = w / side / 2, ey = h / side / 2;
  // Turned away, the panel would crowd the frame, so the camera steps back a little.
  const turned = Math.max(...[spin, lean, yaw, pitch].map(a => Math.abs(Math.sin(a * radians))));
  const distance = ey / Math.tan(FOV / 2) * (1 + 0.35 * turned) + depth * 0.25;
  const f = 1 / Math.tan(FOV / 2), near = distance * 0.05, far = distance * 12;
  const lens = [f * h / w, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
  // The camera orbits the stage: from above when pitch is positive, round to the
  // right when yaw is positive. The panel spins on its upright axis and leans back.
  const view = [shift(0, 0, -distance), aroundX(pitch * radians), aroundY(-yaw * radians)].reduce(multiply, lens);
  const model = multiply(aroundX(-lean * radians), aroundY(spin * radians));
  return { view, model, ex, ey };
}

const rgb = hex => { const c = parseInt(hex.slice(1), 16); return [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255]; };

export function orbit(ctx, picture, pose, { background, ink }) {
  const { width: w, height: h } = ctx.canvas;
  if (!renderer || renderer.gl?.isContextLost()) renderer = create();
  const { gl, canvas, panel, floor } = renderer;
  if (!gl) {
    // A missing WebGL context must not silently disable animated turns.
    ctx.save();
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    ctx.scale(Math.cos(pose.yaw * Math.PI / 180), Math.cos(pose.pitch * Math.PI / 180));
    ctx.drawImage(picture, -w / 2, -h / 2);
    ctx.restore();
    return;
  }
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  gl.viewport(0, 0, w, h);
  const backdrop = rgb(background);
  gl.clearColor(...backdrop, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const { view, model, ex, ey } = stage(w, h, pose);

  gl.useProgram(floor.made);
  gl.uniformMatrix4fv(floor.uniforms.view, false, view);
  gl.uniform1f(floor.uniforms.level, -ey * 1.12);
  gl.uniform3fv(floor.uniforms.backdrop, backdrop.map(v => v * 1.15 + 0.01));
  gl.uniform3fv(floor.uniforms.ink, rgb(ink));
  gl.uniform2f(floor.uniforms.footprint, ex * 1.1, 0.35 + ex * Math.abs(Math.sin((pose.spin ?? 0) * radians)));
  gl.bindVertexArray(renderer.floorMesh.vao);
  gl.drawElements(gl.TRIANGLE_STRIP, renderer.floorMesh.count, gl.UNSIGNED_INT, 0);

  gl.useProgram(panel.made);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.uniformMatrix4fv(panel.uniforms.view, false, view);
  gl.uniformMatrix4fv(panel.uniforms.model, false, model);
  gl.uniform2f(panel.uniforms.extent, ex, ey);
  gl.uniform1f(panel.uniforms.depth, (pose.depth ?? 0) * 0.35);
  gl.uniform3fv(panel.uniforms.backdrop, backdrop);
  gl.bindVertexArray(renderer.panelMesh.vao);
  gl.drawElements(gl.TRIANGLE_STRIP, renderer.panelMesh.count, gl.UNSIGNED_INT, 0);
  ctx.drawImage(canvas, 0, 0);
}
