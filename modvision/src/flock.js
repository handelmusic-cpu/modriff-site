import { mulberry32 } from './random.js?v=2ff7d3c5';

// The flock depends on every earlier frame, so the analysis stores its state every
// two seconds. Any frame is then a short, exactly repeatable run from a checkpoint.
export const BIRDS = 1800;
const SIZE = BIRDS * 4, COLS = 52, ROWS = 32, CELL = 0.04;
const mass = new Float32Array(COLS * ROWS), flowX = new Float32Array(COLS * ROWS), flowY = new Float32Array(COLS * ROWS);
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;

export function startFlock(seed = 7) {
  const random = mulberry32(seed), state = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i += 4) {
    const angle = random() * Math.PI * 2, r = Math.sqrt(random()) * 0.26;
    state[i] = Math.cos(angle) * r * 1.5;
    state[i + 1] = Math.sin(angle) * r - 0.06;
    state[i + 2] = -Math.sin(angle) * 0.25;
    state[i + 3] = Math.cos(angle) * 0.12;
  }
  return state;
}

// Neighbours are read from a shared grid instead of pair by pair, which keeps a
// five-minute song to about a second of work.
export function stepFlock(state, table, index) {
  const dt = 1 / table.fps, t = index * dt;
  const bass = table.bass[index], hit = table.hit[index];
  mass.fill(0); flowX.fill(0); flowY.fill(0);
  const visit = (x, y, use) => {
    const gx = clamp(x / CELL + COLS / 2, 1, COLS - 2.001), gy = clamp(y / CELL + ROWS / 2, 1, ROWS - 2.001);
    const cx = Math.floor(gx), cy = Math.floor(gy), u = gx - cx, v = gy - cy, k = cy * COLS + cx;
    use(k, (1 - u) * (1 - v)); use(k + 1, u * (1 - v));
    use(k + COLS, (1 - u) * v); use(k + COLS + 1, u * v);
  };
  for (let i = 0; i < SIZE; i += 4) {
    visit(state[i], state[i + 1], (k, weight) => {
      mass[k] += weight;
      flowX[k] += weight * state[i + 2];
      flowY[k] += weight * state[i + 3];
    });
  }
  const tx = 0.36 * Math.sin(t * 0.31) + 0.13 * Math.sin(t * 0.83 + 1);
  const ty = -0.07 + 0.1 * Math.sin(t * 0.47 + 2) + 0.05 * Math.sin(t * 1.1);
  const pull = 0.75 + 1.5 * bass;
  for (let i = 0; i < SIZE; i += 4) {
    const x = state[i], y = state[i + 1];
    let vx = state[i + 2], vy = state[i + 3];
    let m = 0, mx = 0, my = 0, gx = 0, gy = 0;
    visit(x, y, (k, weight) => {
      m += mass[k] * weight; mx += flowX[k] * weight; my += flowY[k] * weight;
      gx += (mass[k + 1] - mass[k - 1]) * weight;
      gy += (mass[k + COLS] - mass[k - COLS]) * weight;
    });
    const own = (i * 0.618034) % 1, dx = tx - x, dy = ty - y, r = Math.hypot(dx, dy) + 0.001;
    const swirl = 0.5 * Math.sin(t * 0.23 + own * 1.4);
    const ripple = hit * 3.4 * Math.max(0, Math.sin(r * 24 - t * 9 + own));
    vx += dt * (2.6 * (mx / m - vx) + pull * dx * 2 - dy * swirl * 3 - gx * 0.03 - dx / r * ripple + 0.5 * Math.sin(y * 19 + t * 1.7 + own * 5));
    vy += dt * (2.6 * (my / m - vy) + pull * dy * 3.2 + dx * swirl * 2 - gy * 0.03 - dy / r * ripple + 0.4 * Math.sin(x * 17 - t * 1.3 + own * 5));
    const speed = Math.hypot(vx, vy) || 0.001, wanted = clamp(speed, 0.13, 0.5 + 0.25 * hit) / speed;
    state[i + 2] = vx * wanted;
    state[i + 3] = vy * wanted;
    state[i] = x + state[i + 2] * dt;
    state[i + 1] = y + state[i + 3] * dt;
  }
}

export function flockCheckpoints(table) {
  const every = table.fps * 2, state = startFlock();
  const saved = new Float32Array(Math.ceil(table.count / every) * SIZE);
  for (let i = 0; i < table.count; i++) {
    if (i % every === 0) saved.set(state, i / every * SIZE);
    stepFlock(state, table, i);
  }
  return saved;
}

// Continuing from the last drawn frame only saves work: the steps are the same ones.
let last = { table: null, index: 0, state: null };
export function flockAt(table, index) {
  const every = table.fps * 2, from = Math.floor(index / every) * every;
  if (last.table !== table || last.index > index || last.index < from) {
    last = { table, index: from, state: table.flock.slice(from / every * SIZE, (from / every + 1) * SIZE) };
  }
  while (last.index < index) stepFlock(last.state, table, last.index++);
  return last.state;
}
