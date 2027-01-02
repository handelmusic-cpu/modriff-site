// mõdChörds in its app, in Chromium with a stand-in for the native bridge: what the page asks the app's engine to play,
// that the page itself is silent, and that it plays by itself when the engine does not start.
// Run: python3 -m http.server 8790 --bind 127.0.0.1 (from the site root), then node modchords/test/app.test.cjs
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://127.0.0.1:8790/modchords/';
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
function bridge(works) {
  Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true });   // WebKit only
  window.__modApp = 'modchords'; window.__msgs = [];
  const on = { 'ModEngine.start': () => { if (!works) throw new Error('no engine'); return { sampleRate: 48000 }; }, 'ModEngine.post': o => { __msgs.push(...o.msgs); return { queued: o.msgs.length }; }, 'ModEngine.linkState': () => ({}) };
  window.Capacitor = { nativePromise: async (p, m, o) => (on[p + '.' + m] || (() => ({})))(o), addListener() {} };
}
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  for (const works of [true, false]) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } }), errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    await p.addInitScript(bridge, works); await p.goto(URL);
    const loud = () => p.evaluate(async () => { let m = 0; for (let i = 0; i < 8; i++) { m = Math.max(m, ModChordsAudio.rms()); await new Promise(r => setTimeout(r, 40)); } return m; });
    const box = await p.locator('.ck.w').nth(0).boundingBox();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height - 15); await p.mouse.down();
    await p.waitForFunction(() => ModChordsAudio.ready, null, { timeout: 15000 });
    const r = await loud(), type = await p.evaluate(() => navigator.audioSession.type);
    if (!works) { ok(r > .01 && type === 'playback', 'without the engine the page plays, as on the web'); ok(!errors.length, 'no errors ' + errors); await p.close(); continue; }
    ok(await p.evaluate(() => ModChordsAudio.native) && r === 0, 'the engine plays and the page is silent (' + r + ')');
    ok(type === 'ambient', 'other apps keep playing');
    const got = await p.evaluate(() => __msgs), ons = got.filter(m => m.t === 'on'), first = got.indexOf(ons[0]);
    ok(ons.length >= 3 && ons.every(m => m.part === 0 && m.atRel >= 0 && m.atRel < 4800 && m.id > 0 && m.vel > 0), 'the chord went to it: ' + ons.map(m => m.note));
    const before = k => got.slice(0, first).filter(m => m.t === k);
    ok(before('pAll').length && before('matrix').length && before('motion').length === 2 && before('tempo').length && before('master').length === 7, 'after the whole sound');
    ok(new Set(before('fx').map(m => m.i)).size === await p.evaluate(() => MS.HOST_PARAMS.filter(x => /^(fx|master)\./.test(x.id)).length), 'and every effect setting');
    const lv = before('strip').pop(); ok(lv && Math.abs(lv.v - await p.evaluate(() => .8 * MS.WEB_TRIM['Soft E-Piano'] * .9)) < 1e-6, 'at the page\'s level (' + (lv && lv.v.toFixed(3)) + ')');
    await p.mouse.up(); await p.waitForTimeout(100);
    ok(await p.evaluate(ids => ids.every(id => __msgs.some(m => m.t === 'off' && m.id === id)), ons.map(m => m.id)), 'lifting the finger lets every note go');
    await p.evaluate(() => { __msgs.length = 0; }); await p.click('#play'); await p.waitForTimeout(1500);
    const song = await p.evaluate(() => __msgs.filter(m => m.t === 'on')); ok(song.length > 2 && song.every(m => m.atRel < 9600 && m.ts), 'the song goes there too (' + song.length + ' notes)');
    await p.click('#play'); ok(await p.evaluate(() => __msgs.some(m => m.t === 'allOff')), 'Stop reaches it');
    ok(!errors.length, 'no errors ' + errors); await p.close();
  }
  await b.close(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
