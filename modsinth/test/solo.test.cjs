// The Solo strip: every note it plays belongs to the key and scale chosen, by touch, by sliding and from the letter
// keys, and none is left on. The notes are counted at the engine, not read off the page.
// Run: python3 -m http.server 8790 --bind 127.0.0.1 (from the site root), then node modsinth/test/solo.test.cjs
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://127.0.0.1:8790/modsinth/';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) fails++; };

(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(URL);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const shot = async (n) => { if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }); };
  const log = () => page.evaluate(() => window.__log.splice(0));
  const strip = () => page.evaluate(() => [...document.querySelectorAll('#solo-keys .sk')].map(e => ({ n: +e.dataset.note, t: e.textContent })));
  const box = (sel) => page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width }; }, sel);
  const inKey = (notes, root, steps) => notes.every(n => steps.includes(((n - root) % 12 + 12) % 12));

  await page.click('#as-solo');
  await page.evaluate(() => window.modSinth.start());
  await page.waitForFunction(() => window.modSinth.cur().eng.ready, null, { timeout: 15000 });
  await page.evaluate(() => {
    window.__log = []; const e = window.modSinth.cur().eng;
    ['noteOn', 'noteOff'].forEach(k => { const f = e[k].bind(e); e[k] = (n, v) => { window.__log.push([k, n]); return f(n, v); }; });
  });
  ok(!(await page.isVisible('#kb')) && await page.isVisible('#solo'), 'the strip takes the piano\'s place');

  await page.selectOption('#solo-key', '9'); await page.selectOption('#solo-scale', 'minor_pent');
  let s = await strip();
  ok(s.length === 21 && inKey(s.map(x => x.n), 9, [0, 3, 5, 7, 10]), 'A minor pentatonic: four octaves of five notes, all in key');
  await page.selectOption('#solo-key', '5'); await page.selectOption('#solo-scale', 'major');
  s = await strip();
  ok(s.slice(0, 7).map(x => x.t.replace(/-?\d+$/, '')).join(' ') === 'F G A B♭ C D E', 'F major is spelled with B♭');

  // Every scale mõdRïff has, in every key: the strip holds its notes and no others.
  const bad = await page.evaluate(() => {
    const out = [], K = document.getElementById('solo-key'), S = document.getElementById('solo-scale');
    for (const o of S.options) for (let k = 0; k < 12; k++) {
      K.value = k; K.dispatchEvent(new Event('change')); S.value = o.value; S.dispatchEvent(new Event('change'));
      const got = [...new Set([...document.querySelectorAll('#solo-keys .sk')].map(e => (+e.dataset.note - k + 120) % 12))].sort((a, b) => a - b).join();
      if (got !== MS.SCALES.scales[o.value].steps.join()) out.push(o.value + '/' + k);
    }
    return { n: S.options.length, out };
  });
  ok(bad.n === 36 && !bad.out.length, bad.n + ' scales in 12 keys ' + bad.out.join(' '));

  // Slide the whole width, drifting above the strip on the way.
  await page.selectOption('#solo-key', '9'); await page.selectOption('#solo-scale', 'minor'); await log();
  const k = await box('#solo-keys'), y = (k.t + k.b) / 2;
  await touch('touchStart', [{ x: k.l + 10, y, id: 1 }]);
  for (let i = 1; i <= 40; i++) { await touch('touchMove', [{ x: k.l + 10 + (k.w - 20) * i / 40, y: i > 15 && i < 25 ? k.t - 40 : y, id: 1 }]); await page.waitForTimeout(12); }
  await shot('phone');
  await touch('touchEnd', []); await page.waitForTimeout(120);
  let l = await log(), on = l.filter(x => x[0] === 'noteOn').map(x => x[1]);
  ok(on.length === 8 && inKey(on, 9, [0, 2, 3, 5, 7, 8, 10]), 'a slide plays each note once, in A minor: ' + on.join(' '));
  ok(l.findIndex(x => x[0] === 'noteOn' && x[1] === on[1]) < l.findIndex(x => x[0] === 'noteOff' && x[1] === on[0]), 'the next note starts before the last one ends');
  ok(await page.evaluate(() => window.modSinth.cur().held.size) === 0 && l.filter(x => x[0] === 'noteOff').length === on.length, 'nothing is left on');

  // Two fingers.
  await touch('touchStart', [{ x: k.l + 10, y, id: 1 }, { x: k.l + k.w / 2, y, id: 2 }]);
  ok(await page.evaluate(() => window.modSinth.cur().held.size) === 2, 'two fingers play two notes');
  await touch('touchEnd', []);

  // The range bar moves along without playing.
  await log(); const r = await box('#solo-range');
  await touch('touchStart', [{ x: r.r - 4, y: r.t + 10, id: 1 }]); await touch('touchEnd', []);
  ok(await page.evaluate(() => { const h = document.getElementById('solo-keys'); return h.scrollWidth - h.clientWidth - h.scrollLeft < 2; }) && !(await log()).length, 'the bar reaches the top octave, silently');

  // Letter keys, and the notes chosen by hand.
  for (const c of ['KeyA', 'KeyS', 'KeyD', 'KeyE']) await page.keyboard.press(c);
  on = (await log()).filter(x => x[0] === 'noteOn').map(x => x[1]);
  ok(on.join() === '45,47,48', 'letter keys play A B C; the key over a half step is silent: ' + on.join());
  await page.click('#solo-notes'); await page.click('#notes-penta');
  s = await strip(); ok(inKey(s.map(x => x.n), 9, [0, 3, 5, 7, 10]), 'Pentatonic keeps five notes of A minor');
  await page.click('#notes-row .btn:nth-child(7)'); await shot('notes'); await page.click('#notes-close');
  s = await strip(); ok(s.some(x => (x.n - 9) % 12 === 6), 'a note added by hand is on the strip');

  await page.waitForTimeout(500); await page.reload();
  ok(await page.isVisible('#solo') && await page.inputValue('#solo-key') === '9' && (await strip()).length === s.length, 'the key, scale and notes come back after a reload');
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(250); await shot('side');
  const fit = await page.evaluate(() => document.getElementById('solo').getBoundingClientRect().bottom <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth);
  ok(fit, 'it fits a phone on its side');
  await page.setViewportSize({ width: 1100, height: 760 }); await page.waitForTimeout(250); await shot('wide');
  await page.click('#as-piano'); ok(await page.isVisible('#kb') && !(await page.isVisible('#solo')), 'and back to the piano');
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  await b.close(); console.log(fails ? 'FAILED ' + fails : 'all ok'); process.exit(fails ? 1 : 0);
})();
