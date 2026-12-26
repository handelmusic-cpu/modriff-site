const test = require('node:test');
const assert = require('node:assert');
const MF = require('../js/load-node.js');
const P = MF.theory.parse, L = MF.staff.layout;

test('positions and ledger lines', () => {
  assert.deepStrictEqual(L(P('E4'), 'treble'), { pos: 0, ledgers: [], stemUp: true });
  assert.deepStrictEqual(L(P('C4'), 'treble').ledgers, [-2]);
  assert.strictEqual(L(P('C4'), 'treble').pos, -2);
  assert.deepStrictEqual(L(P('B3'), 'treble').ledgers, [-2]);
  assert.deepStrictEqual(L(P('A3'), 'treble').ledgers, [-2, -4]);
  assert.deepStrictEqual(L(P('A5'), 'treble'), { pos: 10, ledgers: [10], stemUp: false });
  assert.strictEqual(L(P('B4'), 'treble').stemUp, false);
  assert.strictEqual(L(P('A4'), 'treble').stemUp, true);
  assert.strictEqual(L(P('C4'), 'bass').pos, 10);
  assert.strictEqual(L(P('C4'), 'alto').pos, 4);
  assert.strictEqual(L(P('C4'), 'tenor').pos, 6);
  assert.strictEqual(L(P('C2'), 'bass').ledgers.length, 2);
});

test('svg renders for every clef', () => {
  ['treble', 'bass', 'alto', 'tenor'].forEach(c => {
    const s = MF.staff.svg(P('F#4'), c, {});
    assert.match(s, /^<svg/);
    assert.match(s, /<\/svg>$/);
  });
});

test('pickClef follows instrument boundaries and pins', () => {
  const cello = MF.byId('cello');
  assert.strictEqual(MF.staff.pickClef(cello, P('D4'), null), 'tenor');
  assert.strictEqual(MF.staff.pickClef(cello, P('C#4'), null), 'bass');
  assert.strictEqual(MF.staff.pickClef(cello, P('Db4'), null), 'bass');
  assert.strictEqual(MF.staff.pickClef(cello, P('D5'), 'bass'), 'bass');
  assert.strictEqual(MF.staff.pickClef(cello, P('D5'), 'alto'), 'tenor');
  const viola = MF.byId('viola');
  assert.strictEqual(MF.staff.pickClef(viola, P('C4'), null), 'alto');
  assert.strictEqual(MF.staff.pickClef(viola, P('E5'), null), 'treble');
});
