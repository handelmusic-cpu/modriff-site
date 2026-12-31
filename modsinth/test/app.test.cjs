// The App Store app's layer (app.js), driven in Chromium with a stand-in for the native bridge: the free tier, the
// unlock and restore, saving, sharing, recording, MIDI and Link. The sound itself is the C++ engine's, so only a Mac
// or a device can hear it; this checks what the page asks the engine to do.
// Run: serve the app's web folder (or this site), then node modsinth/test/app.test.cjs
//   python3 -m http.server 8791 --bind 127.0.0.1 -d ~/modriff/ios/apps/modsinth/web
//   URL=http://127.0.0.1:8791/ node modsinth/test/app.test.cjs
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://127.0.0.1:8790/modsinth/';
const SHOT = process.env.SHOT;   // a folder: screenshots are kept there
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) fails++; };

function bridge(owned) {   // runs in the page before its first line, as the app's view controller does
  Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true });   // WebKit only
  window.__modApp = 'modsinth';
  window.__modOwnedCached = owned ? ['unlock'] : [];
  const N = window.__native = { calls: [], msgs: [], shared: [], listeners: {}, owned: !!owned, buy: 'success', restore: false, link: { enabled: false, peers: 0, tempo: 120 }, capturing: false };
  const pay = (x) => Object.assign({ owned: N.owned ? ['unlock'] : [], products: { unlock: { price: '$5.99', value: 5.99 } } }, x);
  const on = {
    'ModEngine.start': () => ({ sampleRate: 48000 }),
    'ModEngine.ensurePart': () => ({}),
    'ModEngine.patternSet': (o) => { N.pattern = o; return {}; },
    'ModEngine.patternBack': () => N.back ? { step: N.back, atMs: Date.now() + 200 } : {},
    'ModEngine.post': (o) => { if (o.mark) N.mark = o.mark; N.msgs.push(...o.msgs); return { queued: o.msgs.length }; },
    'ModEngine.meters': () => ({ rms: [] }),
    'ModEngine.shareFile': (o) => { N.shared.push(o); return {}; },
    'ModEngine.captureStart': () => { N.capturing = true; return { sampleRate: 48000 }; },
    'ModEngine.captureRead': () => {
      if (!N.capturing) return { streams: [] };
      const f = new Float32Array(2 * 4800); f.fill(0.25, 0, 4800); f.fill(-0.25, 4800);
      return { streams: [{ id: 0, frames: 4800, data: btoa(String.fromCharCode(...new Uint8Array(f.buffer))) }] };
    },
    'ModEngine.captureStop': () => { N.capturing = false; return {}; },
    'ModEngine.linkState': () => Object.assign({}, N.link),
    'ModEngine.linkSettings': () => { N.link.enabled = true; return Object.assign({}, N.link); },
    'ModEngine.linkTempo': (o) => { N.link.tempo = o.bpm; return {}; },
    'ModBilling.status': () => pay(),
    'ModBilling.purchase': () => {
      if (N.buy === 'cancel') return pay({ cancelled: true });
      if (N.buy === 'unavailable') return pay({ error: 'unavailable' });
      N.owned = true; return pay();
    },
    'ModBilling.restore': () => { if (N.restore) N.owned = true; return pay(); },
    'ModMidi.start': () => ({ inputs: [{ id: 7, name: 'Test keys' }] })
  };
  // The app's web view has no Web MIDI; Chromium does.
  Object.defineProperty(navigator, 'requestMIDIAccess', { value: undefined, writable: true, configurable: true });
  window.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: (p, m, o) => { N.calls.push(p + '.' + m); const f = on[p + '.' + m]; return f ? Promise.resolve(f(o)) : Promise.reject(new Error('no ' + p + '.' + m)); },
    addListener: (p, ev, cb) => { (N.listeners[p + '.' + ev] = N.listeners[p + '.' + ev] || []).push(cb); return { remove() {} }; }
  };
}

