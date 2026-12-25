/* Plays mõdKeys in a real browser. Serve the site on 8790 first:
     python3 -m http.server 8790 --bind 127.0.0.1
     node piano/test/play.test.cjs            (needs playwright; BASE=... for another address)
   Everything is played with the screen keys, the computer keys or a pretend MIDI keyboard. */
const { chromium, devices } = require("playwright");
const assert = require("node:assert/strict");
const BASE = process.env.BASE || "http://127.0.0.1:8790/piano/";
const phone = { ...devices["iPhone 13"], deviceScaleFactor: 1 };

// a MIDI keyboard to play from the test, and a tap on everything that reaches the speakers
const RIG = () => {
  const inp = { id: "t", name: "Test keys", onmidimessage: null };
  if (location.search.includes("midi")) navigator.requestMIDIAccess = async () => ({ inputs: new Map([["t", inp]]), onstatechange: null });
  else delete Navigator.prototype.requestMIDIAccess;
  window.midi = (a, b, c) => inp.onmidimessage({ data: [a, b, c] });
  const connect = AudioNode.prototype.connect; window.peak = 0; window.starts = 0;
  AudioNode.prototype.connect = function (to, ...r) {
    if (to === this.context.destination && !this.__tap) {
      const an = this.context.createAnalyser(); an.fftSize = 2048; const buf = new Float32Array(2048);
      setInterval(() => { an.getFloatTimeDomainData(buf); for (const x of buf) window.peak = Math.max(window.peak, Math.abs(x)); }, 25);
      connect.call(this, an);
    }
    return connect.call(this, to, ...r);
  };
  const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { window.starts++; return start.apply(this, a); };
  // play what is wanted (or a wrong key) on the screen's keys
  window.key = (m, ms = 30) => { const kb = document.querySelector("main:not([hidden]) .kb"), k = kb.querySelector(`[data-m="${m}"]`), r = k.getBoundingClientRect(), id = 100 + m;
    const o = { pointerId: id, clientX: r.left + r.width / 2, clientY: r.bottom - 6, bubbles: true, cancelable: true };
    k.dispatchEvent(new PointerEvent("pointerdown", o)); setTimeout(() => kb.dispatchEvent(new PointerEvent("pointerup", o)), ms); };
  window.playTurn = (wrongAt = []) => { const S = __mk.state(), n = S.i; if (wrongAt.includes(n)) key(S.moms[n].midis[0] === 60 ? 62 : 60); S.moms[n].midis.forEach(m => key(m)); };
  // keep time from the app's own clock, `late` beats off
  window.playTime = (late = 0) => { const S = __mk.state(), done = new Set(); const id = setInterval(() => { const T = __mk.state(); if (!T || T.mode !== "intime") { clearInterval(id); return; }
    const b = T.b0 + (performance.now() - T.start) / 1000 / (60 / (T.play.tempo * (T.spd || window.speed || 1)));
    for (let i = T.from; i < T.to; i++) if (!done.has(i) && b >= T.moms[i].t + late && b < T.moms[i].t + 0.3) { done.add(i); T.moms[i].midis.forEach(m => key(m)); } }, 4); };
};

