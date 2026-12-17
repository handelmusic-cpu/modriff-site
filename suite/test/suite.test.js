/* The handoff format (suite/mod-suite.js, SUITE.md): a link made by ModSuite.url reads back
 * with ModSuite.receive as what was sent, for every kind, and every app's copy of the code
 * is the canonical one.
 *   node --test suite/test/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', '..');
const canonical = fs.readFileSync(path.join(root, 'suite/mod-suite.js'), 'utf8');

// A fresh ModSuite in a window-like sandbox whose location is `href`.
function suite(href) {
  const u = new URL(href || 'https://modriff.com/viz/');
  const replaced = [];
  const win = {
    location: { hostname: u.hostname, origin: u.origin, pathname: u.pathname, search: u.search, hash: u.hash },
    history: { replaceState: (a, b, to) => replaced.push(to) },
  };
  const ctx = { window: win, URLSearchParams, TextEncoder, TextDecoder, Uint8Array, btoa, atob };
  vm.runInNewContext(canonical, ctx);
  return { ModSuite: win.ModSuite, win, replaced };
}

// Objects made inside the sandbox have its prototypes; compare them as plain data.
const plain = (x) => JSON.parse(JSON.stringify(x));

function roundTrip(target, item) {
  const href = suite().ModSuite.url(target, item);
  const s = suite(href);
  return { href, got: s.ModSuite.receive(), replaced: s.replaced };
}

test('viz is a suite app', () => {
  const { ModSuite } = suite();
  assert.strictEqual(ModSuite.apps.viz, 'mõdPülsär');
  assert.match(ModSuite.url('viz', { kind: 'pitchset', data: { set: 'major', root: 'C' } }), /^https:\/\/modriff\.com\/viz\/#mod=1&kind=pitchset&/);
});

test('pitchset: the object comes back parsed, with where it came from', () => {
  const data = { set: 'minor7', root: 'Eb', tuning: 'pure' };
  const { got, replaced } = roundTrip('viz', { kind: 'pitchset', from: 'play', title: 'E♭m7', data });
  assert.deepStrictEqual(plain(got.data), data);
  assert.strictEqual(got.kind, 'pitchset');
  assert.strictEqual(got.fromName, 'mõdRïff');
  assert.strictEqual(got.title, 'E♭m7');
  assert.deepStrictEqual(plain(replaced), ['/viz/'], 'the fragment is cleared so a reload does not reopen it');
});

test('pitchset by notes, with a name in symbols', () => {
  const data = { semitones: [0, 3, 7, 10, 20], root: 'C', name: 'm7♭13' };
  assert.deepStrictEqual(plain(roundTrip('viz', { kind: 'pitchset', data }).got.data), data);
});

test('rhythm: lanes, tempo and the strike notes', () => {
  const data = { lanes: [3, 4], bpm: 120, beats: 4, set: 'major', root: 'G' };
  assert.deepStrictEqual(plain(roundTrip('viz', { kind: 'rhythm', from: 'play', data }).got.data), data);
});

test('rhythm sent as JSON text reads the same', () => {
  const data = { lanes: [5, 4, 3] };
  assert.deepStrictEqual(plain(roundTrip('viz', { kind: 'rhythm', data: JSON.stringify(data) }).got.data), data);
});

test('midi and musicxml are unchanged', () => {
  const { ModSuite } = suite();
  const bytes = ModSuite.midi([{ midi: 60, start: 0, dur: 1 }, { midi: 64, start: 1, dur: 1 }], { bpm: 90, title: 'x' });
  const m = roundTrip('score', { kind: 'midi', from: 'playground', data: bytes }).got;
  assert.strictEqual(m.kind, 'midi');
  assert.deepStrictEqual(Array.from(m.data), Array.from(bytes));
  const xml = '<?xml version="1.0"?><score-partwise>ü</score-partwise>';
  assert.strictEqual(roundTrip('score', { kind: 'musicxml', data: xml }).got.data, xml);
});

test('a broken pitchset link reads as nothing, not an exception', () => {
  const s = suite('https://modriff.com/viz/#mod=1&kind=pitchset&data=bm90IGpzb24');   // "not json"
  assert.strictEqual(s.ModSuite.receive(), null);
});

test('every app on the site carries the canonical copy', () => {
  for (const copy of ['score/js/suite.js', 'playground/js/suite.js', 'viz/suite.js']) {
    const f = path.join(root, copy);
    if (!fs.existsSync(f)) continue;
    assert.strictEqual(fs.readFileSync(f, 'utf8'), canonical, copy + ' differs from suite/mod-suite.js: run build/sync-apps.sh');
  }
});
