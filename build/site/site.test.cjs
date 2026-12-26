// The visit counter and the email sign-up (assets/site.js), driven in a real browser.
// Run from the repo root: node build/site/site.test.cjs
// Serves the checkout itself, and answers https://modriff.com/* from it too, so the "only on
// modriff.com" rule is tested on that name. Nothing leaves the machine: Cloudflare's and Kit's
// addresses are intercepted and recorded, never reached.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
let fails = 0;
const check = (ok, what, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + what + (extra !== undefined ? '  (' + extra + ')' : '')); if (!ok) fails++; };

function fileFor(urlPath) {
  let p = decodeURIComponent(urlPath.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  return f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : null;
}

async function run(config, host, pagePath) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const seen = { cf: [], kit: [], csp: [] };
  await ctx.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (u.hostname.endsWith('cloudflareinsights.com')) { seen.cf.push(u.href); return route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }); }
    if (u.hostname === 'app.kit.com') { seen.kit.push({ url: u.href, body: route.request().postData() }); return route.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }); }
    if (u.hostname !== host) return route.abort();
    let f = fileFor(u.pathname);
    if (!f) return route.fulfill({ status: 404, body: '' });
    let body = fs.readFileSync(f);
    if (u.pathname === '/assets/site.js' && config) {
      body = String(body).replace(/var MODRIFF_SITE = \{[\s\S]*?\};/, 'var MODRIFF_SITE = ' + JSON.stringify(config) + ';');
    }
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body });
  });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) seen.csp.push(m.text()); });
  await page.goto('https://' + host + pagePath);
  await page.waitForTimeout(400);
  return { browser, page, seen };
}

(async () => {
  const on = { cfToken: 'test-token', kitNews: '111', kitTeachers: '222' };

  // Every value empty: nothing is shown and nothing is asked of anyone.
  {
    const { browser, page, seen } = await run({ cfToken: '', kitNews: '', kitTeachers: '' }, 'modriff.com', '/');
    const hidden = await page.evaluate(() => document.getElementById('news').hidden);
    check(hidden, 'unconfigured: the sign-up stays hidden');
    check(seen.cf.length === 0, 'unconfigured: no request to Cloudflare', seen.cf.length);
    await browser.close();
  }

  // Configured, on modriff.com: the beacon loads with the token, and the form posts to the right list.
  {
    const { browser, page, seen } = await run(on, 'modriff.com', '/');
    const beacon = await page.evaluate(() => { const s = document.querySelector('script[data-cf-beacon]'); return s && [s.src, s.getAttribute('data-cf-beacon')]; });
    check(beacon && /static\.cloudflareinsights\.com\/beacon\.min\.js$/.test(beacon[0]) && JSON.parse(beacon[1]).token === 'test-token', 'modriff.com: the beacon is loaded with the token', JSON.stringify(beacon));
    check(seen.cf.length === 1, 'modriff.com: one request for the beacon', seen.cf.length);
    check(!(await page.evaluate(() => document.getElementById('news').hidden)), 'configured: the sign-up shows');

    const actionPlayer = await page.evaluate(() => document.querySelector('form[data-signup]').action);
    check(actionPlayer === 'https://app.kit.com/forms/111/subscriptions', 'default choice posts to the news form', actionPlayer);

    // The age box is required: a submit without it sends nothing.
    await page.fill('input[name=email_address]', 'reader@example.com');
    await page.check('input[value=teacher]');
    await page.click('.signup .btn');
    await page.waitForTimeout(300);
    check(seen.kit.length === 0, 'without the 13-or-older box nothing is sent', seen.kit.length);

    await page.check('.signup-age input');
    await Promise.all([page.waitForURL('https://app.kit.com/**'), page.click('.signup .btn')]);
    const post = seen.kit[0];
    check(post && post.url === 'https://app.kit.com/forms/222/subscriptions', 'teacher posts to the teachers form', post && post.url);
    check(post && /(^|&)email_address=reader%40example\.com(&|$)/.test(post.body), 'the address is sent as email_address', post && post.body);
    await browser.close();
  }

  // Only the news form set: one list, so the teacher/player choice is not shown.
  {
    const { browser, page } = await run({ cfToken: '', kitNews: '111', kitTeachers: '' }, 'modriff.com', '/');
    const r = await page.evaluate(() => ({ who: document.querySelector('[data-signup-who]').hidden, box: document.getElementById('news').hidden }));
    check(await page.evaluate(() => document.getElementById('news-shop').hidden), 'form set: the shop sign-up link steps aside');
    check(!r.box && r.who, 'one form only: the sign-up shows without the teacher choice', JSON.stringify(r));
    await browser.close();
  }

  // As committed: the counter's token is in, and the sign-up waits for a Kit form.
  {
    const { browser, page, seen } = await run(null, 'modriff.com', '/');
    const tok = await page.evaluate(() => { const s = document.querySelector('script[data-cf-beacon]'); return s && JSON.parse(s.getAttribute('data-cf-beacon')).token; });
    check(seen.cf.length === 1 && /^[0-9a-f]{32}$/.test(tok || ''), 'as committed: modriff.com is counted with the real token', tok);
    check(await page.evaluate(() => !document.getElementById('news-shop').hidden), 'as committed: the shop sign-up link shows instead');
    check(await page.evaluate(() => document.getElementById('news').hidden), 'as committed: the sign-up stays hidden until a Kit form is set');
    await browser.close();
  }

  // Anywhere but modriff.com (a local serve, a preview) counts nothing, configured or not.
  {
    const { browser, seen } = await run(on, 'localhost', '/');
    check(seen.cf.length === 0, 'another host: no request to Cloudflare', seen.cf.length);
    await browser.close();
  }

  // Every public page carries the script, and the strict-CSP page (mõdVision) lets the beacon in.
  {
    for (const p of ['/support.html', '/privacy.html', '/terms.html', '/piano/', '/viz/', '/modharp/', '/modsinth/', '/modsampler/', '/modvision/', '/score/', '/modloop/']) {
      const { browser, seen } = await run(on, 'modriff.com', p);
      check(seen.cf.length === 1 && seen.csp.length === 0, p + ': counted once, no CSP refusal', JSON.stringify([seen.cf.length, seen.csp[0]]));
      await browser.close();
    }
    const { browser, seen } = await run(on, 'modriff.com', '/playground/');
    check(seen.cf.length === 0, '/playground/ (children\'s classes): never counted', seen.cf.length);
    await browser.close();
  }

  console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
  process.exit(fails ? 1 : 0);
})();
