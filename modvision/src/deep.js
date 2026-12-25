import { common, drawScene } from './gpu.js?v=d1d671ea';

// Scenes drawn by the GPU. Each is a function of this frame and the 64 steps of history before
// it. Trails and feedback are followed backwards from the pixel, step by step, instead of being
// kept in a buffer, so a seek or an export lands on exactly the picture playback showed.
// Kept apart from `common`, which a vertex shader also uses: that has no pixel position.
const pixels = `
out vec4 pixel;
vec2 place() { return (gl_FragCoord.xy - 0.5 * size) / min(size.x, size.y) / view.z + view.xy; }
`;
const scene = (body, more = {}) => {
  const spec = { fragment: common + pixels + body, ...more };
  return (ctx, frame, t, area, settings) => drawScene(spec, ctx, frame, t, area, settings);
};
const HEAVY = 1920 * 1080;

// Coloured oil between two plates of glass, lit from below.
const oilLamp = scene(`
void main() {
  vec2 p = place(), q = p;
  float t = time * 0.12 + drive * 0.05;
  vec3 col = mix(back, inkC, 0.22 + 0.2 * noise(p * 1.5 - t));
  for (int k = 0; k < 3; k++) {
    float f = float(k);
    vec2 w = p + 0.16 * (1.0 + chaos) * vec2(fbm(p * 1.7 + vec2(t, f * 9.0)) - 0.5, fbm(p * 1.7 + vec2(f * 7.0, -t)) - 0.5);
    float field = 0.0;
    for (int i = 0; i < 7; i++) {
      vec3 h = hash3(float(i) + f * 31.0 + seed);
      vec2 c = 0.62 * vec2(sin(t * (0.6 + h.x) + h.y * TAU), cos(t * (0.5 + h.z) + h.x * TAU)) * vec2(1.15, 0.85);
      float r = 0.055 + 0.085 * h.y + 0.10 * band((float(i) + f * 7.0) / 21.0, 0);
      field += r * r / (dot(w - c, w - c) + 0.0015);
    }
    float body = smoothstep(0.92, 1.05, field), rim = smoothstep(0.75, 1.0, field) - smoothstep(1.0, 1.5, field);
    vec3 dye = ink(f / 3.0 + 0.05 * sin(t + f));
    // Bubbles of clear glass in the oil.
    float bubble = smoothstep(0.62, 0.7, noise(w * 9.0 + f * 20.0 + t));
    col = mix(col, dye * (0.62 + 0.5 * smoothstep(1.0, 3.5, field) + 0.35 * beat.x), body * (0.86 - 0.4 * bubble));
    col += rim * dye * 0.35;
    col *= 1.0 - 0.45 * (smoothstep(0.86, 0.97, field) - smoothstep(0.97, 1.08, field));
  }
  col *= 1.0 - 0.6 * smoothstep(0.35, 1.0, length(q));
  pixel = vec4(film(col * (0.95 + 0.25 * beat.w)), 1.0);
}`);

// A tube of mirrors with coloured glass at the end.
const kaleido = scene(`
void main() {
  vec2 p = place();
  float t = time * 0.08 + drive * 0.06, sides = 6.0 + 2.0 * floor(mod(seed, 3.0));
  float r = length(p), a = atan(p.y, p.x) + t * 0.4, wedge = TAU / sides;
  a = abs(mod(a, wedge) - wedge * 0.5);
  vec2 q = r * vec2(cos(a), sin(a)) * (2.6 - 0.35 * beat.x) + vec2(t, 0.35 * sin(t * 0.7));
  vec3 col = vec3(0.0);
  float edge = 1.0;
  for (int k = 0; k < 3; k++) {
    q = abs(q * spin(0.7 + 0.25 * sin(t * 0.31 + float(k)) + 0.2 * chaos * beat.w)) - vec2(0.42, 0.31);
    vec2 cell = floor(q * 1.6), f = fract(q * 1.6);
    float h = hash(cell + float(k) * 13.0 + seed), s = band(h, 0);
    float lead = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
    edge *= smoothstep(0.0, 0.05, lead);
    col += ink(h + float(k) * 0.21 + r * 0.25) * (0.16 + 0.75 * s * s) * (0.5 + 0.7 * f.x * f.y + 0.4 * noise(q * 9.0));
  }
  col *= 0.35 + 0.65 * edge;
  col += ink(0.0) * 0.05 / (r + 0.05) * (0.3 + beat.w);
  col *= smoothstep(1.15, 0.5, r);
  pixel = vec4(film(col * 1.25 + back * 0.5), 1.0);
}`);

