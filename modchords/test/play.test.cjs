// Plays mõdChörds in Chromium and measures what comes out.
// Run: python3 -m http.server 8790 --bind 127.0.0.1 (from the site root), then
//      node modchords/test/play.test.cjs        (URL=… for another copy, SHOTS=dir for pictures)
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://127.0.0.1:8790/modchords/';
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, acceptDownloads: true, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
  const p = await c.newPage(), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (/error|warning/.test(m.type())) errors.push(m.text()); });
  await p.goto(URL);
  const shot = n => process.env.SHOTS ? p.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }) : null;
  const loud = () => p.evaluate(async () => { let m = 0; for (let i = 0; i < 8; i++) { m = Math.max(m, ModChordsAudio.rms()); await new Promise(r => setTimeout(r, 40)); } return m; });
  const keyBox = async i => { const x = await p.locator('.ck.w').nth(i).boundingBox(); return [x.x + x.width / 2, x.y + x.height - 15]; };
  await shot('1-open');
  await p.locator('.ck.w').nth(4).click(); await p.waitForFunction(() => ModChordsAudio.ready, null, { timeout: 15000 });
  ok(await loud() > .01, 'a first tap that ends before the engine is up is still heard'); await p.waitForTimeout(1500);
  await p.mouse.move(...await keyBox(0)); await p.mouse.down();
  await p.waitForFunction(() => ModChordsAudio.ready, null, { timeout: 15000 }); await p.waitForTimeout(150);
  ok(!await p.evaluate(() => ModChordsAudio.plain), 'the engine is playing, not the stand-in');
  let r = await loud(); ok(r > .01, 'the first press sounds (' + r.toFixed(3) + ')');
  await p.mouse.move(...await keyBox(3)); await p.waitForTimeout(60);
  ok(await p.textContent('#name') === 'F', 'sliding to another key changes the chord');
  await p.mouse.up(); await p.click('#flavours button:nth-child(5)');
  await p.mouse.move(...await keyBox(1)); await p.mouse.down(); await p.waitForTimeout(80);
  ok(await p.textContent('#name') === 'Dm9', 'a flavour applies to the next chord: ' + await p.textContent('#name'));
  await p.waitForTimeout(500); await shot('2-press');
  await p.mouse.up(); await p.waitForTimeout(2500);
  r = await loud(); ok(r < .004, 'it stops when the finger lifts (' + r.toFixed(4) + ')');
  const n0 = await p.locator('.chip').count(); await p.click('#keep'); ok(await p.locator('.chip').count() === n0 + 1, 'Keep adds the chord');
  await p.click('#play'); await p.waitForFunction(() => modChords.seq.now); r = await loud(); ok(r > .01, 'the song sounds (' + r.toFixed(3) + ')');
  await p.waitForTimeout(3600); ok(await p.locator('.chip').nth(1).evaluate(e => e.classList.contains('on')), 'and the second chord is lit when its turn comes'); await shot('3-playing');
  await p.click('#play'); await p.waitForTimeout(2500); r = await loud(); ok(r < .004, 'Stop is silence (' + r.toFixed(4) + ')');
  await p.locator('.chip').nth(2).click(); await p.locator('.ck.b').nth(1).click(); ok(/^E♭/.test(await p.locator('.chip').nth(2).textContent()), 'a chosen chord changes to the key you press'); await shot('4-edit'); await p.click('#done');
  await p.click('#export'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('#save-midi')]);
  ok(/\.mid$/.test(d.suggestedFilename()), 'a MIDI file is saved'); await p.click('#close');
  // Every sound: audible, and none far louder than the rest.
  const levels = await p.evaluate(async () => { const o = {}; for (const [, g] of ModChordsAudio.SOUNDS) for (const n of g) { ModChordsAudio.sound(n); await new Promise(r => setTimeout(r, 80)); const ns = [36, 55, 60, 64, 71].map(m => [m, ModChordsAudio.on(m, .8)]); let m = 0; for (let i = 0; i < 14; i++) { await new Promise(r => setTimeout(r, 50)); m = Math.max(m, ModChordsAudio.rms()); } ns.forEach(x => ModChordsAudio.off(...x)); o[n] = m; await new Promise(r => setTimeout(r, 120)); } ModChordsAudio.hush(); return o; });
  const v = Object.values(levels); console.log(JSON.stringify(levels, (k, x) => typeof x === 'number' ? +x.toFixed(3) : x)); ok(Math.min(...v) > .02 && Math.max(...v) / Math.min(...v) < 5, 'all ' + v.length + ' sounds are heard');
  const over = () => p.evaluate(() => { const a = document.getElementById('app'); return [a.scrollWidth - a.clientWidth, a.scrollHeight - a.clientHeight]; });
  for (const [w, h] of [[320, 568], [375, 667], [844, 390], [820, 1180], [1280, 800]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(80); const o = await over(); ok(o[0] <= 0 && o[1] <= 0, w + 'x' + h + ' fits (' + o + ')'); await shot('size-' + w); }
  ok(!errors.length, 'no errors ' + errors.join(' | '));
  await b.close(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
