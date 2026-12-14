// Drives the page in Chromium: every sound plays, the pad moves the sound, keys release.
// Run: python3 -m http.server 8790 --bind 127.0.0.1 (from the site root), then
//      node modsinth/test/play.test.cjs
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://127.0.0.1:8790/modsinth/';
const fail = (m) => { console.error('FAIL', m); process.exitCode = 1; };

(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await b.newPage({ viewport: { width: 900, height: 640 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL);
  const cdp = await page.context().newCDPSession(page);

  const keyAt = async (note) => page.evaluate(n => {
    const r = document.querySelector('[data-note="' + n + '"]').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height * 0.8 };
  }, note);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  // Loudness and brightness of what is coming out, over ~300 ms.
  const measure = () => page.evaluate(() => new Promise(res => {
    const e = window.modSinth.engine, an = e.fx.analyser;
    const t = new Float32Array(an.fftSize), f = new Float32Array(an.frequencyBinCount);
    let peak = 0, num = 0, den = 0, k = 0;
    const tick = () => {
      an.getFloatTimeDomainData(t); an.getFloatFrequencyData(f);
      for (const v of t) peak = Math.max(peak, Math.abs(v));
      const hz = e.ctx.sampleRate / 2 / f.length;
      for (let i = 1; i < f.length; i++) { const p = Math.pow(10, f[i] / 10); num += p * i * hz; den += p; }
      if (++k < 18) requestAnimationFrame(tick); else res({ peak, centroid: den ? num / den : 0 });
    };
    tick();
  }));

  // First touch starts the engine.
  const c4 = await keyAt(60);
  await touch('touchStart', [{ x: c4.x, y: c4.y, id: 1 }]);
  await page.waitForFunction(() => window.modSinth.engine.ready, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  let m = await measure();
  console.log('first touch, Warm Keys: peak', m.peak.toFixed(3));
  if (m.peak < 0.01) fail('no sound from the first touch');
  await touch('touchEnd', [{ x: c4.x, y: c4.y, id: 1 }]);
  await page.waitForTimeout(1200);
  if ((await page.evaluate(() => window.modSinth.held.size)) !== 0) fail('note still held after touchEnd');

  // Every sound, one held note each.
  const names = await page.evaluate(() => [...document.querySelectorAll('.snd')].map(b => b.dataset.name));
  for (const n of names) {
    await page.click(`.snd[data-name="${n}"]`);
    await page.waitForTimeout(150);
    const k = await keyAt(n.includes('Bass') ? 48 : 60);
    await touch('touchStart', [{ x: k.x, y: k.y, id: 2 }]);
    await page.waitForTimeout(350);
    m = await measure();
    await touch('touchEnd', [{ x: k.x, y: k.y, id: 2 }]);
    console.log(n.padEnd(14), 'peak', m.peak.toFixed(3));
    if (m.peak < 0.01) fail(n + ': silent');
    if (m.peak > 1.0) fail(n + ': clips');
    await page.waitForTimeout(900);
  }

  // The pad: Tone left vs right on one held note, on a positive and a flipped patch.
  for (const n of ['Saw Bass', 'Soft E-Piano']) {
    await page.click(`.snd[data-name="${n}"]`);
    await page.waitForTimeout(150);
    const k = await keyAt(48);
    const pad = await page.evaluate(() => { const r = document.getElementById('pad').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
    await touch('touchStart', [{ x: k.x, y: k.y, id: 3 }]);
    const res = {};
    for (const side of [0.02, 0.98]) {
      const p = { x: pad.l + pad.w * side, y: pad.t + pad.h * 0.98, id: 4 };
      await touch('touchStart', [{ x: k.x, y: k.y, id: 3 }, p]);
      await touch('touchEnd', [p]);
      await page.waitForTimeout(400);
      res[side] = (await measure()).centroid;
    }
    await touch('touchEnd', [{ x: k.x, y: k.y, id: 3 }]);
    console.log(n.padEnd(14), 'tone left', res[0.02].toFixed(0), 'Hz  right', res[0.98].toFixed(0), 'Hz');
    if (!(res[0.98] > res[0.02] * 1.15)) fail(n + ': right of the pad is not brighter');
    await page.click('#home');
    await page.waitForTimeout(700);
  }

  // A slide across the keys plays each key once and leaves nothing on.
  const a = await keyAt(60), z = await keyAt(67);
  await touch('touchStart', [{ x: a.x, y: a.y, id: 5 }]);
  let seen = new Set();
  for (let i = 0; i <= 20; i++) {
    await touch('touchMove', [{ x: a.x + (z.x - a.x) * i / 20, y: a.y, id: 5 }]);
    (await page.evaluate(() => [...window.modSinth.held])).forEach(n => seen.add(n));
    const h = await page.evaluate(() => window.modSinth.held.size);
    if (h > 1) fail('slide holds ' + h + ' notes at once');
  }
  await touch('touchEnd', [{ x: z.x, y: z.y, id: 5 }]);
  console.log('slide C4→G4 played', [...seen].sort().join(' '));
  if (!seen.has(60) || !seen.has(67)) fail('slide missed its ends');
  if ((await page.evaluate(() => window.modSinth.held.size)) !== 0) fail('note left on after slide');

  // Computer keys.
  await page.keyboard.down('KeyA'); await page.waitForTimeout(100);
  const ka = await page.evaluate(() => [...window.modSinth.held]);
  await page.keyboard.up('KeyA');
  console.log('key A plays', ka.join(' '));
  if (ka.length !== 1) fail('key A');
  if ((await page.evaluate(() => window.modSinth.held.size)) !== 0) fail('key A left on');

  if (errors.length) fail('console errors: ' + errors.join(' | '));
  await page.screenshot({ path: process.env.SHOT || '/tmp/modsinth.png' });
  await b.close();
  console.log(process.exitCode ? 'FAILED' : 'ok');
})();