// The picture melts outwards into itself. A feedback loop, unrolled: for every pixel, walk back
// through the last 48 steps, undoing one step of the melt each time, and collect the light there.
const meltdown = scene(`
void main() {
  vec2 p = place();
  vec3 col = vec3(0.0);
  float fade = 1.0;
  float mode = mod(floor(time / 9.0) + seed, 4.0), turn = smoothstep(0.0, 1.5, mod(time, 9.0));
  float was = mod(mode + 3.0, 4.0);
  for (int j = 0; j < 48; j++) {
    float t = row(55, j), b = row(48, j), hit = row(51, j), d = row(54, j);
    float r = length(p), a = atan(p.y, p.x), u = fract(a / TAU + 0.25);
    float w = ring(u, j), line = 1e3;
    // Four figures take turns: ring, bar, star and pair of rings.
    for (int k = 0; k < 2; k++) {
      float m = k == 0 ? was : mode, on = k == 0 ? 1.0 - turn : turn, e;
      if (on <= 0.0) continue;
      if (m < 0.5) e = abs(r - 0.2 - 0.05 * b - 0.10 * w);
      else if (m < 1.5) { vec2 q = p * spin(d * 0.35); e = abs(q.y - 0.16 * wave(q.x * 0.9 + 0.5, j)) + max(0.0, abs(q.x) - 0.5); }
      else if (m < 2.5) e = abs(r - 0.16 - 0.07 * b * cos(a * 5.0 + d) - 0.07 * w);
      else e = min(abs(length(p - vec2(0.2, 0.0) * spin(d * 0.5)) - 0.09 - 0.05 * w), abs(length(p + vec2(0.2, 0.0) * spin(d * 0.5)) - 0.09 - 0.05 * w));
      line = min(line, e + 0.02 * (1.0 - on));
    }
    float width = 0.0022 + 0.0016 * hit + float(j) * 0.00018;
    col += ink(t * 0.06 + float(j) * 0.013) * fade * (exp(-line * line / (width * width)) * 0.85 + 0.0011 / (line + 0.012));
    fade *= 0.945;
    // One step of the melt, undone: the picture grew, turned a little and flowed.
    p *= 0.978 - 0.018 * b;
    p *= spin(0.012 * sin(t * 0.37) + 0.02 * hit * sin(d));
    p += (0.0035 + 0.009 * chaos) * vec2(sin(p.y * 9.0 + t * 1.1), cos(p.x * 8.0 - t * 0.9)) * (0.5 + b);
  }
  pixel = vec4(film(col * (0.8 + 0.5 * level) + back * 0.7), 1.0);
}`);

