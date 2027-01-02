// mõdRatio in its app, with a stand-in for the engine: what the page asks it for, that the picture follows it, and that
// a clip still has sound. Run: python3 -m http.server 8790 --bind 127.0.0.1 (site root), then node viz/test/app.test.cjs
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://127.0.0.1:8790/viz/';
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
function bridge(works) {
  Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true });
  const D = window.__eng = { asks: [], polls: 0, made: 0, heard: 0, on: 0, cycle: 0, rate: 0, t: 0, rev: 0 };
  const Real = window.AudioContext; window.AudioContext = class extends Real { constructor(...a) { super(...a); D.made++; } };
  const connect = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...r) { if (to === this.context.destination) D.heard++; return connect.call(this, to, ...r); };
  const now = () => performance.now() / 1000, cycle = () => D.on ? D.cycle + (now() - D.t) * D.rate : D.cycle;
  const on = {
    'ModEngine.start': () => { if (!works) throw new Error('no engine'); return { sampleRate: 48000 }; },
    'ModEngine.pulse': o => { if (!o.asks) D.polls++;
      for (const a of o.asks || []) { D.asks.push(a); if (a[0] === 0) { D.rev = a[1]; D.cycle = a[2]; D.rate = a[4]; D.t = now(); } if (a[0] === 1) { D.cycle = cycle(); D.t = now(); D.rate = a[1]; } if (a[0] === 2) { D.cycle = cycle(); D.t = now(); D.on = a[1]; } }
      return { revision: D.rev, cycle: cycle() + (D.shift || 0), rate: D.rate, atMs: Date.now() }; },
    'ModEngine.linkState': () => ({ enabled: false })
  };
  window.Capacitor = { isNativePlatform: () => true, nativePromise: async (p, m, o) => { const f = on[p + '.' + m]; return f ? f(o) || {} : {}; }, addListener() {} };
}
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  for (const works of [true, false]) {
    const p = await b.newPage({ viewport: { width: 1100, height: 900 } }), errors = []; p.on('pageerror', e => errors.push(String(e)));
    await p.addInitScript(bridge, works); await p.goto(URL); await p.waitForTimeout(300);
    const D = (f, a) => p.evaluate(f, a);
    await p.click('#play'); await p.waitForTimeout(500);
    if (!works) { ok(await D(() => __eng.made === 1 && audio.state === 'running' && !!audioPhases.length), 'without the engine the page plays, as on the web'); ok(!errors.length, 'no errors ' + errors); await p.close(); continue; }
    const first = await D(() => __eng.asks[0]);
    ok(first[0] === 0 && first[7] > 1 && first.length === 8 + 2 * first[7] && first[3] > 0, 'Play hands the pattern to the engine: ' + first);
    ok(await D(() => __eng.asks.some(a => a[0] === 2 && a[1] === 1) && $('#sound-label').textContent === 'Sound on'), 'and turns it on');
    ok(await D(() => __eng.made === 0 && navigator.audioSession.type === 'ambient'), 'the page opens no sound of its own, so other apps keep playing');
    await D(() => { __eng.shift = .2; }); await p.waitForTimeout(300);
    const off = await D(async () => { const s = await Capacitor.nativePromise('ModEngine', 'pulse', {}); return playbackPhase(clock()).cycle - s.cycle; });
    ok(Math.abs(off) < .02, 'the picture is where the sound is, even when the engine is elsewhere (' + off.toFixed(4) + ' cycles out)');
    await D(() => { __eng.shift = 0; __eng.asks = []; setRhythmSoundMode('notes'); setSlowdown(200); }); await p.waitForTimeout(50);
    ok(await D(() => __eng.asks.some(a => a[0] === 1) && __eng.asks.some(a => a[0] === 3 && a[1] === 0 && a[2] > 1 && a[3] > 20)), 'speed and the sound type reach it');
    await D(() => { __eng.asks = []; auditionFrequencyChord(); }); await p.waitForTimeout(100);
    ok(await D(() => { const n = __eng.asks.filter(a => a[0] === 4); return __eng.asks[0][0] === 5 && n.length > 1 && n[0][1] > 0 && n[0][1] < .03 && n[0][4] === .12; }), 'the chord is asked for note by note');
    // A clip, started while it plays: its sound track must not be silent, and nothing of it reaches the speaker.
    await D(() => { $('#export-panel').hidden = false; const o = document.createElement('option'); o.value = '2'; $('#clip-length').append(o); $('#clip-length').value = '2'; $('#clip-audio').checked = true; });
    await D(() => $('#record-clip').click()); await p.waitForFunction(() => !$('#save-clip').hidden, null, { timeout: 15000 });
    const clip = await D(async () => { const ab = await (await fetch($('#save-clip').href)).arrayBuffer(), c = new OfflineAudioContext(2, 1, 48000), a = await c.decodeAudioData(ab), d = a.getChannelData(0); let m = 0; for (const x of d) m = Math.max(m, Math.abs(x)); return { m, s: a.duration }; });
    ok(clip.m > .03 && clip.s > 1.5, `a clip has the sound in it (${clip.s.toFixed(1)} s, peak ${clip.m.toFixed(2)})`);
    ok(await D(() => __eng.made === 1 && __eng.heard === 0), 'made silently, beside the engine');
    await p.click('#play'); await p.waitForTimeout(200); const polls = await D(() => __eng.polls); await p.waitForTimeout(400);
    ok(await D(() => __eng.asks.at(-1)[0] === 2 && __eng.asks.at(-1)[1] === 0) && await D(() => __eng.polls) === polls, 'Pause stops it, and the asking');
    ok(!errors.length, 'no errors ' + errors); await p.close();
  }
  await b.close(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