const tests = {
  async "a first visit: one tune to start with, and it plays to five stars on a phone"(open) {
    const p = await open(phone);
    assert.equal(await p.locator(".planit").count(), 1);
    await p.click(".planit");
    // the whole keyboard on screen, keys wide enough for a finger
    const box = await p.locator("#kb").boundingBox(), w = await p.locator("#kb .w").first().boundingBox();
    assert.ok(box.y + box.height <= p.viewportSize().height + 1, "keys below the fold"); assert.ok(w.width > 32, "key " + w.width);
    const before = box.y;
    await p.evaluate(() => key(__mk.state().moms[0].midis[0])); await p.waitForTimeout(80);
    assert.equal(await p.evaluate(() => __mk.state().i), 1);
    assert.ok(Math.abs((await p.locator("#kb").boundingBox()).y - before) < 2, "the keys moved as it began");
    for (let i = 1; i < 17; i++) { await p.evaluate(() => playTurn()); await p.waitForTimeout(25); }
    assert.equal(await p.locator("#cheer-stars .on").count(), 5);
    assert.equal(await p.locator("#cheer-fix").isVisible(), false);
    const s = await p.evaluate(() => ({ pr: __mk.progress(), k: __mk.known(), starts, days: __mk.days() }));
    assert.equal(s.pr["hot-cross-buns"].L1, 5); assert.deepEqual(s.k["hot-cross-buns"].L1, [1, 1, 1, 1]);
    assert.ok(s.starts > 17, "the backing plays under the tune: " + s.starts); assert.equal(Object.values(s.days)[0].n, 17);
    await p.click("#cheer-shelf"); await p.waitForSelector(".planit.done");
    await p.reload(); assert.equal(await p.locator(".planit.done").count(), 1, "today's plan was dealt again");
    assert.equal(await p.locator(".day.now").count(), 1);
  },
  async "slips are found, drilled through four steps, and come back known"(open) {
    const p = await open({}); await p.goto(BASE + "#song-mary"); await p.waitForTimeout(200);
    await p.evaluate(() => { speed = 1.2; });
    await p.click("#faster"); await p.click("#faster");
    await p.click("#inputs button:has-text('This screen')"); await p.click("#turn");
    // bar 3 is notes 7 to 9
    const n = await p.evaluate(() => __mk.state().moms.length);
    for (let i = 0; i < n; i++) { await p.evaluate(() => playTurn([7, 8, 9])); await p.waitForTimeout(20); }
    assert.equal(await p.locator("#cheer-stars .on").count(), 3);
    assert.equal(await p.textContent("#cheer-fix .lbl"), "Fix bar 3");
    await p.click("#cheer-fix");
    assert.deepEqual(await p.evaluate(() => [__mk.state().from, __mk.state().to]), [7, 10]);
    for (let i = 0; i < 3; i++) { await p.evaluate(() => playTurn()); await p.waitForTimeout(20); }
    for (const step of [1, 2, 3]) {
      await p.waitForFunction(s => { const S = __mk.state(); return S.mode === "intime" && S.drill && S.drill.step === s && S.start > performance.now(); }, step, { timeout: 9000 });
      await p.evaluate(() => playTime());
    }
    await p.waitForFunction(() => !__mk.state().drill, null, { timeout: 15000 });
    assert.match(await p.textContent("#say"), /Bar 3 is yours/);
    assert.ok((await p.evaluate(() => __mk.known().mary.L1[2])) > 0.95);
    assert.equal(await p.locator("#fix").isVisible(), false);
    assert.equal(await p.textContent("#speed"), "120%", "the drill kept its own speed");
  },
  async "in time: on the beat is five stars, late is said, silence is not"(open) {
    const p = await open({}); await p.goto(BASE + "#song-hot-cross-buns"); await p.waitForTimeout(700);
    await p.click("#inputs button:has-text('This screen')"); await p.click("#faster"); await p.click("#faster"); await p.evaluate(() => { speed = 1.2; });
    await p.click("#intime"); await p.evaluate(() => playTime());
    await p.waitForSelector("#cheer:not([hidden])", { timeout: 20000 });
    assert.match(await p.textContent("#cheer-text"), /Every note right/);
    await p.click("#cheer-again"); await p.click("#intime"); await p.evaluate(() => playTime(0.17));
    await p.waitForSelector("#cheer:not([hidden])", { timeout: 20000 });
    assert.match(await p.textContent("#cheer-text"), /come in late/);
    const peak = await p.evaluate(() => peak); assert.ok(peak > 0.05 && peak < 1, "peak " + peak);
  },
  async "bars picked on the map loop, and let go"(open) {
    const p = await open({}); await p.goto(BASE + "#song-ode-to-joy"); await p.waitForTimeout(200);
    const b = await p.locator("#map").boundingBox(), x = f => b.x + b.width * f;
    await p.mouse.move(x(0.3), b.y + 9); await p.mouse.down(); await p.mouse.move(x(0.45), b.y + 9); await p.mouse.up();
    assert.deepEqual(await p.evaluate(() => __mk.state().range), [2, 3]);
    await p.click("#inputs button:has-text('This screen')"); await p.click("#turn");
    const len = await p.evaluate(() => __mk.state().to - __mk.state().from);
    for (let i = 0; i < len; i++) { await p.evaluate(() => playTurn()); await p.waitForTimeout(20); }
    assert.equal(await p.locator("#cheer").isVisible(), false);
    await p.waitForFunction(() => __mk.state().i === __mk.state().from, null, { timeout: 3000 });
    assert.equal(await p.evaluate(() => __mk.state().mode), "turn");
    await p.click("#whole"); assert.deepEqual(await p.evaluate(() => [__mk.state().from, __mk.state().range, __mk.state().mode]), [0, null, null]);
    await p.locator("#map").focus(); await p.keyboard.press("ArrowRight"); await p.keyboard.press("Shift+ArrowRight");
    assert.deepEqual(await p.evaluate(() => __mk.state().range), [0, 1]);
    await p.keyboard.press("Escape"); assert.equal(await p.evaluate(() => __mk.state().range), null);
  },
  async "every tune opens and draws at every level, as falling notes and as sheet music"(open) {
    const p = await open({}); await p.goto(BASE + "#song-ode-to-joy");
    const bad = await p.evaluate(async () => {
      const out = []; document.querySelector("[data-view=sheet]").click();
      for (const s of MK.SONGS) { location.hash = "#song-" + s.id; await new Promise(r => setTimeout(r, 15));
        for (let i = 0; i < MK.levels(s).length; i++) { document.querySelectorAll("#levels .lv")[i]?.click(); const S = __mk.state();
          if (S.song.id !== s.id || !document.querySelector("#staff svg") || !document.querySelector(".mk-finger")) out.push(s.id + " " + (i + 1)); } }
      return out; });
    assert.deepEqual(bad, []);
  },
  async "reading: sheet music only, no key given away, a new piece after"(open) {
    const p = await open({}); await p.goto(BASE + "#read"); await p.locator(".readlv").nth(3).click(); await p.waitForTimeout(200);
    assert.equal(await p.locator("#paper").isVisible(), true); assert.equal(await p.locator("#kb .want, #kb .glow").count(), 0);
    await p.click("#inputs button:has-text('This screen')"); await p.click("#turn");
    assert.equal(await p.locator("#kb .want").count(), 0); assert.equal(await p.textContent("#say"), "Play the blue notes together.");
    for (let i = await p.evaluate(() => __mk.state().moms.length); i; i--) { await p.evaluate(() => playTurn()); await p.waitForTimeout(12); }
    const was = p.url(); assert.equal(await p.textContent("#cheer-next .lbl"), "Try level 5 ›"); await p.click("#cheer-next"); await p.waitForTimeout(150);
    assert.notEqual(p.url(), was); assert.match(await p.textContent("#song-title"), /Sharps and flats/);
    assert.equal(await p.evaluate(() => __mk.progress()["read-4"].n), 1);
  },
  async "by ear: right goes on, three wrong ends"(open) {
    const p = await open(phone); await p.goto(BASE + "#ear"); await p.click("#ear-go");
    for (let round = 1; round <= 3; round++) {
      await p.waitForFunction(r => __mk.ear() && __mk.ear().n === r && __mk.ear().open, round, { timeout: 8000 });
      for (const m of await p.evaluate(() => __mk.ear().p)) await p.evaluate(x => key(x), m);
    }
    for (let i = 0; i < 3; i++) { await p.waitForFunction(() => __mk.ear().open, null, { timeout: 8000 }); await p.evaluate(() => key(__mk.ear().p[0] === 60 ? 61 : 60)); }
    assert.match(await p.textContent("#ear-round"), /reached round 4/); assert.equal(await p.textContent("#ear-best"), "Best: round 3");
    await p.waitForFunction(() => !__mk.ear(), null, { timeout: 8000 });
  },
  async "free play: a chord is named, a take is kept, the pedal holds"(open) {
    const p = await open({}); await p.goto(BASE + "#free"); await p.waitForTimeout(300);
    await p.click("#free-rec");
    await p.evaluate(() => { [57, 60, 64, 67].forEach(m => key(m, 300)); }); await p.waitForTimeout(100);
    assert.equal(await p.textContent("#free-note"), "Am7");
    await p.waitForTimeout(400); await p.click("#free-rec");
    const t = await p.evaluate(() => __mk.take().notes); assert.equal(t.length, 4); t.forEach(n => assert.ok(n.d > 0.25 && n.d < 0.6, "held " + n.d));
    const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#free-save")]); assert.match(dl.suggestedFilename(), /\.mid$/);
    const buf = require("fs").readFileSync(await dl.path()); assert.equal(buf.subarray(0, 4).toString(), "MThd");
    await p.click("#free-hear"); await p.waitForTimeout(150); assert.equal(await p.textContent("#free-hear"), "Stop"); await p.waitForTimeout(900); assert.equal(await p.textContent("#free-hear"), "Play it back");
    await p.keyboard.down("Space"); assert.equal(await p.getAttribute("#free-pedal", "aria-pressed"), "true"); await p.keyboard.up("Space"); assert.equal(await p.getAttribute("#free-pedal", "aria-pressed"), "false");
  },
  async "a MIDI keyboard plays a tune, with its own sound only when asked"(open) {
    const p = await open({}, "?midi"); await p.waitForTimeout(100); await p.goto(BASE + "?midi#song-hot-cross-buns"); await p.waitForTimeout(400);
    assert.equal(await p.locator("#inputs [aria-pressed=true]").textContent(), "Piano cable");
    await p.click("#band"); await p.click("#turn");
    const tap = () => p.evaluate(() => { const a = starts, m = __mk.state().moms[__mk.state().i].midis[0]; midi(0x90, m, 90); midi(0x80, m, 0); return starts - a; });
    assert.equal(await tap(), 0); assert.equal(await p.evaluate(() => __mk.state().i), 1);
    await p.click("#echo"); assert.equal(await tap(), 1);
    // off the tune, on the free keys
    await p.goto(BASE + "?midi#free"); await p.waitForTimeout(150); await p.evaluate(() => [48, 52, 55].forEach(m => midi(0x90, m, 70)));
    assert.equal(await p.textContent("#free-note"), "C"); await p.evaluate(() => { midi(0xb0, 64, 127); }); assert.equal(await p.getAttribute("#free-pedal", "aria-pressed"), "true");
  },
  async "old progress and speeds still work, and leaving mid-tune leaves nothing running"(open) {
    const p = await open({}); await p.evaluate(() => { localStorage.setItem("mk_progress", JSON.stringify({ twinkle: { L1: 4 }, mary: { rh: 5 } })); localStorage.setItem("mk_prefs", JSON.stringify({ input: "screen", names: true, speed: 0.5, chosen: true })); localStorage.removeItem("mk_plan"); });
    await p.reload(); assert.equal(await p.locator(".planit").count(), 3); assert.equal(await p.textContent("#total"), "★ 9");
    await p.goto(BASE + "#song-twinkle"); await p.waitForTimeout(100); assert.equal(await p.textContent("#speed"), "50%");
    await p.click("#intime"); await p.waitForTimeout(200); await p.evaluate(() => { location.hash = "#shelf"; }); await p.waitForTimeout(3500);
    assert.equal(await p.evaluate(() => __mk.state()), null);
  }
};

(async () => {
  const b = await chromium.launch(); let failed = 0; const only = process.argv[2];
  const names = Object.keys(tests).filter(n => !only || n.includes(only));
  const run = async name => {
    const errs = [], ctxs = [];
    const open = async (o, q = "") => { const c = await b.newContext({ viewport: { width: 1180, height: 780 }, ...o }); ctxs.push(c); await c.addInitScript(RIG); const p = await c.newPage(); p.setDefaultTimeout(6000); p.on("pageerror", e => errs.push(e.stack || e.message)); await p.goto(BASE + q); return p; };
    try { await tests[name](open); assert.deepEqual(errs, []); console.log("ok   " + name); }
    catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e.stack || e).split("\n").slice(0, 6).join("\n     ") + (errs.length ? "\n     page: " + errs[0] : "")); }
    for (const c of ctxs) await c.close();
  };
  // three at a time: the timing tests need the machine not to be busy
  const q = names.slice(); await Promise.all([0, 1, 2].map(async () => { while (q.length) await run(q.shift()); }));
  await b.close(); console.log(names.length - failed + " of " + names.length + " passed"); process.exit(failed ? 1 : 0);
})();