const starfield = scene(`
void main() {
  vec2 p = place();
  p -= 0.10 * vec2(sin(time * 0.11), cos(time * 0.13));
  float a = 0.15 * sin(time * 0.07) + chaos * 0.6 * length(p) * sin(drive * 0.4);
  p *= spin(a);
  float r = length(p) + 1e-4;
  vec2 out1 = p / r, side = vec2(-out1.y, out1.x);
  vec3 col = back * 0.8;
  col += ink(0.35 + 0.2 * fbm(p * 1.5 + time * 0.01)) * 0.22 * pow(fbm(p * 2.2 + vec2(time * 0.015, seed)), 3.0) * (0.6 + beat.x);
  float speed = drive * 0.16;
  for (int k = 0; k < 20; k++) {
    float z = fract(float(k) / 20.0 - speed), near = 1.0 - z;
    vec2 g = p * (0.6 + 13.0 * z), cell = floor(g + float(k) * 17.0);
    for (int n = 0; n < 1; n++) {
      vec3 h = hash3(dot(cell, vec2(127.1, 311.7)) + float(k) * 7.0);
      vec2 d = fract(g) - 0.25 - 0.5 * h.xy;
      // Fast passages and hits stretch each star along its flight.
      float along = dot(d, out1), across = dot(d, side), long1 = 1.0 + (3.0 * beat.x + 9.0 * beat.w) * near * min(1.0, r * 2.5);
      float s = 0.014 + 0.028 * h.z;
      float light = exp(-(across * across + along * along / (long1 * long1)) / (s * s));
      vec3 tint = mix(vec3(1.0), ink(h.z), 0.45);
      col += tint * light * near * near * smoothstep(0.0, 0.15, z) * step(0.45, h.x + 0.4 * h.y) * (0.9 + band(h.z, 0));
    }
  }
  pixel = vec4(film(col * 1.4), 1.0);
}`);

const plasma = scene(`
void main() {
  vec2 p = place() * 3.4;
  float t = time * 0.45 + drive * 0.22;
  // The old machines had fat pixels; a hint of them stays.
  p = mix(p, floor(p * 56.0) / 56.0, 0.75);
  float v = sin(p.x * 1.7 + t) + sin(p.y * 1.9 - t * 0.8) + sin((p.x + p.y) * 1.3 + t * 0.6);
  vec2 c = p + vec2(1.4 * sin(t * 0.33), 1.2 * cos(t * 0.41));
  v += sin(length(c) * (2.6 + 1.2 * beat.x) - t * 1.4) + chaos * 1.6 * sin(p.x * p.y * 1.4 + t);
  v += 0.7 * sin(p.x * 3.1 + 2.0 * sin(p.y * 1.1 + t * 0.5)) * (0.4 + beat.y);
  float u = v * 0.13 + time * 0.03;
  vec3 col = ink(floor(u * 48.0) / 48.0);
  float shade = 0.5 + 0.5 * sin(v * 3.0 + t);
  col *= 0.28 + 0.9 * shade * (0.65 + 0.45 * level + 0.3 * beat.w);
  pixel = vec4(mix(back, col, 0.95), 1.0);
}`);

