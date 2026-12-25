const test = require('node:test');
const assert = require('node:assert');
const MF = require('../js/load-node.js');

test('every woodwind key name has a place in its diagram', () => {
  Object.keys(MF.KEYSETS).forEach(chart => {
    Object.keys(MF.KEYSETS[chart]).forEach(k => assert.ok(MF.KEYLAYOUTS[chart][k], chart + ' ' + k));
  });
});

test('every fingering of every instrument draws and describes itself', () => {
  MF.instruments.forEach(inst => {
    MF.notesInRange(inst, 'full').forEach(n => {
      MF.fingerings(inst, n).forEach(fg => {
        const s = MF.charts.svg(inst, fg);
        assert.match(s, /^<svg[\s\S]*<\/svg>$/, inst.id + ' ' + MF.theory.name(n));
        assert.ok(!/NaN|undefined/.test(s), inst.id + ' ' + MF.theory.name(n) + ' bad svg');
        assert.ok(MF.charts.text(inst, fg).length > 0);
      });
    });
  });
});
