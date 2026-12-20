// Drives mõdSämpler in Chromium. From the site root:
//   python3 -m http.server 8791 --bind 127.0.0.1 &
//   node modsampler/test/browser.cjs [http://127.0.0.1:8791/modsampler/] [screenshot folder]
// Uses a fake microphone (a beeping tone), so no device is needed.
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const fs = require('fs');
const url = process.argv[2] || 'http://127.0.0.1:8791/modsampler/';
const shots = process.argv[3];
let failures = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) failures++; };

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const context = await browser.newContext({ viewport: { width: 1100, height: 900 }, acceptDownloads: true, permissions: ['microphone'] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const ms = expr => page.evaluate(expr);
  const wavOf = async click => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click(click)]);
    const file = await dl.path();
    const b = fs.readFileSync(file);
    return { name: dl.suggestedFilename(), bytes: b, riff: b.slice(0, 4).toString() === 'RIFF', seconds: (b.length - 44) / (b.readUInt32LE(28)) };
  };

  await page.goto(url);
  await page.waitForFunction(() => window.modsampler && window.modsampler.buffers.size >= 16, null, { timeout: 20000 });
  check(true, 'factory sounds decoded');
  const names = await page.$$eval('#grid .pad b', bs => bs.map(b => b.textContent));
  check(names.length === 16 && names[0] === 'Kick' && names[15] === 'Pandeiro loop', 'bank A pads: ' + names.join(', '));
  if (shots) await page.screenshot({ path: shots + '/desktop-pads.png' });

  // Play a pad and a key.
  await page.click('#grid .pad:nth-child(9)');
  check(await ms(() => window.modsampler.engine().voices.length) > 0, 'a pad plays');
  check(await ms(() => window.modsampler.project.selected) === 8, 'tapping a pad selects it');
  const key = await page.$('#keys .key[data-note="67"]');
  await key.dispatchEvent('pointerdown', { pointerId: 2, clientX: 0, clientY: 0 });
  await page.keyboard.down('g');
  await page.waitForTimeout(50);
  check(await ms(() => document.querySelector('#keys .key.down') !== null), 'computer keys play the keyboard');
  await page.keyboard.up('g');

  // The demo pattern plays.
  await page.click('#play');
  await page.waitForTimeout(1200);
  const playing = await ms(() => window.modsampler.engine().voices.length);
  check(playing > 0, 'Play runs the demo pattern (' + playing + ' voices)');
  const pos = await page.$eval('#pos', o => o.value);
  check(/^\d+\.\d$/.test(pos), 'position shows ' + pos);
  await page.click('#play');

  // Live recording: with Rec on, a pad hit lands in the playing pattern.
  const notesBefore = await ms(() => window.modsampler.project.patterns[0].notes.filter(n => n.pad === 6).length);
  await page.click('#recSeq');
  await page.waitForTimeout(400);
  await page.click('#grid .pad:nth-child(7)');
  await page.waitForTimeout(300);
  await page.click('#recSeq');
  await page.click('#play');
  check(await ms(() => window.modsampler.project.patterns[0].notes.filter(n => n.pad === 6).length) === notesBefore + 1, 'Rec writes a pad hit into the pattern');

  // Sequence view: toggle a step on and off.
  await page.click('[data-view="seq"]');
  const before = await ms(() => window.modsampler.project.patterns[0].notes.length);
  await page.click('#steps .srow:nth-child(6) .step:nth-child(4)');
  check(await ms(() => window.modsampler.project.patterns[0].notes.length) === before + 1, 'a step turns on');
  await page.click('#view-seq [data-bank="1"]');
  check(await ms(() => document.querySelector('#steps .srow button').textContent.startsWith('B1')), 'the sequence view switches to bank B');
  await page.click('#view-seq [data-bank="0"]');
  await page.click('#steps .srow:nth-child(6) .step:nth-child(4)');
  check(await ms(() => window.modsampler.project.patterns[0].notes.length) === before, 'and off');
  if (shots) await page.screenshot({ path: shots + '/desktop-seq.png' });

  // Exports.
  await page.click('[data-view="mix"]');
  const pat = await wavOf('#wavPattern');
  check(pat.riff, `pattern WAV ${pat.name} ${pat.seconds.toFixed(2)} s`);
  check(Math.abs(pat.seconds - 5) < 0.02, 'pattern WAV is exactly 2 bars at 96 BPM (5 s)');
  const song = await wavOf('#wavSong');
  check(song.riff && song.seconds >= 5 && song.seconds <= 9.1, `song WAV ${song.seconds.toFixed(2)} s, tail included`);
  let peak = 0;
  for (let i = 44; i < song.bytes.length; i += 2) peak = Math.max(peak, Math.abs(song.bytes.readInt16LE(i)));
  check(peak > 3000, 'song WAV is not silent (peak ' + peak + ')');
  const padWav = await wavOf('#wavPad');
  check(padWav.riff && padWav.seconds > 0.2, `pad WAV ${padWav.name} ${padWav.seconds.toFixed(2)} s`);
  if (shots) await page.screenshot({ path: shots + '/desktop-mix.png', fullPage: true });

  // Chop the pandeiro loop onto bank B.
  await page.click('[data-view="pads"]');
  await page.click('#grid .pad:nth-child(16)');
  await page.click('[data-view="sound"]');
  await page.click('#chop summary');
  await page.waitForTimeout(100);
  const slices = await page.$eval('#chopInfo', e => e.textContent);
  if (shots) await page.screenshot({ path: shots + '/desktop-sound.png', fullPage: true });
  await page.click('#chopGo');
  const chopped = await ms(() => window.modsampler.project.pads.slice(16).filter(p => p.src).length);
  check(chopped > 3, 'chop put ' + chopped + ' slices on bank B (' + slices + ')');
  check(await ms(() => window.modsampler.project.bank) === 1, 'bank B is shown after a chop');
  check(await ms(() => window.modsampler.project.patterns[0].notes.every(n => n.pad >= 16)), 'the pattern now plays the slices');
  const bpm = await ms(() => window.modsampler.project.bpm);
  check(bpm >= 70 && bpm <= 160, 'tempo fitted to the loop: ' + bpm);

  // Record from the (fake) microphone onto B16.
  await page.click('#grid .pad:nth-child(16)');
  await page.click('[data-view="sound"]');
  await page.click('#recordBtn');
  await page.uncheck('#recWait');
  await page.click('#recGo');
  await page.waitForTimeout(2500);
  await page.click('#recGo');
  await page.waitForFunction(() => !document.getElementById('recDlg').open, null, { timeout: 8000 }).catch(() => {});
  const recPad = await ms(() => window.modsampler.project.pads[31]);
  check(recPad.src && recPad.src.user && /^Recording/.test(recPad.name), 'a mic take lands on B16: ' + recPad.name + ' root ' + recPad.root);
  check(await ms(() => !document.getElementById('recDlg').open), 'the record sheet closes after a take');

  // Resample this app.
  await page.click('#recordBtn');
  await page.click('#srcApp');
  await page.check('#recWait');
  await page.click('#recGo');
  await page.waitForTimeout(300);
  await ms(() => window.modsampler.start());
  await page.waitForTimeout(1500);
  await page.click('#recGo');
  await page.waitForFunction(() => !document.getElementById('recDlg').open, null, { timeout: 8000 }).catch(() => {});
  await ms(() => window.modsampler.stop());
  const res = await ms(() => window.modsampler.project.pads[31]);
  check(res.name === 'Resample 1', 'resampling the app works: ' + res.name);

  // A library sound.
  await page.click('#libBtn');
  await page.click('#libTabs button:has-text("Instruments")');
  await page.click('#libList button:has-text("Grand piano")');
  await page.waitForTimeout(400);
  await page.click('#libDlg [data-close]');
  check(await ms(() => window.modsampler.project.pads[31].name) === 'Grand piano', 'a library sound replaces the pad');

  // Project file round trip, then reload keeps the work.
  const [dl] = await Promise.all([page.waitForEvent('download'), (async () => { await page.click('[data-view="mix"]'); await page.click('#saveProj'); })()]);
  const projBytes = fs.readFileSync(await dl.path());
  check(projBytes.slice(0, 8).toString() === 'MODSMPL1', 'project file saved (' + projBytes.length + ' bytes)');
  const bankB = await ms(() => window.modsampler.project.pads.slice(16).filter(p => p.src).length);
  await page.waitForTimeout(800);
  await page.reload();
  await page.waitForFunction(() => window.modsampler && window.modsampler.buffers.size >= 16, null, { timeout: 20000 });
  check(await ms(() => window.modsampler.project.pads.slice(16).filter(p => p.src).length) === bankB, 'bank B survives a reload');
  check(await ms(() => window.modsampler.project.bpm) === bpm, 'tempo survives a reload');

  // Phone size.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('[data-view="pads"]');
  await page.click('[data-bank="0"]');
  const overflow = await ms(() => document.documentElement.scrollWidth > innerWidth + 1);
  check(!overflow, 'no sideways scroll at phone width');
  if (shots) {
    await page.screenshot({ path: shots + '/phone-pads.png' });
    await page.click('[data-view="sound"]');
    await page.screenshot({ path: shots + '/phone-sound.png', fullPage: true });
    await page.click('[data-view="seq"]');
    await page.screenshot({ path: shots + '/phone-seq.png', fullPage: true });
  }
  check(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failures ? failures + ' failed' : 'all passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