// A road of light under a striped sun; the hills on both sides are the spectrum driving past.
const nightDrive = scene(`
float hill(float x, float z) {
  int ago = int(clamp(z * 6.0, 0.0, 63.0));
  float edge = smoothstep(0.8, 2.6, abs(x));
  return edge * (0.12 + 0.95 * band(fract(abs(x) * 0.17), ago)) * (0.45 + 0.4 * noise(vec2(x * 1.7, floor(z + drive * 2.4))));
}
void main() {
  vec2 p = place();
  float horizon = 0.02, y = p.y - horizon;
  vec3 col = mix(mix(inkB, inkC, 0.45) * 0.55, back, smoothstep(0.0, 0.5, y));
  vec2 g = p * 42.0;
  vec3 h = hash3(dot(floor(g), vec2(127.1, 311.7)));
  col += step(0.965, h.x) * exp(-dot(fract(g) - 0.5, fract(g) - 0.5) * 60.0) * smoothstep(0.05, 0.4, y) * (0.4 + h.y * beat.z * 1.5);
  vec2 s = p - vec2(0.0, 0.2);
  float R = 0.215 + 0.018 * beat.x + 0.012 * beat.w, sun = smoothstep(0.003, -0.003, length(s) - R);
  float cut = smoothstep(-0.02, 0.02, sin((s.y - time * 0.012) * 145.0) + 0.75 + 4.5 * (s.y / R + 0.15));
  col = mix(col, mix(inkC, inkA, smoothstep(-R, R, s.y)) * 1.15, sun * cut);
  col += inkC * 0.30 * exp(-max(0.0, length(s) - R) * 9.0) * (0.55 + 0.7 * beat.x);
  // March the ground from far to near; the nearest line drawn wins, as on a plotter.
  float eye = 0.62, lit = 0.0, dark = 0.0;
  for (int i = 0; i < 44; i++) {
    float z = 11.0 * pow(1.0 - float(i) / 44.0, 1.7) + 0.55, step1 = fract(drive * 2.4);
    float zz = floor(z * 2.0) / 2.0 - step1 * 0.5 + 0.5;
    if (zz < 0.35) continue;
    float x = p.x * zz * 1.55, top = (hill(x, zz) - eye) / (zz * 1.55), d = y - top, px = 1.0 / (min(size.x, size.y) * view.z);
    if (d < 0.0) { dark = 1.0; lit = 0.0; }
    float fog = exp(-zz * 0.21);
    lit = max(lit, exp(-pow(d / (0.0012 + px * 0.6), 2.0)) * fog + 0.35 * exp(-abs(d) * 90.0) * fog * fog);
  }
  if (y < 0.0 || dark > 0.5) {
    float z = eye / max(0.004, -y) / 1.55, x = p.x * z * 1.55;
    float lane = abs(fract(x * 1.25 + 0.5) - 0.5), w = fwidth(x * 1.25);
    float rail = (1.0 - smoothstep(0.0, 1.0, (lane - 0.012) / max(w, 0.002))) * exp(-z * 0.2) * step(y, 0.0);
    col = mix(col, back * 0.5 + inkB * 0.06, dark > 0.5 || y < 0.0 ? 1.0 : 0.0);
    lit = max(lit, rail * 0.75);
  }
  col += mix(inkB, inkA, 0.35 * beat.w) * lit * (0.95 + 0.8 * beat.x);
  col += inkC * 0.35 * exp(-abs(y) * 60.0);
  pixel = vec4(film(col * 1.15), 1.0);
}`);

// Ink let into still water.
const inkScene = scene(`
void main() {
  vec2 p = place() * 1.7;
  float t = time * 0.05 + drive * 0.055;
  vec2 q = vec2(fbm(p + vec2(0.0, t)), fbm(p + vec2(5.2, 1.3 - t)));
  vec2 r = vec2(fbm(p + (3.2 + 1.6 * chaos) * q + vec2(1.7, 9.2) + 0.6 * t), fbm(p + (3.2 + 1.6 * chaos) * q + vec2(8.3, 2.8) - 0.5 * t));
  float f = fbm(p + (3.0 + 0.7 * beat.x) * r + seed);
  float density = smoothstep(0.30, 0.78, f + 0.10 * beat.x);
  vec3 col = mix(back, ink(0.33 + 0.5 * q.x), smoothstep(0.28, 0.75, length(q)) * 0.8);
  col = mix(col, inkA, smoothstep(0.42, 0.75, r.x) * 0.85);
  col = mix(col, inkC, smoothstep(0.45, 0.8, r.y) * 0.75);
  col *= 0.18 + 1.35 * density * density + 0.4 * f;
  float thread = pow(1.0 - abs(2.0 * fract(f * 7.0) - 1.0), 9.0);
  col += mix(inkA, vec3(1.0), 0.35) * thread * density * (0.12 + 0.55 * beat.z + 0.35 * beat.w);
  pixel = vec4(film(col * (1.1 + 0.4 * level)), 1.0);
}`);

const march = `
vec3 lens(vec2 p, vec3 from, vec3 to, float zoom) {
  vec3 f = normalize(to - from), r = normalize(cross(vec3(0, 1, 0), f));
  return normalize(f * zoom + p.x * r + p.y * cross(f, r));
}
float melt(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
`;

