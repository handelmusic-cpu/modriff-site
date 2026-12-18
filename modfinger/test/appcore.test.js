const test = require('node:test');
const assert = require('node:assert');
const MF = require('../js/load-node.js');
const T = MF.theory, A = MF.app;
const nm = n => T.name(n);

test('clampToRange snaps to the nearest end', () => {
  const tpt = MF.byId('trumpet');
  assert.strictEqual(nm(A.clampToRange(tpt, T.parse('C6'), 'beginner')), 'G5');
  assert.strictEqual(nm(A.clampToRange(tpt, T.parse('C3'), 'full')), 'F#3');
  assert.strictEqual(nm(A.clampToRange(tpt, T.parse('C5'), 'beginner')), 'C5');
});

test('step never leaves the range', () => {
  const tpt = MF.byId('trumpet');
  assert.strictEqual(nm(A.step(tpt, T.parse('E6'), 1, 'full')), 'E6');
  assert.strictEqual(nm(A.step(tpt, T.parse('G3'), -1, 'full')), 'F#3');
  assert.strictEqual(nm(A.step(tpt, T.parse('F#3'), -1, 'full')), 'F#3');
  assert.strictEqual(nm(A.step(tpt, T.parse('B4'), 1, 'full')), 'C5');
});

test('setAcc refuses to leave the range; startNote is inside beginner range', () => {
  const tpt = MF.byId('trumpet');
  assert.strictEqual(nm(A.setAcc(tpt, T.parse('F#3'), 0, 'full')), 'F#3');
  MF.instruments.forEach(i => assert.ok(MF.inRange(i, A.startNote(i), 'beginner'), i.id));
});

test('unknown remembered instrument falls back to the first', () => {
  assert.strictEqual(A.byIdOrFirst('kazoo'), MF.instruments[0]);
});
