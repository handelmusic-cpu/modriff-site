// mõdFXY in its app, in Chromium with a stand-in for the engine: what the page asks it to play, and that the page makes
// no sound of its own, or plays after all when the engine does not start.
// Run: python3 -m http.server 8790 --bind 127.0.0.1 (from the site root), then node modfxy/test/app.test.cjs
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://127.0.0.1:8790/modfxy/';
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
function bridge(works) {
  Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true });   // WebKit only
  window.__modApp = 'modfxy';
  const D = window.__deck = { msgs: [], bytes: [], calls: [], pos: 0, playing: false, ended: 0, seq: 0, mic: false, t: 0, made: 0, reads: 0, files: '' };
  const Real = window.AudioContext; window.AudioContext = class extends Real { constructor(...a) { super(...a); D.made++; } };
  const where = () => D.playing ? D.pos + (performance.now() - D.t) / 1000 : D.pos;
  const on = {
    'ModEngine.start': async () => { await new Promise(r => setTimeout(r, 200)); if (!works) throw new Error('no engine'); D.up = true; return { sampleRate: 44100 }; },
    'ModEngine.post': o => { if (!D.up) throw new Error('engine not started'); for (const m of o.msgs) { D.msgs.push(m); if (m.t !== 'deck') continue; D.seq = m.id;
      if (m.i === 0) { D.pos = m.v[0]; D.t = performance.now(); D.playing = true; } if (m.i === 1) { D.pos = where(); D.playing = false; } if (m.i === 2) { D.pos = m.v[0]; D.t = performance.now(); } } },
    'ModEngine.deck': o => { D.calls.push(o.action);
      if (o.action === 'load') { D.load = o; D.bytes = []; } if (o.action === 'append') D.bytes.push(o.data);
      if (o.action === 'mic') D.mic = true; if (o.action === 'micOff') D.mic = false;
      return { position: where(), peak: .5, playing: D.playing, ended: D.ended, seq: D.seq, mic: D.mic, atMs: Date.now() }; },
    'ModEngine.micPermission': () => ({ granted: !D.deny }),
    'ModEngine.captureStart': () => { D.reads = 0; }, 'ModEngine.captureStop': () => {},
    'ModEngine.captureRead': () => { if (D.reads++) return { streams: [] }; const f = new Float32Array(8820); f.fill(.25, 0, 4410); f.fill(-.25, 4410); return { streams: [{ id: 0, data: btoa(String.fromCharCode(...new Uint8Array(f.buffer))) }] }; },
    'ModEngine.fileAppend': o => { D.files += atob(o.data); }, 'ModEngine.shareFiles': o => { D.shared = o.names; }
  };
  window.Capacitor = { nativePromise: async (p, m, o) => { const f = on[p + '.' + m]; return f ? (await f(o)) || {} : {}; }, addListener() {} };
}
const song = async p => p.evaluate(async () => {        // ten seconds of a slow saw at 44.1 kHz, so every sample can be told
  const n = 441000, v = new DataView(new ArrayBuffer(44 + n * 4)), t = (a, s) => [...s].forEach((c, i) => v.setUint8(a + i, c.charCodeAt(0)));
  t(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); t(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, 44100, true); v.setUint32(28, 176400, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); t(36, 'data'); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) { v.setInt16(44 + i * 4, i % 20000, true); v.setInt16(46 + i * 4, -(i % 20000 >> 1), true); }
  await modFXY.openFile(new File([v.buffer], 'Test.wav'));
});
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  for (const works of [true, false]) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } }), errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    await p.addInitScript(bridge, works); await p.goto(URL); await song(p);
    const D = f => p.evaluate(f), last = i => p.evaluate(i => __deck.msgs.filter(m => m.t === 'deck' && m.i === i).pop(), i);
    if (!works) {
      ok(await D(async () => { const an = modFXY.audio.meter(), a = new Float32Array(an.fftSize); let m = 0; for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 40)); an.getFloatTimeDomainData(a); m = Math.max(m, ...a); } return m > .05 && modFXY.audio.playing() && navigator.audioSession.type === 'playback'; }), 'without the engine the page plays, as on the web');
      ok(!errors.length, 'no errors ' + errors); await p.close(); continue;
    }
    ok(await D(() => __deck.made === 0 && navigator.audioSession.type === 'ambient'), 'the page opens no sound of its own, so other apps keep playing');
    await p.waitForFunction(() => __deck.bytes.length === 3);
    ok(await D(() => { const s = __deck.bytes.map(atob).join(''), at = i => { const x = s.charCodeAt(i * 2) | s.charCodeAt(i * 2 + 1) << 8; return x > 32767 ? x - 65536 : x; };
      return __deck.load.frames === 441000 && s.length === 441000 * 4 && [0, 1234, 196608, 300001, 440999].every(i => Math.abs(at(i * 2) - i % 20000) <= 1 && Math.abs(at(i * 2 + 1) + (i % 20000 >> 1)) <= 1); }), 'the engine has every sample of the song');
    ok(await D(() => __deck.playing && modFXY.audio.playing()), 'and is playing it');
    ok(await D(() => { const v = __deck.msgs.filter(m => m.t === 'master'); return v.length === 7 && v.find(m => m.i === 3).v === -3; }), 'behind the page\'s limiter');
    const x = await p.locator('#pad').boundingBox();
    await p.mouse.move(x.x + x.width * .25, x.y + x.height * .25); await p.mouse.down(); await p.waitForTimeout(60);
    let v = (await last(6)).v; ok(v.length === 13 && v[0] === 0 && v[1] === 2 && Math.abs(v[2] - .25) < .01 && Math.abs(v[3] - .75) < .01 && v[4] === 1 && v[7] === .42 && v[12] === await D(() => modFXY.state.bpm), 'a finger on the pad reaches the effects: ' + v);
    await p.mouse.up(); await p.waitForTimeout(60); v = (await last(6)).v; ok(v[4] === 0 && v[7] === .42, 'lifting it lets them glide home');
    await p.click('#song-fx'); await p.waitForTimeout(60); ok((await last(4)).v.join() === '0.8,0', 'round the effects');
    await p.waitForTimeout(500); const d = await D(() => modFXY.audio.position() - (__deck.pos + (performance.now() - __deck.t) / 1000)); ok(Math.abs(d) < .05, 'the page knows where the song is (' + d.toFixed(3) + ' s out)');
    await p.click('#play'); await p.waitForTimeout(60); ok(!(await D(() => __deck.playing)), 'Pause'); await p.click('#play'); await p.waitForTimeout(60); ok((await last(0)).v[0] > .5, 'and on from there');
    await D(() => { __deck.playing = false; __deck.pos = 0; __deck.ended++; }); await p.waitForTimeout(250); ok(await p.getAttribute('#play', 'aria-label') === 'Play', 'at the end the button is Play again');
    await p.click('#mic-on'); await p.waitForTimeout(100); ok(await D(() => __deck.mic) && await p.isVisible('#mic-more'), 'the microphone goes through the engine');
    await D(() => { __deck.mic = false; }); await p.waitForTimeout(300); ok(await D(() => __deck.mic), 'and is opened again when the phone closes it');
    await p.click('#mic-on'); await p.waitForTimeout(100); ok(!(await D(() => __deck.mic)), 'and off');
    await D(() => { __deck.deny = true; }); await p.click('#mic-on'); await p.waitForTimeout(100); ok(/Allow it/.test(await p.textContent('#status')), 'refused, it says where to allow it');
    await p.click('#record'); await p.waitForTimeout(400); await p.click('#record'); await p.waitForFunction(() => __deck.shared);
    ok(await D(() => __deck.files.length === 44 + 4410 * 4 && __deck.files.startsWith('RIFF')), 'a recording is the engine\'s sound, as a WAV');
    const calls = await D(() => __deck.calls.length); await p.waitForTimeout(500); ok(await D(() => __deck.calls.length) === calls, 'with nothing playing it stops asking');
    ok(!errors.length, 'no errors ' + errors); await p.close();
  }
  await b.close(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
