// The free web versions' limits (assets/web-free.js), in Chromium, with this folder served as modriff.com.
//   node assets/test/web-free.test.cjs        (needs playwright; SHOTS=dir for pictures)
// Checks each page opens the sheet on what the app sells, still plays what is free, and that the same page inside an
// app (window.__modApp and Capacitor there) or on another address has no limit from this file.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', json: 'application/json', png: 'image/png', wav: 'audio/wav', mp3: 'audio/mpeg', woff2: 'font/woff2' };
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

(async () => {
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  async function open(where, { host = 'modriff.com', init, size = { width: 390, height: 844 } } = {}) {
    const c = await browser.newContext({ viewport: size, hasTouch: true, acceptDownloads: true, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
    await c.route('**/*', r => {
      const u = new URL(r.request().url()); if (u.protocol === 'blob:' || u.protocol === 'data:') return r.continue();
      let f = path.join(ROOT, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
      if (u.hostname !== host || !fs.existsSync(f)) return r.abort();
      r.fulfill({ body: fs.readFileSync(f), contentType: TYPES[f.split('.').pop()] || 'application/octet-stream' });
    });
    const p = await c.newPage(); p.setDefaultTimeout(8000); p.errors = [];
    p.on('pageerror', e => p.errors.push(String(e)));
    if (init) await p.addInitScript(init);
    await p.goto('https://' + host + '/' + where); await p.waitForTimeout(400);
    p.sheet = async () => { const on = await p.locator('#mod-free[open]').count(); const t = on ? await p.textContent('#mod-free .why') : ''; return t; };
    p.shut = () => p.click('#mod-free button');
    p.shot = n => process.env.SHOTS ? p.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }) : null;
    p.asks = async (sel, what, words) => { await p.locator(sel).first().click(); const t = await p.sheet(); ok(words.test(t), what + ': ' + (t || 'no sheet')); if (t) await p.shut(); };
    p.done = async n => { ok(!p.errors.length, n + ' has no page errors ' + p.errors.join(' | ')); await c.close(); };
    return p;
  }
  const shutOptions = (p, s) => p.$$eval(s + ' option', os => os.filter(o => o.disabled).length);

  const pages = {
    async modsinth() {
      const p = await open('modsinth/', { size: { width: 1000, height: 760 } });
      const n = await p.evaluate(() => modSinth.tracks().length);
      ok(n === 1, 'mõdSïnth opens with one synth (' + n + ')');
      await p.locator('button', { hasText: '+ Synth' }).first().click(); ok(/several synths/.test(await p.sheet()), 'a second synth asks'); await p.shot('modsinth'); await p.shut();
      ok(await p.evaluate(() => modSinth.tracks().length) === 1, 'and is not added'); await p.done('mõdSïnth');
    },
    async modloop() {
      const p = await open('modloop/');
      ok(await shutOptions(p, '#length') === 3, 'mõdLoop: 4, 8 and 16 bars are shut');
      await p.shot('modloop-page');
      await p.locator('.track').nth(2).locator('.ring').click(); ok(/Pads 3 to 8/.test(await p.sheet()), 'pad 3 asks'); await p.shut();
      await p.evaluate(() => { const b = document.getElementById('save'); b.disabled = false; b.click(); }); ok(/WAV/.test(await p.sheet()), 'Save WAV asks'); await p.done('mõdLoop');
    },
    async modsampler() {
      const p = await open('modsampler/'); await p.waitForFunction(() => window.modsampler && modsampler.buffers.size >= 16);
      await p.asks('[data-bank="1"]', 'mõdSämpler: bank B asks', /Bank B.*the app/);
      ok(await p.evaluate(() => modsampler.project.bank) === 0, 'and bank A stays'); await p.done('mõdSämpler');
    },
    async piano() {
      const p = await open('piano/');
      const [free, shut] = await p.evaluate(() => [document.querySelectorAll('#tunes .tune:not(.locked)').length, document.querySelectorAll('#tunes .tune.locked').length]);
      ok(free === 11 && shut === 26, 'mõdKeys: ' + free + ' free tunes, ' + shut + ' locked');
      await p.asks('#tunes .tune.locked', 'a locked tune asks', /tune is in the app/);
      await p.asks('label:has(#song-file)', 'your own file asks', /own files/);
      await p.locator('#tunes .tune:not(.locked)').first().click(); await p.waitForTimeout(300);
      ok(await p.isVisible('#song'), 'a free tune opens'); await p.done('mõdKeys');
    },
    async modvision() {
      const p = await open('modvision/', { size: { width: 1200, height: 900 } });
      ok(await shutOptions(p, '#size') === 1, 'mõdVïd: 4K is shut');
      const r = await p.evaluate(() => {
        const j = { from: { valueAsNumber: 0 } }; const c = new OffscreenCanvas(1280, 720).getContext('2d'); c.fillRect(0, 0, 1280, 720); watermark(c);
        return { on: isPreview(), lit: c.getImageData(640, 0, 640, 120).data.some((v, i) => i % 4 === 0 && v > 150) };
      });
      ok(r.on && r.lit, 'exports are previews, and the watermark draws');
      for (let i = 0; i < 100 && !await p.evaluate(() => !!(buffer && track)); i++) await p.waitForTimeout(200);
      await p.click('#export'); await p.waitForTimeout(600); ok(/15-second/.test(await p.textContent('#status')), 'the export window says so');
      // A 15-second cut whatever the encoder can do here: take the job as Start export leaves it.
      await p.evaluate(() => { window.pictureConfig = async () => { throw Error('stopped by the test'); }; document.getElementById('render').disabled = false; document.getElementById('render').click(); });
      await p.waitForTimeout(400);
      const cut = await p.evaluate(() => jobs.map(j => [(j.last - j.first) / track.fps, buffer.duration]));
      ok(cut.length && cut.every(([s, d]) => Math.abs(s - Math.min(15, d)) < .1), 'each export is cut to 15 seconds ' + JSON.stringify(cut)); await p.done('mõdVïd');
    },
    async modharp() {
      const p = await open('modharp/');
      ok(await shutOptions(p, '#pattern') === 5, 'mõdHärp: five of seven rhythms are shut');
      await p.shot('modharp-page');
      await p.asks('.ck[data-ti="2"]', 'a seventh asks', /Seventh/);
      ok(await p.textContent('#chordname') === 'C', 'and does not play');
      await p.locator('.ck[data-ti="1"][data-pc="2"]').click(); ok(/^Dm/.test(await p.textContent('#chordname')), 'a minor chord plays');
      await p.click('#mix'); await p.locator('#opts button', { hasText: 'Fifths' }).click(); await p.click('#done'); await p.waitForTimeout(50);
      ok(await p.locator('.ck[data-in-app]').count() === 12, 'the marks stay when the buttons are built again'); await p.done('mõdHärp');
    },
    async viz() {
      const p = await open('viz/', { size: { width: 1200, height: 900 } });
      ok(await shutOptions(p, '#scene-view') === 5, 'mõdRatio: five of eight views are shut');
      await p.asks('#room-toggle', 'the mirror room asks', /mirror room/); await p.asks('#kaleido-toggle', 'the kaleidoscope asks', /kaleidoscope/);
      await p.click('#tab-clip'); await p.asks('#record-clip', 'a clip asks', /clip/);
      await p.click('.quick-mode [data-mode="rhythm"]'); for (let i = 0; i < 6; i++) await p.click('#quick-lanes-up');
      ok(await p.textContent('#quick-lane-count') === '8', 'eight lanes are free'); await p.asks('#quick-lanes-up', 'a ninth asks', /eight lanes/);
      await p.click('#tab-pattern'); await p.fill('#lane-count', '30'); await p.keyboard.press('Tab'); ok(/eight lanes/.test(await p.sheet()), 'typing 30 asks'); await p.shut();
      ok(await p.textContent('#quick-lane-count') === '8', 'and stays at 8'); await p.done('mõdRatio');
    },
    async modfxy() {
      const p = await open('modfxy/'); await p.shot('modfxy-page');
      const [free, shut] = await p.evaluate(() => [document.querySelectorAll('#patch-list > button:not([data-in-app])').length, document.querySelectorAll('#patch-list > button[data-in-app]').length]);
      ok(free === 6 && shut >= 6, 'mõdFXY: ' + free + ' free patches, ' + shut + ' in the app');
      await p.asks('#record', 'recording asks', /Recording/); await p.asks('#save-patch', 'saving a patch asks', /own patches/); await p.asks('#patch-list > button[data-in-app]', 'a locked patch asks', /This patch/);
      await p.locator('#patch-list > button', { hasText: 'Dub Delay' }).click(); ok(await p.inputValue('#x-axis') === 'delay', 'a free patch opens');
      ok(await p.locator('#patch-list > button[data-in-app]').count() === shut, 'and the marks stay'); await p.done('mõdFXY');
    },
    async modchords() {
      const p = await open('modchords/'); await p.shot('modchords-page');
      ok(await shutOptions(p, '#sound') === 12 && await shutOptions(p, '#rhythm') === 4, 'mõdChörds: 12 sounds and 4 rhythms are shut');
      await p.asks('#flavours button:nth-child(5)', 'a ninth asks', /flavour/); await p.asks('#export', 'export asks', /MIDI files/);
      await p.keyboard.press('5'); ok(/flavour/.test(await p.sheet()), 'the key for it asks too'); await p.shut();
      await p.click('#ideas'); await p.asks('#sheet-body .idea:nth-child(3)', 'an idea with ninths asks', /idea/);
      await p.locator('#sheet-body .idea').first().click(); await p.click('#play');
      await p.locator('.ck.w').first().click(); for (let i = 0; i < 4; i++) await p.click('#keep');
      await p.asks('#keep', 'a ninth chord asks', /eight chords/); ok(await p.locator('#strip .chip').count() === 8, 'and the song holds eight'); await p.done('mõdChörds');
    }
  };
  const APP = () => { const id = location.pathname.split('/')[1]; window.__modApp = { piano: 'modkeys', viz: 'modpulsar' }[id] || id; window.__modOwnedCached = ['unlock'];
    window.Capacitor = { isNativePlatform: () => true, addListener: () => {}, nativePromise: () => new Promise(() => {}) }; };
  const inApp = async id => {
    const p = await open(id + '/', { init: APP });
    ok(await p.evaluate(() => !window.ModFree && !document.querySelector('[data-in-app], .locked') && ![...document.querySelectorAll('option')].some(o => o.disabled)), id + ' in its app: no limits');
    await p.context().close();
    const q = await open(id + '/', { host: 'localhost.test' });
    ok(await q.evaluate(() => !window.ModFree && !document.querySelector('[data-in-app], .locked')), id + ' on another address: no limits'); await q.context().close();
  };
  await Promise.all(Object.keys(pages).map(async id => { try { await pages[id](); await inApp(id); } catch (e) { ok(false, id + ' ' + String(e).slice(0, 400)); } }));
  await browser.close(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
