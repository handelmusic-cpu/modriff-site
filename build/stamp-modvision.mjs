#!/usr/bin/env node
// Browsers can pair a new module with an old cached one it imports, and then the page is dead.
// Every local import in modvision/ carries ?v=<hash of the file it names>, so a changed file
// arrives under a new address. Run after editing: node build/stamp-modvision.mjs [--check]
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../modvision'), check = process.argv.includes('--check');
const ref = /(['"])(\.{1,2}\/[\w./-]+?\.(?:js|mjs|css))(?:\?v=\w+)?\1/g;
const memo = new Map(), stale = [];

// A file is hashed after its own imports are stamped, so a deep change reaches everything above it.
function stamped(file, trail = []) {
  if (memo.has(file)) return memo.get(file);
  if (trail.includes(file)) throw Error('Import cycle: ' + [...trail, file].map(f => relative(root, f)).join(' → '));
  const before = readFileSync(file, 'utf8');
  const after = file.includes('/vendor/') ? before : before.replace(ref, (all, quote, path) =>
    `${quote}${path}?v=${stamped(resolve(dirname(file), path), [...trail, file])}${quote}`);
  if (after !== before) { stale.push(relative(root, file)); if (!check) writeFileSync(file, after); }
  const version = createHash('sha1').update(after).digest('hex').slice(0, 8);
  memo.set(file, version);
  return version;
}
for (const name of readdirSync(join(root, 'src'))) if (name.endsWith('.js')) stamped(join(root, 'src', name));
const page = join(root, 'index.html'), html = readFileSync(page, 'utf8');
const next = html.replace(/(href|src)="((?:src|vendor)\/[\w.-]+\.js|studio\.css)(?:\?v=\w+)?"/g,
  (all, attr, path) => `${attr}="${path}?v=${stamped(join(root, path))}"`);
if (next !== html) { stale.push('index.html'); if (!check) writeFileSync(page, next); }
if (check && stale.length) { console.error('Out of date, run node build/stamp-modvision.mjs: ' + stale.join(', ')); process.exit(1); }
console.log(stale.length ? 'Stamped ' + stale.join(', ') : 'All addresses current');
