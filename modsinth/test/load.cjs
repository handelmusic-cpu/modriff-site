// How much of one CPU core the page's synths need, measured by rendering them offline (levels.html) and timing it:
// the share is wall time over audio time. A share of 1 is a whole core, so the audio would break up. Run alone, on an
// idle machine. Run: python3 -m http.server 8790 --bind 127.0.0.1 (site root), then node modsinth/test/load.cjs
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://127.0.0.1:8790/modsinth/test/levels.html';
const SECS = 4;
const chord = (root) => [0, 4, 7, 11].map(i => [root + i, 0.9, 0.05, SECS - 0.3]);
const SETS = {
  'one Warm Keys, chord': [['ms', 'Warm Keys']],
  'one Mega, chord': [['mega', 'Mega']],
  'one Glacier (pad), chord': [['ms', 'Glacier']],
  'the six the page starts with, chords': [['ms', 'Warm Keys'], ['ms', 'Glacier'], ['ms', 'Soft Lead'], ['mega', 'Mega'], ['ms', 'Bell Pluck'], ['ms', 'Warm Keys']],
  'six wide pads (8 voices, unison), chords': [['ms', 'Glacier'], ['ms', 'Halo Pad'], ['ms', 'Wide Poly Pad'], ['ms', 'Strings Pad'], ['ms', 'Cathedral'], ['ms', 'Nebula']],
  'six idle (no notes)': [['ms', 'Warm Keys'], ['ms', 'Glacier'], ['ms', 'Soft Lead'], ['ms', 'Halo Pad'], ['ms', 'Bell Pluck'], ['ms', 'Cathedral']],
};
(async () => {
  const b = await chromium.launch();
  for (const [label, set] of Object.entries(SETS)) {
    const page = await b.newPage(); await page.goto(URL);
    const names = await page.evaluate(() => SOUNDS.map(s => s.name));
    const specs = set.filter(([k, n]) => names.includes(n)).map(([kind, name], i) => ({ kind, name, gain: 0.2, notes: /idle/.test(label) ? [] : chord(48 + i * 3) }));
    const runs = [];
    for (let k = 0; k < 2; k++) runs.push((await page.evaluate(([s, secs]) => render(s, secs, 0.05, secs - 0.1, 7000), [specs, SECS])).wall / 1000 / SECS);
    runs.sort((a, c) => a - c);
    console.log(`${label.padEnd(44)} ${(runs[1] * 100).toFixed(0).padStart(4)}% of a core (${specs.length} synths; runs ${runs.map(x => (x * 100).toFixed(0)).join('/')})`);
    await page.close();
  }
  await b.close();
})();
