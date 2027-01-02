// Drives the page in Chromium and measures what comes out.
// Run: python3 -m http.server 8790 --bind 127.0.0.1 (from the site root), then
//      node modsinth/test/play.test.cjs
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://127.0.0.1:8790/modsinth/';
let fails = 0;
const fail = (m) => { console.error('FAIL', m); fails++; };
const ok = (c, m) => { if (!c) fail(m); };

(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctxB = await b.newContext({ viewport: { width: 1000, height: 760 }, hasTouch: true });
  const page = await ctxB.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  // Every worklet module's address: a blob: one can lock the page in WebKit while the audio starts.
  await page.addInitScript(() => {
    window.__worklets = [];
    const add = AudioWorklet.prototype.addModule;
    AudioWorklet.prototype.addModule = function (url, o) { window.__worklets.push(String(url)); return add.call(this, url, o); };
  });
  await page.goto(URL);
  const cdp = await ctxB.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const keyAt = (note) => page.evaluate(n => {
    const el = document.querySelector('#kb [data-note="' + n + '"]'); if (!el) return null;
    const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.8 };
  }, note);
  // Peak and spectral centroid of one synth's output (its own analyser, after its level).
  const measure = (i, ms) => page.evaluate(([i, ms]) => new Promise(res => {
    const tr = window.modSinth.tracks()[i], an = tr.an, c = window.modSinth.ctx();
    const t = new Float32Array(an.fftSize), f = new Float32Array(an.frequencyBinCount);
    let peak = 0, num = 0, den = 0, hi = 0, fr = 0; const t0 = performance.now();
    const tick = () => {
      an.getFloatTimeDomainData(t); an.getFloatFrequencyData(f);
      for (const v of t) peak = Math.max(peak, Math.abs(v));
      const hz = c.sampleRate / 2 / f.length;
      for (let k = 1; k < f.length; k++) { const p = Math.pow(10, f[k] / 10); num += p * k * hz; den += p; if (k * hz > 5000 && k * hz < 12000) hi += p; }
      fr++;
      if (performance.now() - t0 < ms) setTimeout(tick, 16); else res({ peak, centroid: den ? num / den : 0, air: 10 * Math.log10((hi + 1e-20) / (den + 1e-20)) });
    };
    tick();
  }), [i, ms || 300]);
  const hold = async (note, ms, id) => {
    const k = await keyAt(note);
    await touch('touchStart', [{ x: k.x, y: k.y, id: id || 1 }]);
    await page.waitForTimeout(ms || 350);
  };
  const lift = async (note, id) => { const k = await keyAt(note); await touch('touchEnd', [{ x: k.x, y: k.y, id: id || 1 }]); };

  // ── First touch starts everything; synth 1 plays.
  await hold(60, 50);
  await page.waitForFunction(() => window.modSinth.cur().eng.ready, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  let m = await measure(0);
  console.log('synth 1 first touch: peak', m.peak.toFixed(3));
  ok(m.peak > 0.01, 'no sound from the first touch');
  await lift(60);

  const mods = await page.evaluate(() => window.__worklets);
  console.log('worklet modules:', mods.join(', '));
  ok(mods.length && mods.every(u => !/^(blob|data):/.test(u)), 'a worklet module did not load from its own address');

  // ── Six synths: add five, every one plays its own sound, on its own bus.
  for (let i = 0; i < 5; i++) await page.click('.trk.add');
  await page.waitForFunction(() => window.modSinth.tracks().every(t => t.eng.ready), null, { timeout: 20000 });
  const names = await page.evaluate(() => window.modSinth.tracks().map(t => t.kind + ':' + t.name));
  console.log('synths:', names.join(', '));
  ok(names.length === 6, 'six synths');
  ok(!(await page.$('.trk.add')), 'no + after six');
  for (let i = 0; i < 6; i++) {
    await page.evaluate(i => window.modSinth.setFocus(i), i);
    await page.waitForTimeout(100);
    const note = await page.evaluate(() => window.modSinth.cur().kb + 12);
    await hold(note, 400, 2);
    const own = await measure(i, 250);
    const other = await measure((i + 1) % 6, 150);
    await lift(note, 2);
    console.log(`  synth ${i + 1} ${names[i].padEnd(16)} own peak ${own.peak.toFixed(3)}  next synth ${other.peak.toFixed(4)}`);
    ok(own.peak > 0.01, `synth ${i + 1} silent`);
    ok(own.peak < 1.2, `synth ${i + 1} too loud`);
    ok(other.peak < 0.002, `synth ${i + 1}'s note leaked onto synth ${(i + 1) % 6 + 1}`);
    await page.waitForTimeout(600);
  }

  // ── The pad: right is brighter, on a mõdSïnth that opens, one that closes, and Mega.
  for (const [i, spec] of [[0, { kind: 'ms', name: 'Saw Bass' }], [0, { kind: 'ms', name: 'Soft E-Piano' }], [3, { kind: 'mega', name: 'Mega' }]]) {
    await page.evaluate(([i, s]) => { window.modSinth.setFocus(i); window.modSinth.setSound(window.modSinth.cur(), s); }, [i, spec]);
    await page.waitForTimeout(250);
    const pad = await page.evaluate(() => { const r = document.getElementById('pad').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
    const res = {};
    // Each side gets a fresh note, so a note that decays or brightens over time is not
    // compared with itself a second later.
    for (const side of [0.02, 0.98]) {
      const p = { x: pad.l + pad.w * side, y: pad.t + pad.h * 0.97, id: 4 };
      await touch('touchStart', [p]); await touch('touchEnd', [p]);
      await page.waitForTimeout(100);
      await hold(48, 450, 3);
      res[side] = await measure(i, 300);
      await lift(48, 3); await page.waitForTimeout(700);
    }
    /* Brightness two ways, since each misleads on its own: the centroid sits low on Mega, whose
       resonant peak at 3 kHz holds it there while the open filter adds air above 5 kHz; the share
       above 5 kHz is lifted on a quiet, dark E-piano by a faint noise floor while its centroid jumps
       fivefold. Right must clearly win on one and not clearly lose on the other. */
    const L = res[0.02], R = res[0.98], cr = R.centroid / L.centroid, da = R.air - L.air;
    console.log(`pad ${spec.name.padEnd(13)} left to right: centroid ${L.centroid.toFixed(0)} -> ${R.centroid.toFixed(0)} Hz, above 5 kHz ${L.air.toFixed(1)} -> ${R.air.toFixed(1)} dB`);
    ok((cr > 1.15 && da > -6) || (da > 3 && cr > 0.7), spec.name + ': right of the pad is not brighter');
    await page.click('#home'); await page.waitForTimeout(600);
  }

  // ── Sequencer: notes on two synths play in time, the right number, and stop.
  await page.evaluate(() => {
    const t = window.modSinth.tracks();
    t[0].pat = { len: 16, notes: [[0, 60, 2, 0.9], [4, 64, 2, 0.9], [8, 67, 2, 0.9], [12, 72, 2, 0.9]] };
    t[1].pat = { len: 16, notes: [[0, 36, 1, 0.9], [2, 36, 1, 0.9], [6, 43, 1, 0.9], [10, 41, 1, 0.9]] };
    for (let i = 2; i < 6; i++) t[i].pat = { len: 16, notes: [] };
    window.__ons = {};
    t.forEach((tr, i) => { const f = tr.eng.noteOnAt.bind(tr.eng); tr.eng.noteOnAt = (n, v, at, id) => { (window.__ons[i] = window.__ons[i] || []).push([n, at]); return f(n, v, at, id); }; });
  });
  await page.click('button[data-view="seq"]');
  const bpm = await page.evaluate(() => +document.getElementById('bpm').value);
  await page.click('#play');
  const bar = 4 * 60 / bpm;
  await page.waitForTimeout(bar * 2000 + 150);
  const mid = await Promise.all([measure(0, 400), measure(1, 400)]);
  await page.click('#play');   // stop
  await page.waitForTimeout(bar * 1000 + 3000);
  const after = await page.evaluate(() => {
    const out = {}; for (const k in window.__ons) out[k] = window.__ons[k];
    return out;
  });
  const n0 = (after[0] || []).length, n1 = (after[1] || []).length, bars = n0 / 4;
  console.log(`sequence: synth 1 ${n0} notes, synth 2 ${n1} notes over ~${bars} bars; peaks while playing ${mid[0].peak.toFixed(3)} / ${mid[1].peak.toFixed(3)}`);
  ok(n0 >= 8 && n1 === n0, 'synths 1 and 2 played different numbers of notes');
  ok(Object.keys(after).every(k => k === '0' || k === '1'), 'an empty pattern played notes');
  const ts = (after[0] || []).map(x => x[1]), sd = 60 / bpm / 4;
  const gaps = ts.slice(1).map((t, i) => t - ts[i]);
  ok(gaps.every(g => Math.abs(g - 4 * sd) < 0.002), 'synth 1 notes are not a beat apart: ' + gaps.map(g => g.toFixed(3)).join(' '));
  const silent = await Promise.all([measure(0, 300), measure(1, 300)]);
  console.log('after stop: peaks', silent[0].peak.toFixed(4), silent[1].peak.toFixed(4));
  ok(silent[0].peak < 0.003 && silent[1].peak < 0.003, 'sound after stop');

  // ── The grid: a tap adds a note, a drag makes it longer, a second tap removes it.
  await page.evaluate(() => window.modSinth.setFocus(2));
  await page.evaluate(() => { window.modSinth.cur().pat.notes = []; window.modSinth.cur().grid = 48; });
  await page.click('button[data-view="seq"]'); await page.waitForTimeout(150);
  const g = await page.evaluate(() => { const r = document.getElementById('grid').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
  const cw = (g.w - 34) / 16, rh = g.h / 25;
  const at = (s, row) => ({ x: g.l + 34 + cw * (s + 0.5), y: g.t + rh * (row + 0.5) });
  let p0 = at(2, 12), p1 = at(5, 12);
  await page.mouse.move(p0.x, p0.y); await page.mouse.down(); await page.mouse.move(p1.x, p1.y, { steps: 5 }); await page.mouse.up();
  let notes = await page.evaluate(() => window.modSinth.cur().pat.notes);
  console.log('grid after drag:', JSON.stringify(notes));
  ok(notes.length === 1 && notes[0][0] === 2 && notes[0][1] === 48 + 12 && notes[0][2] === 4, 'grid drag');
  await page.mouse.click(p0.x, p0.y);
  notes = await page.evaluate(() => window.modSinth.cur().pat.notes);
  ok(notes.length === 0, 'grid tap did not remove the note');

  // ── Recording: with Rec on, a played key lands in the focused synth's pattern.
  await page.click('#rec'); await page.waitForTimeout(600);
  await page.keyboard.down('KeyD'); await page.waitForTimeout(Math.round(sd * 2 * 1000)); await page.keyboard.up('KeyD');
  await page.waitForTimeout(100);
  await page.click('#rec'); await page.click('#play');
  notes = await page.evaluate(() => window.modSinth.cur().pat.notes);
  const kbBase = await page.evaluate(() => window.modSinth.cur().kb);
  console.log('recorded:', JSON.stringify(notes));
  ok(notes.length === 1 && notes[0][1] === kbBase + 4 && notes[0][2] >= 1 && notes[0][2] <= 3, 'recording');
  await page.waitForTimeout(800);

  // ── Moves: with Rec on, the pad held during the bar is recorded into the pattern, and played back after.
  await page.evaluate(() => { window.modSinth.setFocus(0); const t = window.modSinth.cur(); window.modSinth.setSound(t, { kind: 'ms', name: 'Saw Bass' }); t.pat = { len: 16, notes: [[0, 36, 4, 0.9], [8, 43, 4, 0.9]], moves: {} }; });
  await page.click('button[data-view="play"]'); await page.waitForTimeout(200);
  const pb = await page.evaluate(() => { const r = document.getElementById('pad').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
  await page.click('#rec');
  const barMs = 4 * 60 / bpm * 1000;
  await page.waitForTimeout(300);
  // Hold the pad and sweep it left to right across one bar.
  await page.mouse.move(pb.l + pb.w * 0.1, pb.t + pb.h * 0.5); await page.mouse.down();
  for (let k = 1; k <= 10; k++) { await page.mouse.move(pb.l + pb.w * (0.1 + 0.08 * k), pb.t + pb.h * 0.5); await page.waitForTimeout(barMs / 10); }
  await page.mouse.up();
  await page.click('#rec');   // Rec off, still playing
  const rec1 = await page.evaluate(() => (window.modSinth.cur().pat.moves[1] || []).slice());
  const got = rec1.filter(v => v != null);
  console.log('moves recorded on Tone:', got.length, 'steps,', rec1.map(v => v == null ? '.' : v.toFixed(1)).join(' '));
  // The sweep starts wherever the loop happened to be, so read it from its lowest step round the bar, not from step 0.
  const from = rec1.indexOf(Math.min(...got)), round = rec1.slice(from).concat(rec1.slice(0, from)).filter(v => v != null);
  ok(got.length >= 12 && round[round.length - 1] > round[0] + 0.3, 'pad moves were not recorded across the bar');
  ok(!(await page.evaluate(() => window.modSinth.cur().pat.moves[2])), 'Motion recorded though its slider was not touched');
  // A slow drag may wrap around and replace the first few steps. Compare a full
  // cycle with what actually survived recording, including order and repetitions.
  const seen = await page.evaluate(async ms => {
    const eng = window.modSinth.cur().eng, original = eng.setMacro, out = [];
    eng.setMacro(1, 0.95);
    eng.setMacro = function (i, v) {
      const result = original.call(this, i, v);
      if (i === 1) out.push(+this.get('macro.1'));
      return result;
    };
    try { await new Promise(resolve => setTimeout(resolve, ms)); }
    finally { eng.setMacro = original; }
    return out;
  }, 2 * barMs + 200);
  console.log('Recorded Tone:', got, 'played back:', seen);
  ok(seen.length >= got.length && got.some((_, start) =>
    seen.every((v, i) => Math.abs(v - got[(start + i) % got.length]) < 0.001)),
    'Tone playback diverged from the recorded steps');
  await page.click('#play'); await page.waitForTimeout(300);
  // Drawn by hand: a press in the Space row sets that step.
  await page.click('button[data-view="seq"]'); await page.waitForTimeout(200);
  const mvb = await page.evaluate(() => { const r = document.getElementById('moves').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; });
  await page.mouse.click(mvb.l + 34 + (mvb.w - 34) / 16 * 2.5, mvb.t + mvb.h * (3 / 4) + mvb.h / 4 * 0.3);
  const sp = await page.evaluate(() => window.modSinth.cur().pat.moves[4]);
  ok(sp && sp[2] > 0.5 && sp[2] < 0.85 && sp.filter(v => v != null).length === 1, 'drawing a move by hand: ' + JSON.stringify(sp));
  ok(await page.evaluate(() => !document.getElementById('moves-clear').hidden), 'Clear moves is not offered');
  await page.click('#moves-clear');
  ok(await page.evaluate(() => Object.keys(window.modSinth.cur().pat.moves).length === 0), 'Clear moves');

  // ── Edit: a knob turned on the panel is heard, kept, and survives a reload.
  await page.evaluate(() => { window.modSinth.setFocus(0); window.modSinth.setSound(window.modSinth.cur(), { kind: 'ms', name: 'Saw Bass' }); });
  await page.click('button[data-view="edit"]');
  await page.click('.mu-tab:has-text("Filter")');
  await page.waitForTimeout(200);
  const knob = await page.$('#ed-ms [data-param="flt1.res"]');
  ok(!!knob, 'no resonance knob on the Filter page');
  const before = await page.evaluate(() => window.modSinth.cur().eng.get('flt1.res'));
  await knob.scrollIntoViewIfNeeded();
  const kbx = await knob.boundingBox();
  await page.mouse.move(kbx.x + kbx.width / 2, kbx.y + 20); await page.mouse.down();
  await page.mouse.move(kbx.x + kbx.width / 2, kbx.y - 60, { steps: 8 }); await page.mouse.up();
  const afterRes = await page.evaluate(() => window.modSinth.cur().eng.get('flt1.res'));
  console.log('resonance knob', before.toFixed(3), '->', afterRes.toFixed(3));
  ok(afterRes > before + 0.05, 'knob did not turn');
  // Macro links: pick Macro 2, turn Drive, and Macro 2 moves Drive; the value stays, the ring shows, the chip unlinks it.
  const mbarH = await page.evaluate(() => { const r = document.querySelector('#ed-ms .mu-mbar').getBoundingClientRect(); return Math.round(r.height); });
  await page.click('#ed-ms .mu-mslot:nth-child(2) .mu-mlink');
  const drv = await page.$('#ed-ms .mu-page.on [data-param="flt1.drive"]');
  await drv.scrollIntoViewIfNeeded();
  const dbx = await drv.boundingBox(), drv0 = await page.evaluate(() => window.modSinth.cur().eng.get('flt1.drive'));
  await page.mouse.move(dbx.x + dbx.width / 2, dbx.y + 20); await page.mouse.down();
  await page.mouse.move(dbx.x + dbx.width / 2, dbx.y - 40, { steps: 8 }); await page.mouse.up();
  const ln = await page.evaluate(() => { const k = document.querySelector('#ed-ms .mu-page.on [data-param="flt1.drive"]'), e = window.modSinth.cur().eng;
    const r = e.matrix.find(x => x.src === 'm2' && x.dst === 'flt1.drive'); return { amt: r ? r.amt : 0, v: e.get('flt1.drive'), ring: k.querySelectorAll('.kring').length }; });
  console.log('macro bar', mbarH, 'px; Macro 2 -> Filter 1 Drive', JSON.stringify(ln));
  ok(ln.amt > 0.2 && ln.v === drv0 && ln.ring === 1, 'a knob turned while a macro is picked is linked to it');
  await page.click('#ed-ms .mu-mchip:has-text("Filter 1 Drive")');
  ok(await page.evaluate(() => !window.modSinth.cur().eng.matrix.some(x => x.src === 'm2' && x.dst === 'flt1.drive')), 'the chip unlinks');
  await page.click('#ed-ms .mu-mdet-done');
  // Mega's editor
  await page.evaluate(() => window.modSinth.setFocus(3));
  await page.waitForTimeout(100);
  const mv = await page.evaluate(() => { const r = [...document.querySelectorAll('#ed-mega-rack .mg-row')].find(x => x.textContent.startsWith('Voices')).querySelector('input'); r.value = 3; r.dispatchEvent(new Event('input')); return window.modSinth.cur().eng.patch.voices; });
  ok(mv === 3, 'Mega voices slider');

  // ── Library: search finds a sound and puts it on the synth you are on.
  await page.evaluate(() => window.modSinth.setFocus(4));
  await page.click('button[data-view="play"]');
  await page.click('.snd.lib:has-text("All sounds")');
  await page.fill('#lib-q', 'cello');
  await page.waitForTimeout(100);
  const found = await page.$$eval('#lib-list .snd span', a => a.map(x => x.textContent));
  console.log('search "cello":', found.join(', '));
  ok(found.includes('Cello'), 'search');
  await page.click('#lib-list .snd');
  ok(await page.evaluate(() => window.modSinth.cur().name === 'Cello' && document.getElementById('lib').hidden), 'pick from library');
  const shownNames = await page.evaluate(() => { document.querySelector('.snd.lib').click(); const out = []; document.querySelectorAll('#lib-cats .cat').forEach(c => { c.click(); document.querySelectorAll('#lib-list .snd span').forEach(s => out.push(s.textContent)); }); document.getElementById('lib-close').click(); return out; });
  const BRANDS = /\b(101|PPG|Solina|Odyssey|Farfisa|Vox Continental|CZ|Wurly|Juno|Jupiter|Prophet|Moog|DX|Rhodes|Mellotron|Oberheim|Roland|Korg|Yamaha|Serum|Massive)\b/;
  const bad = shownNames.filter(n => BRANDS.test(n));
  console.log('library names shown:', shownNames.length, bad.length ? 'with product names: ' + bad.join(', ') : 'none a product name');
  ok(bad.length === 0, 'product names in the library');
  await page.click('.snd.lib:has-text("Roll")');
  ok(await page.evaluate(() => window.modSinth.cur().patchName === null && Object.keys(window.modSinth.cur().edits).length > 5), 'roll');

  // ── Mute and solo.
  await page.click('button[data-view="mix"]');
  await page.click('.mx:nth-child(2) [data-k="solo"]');
  await page.waitForTimeout(200);
  // Heard, not read off the gain: a sleeping synth's gain node is not run, so its value lags.
  const heard = [];
  for (const i of [1, 4]) {
    await page.evaluate(i => { window.modSinth.setFocus(i); }, i);
    await page.keyboard.down('KeyA'); await page.waitForTimeout(350);
    heard.push((await measure(i, 200)).peak);
    await page.keyboard.up('KeyA'); await page.waitForTimeout(400);
  }
  console.log('with synth 2 solo: synth 2 peak', heard[0].toFixed(3), ' synth 5 peak', heard[1].toFixed(4));
  ok(heard[0] > 0.01 && heard[1] < 0.002, 'solo');
  await page.click('.mx:nth-child(2) [data-k="solo"]');

  // ── Reload: the whole project comes back.
  const snap = await page.evaluate(() => window.modSinth.tracks().map(t => [t.kind, t.name, t.pat.notes.length, t.kind === 'ms' ? +t.eng.get('flt1.res').toFixed(4) : t.eng.patch.voices]));
  await page.waitForTimeout(700);
  await page.reload();
  await page.waitForTimeout(300);
  const back = await page.evaluate(() => window.modSinth.tracks().map(t => [t.kind, t.name, t.pat.notes.length, t.kind === 'ms' ? +t.eng.get('flt1.res').toFixed(4) : t.eng.patch.voices]));
  console.log('reload:', JSON.stringify(back) === JSON.stringify(snap) ? 'same project' : 'DIFFERENT\n  ' + JSON.stringify(snap) + '\n  ' + JSON.stringify(back));
  ok(JSON.stringify(back) === JSON.stringify(snap), 'project did not survive a reload');

  if (errors.length) fail('console errors: ' + errors.join(' | '));
  await page.screenshot({ path: process.env.SHOT || '/tmp/modsinth.png' });
  await b.close();
  console.log(fails ? 'FAILED ' + fails : 'ok');
  process.exitCode = fails ? 1 : 0;
})();