const chrome = scene(march + `
vec4 balls[7];
float map(vec3 p) {
  float d = 1e3;
  for (int i = 0; i < 7; i++) d = melt(d, length(p - balls[i].xyz) - balls[i].w, 0.5);
  float ripple = sin(p.x * 7.0 + time) * sin(p.y * 7.0 - time * 1.2) * sin(p.z * 7.0 + drive);
  return d + ripple * (0.012 * beat.y + 0.055 * chaos * (0.3 + beat.w));
}
// A studio made of soft boxes in the song's own colours, for the metal to reflect.
vec3 room(vec3 d) {
  float y = d.y * 0.5 + 0.5;
  vec3 c = mix(back * 0.6, mix(back, inkB, 0.55), smoothstep(0.25, 1.0, y));
  c += inkA * 1.5 * smoothstep(0.10, 0.02, abs(d.y - 0.32 - 0.12 * sin(atan(d.x, d.z) * 2.0 + time * 0.2)));
  c += inkC * 1.1 * smoothstep(0.16, 0.0, abs(d.y + 0.28));
  c += vec3(1.0) * 1.6 * smoothstep(0.93, 0.97, dot(d, normalize(vec3(0.5, 0.75, -0.45))));
  c += inkB * 0.9 * smoothstep(0.72, 0.9, dot(d, normalize(vec3(-0.85, 0.15, -0.3))));
  return c;
}
void main() {
  vec2 p = place();
  for (int i = 0; i < 7; i++) {
    vec3 h = hash3(float(i) * 3.7 + seed + 1.0);
    float t = drive * 0.22 + time * 0.12, s = band(float(i) / 8.0, 0);
    balls[i] = vec4((0.70 + 0.40 * beat.w * h.z + 0.30 * s) * vec3(sin(t * (0.7 + h.x) + h.y * TAU), sin(t * (0.6 + h.y) + h.z * TAU), cos(t * (0.5 + h.z) + h.x * TAU)), 0.22 + 0.16 * h.x + 0.13 * s);
  }
  float a = time * 0.1;
  vec3 from = vec3(3.1 * sin(a), 0.5 * sin(time * 0.13), -3.1 * cos(a)), d = lens(p, from, vec3(0.0), 1.35);
  float t = 1.2, near = 1e3;
  bool on = false;
  for (int i = 0; i < 64; i++) {
    float s = map(from + d * t);
    near = min(near, s);
    if (s < 0.0015) { on = true; break; }
    t += s * 0.85;
    if (t > 6.0) break;
  }
  vec3 col = mix(back, room(d) * 0.28, 0.75) * (1.0 - 0.5 * dot(p, p));
  if (on) {
    vec3 q = from + d * t;
    vec2 e = vec2(0.004, -0.004);
    vec3 n = normalize(e.xyy * map(q + e.xyy) + e.yyx * map(q + e.yyx) + e.yxy * map(q + e.yxy) + e.xxx * map(q + e.xxx));
    float edge = pow(1.0 - max(0.0, dot(n, -d)), 4.0);
    col = room(reflect(d, n)) * (0.8 + 0.3 * level) + edge * mix(inkA, vec3(1.0), 0.4) * 0.7;
    col *= 0.55 + 0.45 * smoothstep(-0.9, 0.5, n.y);
  } else col += inkA * 0.10 * exp(-near * 7.0) * (0.6 + beat.w);
  pixel = vec4(film(col), 1.0);
}`, { most: HEAVY });

