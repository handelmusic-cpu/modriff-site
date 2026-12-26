const vertex = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(2.0 * uv - 1.0, 0.0, 1.0);
}`;

// A plain crossfade shows two pictures at once. Here each picture's light is pulled
// towards the other's shapes while it changes over, so one appears to flow into the next.
const fragment = `#version 300 es
precision highp float;
uniform sampler2D before, after;
uniform float u;
uniform vec2 ratio;
in vec2 uv;
out vec4 pixel;
float light(sampler2D s, vec2 p, float lod) {
  return dot(textureLod(s, p, lod).rgb, vec3(0.3, 0.5, 0.2));
}
vec2 slope(sampler2D s, vec2 p) {
  vec2 sum = vec2(0.0);
  for (int k = 0; k < 3; k++) {
    float lod = 4.0 + float(k), e = 0.02 * exp2(float(k));
    vec2 dx = vec2(e, 0.0) * ratio, dy = vec2(0.0, e) * ratio;
    sum += vec2(light(s, p + dx, lod) - light(s, p - dx, lod), light(s, p + dy, lod) - light(s, p - dy, lod));
  }
  return sum;
}
void main() {
  float s = u * u * (3.0 - 2.0 * u);
  vec3 a = texture(before, uv - slope(after, uv) * ratio * 0.34 * s).rgb;
  vec3 b = texture(after, uv - slope(before, uv) * ratio * 0.34 * (1.0 - s)).rgb;
  float lead = clamp(1.5 * (light(after, uv, 4.0) - light(before, uv, 4.0)), -1.0, 1.0);
  float w = clamp(s * 1.6 - 0.3 + 0.3 * lead, 0.0, 1.0);
  pixel = vec4(mix(a, b, w), 1.0);
}`;

let renderer;
function create() {
  const canvas = new OffscreenCanvas(16, 16);
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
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
  gl.disable(gl.DITHER);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  for (const [unit, name] of ['before', 'after'].entries()) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(gl.getUniformLocation(program, name), unit);
  }
  return { gl, canvas, u: gl.getUniformLocation(program, 'u'), ratio: gl.getUniformLocation(program, 'ratio') };
}

export function morph(ctx, before, after, u) {
  const { width: w, height: h } = ctx.canvas;
  if (!renderer || renderer.gl?.isContextLost()) renderer = create();
  const { gl, canvas } = renderer;
  if (!gl) {
    ctx.drawImage(before, 0, 0);
    ctx.globalAlpha = u;
    ctx.drawImage(after, 0, 0);
    ctx.globalAlpha = 1;
    return;
  }
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  gl.viewport(0, 0, w, h);
  for (const [unit, image] of [before, after].entries()) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  const side = Math.min(w, h);
  gl.uniform1f(renderer.u, u);
  gl.uniform2f(renderer.ratio, side / w, side / h);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  ctx.drawImage(canvas, 0, 0);
}
