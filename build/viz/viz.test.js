/* mõdPülsär on modriff.com (viz/, written in this repo; once synced from pulse-lab): it loads with nothing from
 * another site, plays with sound, draws every view, links to the other apps, and opens the
 * suite's pitchset and rhythm links (SUITE.md) on the chord or rhythm they carry.
 *
 * Run (Google Chrome installed; it serves this repo itself on a free port):
 *   node build/viz/viz.test.js
 * Env: URL (a site root to test instead, e.g. http://127.0.0.1:8790/), PLAYWRIGHT
 * (the path of playwright-core, if it isn't resolvable from here or ~/modriff). */
'use strict';
const path = require('path');
let chromium;
try { ({ chromium } = require(process.env.PLAYWRIGHT || 'playwright-core')); }
catch (e) { ({ chromium } = require(path.join(process.env.HOME, 'modriff/node_modules/playwright-core'))); }

const http = require('http');
const fs = require('fs');
// VIZ=<path>/ tests another copy (lab/viz/ was the lab copy; it now forwards to viz/).
const APP = (process.env.VIZ || 'viz/').replace(/\/?$/, '/');
let BASE = process.env.URL ? process.env.URL.replace(/\/?$/, '/') : null;

// A static server for this repo: python's http.server drops connections when Chrome opens
// several at once (its listen backlog is 5).
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.xml': 'application/xml', '.txt': 'text/plain' };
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
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The link another app would make, with this server as modriff.com.
function link(kind, data, extra) {
  const q = new URLSearchParams(Object.assign({ mod: '1', kind }, extra || {}));
  q.set('data', Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)).toString('base64url'));
  return BASE + APP + '#' + q.toString();
}