// Light bent round a hole. Rays are stepped through a pull towards the centre; the disc they
// cross on the way is seen above and below it at once, which is what gives the shape.
const blackHole = scene(march + `
vec3 sky(vec3 d) {
  vec2 g = vec2(atan(d.z, d.x) * 28.0, asin(clamp(d.y, -1.0, 1.0)) * 50.0);
  vec3 h = hash3(dot(floor(g), vec2(127.1, 311.7)) + seed);
  vec2 f = fract(g) - 0.5;
  float star = step(0.86, h.x) * exp(-dot(f, f) * 45.0) * (0.4 + h.y + 1.5 * beat.z * h.z);
  float mist = pow(fbm(d.xy * 2.5 + d.z * 1.7 + 4.0), 3.0);
  return vec3(star) * mix(vec3(1.0), ink(h.z), 0.4) + mix(inkB, inkC, d.y * 0.5 + 0.5) * mist * 0.42 + back * 0.35;
}
void main() {
  vec2 p = place();
  float a = time * 0.05 + seed, tilt = 0.17 + 0.12 * sin(time * 0.07) + 0.25 * chaos * sin(drive * 0.2);
  vec3 from = 8.6 * vec3(cos(tilt) * sin(a), sin(tilt), -cos(tilt) * cos(a)), d = lens(p * spin(0.18), from, vec3(0.0), 1.12), q = from;
  vec3 spin3 = cross(q, d), col = vec3(0.0);
  float pull = dot(spin3, spin3) * 1.5, through = 1.0, inside = 0.0;
  for (int i = 0; i < 130; i++) {
    float r = length(q);
    if (r < 1.0) { inside = 1.0; break; }
    if (r > 11.0 && dot(q, d) > 0.0) break;
    float s = clamp(0.09 * r, 0.03, 0.45);
    vec3 was = q;
    d += -pull * q / pow(r, 5.0) * s;
    q += d * s;
    if (was.y * q.y < 0.0) {
      vec3 c = mix(was, q, was.y / (was.y - q.y));
      float R = length(c.xz);
      if (R > 1.45 && R < 4.6) {
        float turn = atan(c.z, c.x), u = (R - 1.45) / 3.15;
        // The inner edge goes round faster than the outer, so the streaks wind up.
        float swirl = turn + (drive * 1.5 + time * 0.5) * 2.2 / pow(R, 1.5);
        float grain = fbm(vec2(R * 4.5, 0.0) + 1.7 * vec2(cos(swirl), sin(swirl)) * (1.0 + 0.3 * R));
        float heat = (0.35 + 1.25 * grain * grain * 2.0) * (0.55 + 1.5 * band(u * 0.9, int(u * 14.0)));
        float shape = smoothstep(0.0, 0.06, u) * smoothstep(1.0, 0.45, u);
        float toward = 1.0 + 0.45 * dot(normalize(vec3(-c.z, 0.0, c.x)), normalize(d));
        vec3 glow = mix(mix(vec3(1.0), inkA, 0.45), mix(inkA, inkC, u), smoothstep(0.0, 0.35, u));
        float light = heat * shape * toward * toward * (1.0 + 0.6 * beat.w);
        col += through * glow * light * 0.8;
        through *= 1.0 - 0.72 * shape;
      }
    }
  }
  if (inside < 0.5) col += through * sky(normalize(d));
  pixel = vec4(film(col), 1.0);
}`, { most: HEAVY });

