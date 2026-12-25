// The app's page (native.js) against a stand-in for the app's plugins: the free tier and
// the unlock, and what the page asks of the native looper. The audio itself is measured in
// the app (selftest.js) and by tests/looper in the mõdRïff repo.
// Serve the site over localhost, then run node modloop/test/app.cjs <page URL>.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT || path.join(process.env.HOME, 'modriff/node_modules/playwright-core'));
const url = process.argv[2] || 'http://127.0.0.1:8777/modloop/';

async function open(browser, owned, session) {
  const page = await browser.newPage({ viewport:{ width:390, height:844 } });
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.log('pageerror', e.message); });
  page.setDefaultTimeout(6000);
  if (session) await page.addInitScript(s => localStorage.setItem('modloop-session', JSON.stringify(s)), session);
  await page.addInitScript(owned => {
    window.__modOwnedCached = owned;
    const calls = window.calls = [];
    const listeners = {};
    const pads = Array.from({ length:8 }, () => ({ state:0, bars:0, phase:0, level:.8, mute:false, origin:0, shape:0, peaks:Array(192).fill(0) }));
    let have = owned.slice(), running = false;
    const snap = () => ({ pads, undo:-1, error:0, peak:0, mic:false, clock:{ running, bar:running ? 1 : 0, beat:0, phase:0, beats:4, bpm:108, origin:0 } });
    window.Capacitor = {
      isNativePlatform: () => true,
      addListener: (plugin, ev, cb) => { listeners[plugin + ev] = cb; },
      nativePromise: async (plugin, method, o = {}) => {
        calls.push({ plugin, method, ...o });
        if (plugin === 'ModBilling') {
          if (method === 'purchase') have = ['unlock'];
          return { owned:have, products:{ unlock:{ price:'$5.99' } } };
        }
        if (plugin === 'ModMidi') return { ok:true, inputs:[{ id:1, name:'Pedal' }], outputs:[] };
        if (method === 'start') return { started:true, sampleRate:48000 };
        if (method === 'micPermission') return { granted:true };
        if (method === 'linkState' || method === 'linkSettings') return { enabled:false, peers:0, tempo:120 };
        if (method === 'shareFiles') return {};
        if (method === 'liveLoop') {
          if (o.action === 'clockStart') running = true;
          if (o.action === 'clockStop') running = false;
          if (o.action === 'load') o.pads.forEach((p, i) => { if (p) Object.assign(pads[i], { state:1, bars:p.bars, shape:i + 1, peaks:Array.from({ length:192 }, (_, k) => k % 48 < 6 ? 800 : 0) }); });
          if (o.action === 'save') return { ...snap(), saved:{ pads:pads.map(p => p.bars ? { bars:p.bars, level:1, frames:1 } : null), rate:48000 } };
          if (o.action === 'pad') Object.assign(pads[o.pad], { state:3, bars:o.bars || pads[o.pad].bars });
          if (o.action === 'export') return { ...snap(), files:[o.stems ? 'x pad 1.wav' : 'x.wav'] };
          return snap();
        }
        return {};
      }
    };
  }, owned);
  await page.goto(url);
  await page.waitForSelector('.ring', { state:'attached' });
  await page.waitForFunction(() => window.calls.some(c => c.action === 'setup'));
  return { page, errors, calls: () => page.evaluate(() => window.calls) };
}

