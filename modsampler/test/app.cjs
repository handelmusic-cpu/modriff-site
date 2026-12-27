// The app's page (native.js) against a stand-in for the app's plugins. What it holds: in the app
// a sound file answers with status 0 (WKWebView over the app's own scheme) although it arrives
// whole, and every factory sound must still reach the native player.
//   node modsampler/test/app.cjs [http://127.0.0.1:8777/modsampler/] [screenshot folder]
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const url = process.argv[2] || 'http://127.0.0.1:8777/modsampler/', shots = process.argv[3];
(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport:{ width:390, height:844 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      const real = window.fetch, calls = window.calls = [];
      window.fetch = async (...a) => {
        const r = await real(...a);
        return String(a[0]).startsWith('sounds/') ? { ok:false, status:0, arrayBuffer:() => r.arrayBuffer() } : r;
      };
      window.__modOwnedCached = [];
      window.Capacitor = {
        isNativePlatform: () => true, addListener: () => {},
        nativePromise: async (plugin, method, o = {}) => {
          calls.push({ plugin, method, key:o.key, size:o.data?.length, pad:o.pad, keys:o.pads?.map(p => p.key) });
          if (plugin === 'ModBilling') return { owned:[], products:{ unlock:{ price:'$6.99' } } };
          if (method === 'position') return { playing:false, notes:0, lastPad:-1, tempo:96, beat:0, linkEnabled:false };
          return {};
        }
      };
    });
    await page.goto(url);
    await page.waitForFunction(() => window.modsampler?.buffers.size >= 16, null, { timeout:15000 });
    await page.click('#grid .pad:nth-child(1)');
    const calls = await page.evaluate(() => window.calls);
    const loaded = calls.filter(c => c.method === 'load');
    assert.equal(new Set(loaded.map(c => c.key)).size, 16);
    assert.ok(loaded.every(c => c.size > 1000), 'each with its samples');
    assert.ok(calls.some(c => c.method === 'noteOn' && c.pad === 0), 'a tapped pad plays in the native player');
    const pads = calls.filter(c => c.method === 'pads').at(-1);
    assert.ok(loaded.every(c => pads.keys.includes(c.key)), 'the player has the pads the sounds are for');
    if (shots) await page.screenshot({ path:shots + '/sampler-app.png' });
    await page.click('[data-bank="1"]');
    assert.ok(await page.evaluate(() => document.getElementById('unlockDlg').open), 'bank B asks for the unlock');
    assert.match(await page.textContent('#unlockBuy'), /\$6\.99/);
    assert.ok(await page.$$eval('a[href]', as => as.every(a => a.href.startsWith('https://modriff.com/'))), 'links leave for the site');
    // Stopped, the player is asked where it is about four times a second, not once a frame.
    const asked = () => page.evaluate(() => calls.filter(c => c.method === 'position').length);
    const before = await asked(); await page.waitForTimeout(2000);
    const idle = await asked() - before;
    assert.ok(idle >= 4 && idle <= 10, 'idle position reads in 2 s: ' + idle);
    assert.deepEqual(errors, []);
    console.log('App page: 16 factory sounds in the native player, a pad plays, bank B asks for the unlock, links go to the site.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e.message); process.exit(1); });
