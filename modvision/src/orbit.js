// The 3D camera. The finished flat picture becomes the texture of a plane, which the
// camera turns around and tilts over. With depth, the plane is raised by the picture's
// own brightness, so bright shapes stand up as a landscape the camera can fly across.
const vertex = `#version 300 es
uniform sampler2D picture;
uniform mat4 view;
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
  vec3 normal = normalize(vec3(-slope * depth * 2.0 / (2.0 * e * extent), 1.0));
  shade = mix(1.0, 0.55 + 0.6 * max(0.0, dot(normal, normalize(vec3(-0.4, 0.5, 0.8)))), min(1.0, depth * 3.0));
  gl_Position = view * vec4((grid * 2.0 - 1.0) * extent, z * depth, 1.0);
}`;
const fragment = `#version 300 es
precision highp float;
uniform sampler2D picture;
in vec2 uv;
in float shade;
out vec4 pixel;
void main() {
  pixel = vec4(texture(picture, uv).rgb * shade, 1.0);
}`;

let renderer;
function create() {
  const canvas = new OffscreenCanvas(16, 16);
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true, preserveDrawingBuffer: true });
  if (!gl) return { gl: null };
  const program = gl.createProgram();
  for (const [stage, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(stage);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return { gl: null };
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  // A fine grid so raised shapes keep their outline; one strip per row, joined by
  // repeated vertices so the whole plane is a single draw.
  const cols = 240, rows = 240, points = [], order = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) points.push(c / cols, r / rows);
  for (let r = 0; r < rows; r++) {
    if (r) order.push(r * (cols + 1));
    for (let c = 0; c <= cols; c++) order.push(r * (cols + 1) + c, (r + 1) * (cols + 1) + c);
    order.push((r + 1) * (cols + 1) + cols);
  }
  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'grid');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(order), gl.STATIC_DRAW);
  const where = name => gl.getUniformLocation(program, name);
  return { gl, canvas, count: order.length, view: where('view'), extent: where('extent'), depth: where('depth') };
}

const FOV = 40 * Math.PI / 180;
// Column-major perspective times a camera orbiting the plane's centre. At no turn,
// no tilt and no depth the plane exactly fills the frame, so switching 3D on is seamless.
function matrix(w, h, { yaw, pitch, depth }) {
  const halfH = h / Math.min(w, h) / 2, distance = halfH / Math.tan(FOV / 2) * (1 + 0.3 * Math.max(Math.abs(Math.sin(yaw * Math.PI / 180)), Math.abs(Math.sin(pitch * Math.PI / 180)))) + depth * 0.25;
  const f = 1 / Math.tan(FOV / 2), aspect = w / h, near = distance * 0.05, far = distance * 4;
  const P = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
  const a = yaw * Math.PI / 180, b = -pitch * Math.PI / 180;
  const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
  // Turn the plane about its upright axis, tip its top away by the tilt, then set it
  // in front of the camera. Matrices are column-major, as WebGL reads them.
  const turn = [ca, 0, -sa, 0, 0, 1, 0, 0, sa, 0, ca, 0, 0, 0, 0, 1];
  const tip = [1, 0, 0, 0, 0, cb, sb, 0, 0, -sb, cb, 0, 0, 0, 0, 1];
  const move = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -distance, 1];
  return [move, tip, turn].reduce(multiply, P);
}
function multiply(A, B) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += A[k * 4 + r] * B[c * 4 + k];
    out[c * 4 + r] = sum;
  }
  return out;
}

export const flat = ({ yaw = 0, pitch = 0, depth = 0 }) => !yaw && !pitch && !depth;

export function orbit(ctx, picture, pose, background) {
  const { width: w, height: h } = ctx.canvas;
  if (!renderer || renderer.gl?.isContextLost()) renderer = create();
  const { gl, canvas } = renderer;
  if (!gl) {
    ctx.drawImage(picture, 0, 0);
    return;
  }
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  gl.viewport(0, 0, w, h);
  const c = parseInt(background.slice(1), 16);
  gl.clearColor((c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
  gl.generateMipmap(gl.TEXTURE_2D);
  const side = Math.min(w, h);
  gl.uniformMatrix4fv(renderer.view, false, matrix(w, h, pose));
  gl.uniform2f(renderer.extent, w / side / 2, h / side / 2);
  gl.uniform1f(renderer.depth, pose.depth * 0.35);
  gl.drawElements(gl.TRIANGLE_STRIP, renderer.count, gl.UNSIGNED_INT, 0);
  ctx.drawImage(canvas, 0, 0);
}