(async () => {
  const browser = await chromium.launch({ channel:process.env.PLAYWRIGHT ? undefined : 'chrome', args:['--mute-audio'] });
  try {
    // Free: two pads, 1 or 2 bars, no WAV, no pedal.
    const free = await open(browser, []);
    let p = free.page;
    assert.ok(await p.evaluate(() => document.body.classList.contains('free')));
    assert.deepEqual(await p.$$eval('#length option', o => o.filter(x => x.disabled).map(x => x.value)), ['4', '8', '16']);
    assert.equal(await p.$$eval('.track.locked', t => t.length), 6);
    await p.click('.track:nth-child(5) .ring');
    assert.ok(await p.evaluate(() => document.getElementById('upsell').open), 'pad 5 asks for the unlock');
    assert.match(await p.textContent('#upsellWhat'), /Pads 3 to 8/);
    await p.click('#upsell [data-close]');
    assert.ok(!(await free.calls()).some(c => c.action === 'pad' && c.pad === 4), 'a locked pad posts nothing');
    await p.click('.track:nth-child(1) .ring');
    await p.waitForFunction(() => window.calls.some(c => c.action === 'pad'));
    const take = (await free.calls()).find(c => c.action === 'pad');
    assert.deepEqual([take.pad, take.bars], [0, 2]);
    assert.ok((await free.calls()).some(c => c.action === 'mic'), 'the app opens its own microphone');
    assert.ok((await free.calls()).some(c => c.action === 'clockStart' && c.countIn === true), 'a count-in starts the clock');
    await p.evaluate(() => { const b = document.getElementById('save'); b.hidden = b.disabled = false; b.click(); });
    assert.match(await p.textContent('#upsellWhat'), /WAV/);
    await p.click('#upsell [data-close]');
    await p.evaluate(() => { document.getElementById('settings').click(); document.getElementById('connect').click(); });
    assert.match(await p.textContent('#upsellWhat'), /MIDI/);
    assert.ok(!(await free.calls()).some(c => c.plugin === 'ModMidi'), 'no MIDI before the unlock');
    // Buying opens everything at once.
    await p.click('#buy');
    await p.waitForFunction(() => !document.body.classList.contains('free'));
    assert.equal(await p.$$eval('.track.locked', t => t.length), 0);
    console.log('Free tier: 6 pads and 4/8/16 bars locked, WAV and MIDI ask, a 2-bar take posted; buying unlocks all.');

    // Unlocked: eight pads, 16 bars, the WAV through the share sheet, pedals through CoreMIDI.
    const full = await open(browser, ['unlock']);
    p = full.page;
    assert.ok(!(await p.evaluate(() => document.body.classList.contains('free'))));
    await p.selectOption('#length', '16');
    await p.click('.track:nth-child(8) .ring');
    await p.waitForFunction(() => window.calls.some(c => c.action === 'pad'));
    const long = (await full.calls()).find(c => c.action === 'pad');
    assert.deepEqual([long.pad, long.bars], [7, 16]);
    await p.evaluate(() => { document.getElementById('save').hidden = false; document.getElementById('save').disabled = false; document.getElementById('save').click(); });
    assert.ok(await p.evaluate(() => document.getElementById('share').open));
    await p.click('#shareStems');
    await p.waitForFunction(() => window.calls.some(c => c.method === 'shareFiles'));
    const share = (await full.calls()).find(c => c.method === 'shareFiles');
    assert.deepEqual(share.names, ['x pad 1.wav']);
    await p.evaluate(() => { document.getElementById('settings').click(); document.getElementById('connect').click(); });
    await p.waitForFunction(() => window.calls.some(c => c.plugin === 'ModMidi' && c.method === 'start'));
    assert.equal(await p.textContent('#linkState'), 'Disabled');
    assert.ok(await p.isVisible('#linkOpen'));
    console.log('Unlocked: 16 bars on pad 8, stems through the share sheet, CoreMIDI pedals, the Ableton Link row.');

    // The session comes back: loops, tempo, names and mix, and a changed name is kept.
    const back = await open(browser, ['unlock'], { bpm:93, pads:[{ bars:2 }, null, { bars:4 }], names:['Shakers'], mix:[{ mute:true, solo:false, level:.5 }] });
    p = back.page;
    await p.waitForSelector('.track:nth-child(3)[data-state=stopped]');
    assert.equal(await p.inputValue('#bpm'), '93');
    assert.equal(await p.textContent('.track:nth-child(1) .title span'), 'Shakers');
    assert.ok((await back.calls()).some(c => c.action === 'level' && c.pad === 0 && c.level === 0), 'the muted loop comes back muted');
    await p.click('#timeline');
    assert.ok(await p.isVisible('.lane:nth-of-type(2) .bed') && !(await p.isVisible('#pads')));
    await p.click('.lane .title >> nth=2');
    await p.fill('#name', 'Rhodes');
    await p.click('#rename');
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('modloop-session')).names[2] === 'Rhodes');
    console.log('Session: loops, tempo, names and mute restored at launch; a new name is kept.');
    assert.deepEqual(free.errors.concat(full.errors, back.errors), []);
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