// Flight through folded space. The folds are nudged by the bass, so the building itself moves.
const cathedral = scene(march + `
vec2 path(float z) { return vec2(0.55 * sin(z * 0.23), 0.35 * cos(z * 0.19)); }
float tint;
float map(vec3 p) {
  p.xy -= path(p.z);
  float open = 0.36 - max(abs(p.x) * 0.62 + abs(p.y) * 0.52, abs(p.y) * 0.95);
  p.xy *= spin(p.z * 0.06);
  p.z = mod(p.z, 4.0) - 2.0;
  vec3 q = p;
  float s = 1.0;
  tint = 1e3;
  for (int i = 0; i < 6; i++) {
    q = abs(q);
    if (q.x < q.y) q.xy = q.yx;
    if (q.x < q.z) q.xz = q.zx;
    if (q.y < q.z) q.yz = q.zy;
    q.xy *= spin(0.055 * sin(drive * 0.21) + 0.07 * chaos * beat.w);
    float k = 2.05;
    q = q * k - vec3(1.32 + 0.05 * beat.x, 1.02, 0.62) * (k - 1.0);
    if (q.z < -0.31 * (k - 1.0)) q.z += 0.62 * (k - 1.0);
    s *= k;
    tint = min(tint, abs(q.x - 0.5) + 0.6 * abs(q.y - 0.35));
  }
  vec3 b = abs(q) - vec3(0.62, 0.5, 0.42);
  float solid = (length(max(b, 0.0)) + min(max(b.x, max(b.y, b.z)), 0.0)) / s;
  return max(solid, open);
}
void main() {
  vec2 p = place();
  float z = drive * 0.62 + time * 0.12;
  vec3 from = vec3(path(z), z), d = lens(p * spin(0.25 * sin(time * 0.09)), from, vec3(path(z + 1.6), z + 1.6), 0.85);
  float t = 0.02, glow = 0.0;
  int n = 0;
  for (int i = 0; i < 88; i++) {
    float s = map(from + d * t);
    // Light runs down the hall in rings, one for each hit still in memory.
    float back1 = fract((t + z) * 0.25 - drive * 0.5);
    glow += exp(-back1 * 14.0) * 0.006 / (0.02 + abs(s)) * (0.25 + beat.x);
    if (s < 0.0011 * (1.0 + t)) break;
    t += s * 0.8;
    n = i;
    if (t > 11.0) break;
  }
  vec3 col = vec3(0.0);
  if (t < 11.0) {
    vec3 q = from + d * t;
    vec2 e = vec2(0.0018, -0.0018) * (1.0 + t * 0.5);
    map(q);
    float hue = tint;
    vec3 m = normalize(e.xyy * map(q + e.xyy) + e.yyx * map(q + e.yyx) + e.yxy * map(q + e.yxy) + e.xxx * map(q + e.xxx));
    float shade = 1.0 - float(n) / 88.0, face = max(0.0, dot(m, -d)), top = 0.5 + 0.5 * m.y;
    vec2 r = q.xy - path(q.z);
    // Once round the hall is once round the palette, so there is no seam.
    vec3 dye = ink(atan(r.y, r.x) / TAU + 0.11 * q.z + 0.35 * hue);
    float side = max(0.0, dot(m, normalize(vec3(0.5, 0.75, -0.45))));
    vec3 stone = mix(dye, vec3(dot(dye, vec3(0.33))), 0.2);
    col = stone * (0.03 + 0.85 * side * side + 0.20 * face * face + 0.10 * top) * shade * shade * shade;
    col += inkA * pow(face, 24.0) * 0.5 * (0.3 + beat.z);
    int ago = int(clamp(t * 5.0, 0.0, 63.0));
    col += mix(dye, vec3(1.0), 0.25) * smoothstep(0.16, 0.02, hue) * (0.10 + 1.5 * row(51, ago) + 0.5 * band(0.1, ago));
  }
  col = mix(back + inkB * 0.13, col, exp(-t * 0.34)) + inkB * min(glow, 1.0) * 0.5;
  pixel = vec4(film(col * (1.15 + 0.35 * level)), 1.0);
}`, { most: HEAVY * 0.6 });

