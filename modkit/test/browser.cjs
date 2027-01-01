// Drives mõdKït in Chromium: one pass through everything a person does first. From the site root:
//   python3 -m http.server 8791 --bind 127.0.0.1 &
//   node modkit/test/browser.cjs [http://127.0.0.1:8791/modkit/] [screenshot folder] [main|steps|keys|sizes]
// The parts do not depend on each other: name one to run it alone, or start all four side by side.
// A fake microphone stands in for a real one.
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright');
const url = process.argv[2] || 'http://127.0.0.1:8791/modkit/', shots = process.argv[3], part = process.argv[4];
const want = name => !part || part === name;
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
  if (want('main')) {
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

  // Splits: hold a hit, make it five, and take the middle one out.
  await page.evaluate(() => { modkit.project.clips[0].notes.push({ pad: 15, at: 96, note: 0, vel: 0.9, len: 24 }); });
  const cdp = await page.context().newCDPSession(page), finger = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
  await finger('touchStart', [at]); await page.waitForTimeout(500); await finger('touchEnd', []);
  check(await get(() => modkit.panel.isOpen && modkit.roll.sel.size === 1), 'holding a hit opens its panel');
  await page.tap('#splits button:text-is("5:4")');
  const five = await get(() => modkit.project.clips[0].notes.filter(n => n.pad === 15).map(n => n.at));
  check(JSON.stringify(five) === '[96,115.2,134.4,153.6,172.8]', '5:4 is five hits: ' + five);
  await page.waitForTimeout(150);
  await fits(page, 'Hit panel');
  await shot(page, 'phone-split');
  const third = await cell(15, 134.4);
  await page.touchscreen.tap(...third);
  await page.tap('#rarer'); await page.tap('#hitUp'); await page.tap('#flamBtn');
  check(await get(() => { const n = modkit.project.clips[0].notes.find(n => n.at === 134.4); return n.chance === 0.9 && n.note === 1 && n.orn === 1; }), 'one hit of it has its own chance, pitch and flam');
  await page.tap('#hitDel');
  check(await get(() => modkit.project.clips[0].notes.filter(n => n.pad === 15).length) === 4, 'and can be taken out');
  await page.tap('#hitDone');

  // A second drum kit's worth of percussion, and a pack that is not bought.
  await page.tap('nav [data-view=pads]');
  await page.tap('.kit:nth-child(3)');
  await page.tap('#kitBtn');
  await page.waitForTimeout(150);
  await shot(page, 'phone-kits');
  const drums = await get(() => modkit.project.clips[0].notes.filter(n => n.pad < 16).length);
  await page.tap('#kitList button:has-text("Salsa")');
  await page.waitForFunction(() => modkit.project.kits[2].id === 'salsa', null, { timeout: 8000 }).catch(() => {});
  check(await get(() => modkit.project.pads[32].name === 'Tumba' && modkit.project.kits[0].id === 'analog' && modkit.project.clips[0].notes.some(n => n.pad > 31)), 'a percussion kit goes on kit 3 with its beat');
  check(await get(() => modkit.project.clips[0].notes.filter(n => n.pad < 16).length) === drums, 'and the drums stay');
  await page.tap('#kitDlg [data-close]');
  await page.waitForTimeout(200);
  await shot(page, 'phone-kit3');
  await get(() => modkit.rendered(false));
  check(await get(() => document.querySelector('#packDlg').open), 'saving a WAV with a tried pack offers the pack');
  await shot(page, 'phone-pack');
  await page.tap('#packDlg [data-close]');
  await page.tap('#undo');
  // Six kits at once, each with its beat; the third taken out again; Undo.
  for (const name of ['Studio', 'Hip-Hop', 'Hand Drums']) {
    const n = await get(() => modkit.project.kits.length);
    await page.tap('.kit.add');
    await page.tap('#kitList button:has-text("' + name + '")');
    await page.waitForFunction(n => modkit.project.kits.length === n + 1, n, { timeout: 8000 }).catch(() => {});
    await page.tap('#kitDlg [data-close]');
  }
  const heard = await get(() => [...new Set(modkit.project.clips[0].notes.map(n => n.pad >> 4))].length);
  check(await get(() => modkit.project.kits.length) === 6 && heard >= 4, 'six kits, ' + heard + ' of them with a part');
  await page.waitForTimeout(150);
  await fits(page, 'Six kits');
  await page.tap('#play'); await page.waitForTimeout(1500); await shot(page, 'phone-six');
  check(await get(() => modkit.pos.notes > 20 && modkit.pos.voices > 2), 'and they play together: ' + await get(() => modkit.pos.voices) + ' sounds at once');
  await page.tap('#play');
  await page.evaluate(() => modkit.setView('mix')); await page.waitForTimeout(150); await fits(page, 'Mix of six'); await shot(page, 'phone-mix-six');
  const loud = () => get(async () => { const [l] = await modkit.rendered(false); return Math.sqrt(l.reduce((s, v) => s + v * v, 0) / l.length); });
  const all = await loud(); await page.tap('.strip6:nth-child(6) .ms button:last-child'); const one = await loud(); await page.tap('.strip6:nth-child(6) .ms button:last-child');
  check(one > 0.001 && one < all * 0.9, 'Solo leaves one kit: ' + all.toFixed(3) + ' to ' + one.toFixed(3));
  await page.evaluate(() => modkit.setView('pads'));
  const fifth = await get(() => modkit.project.pads[64].name + modkit.project.clips[0].notes.filter(n => n.pad >> 4 === 4).length);
  await page.tap('.kit:nth-child(4)'); await page.tap('#kitBtn'); await page.tap('#kitGone');
  check(await get(() => modkit.project.kits.length === 5 && modkit.project.pads[48].name + modkit.project.clips[0].notes.filter(n => n.pad >> 4 === 3).length) === fifth, 'a kit taken out leaves the others as they were');
  await page.tap('#undo');
  check(await get(() => modkit.project.kits.length) === 6, 'Undo brings it back');
  await page.tap('.kit:nth-child(1)');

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

  // A groove: saved, still there after a reload, put in another project's clip with its percussion kit.
  await page.tap('#menuBtn'); await page.tap('#grooveBtn');
  await page.fill('#grooveName', 'Sunday'); await page.selectOption('#grooveStyle', 'Jazz'); await page.tap('#grooveSave');
  await page.waitForSelector('.mine button:has-text("Sunday")', { timeout: 3000 });
  await shot(page, 'phone-grooves');
  const kept = await get(() => JSON.parse(localStorage.getItem('modkit-grooves'))[0]);
  check(kept.name === 'Sunday' && kept.parts.length > 0 && kept.parts.every(q => q.notes.every(n => n.pad < 16)), 'Save groove keeps the clip: ' + kept.parts.map(q => q.kit + ' ' + q.notes.length));
  await page.tap('#grooveDlg [data-close]');
  const other = await page.context().newPage();
  await other.goto(url); await other.waitForFunction(() => window.modkit?.sounds.size >= 25, null, { timeout: 30000 });
  await other.tap('#clips button:nth-child(4)'); await other.evaluate(() => document.querySelector('#grooveBtn').onclick());
  await other.waitForSelector('.mine button'); await other.tap('.mine button'); await other.waitForTimeout(600);
  check(await other.evaluate(() => modkit.project.clips[modkit.project.clip].notes.length) >= kept.parts[0].notes.length && await other.evaluate(() => modkit.pos.playing), 'a saved groove goes into a clip and plays');
  await other.close();

  // Files of your own: several at once, in the order of their names, and a list that outlives the project.
  const tone = (hz, secs) => { const n = Math.round(44100 * secs), b = Buffer.alloc(44 + n * 2); b.write('RIFF'); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(44100, 24); b.writeUInt32LE(88200, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.sin(i / 44100 * hz * 6.2832) * 20000, 44 + i * 2); return b; };
  const files = (from, n) => Array.from({ length: n }, (_, i) => ({ name: 'Hit ' + (from + n - 1 - i) + '.wav', mimeType: 'audio/wav', buffer: tone(100 + 20 * (from + n - 1 - i), 0.1) }));
  await page.evaluate(() => modkit.setView('pads')); await page.tap('#grid .pad[data-k="12"]');
  await page.evaluate(() => modkit.setView('sound'));
  const had = await get(() => modkit.mine.length);
  const choose = async (sel, list) => { const [c] = await Promise.all([page.waitForEvent('filechooser'), page.tap(sel)]); await c.setFiles(list); };
  await choose('#loadBtn', [...files(1, 6), { name: 'Notes.wav', mimeType: 'audio/wav', buffer: Buffer.from('not a sound') }]);
  await page.waitForFunction(n => modkit.mine.length === n + 6 && modkit.project.pads[12].name === 'Hit 1', had, { timeout: 8000 }).catch(() => {});
  check(await get(() => modkit.project.pads.slice(12, 17).map(p => p.name).join()) === 'Hit 1,Hit 2,Hit 3,Hit 4,' + await get(() => modkit.project.pads[16].name) && await get(() => modkit.project.pads[16].src?.lib !== undefined), 'files fill the pads by name and stop at the end of the kit');
  check(await get(() => document.querySelector('#status').textContent) === '4 samples on kit 1. 2 more in Sounds, under My samples. 1 not loaded.', 'and it says so: ' + await get(() => document.querySelector('#status').textContent));
  await page.tap('#undo'); await page.waitForTimeout(100);
  check(await get(() => modkit.project.pads[13].name !== 'Hit 2' && modkit.mine.length) === had + 6, 'one Undo puts the pads back and the list stays');
  await page.tap('#libBtn'); await page.tap('#libTabs button:text-is("My samples")'); await page.waitForTimeout(150); await shot(page, 'phone-mine');
  await page.tap('#libList .mine:has-text("Hit 6") button:first-child');
  await page.waitForFunction(() => modkit.project.pads[modkit.project.selected].name === 'Hit 6', null, { timeout: 3000 }).catch(() => {});
  check(await get(() => modkit.project.pads[modkit.project.selected].name) === 'Hit 6', 'a sample from the list goes on the pad');
  await page.tap('#libList .mine:has-text("Hit 5") .danger'); await page.tap('#askYes'); await page.waitForTimeout(200);
  check(await get(() => modkit.mine.length) === had + 5, 'and one can be deleted');
  await page.tap('#libDlg [data-close]');
  await choose('#loadBtn', files(1, 1)); await page.waitForTimeout(600);
  check(await get(() => modkit.mine.length) === had + 5, 'the same file again is not listed twice');
  // A clean start, a kit made of files, and the list still there after the page is opened again.
  await page.tap('#menuBtn').catch(() => {}); await page.evaluate(() => document.querySelector('#newProj').click()); await page.tap('#askYes'); await page.waitForTimeout(300);
  await page.evaluate(() => modkit.setView('pads')); await page.tap('.kit.add'); await choose('#kitList button:text-is("Your own files")', files(20, 16));
  await page.waitForFunction(() => modkit.project.kits.length === 4, null, { timeout: 8000 }).catch(() => {});
  check(await get(() => modkit.project.kits.length === 4 && modkit.project.pads[48].name === 'Hit 20' && modkit.project.pads[63].name === 'Hit 35'), 'sixteen files make a kit of their own');
  await shot(page, 'phone-own-kit');
  const many = await get(() => modkit.mine.length);
  await page.waitForTimeout(700); await page.reload(); await page.waitForFunction(() => window.modkit?.sounds.size >= 40, null, { timeout: 30000 }).catch(() => {});
  check(await get(() => modkit.mine.length) === many && await get(() => modkit.project.pads[63].name === 'Hit 35'), 'and all of it is there the next time: ' + many + ' samples');
  await page.waitForTimeout(400);
  await page.evaluate(() => { modkit.project.selected = 0; modkit.project.bank = 0; modkit.setView('sound'); }); await page.tap('#libBtn'); await page.tap('#libTabs button:text-is("My samples")'); await page.tap('#libList .mine:has-text("Hit 6") button:first-child'); await page.waitForTimeout(300);
  check(await get(() => modkit.project.pads[0].name) === 'Hit 6', 'a sample no pad was using is still there to load');
  await page.tap('#libDlg [data-close]');

  // A project file holds everything, the recording too.
  check(await get(async () => { const buf = await modkit.packed(), flat = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x)), was = flat(modkit.project); await modkit.openBytes(buf, 'x.modkit'); return flat(modkit.project) === was; }), 'a saved project opens the same');

  }

  // Steps: on a page of its own, with a row that runs by itself.
  if (want('steps')) {
    const s = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await s.evaluate(() => modkit.setView('steps')); await s.waitForTimeout(200);
    const at = (row, col) => s.evaluate(([r, c]) => { const g = modkit.steps, b = g.cv.getBoundingClientRect(); return [b.x + g.left + (c + 0.5) * g.colW, b.y + g.h - (r + 0.5) * g.rowH]; }, [row, col]);
    const on = pad => s.evaluate(i => { const c = modkit.project.clips[0]; return (c.lanes?.[i] || c).notes.filter(n => n.pad === i).map(n => n.at).sort((a, b) => a - b); }, pad);
    await s.touchscreen.tap(...await at(13, 2)); await s.waitForTimeout(60);
    check((await on(13)).includes(48), 'a tap in Steps adds a hit');
    await s.touchscreen.tap(...await at(13, 2)); await s.waitForTimeout(60);
    check(!(await on(13)).includes(48), 'and a second tap takes it away');
    await s.mouse.move(...await at(13, 0)); await s.mouse.down(); await s.mouse.move(...await at(13, 1), { steps: 4 }); await s.mouse.move(...await at(13, 4), { steps: 8 }); await s.mouse.up(); await s.waitForTimeout(60);
    check(String(await on(13)) === '0,24,48,72,96', 'a drag paints five');
    await s.fill('#laneSteps', '5'); await s.press('#laneSteps', 'Enter'); await s.selectOption('#laneRate', '1/32'); await s.waitForTimeout(100);
    const was = await s.evaluate(() => { const l = modkit.project.clips[0].lanes[13]; for (const c of modkit.project.clips) { c.notes = []; } return [l.bars * 16, l.rate]; });
    check(String(was) === '5,1/32', 'the row has five steps at its own speed');
    await s.selectOption('#laneSwing', '0'); const n0 = await s.evaluate(() => modkit.pos.notes); await s.tap('#play'); await s.waitForTimeout(1600); await s.tap('#play');
    const heard = await s.evaluate(() => modkit.pos.notes) - n0; check(heard > 10, 'and the player plays it (' + heard + ' hits in 1.6 s)');
    await s.mouse.move(...await at(13, 0)); await s.mouse.down(); await s.waitForTimeout(450); await s.mouse.up(); await s.tap('#splits button:text-is("5:4")'); await s.waitForTimeout(80);
    check((await on(13)).length === 6, 'a held box splits into a tuplet'); await fits(s, 'Steps, tuplet panel'); await shot(s, 'phone-steps-tuplet'); await s.tap('#hitDone');
    await fits(s, 'Steps'); await shot(s, 'phone-steps');
    await s.evaluate(() => modkit.setView('roll')); await s.waitForTimeout(150); await shot(s, 'phone-steps-roll'); await s.evaluate(() => modkit.setView('steps')); await s.waitForTimeout(150);
    await s.waitForTimeout(700); await s.reload(); await s.waitForFunction(() => window.modkit); await s.waitForTimeout(300);
    check((await on(13)).length === 6, 'the row is there after a reload');
    // Recording into a row with its own steps: the hit lands on one of them, and is not doubled.
    await s.evaluate(() => { const l = modkit.project.clips[0].lanes[13]; l.notes = []; l.rate = '1/4'; modkit.project.selected = 12; }); await s.tap('#recSeq'); await s.waitForTimeout(1500);
    await s.evaluate(() => modkit.player.event(1, 13, modkit.project.pads[13].root, 0.9)); await s.waitForTimeout(300); await s.tap('#play');
    const rec = await on(13); check(rec.length === 1 && rec[0] % 24 === 0 && rec[0] < 120, 'a recorded hit lands on one of its steps (' + rec + ')');
    await s.evaluate(() => { modkit.project.selected = 13; modkit.setView('steps'); }); await s.waitForTimeout(150); await s.tap('#laneReset'); await s.waitForTimeout(80);
    check(await s.evaluate(() => !modkit.project.clips[0].lanes[13] && modkit.project.clips[0].notes.some(n => n.pad === 13)), 'Follow clip makes its hits the clip\'s');
    await s.tap('#undo'); await s.waitForTimeout(80); check(await s.evaluate(() => !!modkit.project.clips[0].lanes[13]), 'and Undo brings the row back');
    await s.context().close();
  }
  // Keys, More and a mõdSämpler project, on a page of its own.
  if (want('keys')) {
    const s = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const put = fn => s.evaluate(fn), notes = () => put(() => modkit.pos.notes);
    await s.tap('.kit:nth-child(2)'); await s.tap('.pad[data-k="5"]'); await s.tap('[data-padmode=keys]'); await s.waitForTimeout(150);
    await fits(s, 'Keys'); await shot(s, 'phone-keys');
    check(await put(() => document.querySelector('.key.root').textContent === 'C5' && document.querySelectorAll('.key').length === 24), 'the keys start in the sound\'s own octave');
    await s.tap('#recSeq'); await s.waitForTimeout(200); await put(() => { modkit.project.clips[0].notes = []; });
    await s.tap('.key[data-at="4"]'); await s.tap('.key[data-at="15"]'); await s.waitForTimeout(300); await s.tap('#play');
    check(await put(() => modkit.project.clips[0].notes.filter(n => n.pad === 21).map(n => n.note).sort((a, b) => a - b).join()) === '4,15', 'keys record at their pitch');
    const n0 = await notes(), w = await s.locator('.key[data-at="0"]').boundingBox(), cdp = await s.context().newCDPSession(s), touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: w.y + w.height * 0.85 }] });
    await touch('touchStart', w.x + w.width / 2); for (let k = 1; k < 7; k++) { await touch('touchMove', w.x + w.width * (k + 0.5) + 3 * k); await s.waitForTimeout(40); } await touch('touchEnd'); await s.waitForTimeout(200);
    check(await notes() - n0 === 7 && !await put(() => document.querySelector('.key.down')), 'a finger that slides plays seven keys and leaves none down: ' + (await notes() - n0));
    await s.tap('#octUp'); await s.waitForTimeout(80); check(await put(() => document.querySelector('.key[data-at="0"]').textContent) === 'C6', 'Oct + moves up');
    await s.keyboard.press('KeyX'); await s.waitForTimeout(80); check(await put(() => document.querySelector('.key[data-at="0"]').textContent) === 'C7', 'and so does X');
    await s.keyboard.press('KeyZ'); await s.keyboard.press('KeyZ'); await s.waitForTimeout(80);
    const n1 = await notes(); await s.keyboard.press('KeyW'); await s.waitForTimeout(150); check(await notes() === n1 + 1, 'letters play the keys');
    await put(() => modkit.setView('sound')); await s.waitForTimeout(100); await fits(s, 'Sound with More'); await s.tap('#moreBtn'); await s.waitForTimeout(150); await shot(s, 'phone-more');
    await s.tap('#rootUp'); check(await put(() => modkit.project.pads[21].root) === 73, 'More sets the root note');
    const [d] = await Promise.all([s.waitForEvent('download'), s.tap('#wavPad')]); check(/Kalimba.*\.wav$/.test(d.suggestedFilename()), 'and saves the sound: ' + d.suggestedFilename());
    await s.tap('#moreBtn'); await s.tap('#normPad'); await s.waitForFunction(() => modkit.project.pads[21].src.user, null, { timeout: 3000 }).catch(() => {});
    check(await put(() => { const x = modkit.sounds.get('user:' + modkit.project.pads[21].src.user); return x && Math.max(...x.channels[0].map(Math.abs)) > 0.88; }), 'Normalize brings it up');
    await put(async () => { const S = await import('../modsampler/project.js'); await modkit.openBytes(S.pack(S.defaultProject(), {}), 'Old one.modsampler'); });
    check(await put(() => modkit.project.name === 'Old one' && modkit.project.kits.length === 1 && modkit.project.pads.slice(0, 32).every(p => !p.src || modkit.sounds.has('lib:' + p.src.lib))), 'a mõdSämpler project opens with all its sounds');
    await put(() => modkit.setView('pads')); await s.tap('#play'); await s.waitForTimeout(900); await shot(s, 'phone-from-sampler'); check(await put(() => modkit.pos.notes) > 8, 'and plays'); await s.tap('#play');
    await s.context().close();
  }
  if (want('sizes')) {
  const small = await open({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
  for (const v of ['pads', 'steps', 'roll', 'sound', 'mix']) { await small.evaluate(x => modkit.setView(x), v); await small.waitForTimeout(120); await fits(small, 'Small phone, ' + v); await shot(small, 'small-' + v); }
  await small.evaluate(() => { modkit.setView('roll'); modkit.panel.open(modkit.project.clips[0].notes[0]); }); await small.waitForTimeout(120); await fits(small, 'Small phone, hit panel'); await shot(small, 'small-split');
  await small.evaluate(() => modkit.setView('pads')); await small.tap('[data-padmode=keys]'); await small.waitForTimeout(120); await fits(small, 'Small phone, keys'); await shot(small, 'small-keys');
  const side = await open({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  for (const v of ['steps', 'roll', 'sound', 'mix']) { await side.evaluate(x => modkit.setView(x), v); await side.waitForTimeout(120); await fits(side, 'Phone on its side, ' + v); await shot(side, 'side-' + v); }
  await side.evaluate(() => { modkit.setView('roll'); modkit.panel.open(modkit.project.clips[0].notes[0]); }); await side.waitForTimeout(120); await fits(side, 'Phone on its side, hit panel'); await shot(side, 'side-split');

  await side.tap('[data-padmode=keys]'); await side.waitForTimeout(120); await fits(side, 'Phone on its side, keys'); await shot(side, 'side-keys');

  // ---- a desktop ----
  const big = await open({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  await fits(big, 'Desktop');
  await big.keyboard.press('Space');
  await big.waitForTimeout(900);
  await shot(big, 'desktop-roll');
  await big.keyboard.press('Space');
  await big.evaluate(() => { modkit.setView('roll'); modkit.panel.open(modkit.project.clips[0].notes[2]); });
  await big.click('#splits button:text-is("6:4")'); await big.waitForTimeout(150); await fits(big, 'Desktop, hit panel'); await shot(big, 'desktop-split'); await big.click('#hitDone');
  for (const v of ['steps', 'sound', 'mix']) { await big.evaluate(x => modkit.setView(x), v); await big.waitForTimeout(120); await fits(big, 'Desktop, ' + v); await shot(big, 'desktop-' + v); }

  await big.click('[data-padmode=keys]'); await big.waitForTimeout(120); await fits(big, 'Desktop, keys'); await shot(big, 'desktop-keys');

  }

  check(!errors.length, 'no errors' + (errors.length ? ': ' + [...new Set(errors)].slice(0, 5).join(' | ') : ''));
  await browser.close();
  process.exit(failures ? 1 : 0);
})();
