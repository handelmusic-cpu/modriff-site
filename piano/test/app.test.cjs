/* mõdKeys in its app, with a stand-in for the engine: the page asks it for every note, makes no
   sound itself, and hears a piano through its microphone. Serve the site on 8790 first:
     python3 -m http.server 8790 --bind 127.0.0.1
     node piano/test/app.test.cjs             (needs playwright) */
const { chromium } = require("playwright");
const URL = process.env.BASE || "http://127.0.0.1:8790/piano/";
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
function bridge(works) {
  Object.defineProperty(navigator, "audioSession", { value: { type: "auto" }, configurable: true });
  window.__modApp = "modkeys"; window.__modOwnedCached = [];
  const D = window.__eng = { msgs: [], keys: [], made: 0, mic: null, strikes: [], sr: 48000 };
  const Real = window.AudioContext; window.AudioContext = class extends Real { constructor(...a) { super(...a); D.made++; } };
  const on = {
    "ModEngine.start": async () => { await new Promise(r => setTimeout(r, 150)); if (!works) throw new Error("no engine"); return { sampleRate: D.sr }; },
    "ModEngine.post": o => { D.msgs.push(...o.msgs.map(m => ({ ...m, now: performance.now() }))); },
    "ModEngine.pianoLoad": o => { D.keys.push(o.key); D.bytes = atob(o.data).length; },
    "ModEngine.micPermission": () => ({ granted: true }),
    "ModEngine.micStart": o => { D.live = o.live; D.mic = { t0: performance.now(), sent: 0 }; return { sampleRate: D.sr, channels: 1 }; },
    "ModEngine.micStop": () => { D.mic = null; },
    "ModEngine.micRead": () => { if (!D.mic) return { frames: 0, data: "" };
      const to = Math.floor((performance.now() - D.mic.t0) / 1000 * D.sr), n = to - D.mic.sent, f = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { let x = (Math.random() - .5) * 1e-3; const t = D.mic.t0 + (D.mic.sent + i) / D.sr * 1000;
        for (const s of D.strikes) { const k = Math.floor((t - s.t) / 1000 * D.sr); if (k >= 0 && k < s.wave.length) x += s.wave[k] * .5; } f[i] = f[n + i] = x; }
      D.mic.sent = to; const u = new Uint8Array(f.buffer); let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
      return { frames: n, sampleRate: D.sr, data: btoa(s) }; }
  };
  window.Capacitor = { nativePromise: async (p, m, o) => { const f = on[p + "." + m]; return f ? (await f(o)) || {} : {}; }, addListener() {} };
}
(async () => {
  const b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  for (const works of [true, false]) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } }), errors = [];
    p.on("pageerror", e => errors.push(String(e))); await p.addInitScript(bridge, works); await p.goto(URL); await p.waitForTimeout(300);
    const D = (f, a) => p.evaluate(f, a);
    if (!works) {
      ok(await D(async () => { await MKSound.load(60, 60); const v = MKSound.play(60); return !!v.node && __eng.made === 1 && navigator.audioSession.type === "auto"; }), "without the engine the page plays, as on the web");
      ok(!errors.length, "no errors " + errors); await p.close(); continue;
    }
    const notes = () => D(() => __eng.msgs.filter(m => m.t === "piano"));
    await D(() => MKSound.load(60, 64));
    ok(await D(() => __eng.keys.join() === "60,63" && __eng.bytes > 48000 * 4), "the recordings a song needs go to the engine: " + await D(() => __eng.keys.join()));
    await D(() => { __eng.msgs = [];                                     // the page has said Stop once, as it opened
      const t = MKSound.ctx().currentTime; window.v = MKSound.play(62, t + .5, .4, .6); MKSound.play(64, t + 3, 1); MKSound.click(t + .2, true); MKSound.down(61, .8); });
    await p.waitForTimeout(50); let n = await notes();
    ok(n.length === 3 && n[0].i === 0 && n[0].v.join() === "62,0.4,0.6" && Math.abs(n[0].atRel - 24000) < 300 && n[0].ts > 1e12, "a note is asked for ahead of time");
    ok(n[1].i === 2 && n[1].v[0] === 1 && n[2].v[0] === 61 && n[2].atRel === undefined, "a tick, and a key under a finger at once");
    await D(() => MKSound.up(v)); await p.waitForTimeout(50); n = await notes(); ok(n[3].i === 1 && n[3].id === n[0].id, "letting go names the same note");
    await D(() => MKSound.stopAll()); await p.waitForTimeout(2600); n = await notes(); ok(n.length === 5 && n[4].i === 3, "Stop drops what had not been sent yet");
    await D(() => { const t = MKSound.now(); for (let i = 0; i < 6; i++) MKSound.play(60, t + i * .5, .3); }); await p.waitForTimeout(2800); n = (await notes()).slice(5);
    const gaps = n.map(m => m.now / 1000 + (m.atRel || 0) / 48000).map((t, i, a) => i ? t - a[i - 1] : .5);
    ok(n.length === 6 && gaps.every(g => Math.abs(g - .5) < .02), "a long song goes over bit by bit, in time: " + gaps.map(g => g.toFixed(3)).slice(1));
    // Two real strikes, C4 then E4 while the C rings on.
    const heard = await D(async () => {
      const wave = async m => { const s = MKSound.nearest(m), buf = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await (await fetch(MKSound.url(s))).arrayBuffer());
        const o = new OfflineAudioContext(1, 96000, 48000), n = o.createBufferSource(); n.buffer = buf; n.playbackRate.value = 2 ** ((m - s) / 12); n.connect(o.destination); n.start(); return (await o.startRendering()).getChannelData(0); };
      const c = await wave(60), e = await wave(64), got = []; MKListen.onNote = ev => got.push(ev);
      await MKListen.start(MKSound.ctx()); const t = performance.now() + 1500; __eng.strikes.push({ t, wave: c }, { t: t + 700, wave: e });
      await new Promise(r => setTimeout(r, 2900));
      __eng.mic = null; await new Promise(r => setTimeout(r, 2000)); const back = !!__eng.mic;
      MKListen.stop(); await new Promise(r => setTimeout(r, 50));
      return { live: __eng.live, notes: got.map(g => g.midi), late: got.map((g, i) => Math.round(g.t - t - i * 700)), back, closed: !__eng.mic };
    });
    ok(heard.live && heard.notes.join() === "60,64", "it hears a C and then an E: " + heard.notes);
    ok(heard.late.every(x => x > -10 && x < 60), "and when they were struck, " + heard.late + " ms out");
    ok(heard.back && heard.closed, "a microphone the phone closed is opened again, and Stop closes it");
    await D(() => { __eng.msgs = []; __eng.keys = []; }); await D(() => MKSound.load(60, 60)); await D(() => document.querySelector("#concert").click()); await p.waitForTimeout(900); n = await notes();
    ok(await D(() => __eng.keys.join() === "188,191,194" && MKSound.url(60) === "../score/samples/concert/C4.mp3") && n.filter(m => m.i === 0).map(m => m.v[0]).join() === "188,192,195", "Concert grand goes to the engine as its second piano, and is heard: " + await D(() => __eng.keys.join()));
    await D(() => document.querySelector("#concert").click()); await p.waitForTimeout(300); n = await notes();
    ok(n.filter(m => m.i === 0).slice(3).map(m => m.v[0]).join() === "60,64,67", "and back to the first: " + n.filter(m => m.i === 0).map(m => m.v[0]));
    ok(await D(() => __eng.made === 0 && navigator.audioSession.type === "ambient"), "the page opened no sound of its own, so other apps keep playing");
    ok(!errors.length, "no errors " + errors); await p.close();
  }
  await b.close(); console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
})();
