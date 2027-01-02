// Serve the site over localhost, then run node modloop/test/browser.cjs <page URL>.
// Chrome supplies a synthetic microphone and a fresh profile.
// (A second argument, `check` or `play`, runs one half.) No physical
// input, pairing, or existing browser settings are touched.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT || path.join(process.env.HOME, 'modriff/node_modules/playwright-core'));
const url = process.argv[2] || 'http://127.0.0.1:8777/modloop/';

async function check(browser) {
  const page = await browser.newPage({ viewport:{ width:390, height:844 }, isMobile:true, hasTouch:true });
  const errors = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', err => errors.push(err.message));
  page.on('request', req => {
    const target = new URL(req.url());
    if (target.origin !== new URL(url).origin && target.protocol !== 'blob:') errors.push(req.url());
  });
  await page.addInitScript(() => {
    const input = {};
    navigator.requestMIDIAccess = async () => ({ inputs:new Map([['pedal', input]]) });
    window.pedal = value => input.onmidimessage({ data:[176, 42, value] });
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.grants = 0;
    navigator.mediaDevices.getUserMedia = async opts => {
      window.grants++;
      if (window.deny) throw new DOMException('Blocked', 'NotAllowedError');
      const stream = await get(opts);
      window.track = stream.getAudioTracks()[0];
      if (window.waitForGrant) await new Promise(resolve => { window.grant = resolve; });
      return stream;
    };
  });
  await page.goto(url);
  await page.waitForSelector('.ring');
  const cdp = await page.context().newCDPSession(page);
  async function tap(selector) {
    const el = page.locator(selector).first();
    await el.scrollIntoViewIfNeeded();
    const rect = await el.boundingBox();
    assert.ok(rect && rect.height >= 30 && rect.width >= 30, selector);
    const point = { x:rect.x + rect.width / 2, y:rect.y + rect.height / 2 };
    for (const type of ['touchStart','touchEnd']) {
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints:[point] });
    }
  }
  const wait = (selector, text) => page.waitForFunction(([s, t]) => document.querySelector(s)?.textContent.includes(t), [selector, text]);
  const first = state => page.waitForSelector('.track:first-child[data-state=' + state + ']');
  const save = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), tap('#save')]);
    const data = await fs.readFile(await file.path());
    assert.equal(data.toString('ascii', 0, 4), 'RIFF');
    assert.equal(data.readUInt32LE(40), data.length - 44);
    return data;
  };

  for (const [width, height] of [[320,568],[375,812],[667,375],[844,390],[768,1024],[1024,768],[1280,840],[1280,900],[1440,900],[390,844]]) {
    await page.setViewportSize({ width, height });
    // The page picks one view or both when its media query changes, a frame after the resize.
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const metrics = await page.evaluate(() => {
      const boxes = Array.from(document.querySelectorAll('.ring'), el => el.getBoundingClientRect());
      const hits = boxes.filter(r => document.elementFromPoint(r.x + r.width/2, r.y + r.height/2)?.closest('.ring'));
      return { width:document.body.scrollWidth, height:document.body.scrollHeight, pads:boxes.length,
        visible:hits.length, smallest:Math.min(...boxes.map(b => b.width)) };
    });
    assert.equal(metrics.width, width, JSON.stringify(metrics));
    assert.equal(metrics.pads, 8);
    if (width > 320) {
      assert.ok(metrics.height <= height + 1, JSON.stringify(metrics));
      assert.equal(metrics.visible, 8);
    }
    console.log(width + 'x' + height, metrics.visible + ' rings visible, minimum diameter ' + Math.round(metrics.smallest));
  }
  await tap('#demo');
  await first('playing');
  assert.equal(await page.locator('.track[data-state=playing]').count(), 4);
  assert.equal(await page.locator('.lane[data-state=playing]').count(), 4);
  assert.equal(await page.evaluate(() => window.grants), 0);
  await tap('.track .mute');
  await tap('#mixer');
  await page.waitForSelector('.row:first-child .mute[aria-pressed=true]');
  await tap('.row .mute');
  await tap('.row .solo');
  await page.waitForSelector('.row:first-child .solo[aria-pressed=true]');
  await tap('#loops');
  await tap('#stop');
  await first('stopped');
  await tap('#new');
  await tap('#reset');
  await first('empty');
  console.log('Demo, mute, solo, stop and reset passed without microphone access.');

  await tap('#settings');
  await page.selectOption('#route', 'left');
  await page.selectOption('#count', '0');
  await page.selectOption('#layer', '0');
  await tap('#connect');
  await page.selectOption('#assignment', '11');
  await tap('#learn');
  await page.evaluate(() => { window.pedal(127); window.pedal(0); });
  await wait('#midiStatus', 'CC 42');
  await tap('#config [data-close]');
  await page.evaluate(() => { window.pedal(127); window.pedal(127); });
  assert.equal(await page.getAttribute('#click', 'aria-pressed'), 'true');
  await page.evaluate(() => { window.pedal(0); window.pedal(127); window.pedal(0); });
  assert.equal(await page.getAttribute('#click', 'aria-pressed'), 'false');
  assert.equal(await page.textContent('#side'), 'left');
  console.log('Channel split and MIDI learn passed, including repeated CC messages.');

  await page.evaluate(() => { window.deny = true; });
  await tap('.ring');
  await wait('#status', 'Allow the mic in site settings');
  await first('empty');
  await page.evaluate(() => { window.deny = false; window.waitForGrant = true; });
  await tap('.ring');
  await page.waitForFunction(() => window.grant);
  await tap('#stop');
  await page.evaluate(() => { window.grant(); window.waitForGrant = false; });
  await page.waitForFunction(() => window.track.readyState === 'ended');
  await first('empty');
  console.log('Denied permission and Stop during permission request left zero active tracks.');

  await page.fill('#bpm', '150');
  await page.locator('#bpm').blur();
  await page.selectOption('#length', '1');
  await page.selectOption('#grid', '0');
  await tap('.ring');
  await first('record');
  await first('playing');
  const original = await save();
  const rate = original.readUInt32LE(24);
  assert.equal((original.length - 44) / 2, Math.round(rate * 240 / 150));
  const pcm = new Int16Array(original.buffer, original.byteOffset + 44, (original.length - 44) / 2);
  const peak = pcm.reduce((max, x) => Math.max(max, Math.abs(x)), 0);
  assert.ok(peak > 100, 'synthetic mic is audible');
  await tap('.ring');
  await first('overdub');
  await first('playing');
  const doubled = await save();
  assert.ok(!original.equals(doubled), 'overdub changed the loop');
  await tap('#undo');
  await page.waitForSelector('#redo:not([hidden])');
  assert.ok((await save()).equals(original), 'undo restored the original take');
  await tap('.track .stop');
  await first('stopped');
  await tap('.ring');
  await first('playing');
  await tap('#stop');
  await first('stopped');
  await page.waitForFunction(() => window.track.readyState === 'ended');
  console.log('Mic to WAV at ' + rate + ' Hz, ' + pcm.length + ' frames, peak ' + peak + ', undo restored identical bytes.');
  // Launch Now changes the offset against the rest of the mix. Compare
  // the export to that rotation of the source and then test Clear at this phase.
  const relaunched = await save();
  const twice = Buffer.concat([original.subarray(44), original.subarray(44)]);
  const start = twice.indexOf(relaunched.subarray(44));
  assert.ok(start >= 0 && start % 2 === 0, 'relaunch only rotates the loop by whole samples');
  console.log('Launch Now phase shift ' + start / 2 + ' frames, zero changed samples.');
  await tap('.track .title');
  await tap('#clear');
  await first('empty');
  await tap('#undo');
  await first('stopped');
  assert.ok((await save()).equals(relaunched), 'clear and undo preserve the new launch phase');
  assert.deepEqual(errors, []);
  console.log('Clear, undo and export passed. Zero page errors or external requests.');
}

