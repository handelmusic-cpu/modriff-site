/* Draws mõdRatio's icon, the suite recipe: the dark tile, the rainbow tilde, one white glyph.
 * The glyph is 3:2 in dots, the three as a triangle the same height as the two. Writes icon.svg and the PNGs next to this file; build/sync-apps.sh copies
 * them into viz/.
 *   node build/viz/make-icons.js        (needs playwright-core and Google Chrome)
 * Env: PLAYWRIGHT = path to playwright-core, if it isn't resolvable from here. */
'use strict';
const fs = require('fs');
const path = require('path');
const here = __dirname;

// Three dots in a triangle, the ratio's colon, two dots: [x, y, radius, colour].
const DOTS = [
  [87, 142, 16], [66, 184, 16], [108, 184, 16],
  [147, 151, 6, '#9a9cab'], [147, 175, 6, '#9a9cab'],
  [187, 142, 16], [187, 184, 16],
];

// The tilde, gradient and tile are mõdRïff's (play/icon-v2.svg); only the glyph differs.
function svg({ square = false, scale = 1 } = {}) {
  const dots = DOTS.map(([x, y, r, c = '#f2f3fa']) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`).join('');
  const stops = ['#ff5a5f', '#ff9a3c', '#ffd23f', '#5fdc6a', '#2ad4c8', '#3a9bff', '#b46bff']
    .map((c, i) => `<stop offset="${(i / 6).toFixed(3)}" stop-color="${c}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><rect width="256" height="256" rx="${square ? 0 : 56}" fill="#0b0d18"/>` +
    `<defs><linearGradient id="w" gradientUnits="userSpaceOnUse" x1="5" y1="0" x2="59" y2="0">${stops}</linearGradient></defs>` +
    `<g transform="translate(128 130) scale(${1.06 * scale}) translate(-128 -130)">` +
    dots +
    `<g transform="translate(72 34) scale(1.75)"><path d="M5 16 C 14 3, 24 3, 32 12 S 50 21, 59 8" fill="none" stroke="url(#w)" stroke-width="10.29" stroke-linecap="round"/></g>` +
    `</g></svg>`;
}

const icons = [
  // [file, size, square corners (the OS rounds them), scale (maskable keeps to the safe zone)]
  ['icon-512.png', 512, false, 1],
  ['icon-192.png', 192, false, 1],
  ['favicon-32.png', 32, false, 1],
  ['icon-180.png', 180, true, 1],
  ['icon-maskable-512.png', 512, true, 0.8],
];

(async () => {
  fs.writeFileSync(path.join(here, 'icon.svg'), svg());
  let chromium;
  try { ({ chromium } = require(process.env.PLAYWRIGHT || 'playwright-core')); }
  catch (e) { ({ chromium } = require(path.join(process.env.HOME, 'modriff/node_modules/playwright-core'))); }
  const browser = await chromium.launch({ channel: 'chrome' });
  for (const [file, size, square, scale] of icons) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    const s = svg({ square, scale }).replace('<svg ', `<svg width="${size}" height="${size}" `);
    await page.setContent(`<html><body style="margin:0;background:transparent">${s}</body></html>`);
    await page.screenshot({ path: path.join(here, file), omitBackground: true });
    await page.close();
  }
  await browser.close();
  console.log('wrote icon.svg and ' + icons.map((i) => i[0]).join(', '));
})();
