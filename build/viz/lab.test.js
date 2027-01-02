/* mõdRatio (viz/, once the lab at lab/viz/): measures what the lab changes, rather than reading them.
 *   - it opens on Pulse rings, kaleidoscope and mirror room off, at ÷120;
 *   - speed is pitch ÷ N: presets, the octave − and + and a typed tempo all land on it;
 *   - the Pulse sound is a click per strike when slow (counted) and a pitched pulse wave
 *     at pitch (its partials measured), and Tap to sine is near-pure at pitch;
 *   - the mirror room is 3D: copies through every wall, floor and ceiling, smaller with
 *     each bounce; two facing mirrors give one row; drag looks around, Shift or
 *     "The device" turns the device, Reset puts both back; frames stay bounded;
 *   - 64 lanes of up to 1,000 pulses play without errors, in bounded time per frame.
 *
 * Run: node build/viz/lab.test.js   (Env: URL, VIZ=viz/ to test the live copy once the
 * lab replaces it, PLAYWRIGHT as in viz.test.js.) */
'use strict';
const path = require('path');
let chromium;
try { ({ chromium } = require(process.env.PLAYWRIGHT || 'playwright-core')); }
catch (e) { ({ chromium } = require(path.join(process.env.HOME, 'modriff/node_modules/playwright-core'))); }
const http = require('http');
const fs = require('fs');

const APP = (process.env.VIZ || 'viz/').replace(/\/?$/, '/');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
function serve() {
  const root = path.join(__dirname, '..', '..');
  const server = http.createServer((req, res) => {
    let f = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    fs.readFile(f, (err, body) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
      res.end(body);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}
let fails = 0;
const check = (ok, what, got) => {
  console.log((ok ? 'PASS ' : 'FAIL ') + what + (got !== undefined ? '  (' + JSON.stringify(got) + ')' : ''));
  if (!ok) fails++;
};
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// Records the app's whole output (masterOutput) for `seconds`, in the page.
const RECORD = `async (seconds) => {
  const tap = audio.createScriptProcessor(4096, 2, 2);
  const chunks = [];
  tap.onaudioprocess = (e) => chunks.push(Float32Array.from(e.inputBuffer.getChannelData(0)));
  masterOutput.connect(tap);
  tap.connect(audio.destination);
  await new Promise((r) => setTimeout(r, seconds * 1000));
  masterOutput.disconnect(tap);
  tap.disconnect();
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return { rate: audio.sampleRate, samples: Array.from(out) };
}`;

// Onsets: a jump above `level` after at least `gap` seconds below it.
function onsets(samples, rate, level, gap) {
  let quiet = Infinity, count = 0;
  for (const x of samples) {
    if (Math.abs(x) > level) {
      if (quiet >= gap * rate) count++;
      quiet = 0;
    } else quiet++;
  }
  return count;
}
// Magnitude of one frequency (a single DFT bin, Hann-windowed).
function magnitude(samples, rate, hz) {
  let re = 0, im = 0;
  const n = samples.length;
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1));
    re += samples[i] * w * Math.cos(2 * Math.PI * hz * i / rate);
    im -= samples[i] * w * Math.sin(2 * Math.PI * hz * i / rate);
  }
  return Math.hypot(re, im) / n;
}