// What came with Loopy Pro in mind: played with the built-in sounds, no microphone.
async function play(browser) {
  const page = await browser.newPage({ viewport:{ width:390, height:844 }, hasTouch:true });
  const errors = [], sleep = ms => page.waitForTimeout(ms);
  page.setDefaultTimeout(8000);
  page.on('pageerror', err => errors.push(err.message));
  await page.goto(url);
  const ring = n => page.locator('.track:nth-child(' + n + ') .ring');
  const is = (n, state) => page.waitForSelector('.track:nth-child(' + n + ')[data-state=' + state + ']');
  const says = text => page.waitForFunction(t => document.querySelector('#status').textContent.includes(t), text);
  const bars = async n => (await page.textContent('.track:nth-child(' + n + ') .face strong')).trim();
  const bpm = async () => Number(await page.inputValue('#bpm'));
  const key = k => page.locator('.keys button').nth(k).dispatchEvent('pointerdown', { button:0 });

  await page.click('#sounds');
  await key(0); await sleep(300);
  // 2.4 s from tap to tap: one bar at 100 BPM.
  await ring(1).click(); await is(1, 'record');
  for (let i = 0; i < 4; i++) { await key(i); await sleep(i < 3 ? 590 : 560); }
  await ring(1).click(); await is(1, 'playing');
  await says('Your loop set the tempo');
  const tempo = await bpm();
  assert.ok(tempo > 85 && tempo < 112, 'tempo ' + tempo);
  assert.equal(await bars(1), '1 bar');
  console.log('A loop of four hits set the tempo to ' + tempo + ' BPM, 1 bar.');

  // Two rounds of layers on it, until the tap.
  await ring(1).click(); await is(1, 'overdub');
  for (let i = 0; i < 9; i++) { await key(3); await sleep(600); }
  await ring(1).click(); await is(1, 'playing');
  let undos = 0;
  while (await page.isEnabled('#undo')) { await page.click('#undo'); undos++; await sleep(120); }
  assert.ok(undos >= 3, undos + ' undo steps');
  await is(1, 'empty');
  while (await page.isVisible('#redo')) { await page.click('#redo'); await sleep(120); }
  await is(1, 'playing');
  console.log('Layered for more than two rounds: ' + undos + ' steps to undo, and redo brought them back.');

  // Catch what is played while nothing records.
  for (let i = 0; i < 9; i++) { await key(5); await sleep(300); }
  await page.click('#catch'); await is(2, 'playing');
  console.log('Catch filled pad 2 with ' + await bars(2) + '.');

  // Scenes: both, then the first alone.
  await page.click('.scenes button >> nth=0');
  await ring(2).evaluate(el => {
    for (const [type, id] of [['pointerdown', 11], ['pointerdown', 12], ['pointerup', 11], ['pointerup', 12]]) {
      const r = el.getBoundingClientRect();
      el.setPointerCapture = () => {};
      el.dispatchEvent(new PointerEvent(type, { pointerId:id, clientX:r.x + 20, clientY:r.y + 20, bubbles:true }));
    }
  });
  await is(2, 'stopped');
  await page.click('.scenes button >> nth=1');
  await page.click('.scenes button >> nth=0'); await is(2, 'playing');
  await page.click('.scenes button >> nth=1'); await is(2, 'stopped'); await is(1, 'playing');
  console.log('Two fingers stopped pad 2, and scenes A and B brought it in and out.');

  // A new tempo with loops playing, then whole-loop changes.
  const was = await bars(2);
  await page.fill('#bpm', '120'); await page.locator('#bpm').blur();
  await says('follow at 120'); assert.equal(await bars(2), was); await is(1, 'playing');
  await page.click('.track:nth-child(1) .title');
  await page.click('[data-shape=half]'); await says('Half speed'); assert.equal(await bars(1), '2 bars');
  await page.click('.track:nth-child(1) .title');
  await page.click('[data-shape=reverse]'); await says('Reversed');
  await page.click('.track:nth-child(1) .title');
  await page.click('#counted button >> nth=1'); await sleep(200);
  assert.equal(await bpm(), 240); assert.equal(await bars(1), '4 bars');
  console.log('120 BPM with the loops following, half speed, reverse, and counted again at 240.');

  // A file: 3 s at 240 BPM is three bars.
  const pcm = Buffer.alloc(44 + 3 * 44100 * 2);
  pcm.write('RIFF', 0); pcm.writeUInt32LE(pcm.length - 8, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16);
  pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22); pcm.writeUInt32LE(44100, 24); pcm.writeUInt32LE(88200, 28);
  pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(pcm.length - 44, 40);
  for (let i = 0; i < 3 * 44100; i++) pcm.writeInt16LE(Math.round(9000 * Math.sin(i * .05)), 44 + i * 2);
  await page.click('.track:nth-child(3) .title');
  await page.setInputFiles('#file', { name:'Tape drums.wav', mimeType:'audio/wav', buffer:pcm });
  await is(3, 'playing'); assert.equal(await bars(3), '3 bars');
  assert.equal(await page.textContent('.track:nth-child(3) .title span'), 'Tape drums');
  // A flick sideways clears, a flick up edits.
  const flick = async (n, x, y) => {
    const b = await ring(n).boundingBox(), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + x, cy + y, { steps:3 }); await page.mouse.up();
  };
  await flick(3, 60, 4); await is(3, 'empty');
  await flick(1, 2, -60); await page.waitForSelector('#edit[open]');
  assert.deepEqual(errors, []);
  console.log('Import fitted to 3 bars; flick to clear, flick up to edit. Zero page errors.');
}

(async () => {
  const browser = await chromium.launch({ channel:process.env.PLAYWRIGHT ? undefined : 'chrome', args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--mute-audio'] });
  try { await Promise.all([process.argv[3] !== 'play' && check(browser), process.argv[3] !== 'check' && play(browser)]); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