async function open(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [], logged = [], foreign = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); logged.push(m.text()); } });
  page.on('request', (r) => { if (!r.url().startsWith(BASE) && !/^(data|blob):/.test(r.url())) foreign.push(r.url()); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(600);
  return { page, errors, logged, foreign };
}

const toast = (page) => page.evaluate(() => (document.querySelector('.mod-viz-toast') || {}).textContent || '');

(async () => {
  const server = BASE ? null : await serve();
  if (server) BASE = 'http://127.0.0.1:' + server.address().port + '/';
  const launchArgs = { args: ['--autoplay-policy=no-user-gesture-required'] };
  // Chrome where it is installed (the Mac), else Playwright's own Chromium (a cloud container).
  const browser = await chromium.launch({ channel: 'chrome', ...launchArgs }).catch(() => chromium.launch(launchArgs));

  // The page itself.
  {
    const { page, errors, foreign } = await open(browser, BASE + APP + '');
    check((await page.title()).startsWith('mõdPülsär'), 'title', await page.title());
    check(await page.evaluate(() => typeof state === 'object' && typeof ModSuite === 'object'), 'its scripts and suite.js loaded');
    check(foreign.length === 0, 'nothing loaded from another site', foreign);
    const canonical = await page.getAttribute('link[rel=canonical]', 'href');
    check(canonical === 'https://modriff.com/viz/', 'canonical is modriff.com/viz/', canonical);
    const links = await page.$$eval('.suite-footer a', (as) => as.map((a) => a.getAttribute('href')));
    // Relative (../play/) in viz/, root-relative (/play/) in lab/viz/: both must land on the apps.
    const here = BASE + APP;
    const landed = links.map((h) => new URL(h, here).pathname);
    check(['/play/', '/score/', '/playground/'].every((h) => landed.includes(h)), 'links to the other apps', links);
    for (const href of [...links, '/piano/', 'icon-192.png', 'brand/mark.png']) {
      const r = await page.request.get(new URL(href, here).href);
      check(r.ok(), 'reachable from ' + APP + ': ' + href, r.status());
    }
    const fonts = await page.evaluate(() => Promise.all(['400 16px Outfit', '700 16px Outfit', '900 16px Orbitron']
      .map((f) => document.fonts.load(f).then((faces) => faces.length > 0))));
    check(fonts.every(Boolean), 'its fonts load from viz/brand/', fonts);

    await page.click('#sound');
    await page.click('#play');
    await page.waitForTimeout(1200);
    const playing = await page.evaluate(() => ({ playing: state.playing, sound: state.sound, audio: audio && audio.state, worklet: !!frequencyNode }));
    check(playing.playing && playing.sound && playing.audio === 'running' && playing.worklet, 'plays with sound (chord frequencies)', playing);

    // Every view, in both modes, draws something.
    const drawn = await page.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const lit = () => {
        const x = document.createElement('canvas'); x.width = 160; x.height = 120;
        const g = x.getContext('2d'); g.drawImage(document.querySelector('#cradle'), 0, 0, 160, 120);
        const d = g.getImageData(0, 0, 160, 120).data; let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 120) n++;
        return n;
      };
      const out = {};
      for (const mode of ['frequency', 'rhythm']) {
        document.querySelector('[data-mode="' + mode + '"]').click();
        await wait(300);
        for (const o of [...document.querySelector('#scene-view').options]) {
          const s = document.querySelector('#scene-view'); s.value = o.value; s.dispatchEvent(new Event('change'));
          let n = 0;
          for (let i = 0; i < 6 && n < 5; i++) { await wait(200); n = lit(); }
          out[mode + '/' + o.value] = n;
        }
      }
      return out;
    });
    const blank = Object.keys(drawn).filter((k) => drawn[k] < 5);
    check(blank.length === 0, 'every view draws, in both modes (' + Object.keys(drawn).length + ')', blank.length ? drawn : undefined);
    check(errors.length === 0, 'no errors', errors);
    await page.close();
  }

  // pitchset by id: E♭ minor 7, pure.
  {
    const { page, errors } = await open(browser, link('pitchset', { set: 'minor7', root: 'Eb', tuning: 'pure' }, { from: 'play' }));
    const s = await page.evaluate(() => ({ mode: state.mode, name: state.frequency.name, tuning: state.tuning,
      notes: state.frequency.notes.map((n) => n.name), strike: [chordType.value, pitchRoot.value], hash: location.hash }));
    check(s.mode === 'frequency' && s.name === 'E♭m7' && same(s.notes, ['E♭', 'G♭', 'B♭', 'D♭']), 'pitchset minor7 Eb opens E♭m7', s);
    check(s.tuning === 'pure', 'pure tuning', s.tuning);
    check(same(s.strike, ['minor7', 'E♭']), "Pulse counts' strike notes follow", s.strike);
    check(s.hash === '', 'fragment cleared', s.hash);
    check(/^Opened from mõdRïff: E♭m7/.test(await toast(page)), 'says where it came from', await toast(page));
    check(errors.length === 0, 'no errors', errors);
    await page.close();
  }

  // pitchset by notes that are a named set, in equal temperament, root F#.
  {
    const { page } = await open(browser, link('pitchset', { semitones: [0, 4, 7, 11], root: 'F#', tuning: 'equal' }));
    const s = await page.evaluate(() => ({ id: chordType.value, root: document.querySelector('#root-note').value, name: state.frequency.name, tuning: state.tuning }));
    check(s.id === 'major7' && s.root === 'F♯' && s.name === 'F♯maj7' && s.tuning === 'equal', 'semitones [0,4,7,11] on F# open the named major7, equal', s);
    await page.close();
  }

  // pitchset that isn't a named set: C m7♭13, tuned to just ratios.
  {
    const { page, errors } = await open(browser, link('pitchset', { semitones: [0, 3, 7, 10, 20], root: 'C', name: 'm7♭13' }, { from: 'play' }));
    const s = await page.evaluate(() => ({ id: chordType.value, name: state.frequency.name, notes: state.frequency.notes.map((n) => n.name),
      ratios: pitchSets[chordType.value].ratios, group: chordType.selectedOptions[0].parentNode.label }));
    check(s.id === 'fromSuite' && s.name === 'Cm7♭13', 'an unnamed set opens under its own name', s);
    check(same(s.notes, ['C', 'E♭', 'G', 'B♭', 'A♭']) && same(s.ratios, [10, 12, 15, 18, 32]), 'spelled, and tuned 10:12:15:18:32', s);
    check(s.group === 'From mõdRïff', 'listed in the menu under where it came from', s.group);
    check(errors.length === 0, 'no errors', errors);
    await page.close();
  }

  // pitchset by ratios: the harmonic dominant 7th 4:5:6:7 is the named harmonic7.
  {
    const { page } = await open(browser, link('pitchset', { ratios: [8, 10, 12, 14], root: 'G' }));
    const s = await page.evaluate(() => ({ id: chordType.value, name: state.frequency.name }));
    check(s.id === 'harmonic7' && s.name === 'G7', 'ratios 8:10:12:14 open harmonic7 on G', s);
    await page.close();
  }

  // rhythm: 3 against 4 over a 4-beat bar at 120, strikes from G major.
  {
    const { page, errors } = await open(browser, link('rhythm', { lanes: [3, 4], bpm: 120, beats: 4, set: 'major', root: 'G' }, { from: 'play', title: '3 against 4' }));
    const s = await page.evaluate(() => ({ mode: state.mode, lanes: state.ratio, bpm: cyclesPerSecond() * pulseRates()[state.beatLane] * 60, cycle: 1 / cyclesPerSecond(),
      strike: [chordType.value, pitchRoot.value, state.soundMode] }));
    check(s.mode === 'rhythm' && same(s.lanes, [3, 4]), 'rhythm opens Pulse counts on lanes 3:4', s);
    check(Math.abs(s.cycle - 2) < 1e-6, 'one cycle = 4 beats at 120 = 2 s', s.cycle);
    check(same(s.strike, ['major', 'G', 'notes']), 'strikes play G major', s.strike);
    check((await toast(page)) === 'Opened from mõdRïff: 3 against 4', 'toast uses the title', await toast(page));
    await page.click('#sound');
    await page.click('#play');
    await page.waitForTimeout(1000);
    const p = await page.evaluate(() => ({ playing: state.playing, audio: audio && audio.state }));
    check(p.playing && p.audio === 'running', 'the rhythm plays with sound', p);
    check(errors.length === 0, 'no errors', errors);
    await page.close();
  }

  // rhythm without beats: lane 2 pulses at bpm. Many lanes, and one lane.
  {
    const { page } = await open(browser, link('rhythm', { lanes: [5, 4, 3, 2, 7, 11, 13], bpm: 90 }));
    const s = await page.evaluate(() => ({ lanes: state.ratio, bpm: Math.round(cyclesPerSecond() * pulseRates()[state.beatLane] * 60 * 1e6) / 1e6, lane: state.beatLane, count: laneCount.value }));
    check(same(s.lanes, [5, 4, 3, 2, 7, 11, 13]) && s.bpm === 90 && s.lane === 1 && s.count === '7', '7 lanes, lane 2 at 90 BPM', s);
    await page.close();
    const one = await open(browser, link('rhythm', { lanes: [5] }));
    const t = await one.page.evaluate(() => ({ lanes: state.ratio, count: laneCount.value }));
    check(same(t.lanes, [5]) && t.count === '1', 'one lane', t);
    check(one.errors.length === 0, 'no errors', one.errors);
    await one.page.close();
  }

  // A link arriving while mõdPülsär is open (same tab, only the fragment changes).
  {
    const { page } = await open(browser, BASE + APP + '');
    await page.evaluate((u) => { location.hash = u.slice(u.indexOf('#')); }, link('pitchset', { set: 'dorian', root: 'D' }));
    await page.waitForTimeout(400);
    const s = await page.evaluate(() => state.frequency.name);
    check(s === 'D Dorian', 'a new fragment on an open page opens too', s);
    await page.close();
  }

  // Links mõdPülsär can't use say so and leave it as it was.
  {
    // ModSuite.receive reads a link it can't decode as no handoff at all.
    const bad = await open(browser, link('pitchset', 'not json', { from: 'score' }));
    check(await toast(bad.page) === '' && await bad.page.evaluate(() => state.frequency.name) === 'C major',
      'a link that isn\'t JSON is ignored: the default chord, no message');
    check(bad.errors.length === 0, 'no errors', bad.errors);
    await bad.page.close();
    const unknown = await open(browser, link('pitchset', { set: 'nonsense', root: 'C' }));
    check(/^Couldn’t open/.test(await toast(unknown.page)), 'an unknown set id says so', await toast(unknown.page));
    await unknown.page.close();
    const midi = await open(browser, link('midi', 'MThd'));
    check(/can’t open midi/.test(await toast(midi.page)), 'a MIDI handoff is declined politely', await toast(midi.page));
    await midi.page.close();
  }

  // The other apps still load, and mõdKeys links here. Only uncaught errors fail: what an app
  // logs itself (mõdRïff's web build logs one at start, from its own repo) is shown as a note.
  for (const app of ['', 'play/', 'score/', 'playground/', 'piano/']) {
    const { page, errors, logged } = await open(browser, BASE + app);
    const t = await page.title();
    const uncaught = errors.filter((e) => !logged.includes(e));
    check(t.length > 0 && uncaught.length === 0, 'loads: /' + app, uncaught.length ? uncaught : t);
    if (logged.length) console.log('     note: /' + app + ' logged ' + logged.map((l) => l.split('\n')[0]).join(' | '));
    if (app === 'piano/' || app === '') {
      const n = await page.$$eval('a[href$="viz/"]', (as) => as.length);
      check(n > 0, '/' + app + ' links to mõdPülsär', n);
    }
    await page.close();
  }

  await browser.close();
  if (server) server.close();
  console.log(fails ? fails + ' failed' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
