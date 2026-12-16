// Every sound on the page, rendered offline (levels.html) as the page plays it, and read for K-weighted loudness
// (BS.1770, the loudest 400 ms) and peak. Writes ../levels.js, the page's own trims, with WRITE=1.
//
// Why the page has its own table: mõdRïff's trims (engine/patches-levels.js) match each patch to the app's voice on
// the part it plays, and those parts sit at different levels in the app's mix, so on this page, where every synth goes
// to one mix, a lead came out about 7 dB over a pad (measured: 302 polyphonic sounds, 18 dB of spread). Here
// everything is held to one target: a polyphonic sound as a held four-note chord, a bass as one held low note, a mono
// sound as one held note, the median chord being the target. A sound may never be raised past the library's loudest
// peaks (the ceiling), so a sharp attack stays down.
// Run: python3 -m http.server 8790 --bind 127.0.0.1 (site root), then node modsinth/test/levels.cjs [WRITE=1]
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const URL = process.env.URL || 'http://127.0.0.1:8790/modsinth/test/levels.html';
const OUT = { ms: 1.4, mega: 0.55 };   // studio.js OUT
const CEIL = 0;                          // dBFS at the page's full level (a synth's own level is 0.8): the master's limiter takes the rest
const held = notes => notes.map(n => [n, 1, 0.05, 1.55]);
const spread = list => { const m = median(list); return Math.sqrt(list.reduce((a, v) => a + (v - m) ** 2, 0) / list.length); };
const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

(async () => {
  // READ=rows.json (a JSON= file from an earlier run) works out the table again without rendering.
  const rows = process.env.READ ? JSON.parse(fs.readFileSync(process.env.READ, 'utf8')) : await measure();
  report(rows);
})();

async function measure() {
  const b = await chromium.launch(); let page = await b.newPage();
  await page.goto(URL);
  // Every offline context keeps its worklet thread until the page goes: a fresh page every dozen sounds, or the tab dies.
  let used = 0;
  const fresh = async () => { if (++used % 12) return; await page.close(); page = await b.newPage(); await page.goto(URL); };
  const sounds = await page.evaluate(() => SOUNDS);
  const rows = [];
  for (const s of sounds) {
    await fresh();
    const notes = s.bass ? held([36]) : s.mono ? held([60]) : held([60, 64, 67, 71]);
    const gain = OUT[s.kind];   // before any trim: the table is the whole of it
    let r;
    // A render that comes back silent lost its notes (the worklet took them too late): once more, on a fresh page.
    for (let tries = 0; tries < 3; tries++) {
      r = await page.evaluate(([s, g, n]) => render([{ kind: s.kind, name: s.name, gain: g, notes: n }], 1.8, 0.05, 1.6), [s, gain, notes]);
      if (r.mom > -70) break;
      await page.close(); page = await b.newPage(); await page.goto(URL);
    }
    rows.push({ kind: s.kind, name: s.name, phrase: s.bass ? 'bass' : s.mono ? 'mono' : 'chord', mom: r.mom, peakDb: r.peakDb, app: s.app });
  }
  await b.close();
  return rows;
}

function report(rows) {
  const ok = rows.filter(r => r.mom > -70);
  const all = ok.map(r => r.mom + 20 * Math.log10(r.app));
  console.log(`every sound with the app's trims (and Mega's none): spread ${spread(all).toFixed(1)} dB, from ${Math.min(...all).toFixed(1)} to ${Math.max(...all).toFixed(1)} LUFS`);
  // The target is where the library's median chord already sat on the page, so the page as a whole is no louder;
  // only the differences between sounds change.
  const target = median(ok.filter(r => r.kind === 'ms' && r.phrase === 'chord').map(r => r.mom + 20 * Math.log10(r.app)));
  const trims = {};
  for (const r of ok) {
    let d = target - r.mom; if (r.peakDb + d > CEIL) d = Math.min(d, CEIL - r.peakDb);
    r.trim = +Math.pow(10, d / 20).toFixed(3);
    r.after = r.mom + 20 * Math.log10(r.trim);
    trims[(r.kind === 'mega' ? 'mega:' : '') + r.name] = r.trim;
  }
  for (const ph of ['chord', 'mono', 'bass']) {
    const l = ok.filter(r => r.phrase === ph);
    const was = l.map(r => r.mom + 20 * Math.log10(r.app));
    console.log(`${ph}: ${l.length} sounds; with the app's trims median ${median(was).toFixed(1)} LUFS, spread ${spread(was).toFixed(1)} dB; with these, spread ${spread(l.map(r => r.after)).toFixed(1)} dB`);
  }
  console.log(`target ${target.toFixed(1)} LUFS; held down by the ceiling: ${ok.filter(r => r.after < target - 1).map(r => r.name + ' ' + (r.after - target).toFixed(1)).join(', ') || 'none'}`);
  const dead = rows.filter(r => r.mom <= -70).map(r => r.name);
  if (dead.length) console.log('SILENT (left out of the table):', dead.join(', '));
  if (process.env.JSON && !process.env.READ) fs.writeFileSync(process.env.JSON, JSON.stringify(rows, null, 1));
  if (process.env.WRITE) {
    const body = Object.keys(trims).sort().map(n => '    ' + JSON.stringify(n) + ': ' + trims[n]).join(',\n');
    fs.writeFileSync(path.join(__dirname, '..', 'levels.js'),
`/* The page's own level for every sound: one gain each, after the engine, so stepping through sounds or mixing six
   synths keeps them about equally loud. Generated by test/levels.cjs (read its header for the method); do not edit by
   hand. Keys are library patch names, and "mega:" + a Mega preset's name. */
(function (root) {
  var MS = root.MS = root.MS || {};
  MS.WEB_TRIM = {
${body}
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
`);
    console.log('wrote levels.js,', Object.keys(trims).length, 'sounds');
  }
}