(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errors = [];
  async function open(owned, size) {
    const c = await b.newContext({ viewport: size || { width: 393, height: 852 }, hasTouch: true, isMobile: !size, deviceScaleFactor: SHOT ? 2 : 1 });
    const page = await c.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
    await page.addInitScript(bridge, owned);
    await page.goto(URL);
    await page.waitForFunction(() => window.modSinth);
    return page;
  }
  const N = (page, f) => page.evaluate(f);
  const sheetUp = (page) => page.evaluate(() => { const s = document.getElementById('app-unlock-sheet'); return !!s && !s.hidden; });
  const shut = (page) => page.evaluate(() => document.querySelectorAll('.app-sheet').forEach(s => { s.hidden = true; }));
  const shot = (page, n) => SHOT ? page.screenshot({ path: SHOT + '/' + n + '.png' }) : null;
  const decode = (s) => Buffer.from(s, 'base64');

  // ── Free.
  let page = await open(false);
  await shot(page, 'free-play');
  ok(await N(page, () => !document.getElementById('app-unlock').hidden), 'free: Unlock is offered');
  ok(await N(page, () => [...document.querySelectorAll('.tab')].map(t => t.getAttribute('aria-selected')).join() === 'true,false,false,false'), 'the open tab is marked');
  ok(await N(page, () => !/Keys: A W/.test(document.querySelector('footer').textContent)), 'no computer-keyboard hint on an iPhone');
  ok(await N(page, () => document.documentElement.scrollWidth <= innerWidth), 'free: nothing runs off the side of an iPhone');
  await page.evaluate(() => window.modSinth.start());
  await page.waitForFunction(() => window.modSinth.cur().eng._nat && window.modSinth.cur().eng._nat.live, null, { timeout: 15000 });
  await page.keyboard.press('KeyA'); await page.waitForTimeout(100);
  ok(await N(page, () => window.__native.msgs.some(m => m.t === 'on' || (m.t && /on/i.test(m.t) && (m.n != null || m.note != null)))), 'free: a key plays the native engine');
  await page.click('#as-solo'); await N(page, () => { window.__native.msgs.length = 0; });
  const sk = await page.evaluate(() => { const r = document.getElementById('solo-keys').getBoundingClientRect(); return [r.left + 10, r.top + 30, +document.querySelector('.sk').dataset.note + 12]; });
  await page.touchscreen.tap(sk[0], sk[1]); await page.waitForTimeout(100);
  ok(await page.evaluate(n => { const m = window.__native.msgs, on = m.findIndex(x => x.t === 'on' && x.note === n); return on >= 0 && m.slice(on).some(x => x.t === 'off' && x.note === n); }, sk[2]), 'free: the Solo strip plays the native engine and lets go');
  await page.click('#as-piano');
  await page.click('.trk.add');
  ok(await sheetUp(page) && await N(page, () => window.modSinth.tracks().length === 1), 'free: a second synth asks for the unlock');
  await shot(page, 'unlock-sheet');
  await shut(page);
  for (const v of ['seq', 'mix', 'edit']) {
    await page.click('button[data-view="' + v + '"]');
    ok(!await sheetUp(page) && await N(page, () => window.modSinth.view()) === v, 'free: ' + v + ' opens');
  }
  await shot(page, 'free-edit');
  page.once('dialog', d => d.accept('Free sound'));
  await page.click('#ed-save');
  ok(await N(page, () => {
    const t = [...document.querySelectorAll('#ed-ms .mu-tab')], up = () => [...document.querySelectorAll('.mu-page.on .mu-panel')].map(p => p.dataset.title).join();
    const at = n => { t.find(b => b.textContent === n).click(); return up(); };
    const amp = at('Amp Env'), rest = at('Env 2–3'); at('Osc');
    return t[1].textContent === 'Amp Env' && amp === 'Env 1 · Amp' && rest === 'Env 2 · Filter,Env 3 · Mod';
  }), 'Amp Env sits beside Osc and opens the amp curve in one tap');
  await page.click('#ed-share'); await page.waitForTimeout(100);
  ok(!await sheetUp(page) && await N(page, () => window.__native.shared.pop()?.name.includes('Free sound')), 'free: save and share a sound');
  await page.click('button[data-view="mix"]');
  await page.click('#proj-save'); await page.waitForTimeout(650);
  const one = await N(page, () => window.__native.shared.pop());
  ok(one && JSON.parse(decode(one.data)).tracks.length === 1, 'free: share a one-synth project');
  await page.click('button[data-view="play"]');
  await page.click('#pad', {position:{x:40,y:40}});
  ok(!await sheetUp(page), 'free: morph pad');
  await page.click('#play'); await page.waitForTimeout(150);
  ok(await N(page, () => window.modSinth.seq.playing), 'free: sequencer plays');
  await page.click('#play');
  ok(await N(page, () => {
    const m = window.modSinth;
    m.setSound(m.cur(), {kind:'mega',name:'Mega'});
    const mega = m.cur().kind === 'mega';
    m.setSound(m.cur(), {kind:'ms',name:'Warm Keys'});
    return mega && m.cur().kind === 'ms' && m.tracks().length === 1;
  }), 'free: Mega and standard sounds share the same slot');

  // ── Buying: cancelled, no store, bought.
  const buy = async () => { await page.evaluate(() => document.getElementById('app-unlock').click()); await page.click('.app-sheet .buy'); await page.waitForTimeout(80); };
  ok(await N(page, () => { document.getElementById('app-unlock').click(); return document.querySelector('.app-sheet .buy').textContent; }) === 'Unlock for $5.99', 'the price is the store\'s');
  await N(page, () => { window.__native.buy = 'cancel'; }); await buy();
  ok(await sheetUp(page) && await N(page, () => { const x = document.querySelector('.app-sheet .buy'); return !x.disabled && /5\.99/.test(x.textContent); }), 'cancelled: the button comes back');
  await N(page, () => { window.__native.buy = 'unavailable'; }); await buy();
  ok(/not answering/.test(await page.textContent('#status')), 'no store: it says so');
  await page.click('.app-sheet .quiet:has-text("Restore")'); await page.waitForTimeout(50);
  ok(/No purchase found/.test(await page.textContent('#status')), 'restore with nothing bought: it says so');
  await N(page, () => { window.__native.buy = 'success'; }); await buy();
  ok(!(await sheetUp(page)) && await N(page, () => document.getElementById('app-unlock').hidden), 'bought: the sheet closes and Unlock goes');

  // ── Unlocked, without a reload.
  for (let i = 0; i < 5; i++) await page.click('.trk.add');
  ok(await N(page, () => window.modSinth.tracks().length === 6), 'unlocked: six synths');
  await page.waitForFunction(() => window.modSinth.tracks().every(t => t.eng._nat && t.eng._nat.live), null, { timeout: 20000 });
  ok(await N(page, () => new Set(window.modSinth.tracks().filter(t => t.eng._nat).map(t => t.eng._nat.part)).size === 6), 'unlocked: each synth has its own engine part, the Mega one too');
  const mg = await N(page, async () => {
    const m = window.modSinth, tr = m.tracks().find(t => t.kind === 'mega'), N = window.__native, wait = () => new Promise(r => setTimeout(r, 30));
    const said = async f => { const at = N.msgs.length; f(); await wait(); return N.msgs.slice(at).filter(x => x.part === tr.eng._nat.part); };
    const first = N.msgs.filter(x => x.t === 'mega' && x.part === tr.eng._nat.part).pop();
    return { first, voices: tr.eng.voices.length,
      on: await said(() => tr.eng.noteOn(60, 0.8)), web: tr.eng.voices.length, off: await said(() => tr.eng.noteOff(60)),
      knob: await said(() => tr.eng.setP('cut', 0.5)), macro: await said(() => tr.eng.setMacro(4, 0.5)),
      load: await said(() => tr.eng.load({ type: 'square' })) };
  });
  ok(mg.first && mg.first.v.length === 22 && mg.first.v.every(Number.isFinite) && mg.first.i === 1, 'Mega: the engine has its patch');
  ok(mg.on.length === 1 && mg.on[0].t === 'on' && mg.off[0].t === 'off' && mg.on[0].id === mg.off[0].id && typeof mg.on[0].id === 'number' && mg.web === 0, 'Mega: a key is the engine\'s note, not the page\'s');
  ok(mg.knob[0].t === 'mega' && mg.knob[0].i === 0 && mg.knob[0].v[7] === 0.5 && mg.macro[0].t === 'macro' && mg.macro[0].i === 4 && mg.load[0].i === 1 && mg.load[0].v[0] === 3, 'Mega: knobs, macros and a new sound reach the engine');
  await page.click('button[data-view="seq"]'); await shot(page, 'unlocked-seq');
  await page.click('button[data-view="mix"]'); ok(await N(page, () => window.modSinth.view() === 'mix'), 'unlocked: sequencer and mixer open'); await shot(page, 'unlocked-mix');

  // ── Saving and sharing.
  await page.click('#proj-save'); await page.waitForTimeout(700);
  let f = await N(page, () => window.__native.shared.pop());
  const proj = f && JSON.parse(decode(f.data).toString('utf8'));
  ok(f && f.name === 'modsinth-project.json' && proj.tracks.length === 6, 'the project goes to the share sheet with all six synths');
  await page.evaluate(() => window.modSinth.setFocus(0));
  await page.click('button[data-view="edit"]');
  await page.click('#ed-share'); await page.waitForTimeout(100);
  f = await N(page, () => window.__native.shared.pop());
  const sound = f && JSON.parse(decode(f.data).toString('utf8'));
  ok(sound && sound.v === 1 && sound.kind === 'ms', 'a sound goes to the share sheet');
  ok(await page.evaluate(u => { u.name = 'Came back'; return window.modSinth.addSound(u); }, sound), 'and comes back in as a sound');
  await page.waitForTimeout(700);
  await page.reload(); await page.waitForFunction(() => window.modSinth);
  // The stand-in forgets on a reload; the page must not: status() now answers free, so ask again as an owner.
  const kept = await N(page, () => JSON.stringify(localStorage).includes('Came back'));
  ok(kept, 'a saved sound survives a restart');
  await N(page, () => window.modSinth.setFocus(0));
  await page.waitForTimeout(550);
  ok(await N(page, () => window.modSinth.tracks().length === 1 &&
    JSON.parse(localStorage.getItem('modsinth-web')).tracks.length === 6), 'free: autosave retains all inactive tracks');
  await N(page, () => window.__native.listeners['ModBilling.entitlement'].forEach(cb => cb({owned:['unlock']})));
  ok(await N(page, () => window.modSinth.tracks().length === 6), 'restore brings all six tracks back');
  await N(page, () => window.__native.listeners['ModBilling.entitlement'].forEach(cb => cb({owned:[]})));
  ok(await N(page, () => window.modSinth.tracks().length === 1), 'revocation leaves one synth active');
  await page.context().close();

  // ── An owner's start: everything open on the first frame, the project whole.
  page = await open(true);
  ok(await N(page, () => document.getElementById('app-unlock').hidden && !window.__native.calls.includes('ModBilling.purchase')), 'owner: no Unlock on the first frame');
  await page.click('.trk.add'); await page.waitForTimeout(700);
  await page.reload(); await page.waitForFunction(() => window.modSinth);
  ok(await N(page, () => window.modSinth.tracks().length === 2), 'owner: both synths are back after a restart');

  // ── Recording what you hear.
  await page.evaluate(() => window.modSinth.start());
  await page.click('#app-more'); await shot(page, 'more-sheet');
  await page.click('.app-sheet .row:has-text("Record what you play")');
  await page.waitForTimeout(1100);
  await shot(page, 'recording');
  await page.click('#app-recbar'); await page.waitForFunction(() => window.__native.shared.length, null, { timeout: 5000 });
  f = await N(page, () => window.__native.shared.pop());
  const wav = decode(f.data);
  ok(/\.wav$/.test(f.name) && wav.toString('latin1', 0, 4) === 'RIFF' && wav.readUInt32LE(24) === 48000 && wav.length > 44 + 4800 * 4, 'a recording is a 48 kHz WAV (' + ((wav.length - 44) / 192000).toFixed(1) + ' s)');
  ok(Math.abs(wav.readInt16LE(44) - 8191) < 3 && Math.abs(wav.readInt16LE(46) + 8191) < 3, 'left and right are where they belong');

  // ── MIDI in, through CoreMIDI's stand-in.
  await page.click('#midi'); await page.waitForTimeout(200);
  const before = await N(page, () => window.__native.msgs.length);
  await N(page, () => (window.__native.listeners['ModMidi.midimessage'] || []).forEach(cb => cb({ portId: 7, data: [0x90, 60, 100] })));
  await page.waitForTimeout(100);
  ok(await page.evaluate(n => window.__native.msgs.slice(n).some(m => m.n === 60 || m.note === 60), before), 'a MIDI keyboard plays the native engine');

  await page.waitForTimeout(500);
  await page.reload(); await page.waitForFunction(() => window.modSinth); await page.waitForTimeout(200);
  ok(await page.textContent('#midi') === 'MIDI 1', 'the MIDI keyboard is connected again after a restart');
  await page.evaluate(() => window.modSinth.start());

  // ── Link: the session's tempo wins when others are in it.
  await page.click('#app-more'); await page.click('.app-sheet .row:has-text("Ableton Link")');
  await N(page, () => { Object.assign(window.__native.link, { enabled: true, peers: 1, tempo: 97 }); });
  await page.waitForTimeout(2600);
  ok(await N(page, () => window.modSinth.bpm() === 97), 'Link: the page follows the session');
  await N(page, () => window.modSinth.setBpm(133)); await page.waitForTimeout(1200);
  ok(await N(page, () => window.__native.link.tempo === 133), 'Link: a tempo set here goes to the session');
  await page.context().close();

  // ── Another app's music keeps playing: the page never takes a session that stops it.
  page = await open(false); await page.keyboard.press('KeyA'); await page.waitForTimeout(300);
  ok(await N(page, () => navigator.audioSession.type) === 'ambient', "the page's sound mixes with other apps' music");
  await page.context().close();

  // ── Leaving with a sequence playing: the app has the pattern and the place, and hands the place back.
  page = await open(false);
  await N(page, () => { const t = window.modSinth.cur(); t.pat.len = 16; t.pat.notes = [[0, 60, 2, 0.9], [6, 67, 1, 0.8]]; t.pat.moves = { 1: Object.assign(new Array(16).fill(null), { 4: 0.5 }) }; });
  await page.click('#play'); await page.waitForTimeout(900);
  const r1 = await N(page, () => ({ p: window.__native.pattern, m: window.__native.mark, now: Date.now(), step: window.modSinth.seq.step }));
  ok(r1.p.on && r1.p.tracks.length === 1 && r1.p.tracks[0].notes.length === 2 && r1.p.tracks[0].moves[1][4] === 0.5, 'playing: the app holds the pattern');
  ok(r1.m && r1.m.step > 2 && r1.m.step <= r1.step && Math.abs(r1.m.atMs - r1.now) < 400, 'and how far the page has got (step ' + (r1.m || {}).step + ')');
  const hide = (h) => page.evaluate(h => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  await hide(true); const s0 = await N(page, () => window.modSinth.seq.step); await page.waitForTimeout(400);
  ok(await N(page, () => window.modSinth.seq.step) === s0, 'left: the page schedules nothing');
  await N(page, () => { window.__native.back = 1003; }); await hide(false); await page.waitForTimeout(700);
  const s1 = await N(page, () => window.modSinth.seq.step);
  ok(s1 > 1003 && s1 < 1010, 'back: the page goes on from where the app got to (' + s1 + ')');
  await N(page, () => { window.__native.back = 0; }); await hide(true); const s2 = await N(page, () => window.modSinth.seq.step); await hide(false); await page.waitForTimeout(400);
  const s3 = await N(page, () => window.modSinth.seq.step);
  ok(s3 > s2 && s3 < s2 + 8, 'back when nothing was carried on: it goes on from its own step');
  await page.click('#play'); await page.waitForTimeout(50);
  ok(await N(page, () => window.__native.pattern.on === false && !window.modSinth.seq.playing), 'Stop: leaving is quiet again');
  await page.context().close();

  // ── iPad and Mac sizes.
  for (const [n, size] of [['ipad', { width: 1032, height: 1376 }], ['mac', { width: 1280, height: 800 }], ['phone-side', { width: 852, height: 393 }]]) {
    page = await open(false, size); await page.waitForTimeout(200); await shot(page, n);
    const r = await N(page, () => ({ side: document.documentElement.scrollWidth <= innerWidth, more: (() => { const x = document.getElementById('app-more').getBoundingClientRect(); return x.width > 0 && x.right <= innerWidth && x.top >= 0 && x.bottom <= innerHeight; })() }));
    ok(r.side && r.more, n + ': fits, More on the screen'); await page.context().close();
  }
  ok(!errors.length, 'no errors on the page' + (errors.length ? ': ' + [...new Set(errors)].join(' | ') : ''));
  await b.close();
  console.log(fails ? 'FAILED ' + fails : 'all ok');
  process.exitCode = fails ? 1 : 0;
})();