// Sixty thousand grains that keep forming a new solid. The same grain keeps its number, so one
// shape flows into the next instead of fading.
const GRAINS = 60000;
const swarmPoints = common + `
out vec3 tone;
vec3 solid(float kind, float i, vec3 h) {
  float u = i / ${GRAINS}.0, a = i * 2.3999632;
  if (kind < 0.5) { float y = 1.0 - 2.0 * u, r = sqrt(1.0 - y * y); return 0.72 * vec3(r * cos(a), y, r * sin(a)); }
  if (kind < 1.5) { float b = h.x * TAU, c = h.y * TAU; return vec3((0.5 + 0.2 * cos(c)) * cos(b), 0.2 * sin(c), (0.5 + 0.2 * cos(c)) * sin(b)); }
  if (kind < 2.5) { float b = u * TAU, r = 0.4 + 0.17 * cos(3.0 * b); vec3 o = 0.075 * vec3(cos(h.x * TAU), sin(h.x * TAU), cos(h.y * TAU)); return vec3(r * cos(2.0 * b), 0.26 * sin(3.0 * b), r * sin(2.0 * b)) + o; }
  if (kind < 3.5) { vec3 c = h * 2.0 - 1.0; float f = mod(i, 3.0); if (f < 0.5) c.x = sign(c.x); else if (f < 1.5) c.y = sign(c.y); else c.z = sign(c.z); return 0.42 * c; }
  if (kind < 4.5) { float b = u * TAU * 4.0 + step(0.5, h.x) * 3.14159, y = u * 1.4 - 0.7; float rung = step(0.86, h.y); return vec3(0.3 * cos(b), y, 0.3 * sin(b)) * vec3(mix(1.0, h.z * 2.0 - 1.0, rung), 1.0, mix(1.0, h.z * 2.0 - 1.0, rung)); }
  vec2 g = (h.xy - 0.5) * 1.7; return vec3(g.x, 0.12 * sin(length(g) * 14.0 - time * 3.0) * exp(-length(g)), g.y);
}
void main() {
  float i = float(gl_VertexID);
  vec3 h = hash3(i * 1.37 + 3.0), g = hash3(i * 2.11 + 9.0);
  float beatNo = drive * 0.22 + seed, n = floor(beatNo), u = fract(beatNo);
  float go = smoothstep(0.0, 1.0, clamp((u - 0.3 * g.x) / 0.32, 0.0, 1.0));
  vec3 p = mix(solid(mod(n + 5.0, 6.0), i, h), solid(mod(n, 6.0), i, h), go);
  // Between two shapes the grains wander, and every hit shakes the solid loose for a moment.
  float loose = go * (1.0 - go) * 0.9 + 0.05 * beat.w + chaos * 0.25 * (0.2 + beat.w);
  vec3 drift = vec3(sin(p.y * 7.0 + time + g.x * TAU), sin(p.z * 7.0 + time * 1.1 + g.y * TAU), sin(p.x * 7.0 - time * 0.9 + g.z * TAU));
  p += drift * loose * 0.30;
  float s = band(g.x, 0);
  p *= 0.92 + 0.30 * s * s + 0.12 * beat.x;
  p.xz *= spin(time * 0.22 + drive * 0.06);
  p.yz *= spin(0.45 + 0.2 * sin(time * 0.17));
  float z = p.z + 2.3;
  vec2 q = (p.xy * 1.75 / z - view.xy) * view.z * 2.0 * min(size.x, size.y) / size;
  gl_Position = vec4(q, 0.0, 1.0);
  float k = min(size.x, size.y) / 720.0, want = (2.1 + 2.0 * s) * 2.0 / z * k;
  gl_PointSize = max(1.0, want);
  // A grain smaller than a pixel is drawn dimmer instead, so 360 and 4K look alike.
  float thin = min(1.0, want * want);
  tone = mix(ink(h.y * 0.34 + s * 0.4 + 0.1 * p.y), vec3(1.0), 0.12 * s) * (0.30 + 1.0 * s * s + 0.30 * beat.w) * thin * (0.25 + 0.75 * smoothstep(3.1, 1.6, z));
}`;
const swarm = scene(`
in vec3 tone;
void main() {
  vec2 d = gl_PointCoord * 2.0 - 1.0;
  pixel = vec4(tone * smoothstep(1.0, 0.2, dot(d, d)), 1.0);
}`, { vertex: swarmPoints, points: GRAINS });

export const deepStyles = {
  'Oil Lamp': oilLamp, Kaleido: kaleido, Meltdown: meltdown, Starfield: starfield, Plasma: plasma,
  'Night Drive': nightDrive, Ink: inkScene, Chrome: chrome, Swarm: swarm, 'Black Hole': blackHole, Cathedral: cathedral
};
