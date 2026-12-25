import { BANDS, FPS, WAVE } from './analysis.js?v=913a268c';

// The table an ordinary song gets from analysis, filled in row by row from the microphone.
// Nothing is recorded: only these few hundred numbers per frame are kept, in memory.
const MINUTES = 12;

export function liveTable() {
  const count = MINUTES * 60 * FPS, column = () => new Float32Array(count);
  return {
    live: true, duration: MINUTES * 60, count, fps: FPS, hits: [], peak: column(), rms: column(), hit: column(), bass: column(),
    mids: column(), highs: column(), centroid: column(), left: column(), right: column(), drive: column(),
    spectrum: new Float32Array(count * BANDS), wave: new Float32Array(count * WAVE)
  };
}

export async function listen(context) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
  });
  await context.resume();
  const source = context.createMediaStreamSource(stream), node = context.createAnalyser();
  node.fftSize = 4096;
  node.smoothingTimeConstant = 0;
  source.connect(node);                       // and no further: the room must not hear itself
  return {
    node, stop() { source.disconnect(); for (const track of stream.getTracks()) track.stop(); }
  };
}

// Levels are measured against the last half minute, so a phone across the room and a phone on
// the speaker both use the whole scale. A silent room stays still: the gain has a ceiling.
export function liveWriter(node, table) {
  const { fps } = table, rate = node.context.sampleRate, size = node.fftSize;
  const db = new Float32Array(node.frequencyBinCount), pcm = new Float32Array(size);
  const edge = b => 35 * (Math.min(16000, rate / 2) / 35) ** (b / BANDS);
  const span = Array.from({ length: BANDS }, (_, b) => ({
    hz: edge(b + 0.5), from: Math.floor(edge(b) * size / rate), to: Math.max(Math.floor(edge(b) * size / rate) + 1, Math.ceil(edge(b + 1) * size / rate))
  }));
  const release = Math.exp(-1 / (fps * 0.14)), ease = Math.exp(-1 / (fps * 12));
  let top = 0.02, low = 0.25, high = 0.55, floor = 0, envelope = 0, lastHit = -99, drive = 0, last = -1;

  function row(i) {
    let peak = 0, sum = 0;
    for (const v of pcm) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
    top = Math.max(0.004, peak, top * ease);
    const gain = 0.95 / top;
    table.peak[i] = Math.min(1, peak * gain);
    table.rms[i] = table.left[i] = table.right[i] = Math.min(1, Math.sqrt(sum / size) * gain * 1.6);
    const raw = span.map(({ from, to }) => {
      let most = -200;
      for (let k = from; k < to && k < db.length; k++) most = Math.max(most, db[k]);
      return Math.max(0, 1 + most / 20 / 3.5);
    });
    const sorted = [...raw].sort((a, b) => a - b);
    low += (sorted[Math.floor(BANDS * 0.25)] - low) * (1 - ease ** 3);
    high = Math.max(low + 0.18, sorted[BANDS - 2], high + (low + 0.18 - high) * (1 - ease));
    let weight = 0, moment = 0;
    const regions = { bass: 0, mids: 0, highs: 0 };
    raw.forEach((v, b) => {
      const u = Math.max(0, Math.min(1, (v - low) / (high - low))), hz = span[b].hz, name = hz < 180 ? 'bass' : hz < 2500 ? 'mids' : 'highs';
      table.spectrum[i * BANDS + b] = u;
      regions[name] = Math.max(regions[name], u);
      weight += u * u; moment += u * u * b;
    });
    Object.entries(regions).forEach(([name, v]) => { table[name][i] = v ** 1.4; });
    table.centroid[i] = weight ? moment / weight / (BANDS - 1) : 0;
    const level = raw.slice(0, 14).reduce((a, v) => a + v * v, 0) / 14;
    envelope *= release;
    if (i - lastHit >= fps * 0.18 && level - floor > Math.max(0.02, floor * 0.16) && peak > 0.004) {
      lastHit = i;
      table.hits.push(i);
      envelope = Math.min(1, 0.45 + 5 * (level - floor));
    }
    floor = Math.max(level, floor + (level - floor) * 0.12);
    table.hit[i] = envelope;
    drive += (0.12 + table.bass[i] ** 2 + 0.6 * envelope) / fps;
    table.drive[i] = drive;
    // Like a scope's trigger: begin where the trace crosses zero going up.
    const step = Math.max(1, Math.round(rate / 12000));
    let from = 0;
    while (from < size - WAVE * step - 1 && !(pcm[from] <= 0 && pcm[from + 1] > 0)) from++;
    if (from >= size - WAVE * step - 1) from = 0;
    for (let k = 0; k < WAVE; k++) table.wave[i * WAVE + k] = Math.max(-1, Math.min(1, (pcm[from + k * step] ?? 0) * gain));
  }
  return index => {
    node.getFloatFrequencyData(db);
    node.getFloatTimeDomainData(pcm);
    for (let i = Math.max(last + 1, index - fps); i <= index; i++) row(i);
    last = index;
  };
}
