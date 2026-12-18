const test = require('node:test');
const assert = require('node:assert');
const MF = require('../js/load-node.js');
const T = MF.theory;

test('parse', () => {
  assert.strictEqual(T.parse('Bb3').midi, 58);
  assert.strictEqual(T.parse('C4').midi, 60);
  assert.strictEqual(T.parse('B#3').midi, 60);
  assert.strictEqual(T.parse('Cb4').midi, 59);
  assert.strictEqual(T.parse('A0').midi, 21);
});

test('transpose keeps accidental direction, simplifies awkward results', () => {
  const tr = (n, s) => T.name(T.transpose(T.parse(n), s));
  assert.strictEqual(tr('F#4', -2), 'E4');
  assert.strictEqual(tr('Gb4', -2), 'E4');
  assert.strictEqual(tr('C4', -2), 'Bb3');
  assert.strictEqual(tr('C4', -9), 'Eb3');
  assert.strictEqual(tr('G4', -7), 'C4');
  assert.strictEqual(tr('Bb4', -9), 'Db4');
  assert.strictEqual(tr('C#5', -2), 'B4');
  assert.strictEqual(tr('E4', -12), 'E3');
  assert.strictEqual(tr('Db4', -2), 'B3');
});

test('stepBy and withAcc', () => {
  assert.strictEqual(T.name(T.stepBy(T.parse('B3'), 1)), 'C4');
  assert.strictEqual(T.name(T.stepBy(T.parse('C4'), -1)), 'B3');
  assert.strictEqual(T.name(T.withAcc(T.parse('E4'), -1)), 'Eb4');
  assert.strictEqual(T.pretty(T.parse('F#4')), 'F♯4');
});

test('concert label', () => {
  const guitar = MF.byId('guitar');
  assert.strictEqual(T.concertLabel(guitar, T.parse('E3')).octaveNote, 'sounds an octave lower');
  const flute = MF.byId('flute');
  assert.strictEqual(T.concertLabel(flute, T.parse('A4')).same, true);
  const cl = MF.byId('clarinet');
  assert.strictEqual(T.concertLabel(cl, T.parse('G4')).text, 'F4');
});
