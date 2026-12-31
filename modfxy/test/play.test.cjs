// Drives mõdFXY in Chromium and measures what comes out: every effect must change the sound, and
// letting go must give the song back unchanged.
// Run: python3 -m http.server 8790 --bind 127.0.0.1 (from the site root), then
//      node modfxy/test/play.test.cjs        (URL=… for another copy, SHOTS=dir for pictures)
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://127.0.0.1:8790/modfxy/';
let fails = 0, count = 0;
const ok = (c, m) => { count++; console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, acceptDownloads: true, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
  const p = await c.newPage(), errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto(URL);
  const shot = n => process.env.SHOTS ? p.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }) : null;
  ok(await p.isVisible('#empty'), 'with nothing playing, the pad says what to do');
  await shot('empty');
  // Untouched and silent, the pad must not redraw: a loop that never stopped drained the battery.
  const drawn = ms => p.evaluate(ms => new Promise(done => {
    const P = CanvasRenderingContext2D.prototype, was = P.clearRect; let n = 0;
    P.clearRect = function (...a) { n++; return was.apply(this, a); };
    setTimeout(() => { P.clearRect = was; done(n); }, ms);
  }), ms);
  const still = await drawn(1000);
  ok(still === 0, 'idle, the pad is not redrawn (' + still + ' in a second)');

  // ── The effects, offline: each parameter driven from the pad against the clean song.
  const fx = await p.evaluate(async () => {
    const rate = 44100, secs = 3, n = rate * secs;
    const run = async (x, y, px, py, engaged, flt, mix) => {
      const o = new OfflineAudioContext(2, n, rate), src = o.createBufferSource(), buf = o.createBuffer(2, n, rate);
      for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < n; i++) { const t = i / rate, beat = t % 0.5; d[i] = 0.25 * Math.exp(-beat * 5) * (Math.sin(2 * Math.PI * (ch ? 221 : 220) * (1 + Math.floor(t * 2) % 3 * 0.25) * t) + 0.5 * Math.sin(2 * Math.PI * 3000 * t)); } }
      src.buffer = buf; const input = o.createGain(); src.connect(input);
      const e = ModFxyEngine(o, input, o.destination);
      e.tempo(120);
      e.state({ sends: { main: { rev: 0, dly: 0, drv: 0, lmode: 0, lcut: 1, lres: 0, ldrv: 0, mix: mix == null ? 1 : mix } }, pad: { x, y, targets: ['main'], engaged, tail: false, pos: { x: px, y: py }, flt: flt || 0 }, stat: [], release: 0.4 });
      const full = await e.ready(); await new Promise(r => setTimeout(r, 60)); e.tempo(120);
      src.start(0); const r = await o.startRendering();
      return { full, in: buf, out: r };
    };
    const rms = d => Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length);
    const diff = (a, b2) => { const x = a.getChannelData(0).slice(rate), y = b2.getChannelData(0).slice(rate); return rms(x.map((v, i) => v - y[i])) / rms(x); };
    const clean = await run('cutoff', 'reso', 0.5, 0.5, false);
    const out = { full: clean.full, level: rms(clean.out.getChannelData(0)) / rms(clean.in.getChannelData(0)), each: {}, bad: [] };
    const E = ModFxyEngine(null, null, null), ends = { cutoff: 0.2, lpsweep: 0.2, ladder: 0.3, gate: 0.2, warp: 0.1, pan: 0, dtime: 0.8, reso: 0.9 };
    const partner = { reso: ['cutoff', 0.4], feedback: ['delay', 0.8], dtime: ['delay', 0.8], tremrate: ['tremolo', 1], grainlen: ['grain', 0.4], ladres: ['ladder', 0.4], laddrv: ['ladder', 0.5] };
    for (const k of Object.keys(E.PARAMS)) {
      if (E.PARAMS[k].src) continue;
      const w = partner[k] || ['pan', 0.5], v = ends[k] == null ? 0.8 : ends[k];
      const on = await run(k, w[0], v, w[1], true);
      // A parameter that only shapes another (feedback, rates) is compared with that other one alone.
      const base = partner[k] ? await run(w[0], 'pan', w[1], 0.5, true) : clean;
      out.each[k] = diff(base.out, on.out);
      for (const s of on.out.getChannelData(0)) if (!isFinite(s)) { out.bad.push(k); break; }
    }
    const a = await run('lpsweep', 'pan', 0.35, 0.5, true, 0), l = await run('lpsweep', 'pan', 0.35, 0.5, true, 1), m = await run('lpsweep', 'pan', 0.35, 0.5, true, 2);
    out.ladder = diff(a.out, l.out); out.screamer = diff(l.out, m.out);
    // Against the song itself, a few samples late (the clean path waits for the drive's oversampler).
    const m0 = (await run('cutoff', 'reso', 0.1, 0, true, 0, 0)), x = m0.in.getChannelData(0), y = m0.out.getChannelData(0);
    out.mix0 = 9; for (let lag = 0; lag < 300; lag++) { let e = 0, q = 0; for (let i = rate; i < rate + 8000; i++) { e += (y[i] - x[i - lag]) ** 2; q += x[i - lag] ** 2; } out.mix0 = Math.min(out.mix0, Math.sqrt(e / q)); }
    return out;
  });
  ok(fx.full, 'the buffer effects (stutter, reverse, grain, crush) are running');
  ok(Math.abs(fx.level - 1) < 0.01, 'with nobody touching the pad the song passes at its own level (' + fx.level.toFixed(3) + ')');
  for (const [k, v] of Object.entries(fx.each)) ok(v > 0.05, k + ' changes the sound (' + v.toFixed(2) + ')');
  ok(!fx.bad.length, 'no effect breaks the signal ' + fx.bad);
  ok(fx.ladder > 0.05 && fx.screamer > 0.05, 'the three filters sound different');
  ok(fx.mix0 < 0.02, 'Amount at 0% is the clean song (' + fx.mix0.toFixed(3) + ')');

  // ── The page with a real song: 126 bpm, a kick and an octave bass.
  const song = await p.evaluateHandle(() => {
    const rate = 44100, secs = 24, n = rate * secs, v = new DataView(new ArrayBuffer(44 + n * 2)), t = (a, s) => [...s].forEach((ch, i) => v.setUint8(a + i, ch.charCodeAt(0)));
    t(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); t(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); t(36, 'data'); v.setUint32(40, n * 2, true);
    const beat = 60 / 126;
    for (let i = 0; i < n; i++) { const s = i / rate, k = s % beat, h = (s + beat / 2) % beat; const y = 0.5 * Math.exp(-k * 12) * Math.sin(2 * Math.PI * (50 * k + 6 * (1 - Math.exp(-k * 30)))) + 0.15 * Math.exp(-h * 10) * Math.sin(2 * Math.PI * 110 * s) + 0.05 * Math.sin(2 * Math.PI * 2500 * s); v.setInt16(44 + i * 2, y * 32767, true); }
    return new File([v.buffer], 'My song.wav', { type: 'audio/wav' });
  });
  await p.evaluate(f => window.modFXY.openFile(f), song);
  await p.waitForTimeout(500);
  const st = await p.evaluate(() => ({ playing: modFXY.audio.playing(), bpm: modFXY.state.bpm, name: document.getElementById('song-name').textContent, empty: document.getElementById('empty').hidden }));
  ok(st.playing && st.name === 'My song' && st.empty, 'the song opens and plays');
  ok(Math.abs(st.bpm - 126) <= 1, 'its tempo is found (' + st.bpm + ', made at 126)');
  // High end: energy above 2 kHz at the output, averaged over 600 ms.
  const highs = () => p.evaluate(() => new Promise(res => { const an = modFXY.audio.meter(); an.smoothingTimeConstant = 0; const f = new Float32Array(an.frequencyBinCount), hz = an.context.sampleRate / an.fftSize; let s = 0, n = 0; const t0 = performance.now(); const go = () => { an.getFloatFrequencyData(f); for (let i = Math.ceil(2000 / hz); i < f.length; i++) s += Math.pow(10, f[i] / 10); n++; performance.now() - t0 < 600 ? setTimeout(go, 20) : res(10 * Math.log10(s / n + 1e-12)); }; go(); }));
  const before = await highs(), box = await p.locator('#pad').boundingBox(), cdp = await c.newCDPSession(p);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + box.width * x, y: box.y + box.height * (1 - y), id: 1 }] });
  await touch('touchStart', 0.3, 0.2); await p.waitForTimeout(80); await touch('touchMove', 0.02, 0.02); await p.waitForTimeout(400);
  const held = await highs(); await shot('touch');
  ok(before - held > 20, 'a finger at the left closes the filter (' + (before - held).toFixed(1) + ' dB off the highs)');
  await touch('touchEnd'); await p.waitForTimeout(1500);
  const after = await highs();
  ok(Math.abs(after - before) < 2, 'letting go gives the song back (' + (after - before).toFixed(1) + ' dB)');

  await p.tap('#hold'); await touch('touchStart', 0.1, 0.1); await touch('touchEnd');
  ok(await p.evaluate(() => modFXY.engaged()), 'Hold keeps the effect after the finger lifts');
  await p.tap('#hold'); ok(!await p.evaluate(() => modFXY.engaged()), 'and Hold off lets it go');

  await p.tap('#move'); await touch('touchStart', 0.1, 0.5);
  for (let i = 1; i <= 10; i++) { await touch('touchMove', 0.1 + i * 0.07, 0.5); await p.waitForTimeout(40); }
  await touch('touchEnd'); await p.waitForTimeout(200);
  const xs = []; for (let i = 0; i < 12; i++) { xs.push(await p.evaluate(() => modFXY.pos.x)); await p.waitForTimeout(170); }
  ok(Math.max(...xs) - Math.min(...xs) > 0.3, 'a recorded move loops by itself');
  await p.tap('#loop-move'); ok(!await p.evaluate(() => modFXY.engaged()), 'and stops when told');

  await p.locator('#patch-list .btn', { hasText: 'Dub Delay' }).tap();
  ok(await p.inputValue('#x-axis') === 'delay' && await p.inputValue('#y-axis') === 'feedback', 'a patch sets both directions');
  await p.locator('#save-patch').tap(); ok(await p.locator('.mine').count() === 1, 'a patch can be saved');
  await p.waitForTimeout(300); await p.reload();
  ok(await p.locator('.mine').count() === 1 && await p.inputValue('#x-axis') === 'delay', 'and is there next time');

  // ── Microphone, and going round the effects.
  await p.tap('#mic-on'); await p.waitForFunction(() => modFXY.audio.micLive());
  const peak = () => p.evaluate(() => new Promise(res => { const an = modFXY.audio.meter(), d = new Float32Array(an.fftSize); let m = 0; const t0 = performance.now(); const go = () => { an.getFloatTimeDomainData(d); for (const v of d) m = Math.max(m, Math.abs(v)); performance.now() - t0 < 1500 ? setTimeout(go, 10) : res(m); }; go(); }));
  ok(await peak() > 0.02, 'the microphone is heard');
  await p.tap('#mic-fx'); ok(await peak() > 0.02, 'and still heard with its effects off');
  // ── Recording.
  await p.tap('#record'); await p.waitForTimeout(1200);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.tap('#record')]);
  const data = require('fs').readFileSync(await dl.path()), secs = data.readUInt32LE(40) / 4 / data.readUInt32LE(24);
  let top = 0; for (let i = 44; i < data.length - 1; i += 2) top = Math.max(top, Math.abs(data.readInt16LE(i)));
  ok(/\.wav$/.test(dl.suggestedFilename()) && secs > 0.8 && secs < 3 && top > 300, 'a recording saves as a WAV with sound in it (' + secs.toFixed(1) + ' s)');
  await p.tap('#mic-on'); ok(!await p.evaluate(() => modFXY.audio.micLive()), 'the microphone turns off');
  await p.evaluate(() => window.modFXY.openFile(new File(['not music'], 'x.mp3')));
  ok(/can’t be opened/.test(await p.textContent('#status')), 'a file that is not music says so');

  for (const [w, h] of [[320, 568], [390, 844], [844, 390], [820, 1180], [1280, 800]]) {
    await p.setViewportSize({ width: w, height: h });
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(over <= 0, `${w}×${h}: nothing runs off the side`); await shot(`${w}x${h}`);
  }
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  console.log(fails ? fails + ' FAILED' : 'all ' + count + ' passed'); await b.close(); process.exit(fails ? 1 : 0);
})();
