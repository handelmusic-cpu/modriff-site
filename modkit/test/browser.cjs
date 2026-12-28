// Drives mõdKït in Chromium: one pass through everything a person does first. From the site root:
//   python3 -m http.server 8791 --bind 127.0.0.1 &
//   node modkit/test/browser.cjs [http://127.0.0.1:8791/modkit/] [screenshot folder]
// A fake microphone stands in for a real one.
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright');
const url = process.argv[2] || 'http://127.0.0.1:8791/modkit/', shots = process.argv[3];
let failures = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) failures++; };

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  const open = async opts => {
    const context = await browser.newContext({ permissions: ['microphone'], acceptDownloads: true, ...opts }), page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(url);
    await page.waitForFunction(() => window.modkit?.sounds.size >= 25, null, { timeout: 30000 });
    return page;
  };
  const shot = async (page, name) => { if (shots) { await page.waitForTimeout(250); await page.screenshot({ path: shots + '/' + name + '.png' }); } };
  // Nothing may need scrolling while making music.
  const fits = (page, what) => page.evaluate(() => {
    const vh = innerHeight, vw = innerWidth, bad = [];
    for (const el of document.querySelectorAll('main button,main canvas,main select,main .knob,main .fader')) {
      if (!el.offsetParent || el.closest('#chain')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || r.bottom > vh + 1 || r.right > vw + 1 || r.left < -1 || r.top < -1) bad.push((el.id || el.className || el.textContent) + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round));
    }
    return bad;
  }).then(bad => check(!bad.length, what + ' fits the screen' + (bad.length ? ': ' + bad.slice(0, 4).join(' | ') : '')));

  // ---- a phone ----
  const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const get = fn => page.evaluate(fn);
  await fits(page, 'Pads');
  await shot(page, 'phone-pads');

  await page.tap('.pad[data-k="2"]');
  await page.waitForFunction(() => !document.querySelector('#keep').disabled, null, { timeout: 3000 }).catch(() => {});
  check(await get(() => !document.querySelector('#keep').disabled), 'a tapped pad reaches the player and can be kept');

  await page.tap('#play');
  await page.waitForTimeout(1500);
  const p = await get(() => ({ playing: modkit.pos.playing, notes: modkit.pos.notes, peak: modkit.pos.peak }));
  check(p.playing && p.notes > 4, 'Play runs the kit beat: ' + p.notes + ' hits');
  await shot(page, 'phone-playing');

  // Record: a hit lands where it was played.
  const before = await get(() => modkit.project.clips[0].notes.length);
  await page.tap('#recSeq');
  await page.tap('.pad[data-k="12"]');
  await page.waitForTimeout(400);
  check(await get(() => modkit.project.clips[0].notes.length) === before + 1, 'a recorded hit is in the clip');
  await page.tap('#undo');
  await page.waitForTimeout(100);
  check(await get(() => modkit.project.clips[0].notes.length) === before, 'Undo takes it back');
  await page.tap('#play');

  // The roll.
  await page.tap('nav [data-view=roll]');
  await page.waitForTimeout(150);
  await fits(page, 'Roll');
  await shot(page, 'phone-roll');
  const cell = async (row, tick) => { const b = await page.locator('#roll').boundingBox(); const q = await page.evaluate(([r, t]) => [modkit.roll.x(t) + 4, modkit.roll.y(r) + modkit.roll.rowH / 2], [row, tick]); return [b.x + q[0], b.y + q[1]]; };
  const at = await cell(15, 4 * 24);
  await page.touchscreen.tap(...at);
  check(await get(() => modkit.project.clips[0].notes.some(n => n.pad === 15 && n.at === 96)), 'a tap in the roll adds a hit');
  await page.touchscreen.tap(...at);
  check(!await get(() => modkit.project.clips[0].notes.some(n => n.pad === 15)), 'a tap on it takes it away');

  await page.tap('nav [data-view=sound]');
  await page.waitForTimeout(150);
  await fits(page, 'Sound');
  await shot(page, 'phone-sound');
  await page.tap('nav [data-view=mix]');
  await page.waitForTimeout(150);
  await fits(page, 'Mix');
  await shot(page, 'phone-mix');

  // Sound out, measured: a clip as a WAV is loud, does not clip and is exactly one loop long.
  const wav = await get(async () => { const [l, r] = await modkit.rendered(false); let pk = 0, e = 0; for (const v of l) { pk = Math.max(pk, Math.abs(v)); e += v * v; } return { pk, rms: 20 * Math.log10(Math.sqrt(e / l.length)), secs: l.length / 44100, want: modkit.project.clips[0].bars * 240 / modkit.project.bpm }; });
  check(wav.pk > 0.3 && wav.pk <= 1 && Math.abs(wav.secs - wav.want) < 0.001, 'the clip renders: peak ' + wav.pk.toFixed(2) + ', ' + wav.rms.toFixed(1) + ' dB RMS, ' + wav.secs.toFixed(3) + ' s');

  // Record a sound from the microphone.
  await page.tap('nav [data-view=sound]');
  await page.tap('#recordBtn');
  await page.tap('#recGo');
  await page.waitForTimeout(2500);
  await page.tap('#recGo');
  await page.waitForFunction(() => modkit.project.pads[modkit.project.selected].src?.user, null, { timeout: 4000 }).catch(() => {});
  check(await get(() => !!modkit.project.pads[modkit.project.selected].src?.user), 'a recording lands on the pad: ' + await get(() => document.querySelector('#recState').textContent + modkit.project.pads[modkit.project.selected].name));

  // A project file holds everything, the recording too.
  check(await get(async () => { const buf = await modkit.packed(), was = JSON.stringify(modkit.project); await modkit.openBytes(buf, 'x.modkit'); return JSON.stringify(modkit.project) === was; }), 'a saved project opens the same');

  const small = await open({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
  for (const v of ['pads', 'roll', 'sound', 'mix']) { await small.evaluate(x => modkit.setView(x), v); await small.waitForTimeout(120); await fits(small, 'Small phone, ' + v); await shot(small, 'small-' + v); }
  const side = await open({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  for (const v of ['roll', 'sound', 'mix']) { await side.evaluate(x => modkit.setView(x), v); await side.waitForTimeout(120); await fits(side, 'Phone on its side, ' + v); await shot(side, 'side-' + v); }

  // ---- a desktop ----
  const big = await open({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  await fits(big, 'Desktop');
  await big.keyboard.press('Space');
  await big.waitForTimeout(900);
  await shot(big, 'desktop-roll');
  await big.keyboard.press('Space');
  for (const v of ['sound', 'mix']) { await big.evaluate(x => modkit.setView(x), v); await big.waitForTimeout(120); await fits(big, 'Desktop, ' + v); await shot(big, 'desktop-' + v); }

  check(!errors.length, 'no errors' + (errors.length ? ': ' + [...new Set(errors)].slice(0, 5).join(' | ') : ''));
  await browser.close();
  process.exit(failures ? 1 : 0);
})();