(async () => {
  const server = await serve();
  const BASE = process.env.URL ? process.env.URL.replace(/\/?$/, '/') : 'http://127.0.0.1:' + server.address().port + '/';
  const args = { args: ['--autoplay-policy=no-user-gesture-required'] };
  const browser = await chromium.launch({ channel: 'chrome', ...args }).catch(() => chromium.launch(args));
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE + APP);
  await page.waitForTimeout(800);

  try {
    const start = await page.evaluate(() => ({ view: state.view, lens: lens.enabled, room: room.enabled,
      slowdown: state.slowdown, label: $('#rhythm-speed-label').textContent, sound: state.soundMode,
      pressed: $('[data-slowdown][aria-pressed="true"]')?.dataset.slowdown }));
    check(start.view === 'rings' && !start.lens && !start.room, 'opens on Pulse rings, kaleidoscope and mirror room off', start);
    check(start.slowdown === 120 && start.label === '÷120' && start.pressed === '120', 'opens at ÷120', start);
    check(start.sound === 'pulse', 'the strike sound starts as Pulse', start.sound);

    // Speed: every lane at its pitch ÷ N.
    await page.click('[data-slowdown="60"]');
    let s = await page.evaluate(() => ({ n: state.slowdown, c: pulseRates()[0] * cyclesPerSecond(), pitch: state.frequency.notes[0][state.tuning], label: $('#rhythm-speed-label').textContent }));
    check(s.n === 60 && near(s.c, s.pitch / 60, 1e-9) && s.label === '÷60', '÷60 plays the root at its pitch ÷ 60', s);
    await page.click('[data-speed-step="1"]');
    s = await page.evaluate(() => state.slowdown);
    check(near(s, 30, 1e-9), '+ is one octave faster (÷60 → ÷30)', s);
    await page.click('[data-speed-step="-1"]');
    await page.click('[data-speed-step="-1"]');
    s = await page.evaluate(() => state.slowdown);
    check(near(s, 120, 1e-9), '− twice is two octaves slower (÷30 → ÷120)', s);
    // The speed strip has no ends: drag it right (slower) again and again, far past the
    // old ÷100,000 end, then flick it left (faster) up past pitch.
    const strip = await page.locator('#speed-strip').boundingBox();
    const dragStrip = async (dx, steps = 8, pause = 120) => {
      const y = strip.y + strip.height / 2;
      const x = strip.x + strip.width / 2 - dx / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y, { steps });
      await page.waitForTimeout(pause);
      await page.mouse.up();
      return page.evaluate(() => state.slowdown);
    };
    s = await dragStrip(64 * 2);
    check(near(s, 480, 0.01), 'dragging the strip right one ruler-octave length per octave (÷120 → ÷480)', s);
    for (let i = 0; i < 12; i++) s = await dragStrip(64 * 2, 4, 100);
    check(s > 1e9, 'and on and on: far past the old ÷100,000 end', s);
    const label = await page.evaluate(() => $('#rhythm-speed-label').textContent);
    check(/÷\d+(\.\d)?[KMBT]/.test(label), 'the readout stays short at huge numbers', label);
    s = await page.evaluate(() => { setSlowdown(4); return state.slowdown; });
    s = await dragStrip(-64 * 4, 4, 0);
    await page.waitForTimeout(1500);
    s = await page.evaluate(() => ({ n: state.slowdown, min: minSlowdown(), label: $('#rhythm-speed-label').textContent, octaves: $('#speed-octaves').textContent }));
    check(s.n < 1 && near(s.n, s.min, 1e-9) && /above pitch/.test(s.octaves), 'a flick left glides on past pitch and stops at the audible top', s);
    s = await page.evaluate(() => {
      $('#speed-strip').focus();
      setSlowdown(45);
      return state.slowdown;
    });
    await page.keyboard.press('Home');
    s = await page.evaluate(() => state.slowdown);
    check(s === 1, 'Home on the strip goes to pitch', s);
    await page.keyboard.press('ArrowLeft');
    s = await page.evaluate(() => state.slowdown);
    check(near(s, 2 ** (1 / 12), 1e-9), 'arrow keys step a twelfth of an octave', s);
    s = await page.evaluate(() => {
      $('#rate-unit').value = '60'; $('#tempo').value = '110'; $('#tempo').dispatchEvent(new Event('change'));
      return { bpm: cyclesPerSecond() * pulseRates()[state.beatLane] * 60, n: state.slowdown };
    });
    check(near(s.bpm, 110, 1e-6), 'a typed 110 BPM plays the reference lane at 110 BPM', s);

    // Sound. Clicks first: ÷120 on C major, one click per strike.
    await page.click('[data-slowdown="120"]');
    await page.click('#play');
    await page.waitForTimeout(1500);
    const ready = await page.evaluate(() => ({ playing: state.playing, sound: state.sound, audio: audio?.state }));
    check(ready.playing && ready.sound && ready.audio === 'running', 'plays with sound', ready);
    const rates = await page.evaluate(() => pulseRates().map((r) => r * cyclesPerSecond()));
    let rec = await page.evaluate(`(${RECORD})(4)`);
    const clicks = onsets(rec.samples, rec.rate, 0.02, 0.06);
    // Strikes that land within 60 ms of each other are heard (and counted) as one.
    const seconds = rec.samples.length / rec.rate;
    const most = rates.reduce((a, b) => a + b, 0) * seconds;
    check(clicks >= most * 0.6 && clicks <= most + 2, `slow, Pulse is one click per strike (${rates.map((r) => r.toFixed(2)).join(' + ')} Hz over ${seconds.toFixed(1)} s)`, { clicks, most: Math.round(most) });
    const between = rec.samples.filter((x) => Math.abs(x) < 0.005).length / rec.samples.length;
    check(between > 0.9, 'and silence between the clicks', +between.toFixed(3));

    // At pitch: the same signal is now the chord.
    await page.click('[data-slowdown="1"]');
    await page.waitForTimeout(600);
    rec = await page.evaluate(`(${RECORD})(1)`);
    const notes = await page.evaluate(() => state.frequency.notes.map((n) => n[state.tuning]));
    const level = notes.map((hz) => magnitude(rec.samples, rec.rate, hz));
    const off = [notes[0] * 1.06, notes[1] * 1.06, (notes[0] + notes[1]) / 2].map((hz) => magnitude(rec.samples, rec.rate, hz));
    check(Math.min(...level) > 8 * Math.max(...off), 'at pitch, Pulse sounds the chord: C, E and G stand far above the frequencies between', { level: level.map((x) => +x.toFixed(4)), off: off.map((x) => +x.toFixed(4)) });
    const pulseH2 = magnitude(rec.samples, rec.rate, notes[0] * 2) / level[0];
    check(pulseH2 > 0.2, 'a pulse wave: strong harmonics (2nd partial of C vs C)', +pulseH2.toFixed(3));

    await page.click('#tab-sound');
    await page.click('[data-sound-mode="rates"]');
    await page.waitForTimeout(400);
    rec = await page.evaluate(`(${RECORD})(1)`);
    const sineC = magnitude(rec.samples, rec.rate, notes[0]);
    const sineH2 = magnitude(rec.samples, rec.rate, notes[0] * 2) / sineC;
    check(sineH2 < pulseH2 / 2, 'Tap to sine at pitch is much purer than Pulse', +sineH2.toFixed(3));
    await page.click('[data-sound-mode="pulse"]');
    await page.click('#play');
    await page.click('#tab-speed');

    // The mirror room: reflections out to the edges of the stage.
    const coloured = (box) => page.evaluate((box) => {
      renderFrame();
      const c = $('#cradle');
      const k = c.width / c.clientWidth;
      const data = c.getContext('2d').getImageData(box[0] * c.width, box[1] * c.height, box[2] * c.width, box[3] * c.height).data;
      let n = 0;
      for (let i = 0; i < data.length; i += 4) {
        const hi = Math.max(data[i], data[i + 1], data[i + 2]), lo = Math.min(data[i], data[i + 1], data[i + 2]);
        if (hi > 60 && hi - lo > 40) n++;
      }
      return n;
    }, box);
    await page.click('[data-slowdown="120"]');
    const side = [0, 0.1, 0.25, 0.8];
    const plainSide = await coloured(side);
    await page.click('#room-toggle');
    const roomSide = await coloured(side);
    const box = await page.evaluate(() => roomBudget.drawn.map(({ i, j, k, bounces }) => ({ i, j, k, bounces })));
    check(roomSide > Math.max(200, plainSide * 3), 'mirror room: reflections at the sides', { plainSide, roomSide });
    check(box.length >= 10 && box.some((d) => d.j) && box.some((d) => d.i) && box.some((d) => d.k)
      && box.some((d) => d.bounces >= 2), 'mirror box: copies through every wall, the floor and ceiling, and reflections of reflections', box.length);
    // In perspective: a copy seen through more mirrors is further away, so smaller.
    const sizes = await page.evaluate(() => {
      const camera = roomCamera();
      const turn = deviceTurn();
      const box = camera.box;
      // Copies through the far wall, then the wall behind you, then the far wall again...
      const across = (n) => {
        const at = (x) => {
          const [dx, dy, dz] = turn([x, 0, 0]);
          return camera.toScreen(camera.toCamera([dx, dy, mirrorAxis(dz, 2 * n, -box.halfZ, box.halfZ)]));
        };
        return Math.abs(at(1).x - at(-1).x);
      };
      return [0, 1, 2, 3].map((n) => across(n));
    });
    check(sizes.every((size, n) => !n || size < sizes[n - 1]), 'reflections shrink with distance, in perspective', sizes.map((n) => n.toFixed(1)));
    const depth = await page.evaluate(() => {
      roomBudget.allowed = 24; roomBudget.farMax = 1200;
      renderFrame();
      return { reach: roomBudget.reach, far: roomBudget.far, copies3d: roomBudget.images };
    });
    check(depth.reach >= 8 && depth.far > 100, 'reflections go on deep: 8+ bounces, hundreds of far copies', depth);
    await page.selectOption('#room-walls', '2');
    // Facing the side mirror: copy after copy in it, none off that one line.
    const facing = await page.evaluate(() => {
      room.view = { yaw: 1.2, pitch: 0 };
      renderFrame();
      const drawn = roomBudget.drawn.map(({ j, k }) => j || k);
      room.view = { yaw: 0, pitch: 0 };
      return drawn;
    });
    check(facing.length >= 3 && facing.every((offAxis) => !offAxis), 'two facing mirrors: one row of copies, left and right only', facing.length);
    await page.selectOption('#room-walls', '6');

    // Dragging looks around (the device stays put); The device (or Shift) turns the device.
    const canvasBox = await page.locator('#cradle').boundingBox();
    const dragOn = async (shift) => {
      const x = canvasBox.x + canvasBox.width / 2, y = canvasBox.y + canvasBox.height / 2;
      if (shift) await page.keyboard.down('Shift');
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 120, y + 30, { steps: 6 });
      await page.mouse.up();
      if (shift) await page.keyboard.up('Shift');
      return page.evaluate(() => ({ view: { ...room.view }, device: { ...state.camera } }));
    };
    const before = await page.evaluate(() => ({ view: { ...room.view }, device: { ...state.camera } }));
    const looked = await dragOn(false);
    check(looked.view.yaw !== before.view.yaw && looked.device.yaw === before.device.yaw, 'drag looks around the room; the device stays', { before, looked });
    const turned = await dragOn(true);
    check(turned.device.yaw !== looked.device.yaw && turned.view.yaw === looked.view.yaw, 'Shift-drag turns the device; the view stays', turned);
    await page.selectOption('#room-drag', 'device');
    const turned2 = await dragOn(false);
    check(turned2.device.yaw !== turned.device.yaw && turned2.view.yaw === turned.view.yaw, 'Drag turns: The device', turned2);
    await page.click('#camera-reset');
    const reset = await page.evaluate(() => ({ view: room.view, device: state.camera, rings: viewCameras.rings }));
    check(reset.view.yaw === 0 && reset.view.pitch === 0 && reset.device.yaw === reset.rings.yaw, 'Reset view puts both back', reset);
    await page.selectOption('#room-drag', 'look');
    const roomTimes = await page.evaluate(() => {
      const t0 = performance.now();
      for (let i = 0; i < 10; i++) renderFrame(clock() + i * 0.016);
      return { ms: +((performance.now() - t0) / 10).toFixed(1), copies: roomBudget.images };
    });
    check(roomTimes.ms < 40, 'mirror room draws a frame in under 40 ms', roomTimes);
    await page.click('#room-toggle');

    // Finding things: the lane counter is under the stage, and the finder goes to any control.
    await page.click('.quick-mode [data-mode="rhythm"]');
    const lanesBefore = await page.evaluate(() => state.ratio.length);
    await page.click('#quick-lanes-up');
    await page.click('#quick-lanes-up');
    const lanesAfter = await page.evaluate(() => ({ n: state.ratio.length, shown: $('#quick-lane-count').textContent, field: $('#lane-count').value }));
    check(lanesAfter.n === lanesBefore + 2 && lanesAfter.shown === String(lanesAfter.n) && lanesAfter.field === String(lanesAfter.n),
      'the quick bar under the stage adds lanes (and the Lanes tab agrees)', { lanesBefore, lanesAfter });
    await page.click('#quick-lanes-down');
    await page.click('#quick-lanes-down');
    await page.click('.quick-mode [data-mode="frequency"]');
    const quick = await page.evaluate(() => ({ lanesHidden: $('.quick-lanes').hidden, chordShown: !$('.quick-chord').hidden, options: $('#quick-chord').options.length, main: $('#chord-type').options.length }));
    check(quick.lanesHidden && quick.chordShown && quick.options === quick.main && quick.options > 3, 'in chord mode the quick bar shows the chord menu instead', quick);
    await page.selectOption('#quick-chord', { index: 2 });
    const chordSync = await page.evaluate(() => ({ quick: $('#quick-chord').value, main: $('#chord-type').value }));
    check(chordSync.quick === chordSync.main, 'and it is the same chord menu as in the Lanes tab', chordSync);
    await page.click('#tab-sound');
    await page.fill('#find', 'lane');
    const offered = await page.evaluate(() => [...$$('.find-result')].map((b) => b.textContent));
    check(offered[0] === 'Number of lanes', 'typing "lane" offers Number of lanes first', offered);
    await page.press('#find', 'Enter');
    await page.waitForTimeout(150);
    const found = await page.evaluate(() => ({ focus: document.activeElement.id, tab: $('#tab-pattern').getAttribute('aria-selected'), mode: state.mode, visible: !!$('#lane-count').offsetParent }));
    check(found.focus === 'lane-count' && found.tab === 'true' && found.mode === 'rhythm' && found.visible,
      'Enter goes there: Lanes tab, Pulse counts, the lane field focused', found);
    for (const [word, id] of [['bpm', 'tempo'], ['tuning', null], ['record', 'tab-clip'], ['mirror', 'room-toggle']]) {
      await page.fill('#find', word);
      await page.press('#find', 'Enter');
      await page.waitForTimeout(100);
      const where = await page.evaluate(() => ({ id: document.activeElement.id, data: document.activeElement.dataset.tuning, visible: !!document.activeElement.offsetParent }));
      check(where.visible && (id ? where.id === id : !!where.data), `finder: "${word}" reaches its control`, where);
    }
    await page.click('.quick-mode [data-mode="frequency"]');
    await page.click('#tab-speed');

    // Pulse wheel: a point for every pulse, and one line turning once a cycle.
    const wheel = await page.evaluate(() => {
      const at = (cycle, rate) => wheelPulses(cycle, rate).map((pulse) => +mod(pulse / rate, 1).toFixed(6)).sort((a, b) => a - b);
      const flat = ([x, y]) => ({ x, y, scale: 1, depth: 0 });
      const hand = (cycle) => wheelGeometry(flat, 2).hand(cycle);
      const turn = (cycle) => { const p = hand(cycle); return +mod(Math.atan2(p.x, p.y) / TAU, 1).toFixed(6); };
      return { three: at(0.4, 3), four: at(7.9, 4), equal: wheelPulses(5.2, 1.4983).length,
        turns: [0, 0.1, 0.35, 0.6, 1.1].map(turn) };
    });
    check(JSON.stringify(wheel.three) === '[0,0.333333,0.666667]' && JSON.stringify(wheel.four) === '[0,0.25,0.5,0.75]',
      'Pulse wheel: every pulse has its own evenly spaced point, the same on every lap', wheel);
    check(JSON.stringify(wheel.turns) === '[0,0.1,0.35,0.6,0.1]', 'its line turns clockwise at the cycle rate', wheel.turns);

    // 64 lanes reaching 1,000 pulses.
    await page.click('#tab-pattern');
    await page.click('[data-mode="rhythm"]');
    const big = await page.evaluate(async () => {
      laneCount.value = '64'; laneCount.dispatchEvent(new Event('change'));
      $('#sequence-start').value = '937'; $('#sequence-step').value = '1';
      $('#sequential').requestSubmit();
      togglePlay();
      await new Promise((r) => setTimeout(r, 300));
      const times = [];
      for (const view of ['rings', 'wheel', 'traces', 'wave', 'rain', 'interference', 'parallel']) {
        setView(view);
        const t0 = performance.now();
        for (let i = 0; i < 5; i++) renderFrame(clock() + i * 0.016);
        times.push([view, +((performance.now() - t0) / 5).toFixed(1)]);
      }
      room.enabled = true;
      const roomTimes = [];
      for (const view of ['rings', 'wheel', 'traces', 'rain']) {
        setView(view);
        for (let i = 0; i < 12; i++) renderFrame(clock() + i * 0.016);
        const t0 = performance.now();
        for (let i = 0; i < 5; i++) renderFrame(clock() + i * 0.016);
        roomTimes.push([view, +((performance.now() - t0) / 5).toFixed(1), roomBudget.images]);
        roomBudget.allowed = 24;
      }
      room.enabled = false;
      togglePlay();
      return { roomTimes, lanes: state.ratio.length, top: Math.max(...state.ratio), marks: document.querySelectorAll('.pulse-mark').length, combs: document.querySelectorAll('.pulse-track.comb').length, times };
    });
    check(big.lanes === 64 && big.top === 1000, '64 lanes up to 1,000 pulses', { lanes: big.lanes, top: big.top });
    check(big.marks === 0 && big.combs === 64, 'their grid rows are combs, not 64,000 elements', { marks: big.marks, combs: big.combs });
    check(big.times.every(([, ms]) => ms < 60), 'every view draws a 64-lane frame in under 60 ms', big.times);
    check(big.roomTimes.every(([, ms]) => ms < 80), 'mirror room with 64 lanes stays under 80 ms a frame (fewer copies)', big.roomTimes);
    check(errors.length === 0, 'no errors', errors);
  } catch (e) {
    console.log('FAIL threw: ' + e.message);
    fails++;
  }
  await browser.close();
  server.close();
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
