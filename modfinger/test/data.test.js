const test = require('node:test');
const assert = require('node:assert');
const MF = require('../js/load-node.js');
const T = MF.theory;
const prim = (id, n) => MF.fingerings(MF.byId(id), n)[0];

const SPEC_IDS = ['piccolo', 'flute', 'oboe', 'english-horn', 'bassoon', 'eb-clarinet', 'clarinet', 'bass-clarinet',
  'soprano-sax', 'alto-sax', 'tenor-sax', 'bari-sax', 'trumpet', 'piccolo-trumpet-3v', 'piccolo-trumpet-4v', 'flugelhorn', 'mellophone', 'horn',
  'trombone', 'bass-trombone', 'bass-trombone-trigger', 'euphonium-tc-3v', 'euphonium-tc-4v', 'euphonium-bc-3v', 'euphonium-bc-4v', 'tuba-3v', 'tuba-4v',
  'timpani', 'glockenspiel', 'xylophone', 'marimba', 'vibraphone', 'violin', 'viola', 'cello', 'double-bass', 'harp',
  'guitar', 'bass-guitar', 'piano', 'ukulele'];

test('every instrument the spec lists is registered', () => {
  SPEC_IDS.forEach(id => assert.ok(MF.byId(id), id));
});

test('every instrument: metadata, ranges, and a fingering for every semitone of the full range', () => {
  MF.instruments.forEach(inst => {
    assert.ok(inst.source && inst.source.length > 10, inst.id + ' source');
    assert.strictEqual(inst.verifiedBy, '', inst.id + ' verifiedBy must stay empty');
    assert.ok(MF.FAMILIES.some(f => f.id === inst.family), inst.id + ' family');
    const [blo, bhi] = inst.range.beginner.map(n => T.parse(n).midi);
    const [flo, fhi] = inst.range.full.map(n => T.parse(n).midi);
    assert.ok(flo <= blo && bhi <= fhi && blo < bhi, inst.id + ' beginner within full');
    MF.notesInRange(inst, 'full').forEach(n => {
      const fs = MF.fingerings(inst, n);
      assert.ok(fs.length >= 1, inst.id + ' ' + T.name(n) + ' has no fingering');
      if (inst.spellingAware && n.acc === 1) {
        const flat = T.fromMidiFlat(n.midi);
        assert.ok(MF.fingerings(inst, flat).length >= 1, inst.id + ' ' + T.name(flat));
      }
    });
  });
});

test('woodwind keys exist in their chart key set; no table rows outside any range', () => {
  MF.instruments.filter(i => i.table).forEach(inst => {
    const set = MF.KEYSETS[inst.chart];
    assert.ok(set, inst.chart);
    MF.notesInRange(inst, 'full').forEach(n => MF.fingerings(inst, n).forEach(f => f.keys.forEach(k =>
      assert.ok(k in set, inst.id + ' ' + T.name(n) + ' unknown key ' + k))));
  });
});

test('woodwind spot checks against the reference charts', () => {
  assert.deepStrictEqual(prim('flute', 'A4').keys, ['T', '1', '2', 'Eb']);
  assert.deepStrictEqual(prim('flute', 'D5').keys, ['T', '2', '3', '4', '5', '6']);
  assert.deepStrictEqual(prim('clarinet', 'B4').keys, ['R', 'T', '1', '2', '3', 'LE', '4', '5', '6']);
  assert.deepStrictEqual(prim('clarinet', 'G4').keys, []);
  assert.deepStrictEqual(prim('clarinet', 'Bb4').keys, ['R', 'A']);
  assert.deepStrictEqual(prim('alto-sax', 'D5').keys, ['O', '1', '2', '3', '4', '5', '6']);
  assert.deepStrictEqual(prim('alto-sax', 'C#5').keys, []);
  assert.deepStrictEqual(prim('bassoon', 'G3').keys, ['W', 'H', '2', '3', 'LEb', '4', '5', '6']);
  assert.deepStrictEqual(prim('oboe', 'D5').keys, ['H', '2', '3', '4', '5', '6']);
  assert.deepStrictEqual(prim('flute', 'Gb4').keys, prim('flute', 'F#4').keys);
});

test('brass spot checks', () => {
  const v = (id, n) => MF.fingerings(MF.byId(id), n).map(f => f.valves || f.position);
  assert.deepStrictEqual(v('trumpet', 'E4').slice(0, 2), ['12', '3']);
  assert.strictEqual(v('trumpet', 'F#3')[0], '123');
  assert.strictEqual(v('trumpet', 'C#5')[0], '12');
  assert.strictEqual(v('trumpet', 'G#4')[0], '23');
  assert.strictEqual(v('trumpet', 'Ab4')[0], '23');
  assert.strictEqual(v('trombone', 'F4')[0], '1');
  assert.strictEqual(v('trombone', 'B3')[0], '4');
  assert.strictEqual(v('trombone', 'E2')[0], '7');
  assert.strictEqual(v('bass-trombone-trigger', 'C2')[0], 'T6');
  assert.strictEqual(v('bass-trombone-trigger', 'C3')[0], 'T1');
  assert.strictEqual(v('horn', 'F3')[0], '1');
  assert.strictEqual(v('horn', 'C4')[0], '0');
  assert.strictEqual(v('tuba-3v', 'E1')[0], '123');
  assert.strictEqual(v('tuba-3v', 'Bb1')[0], '0');
  assert.deepStrictEqual(v('tuba-4v', 'E1').slice(0, 2), ['24', '123']);
  assert.strictEqual(v('tuba-4v', 'C1')[0], '134');
  assert.strictEqual(v('tuba-4v', 'B0')[0], '1234');
  assert.strictEqual(v('euphonium-bc-3v', 'Bb2')[0], '0');
  assert.deepStrictEqual(v('euphonium-bc-3v', 'F2'), ['13']);
  assert.deepStrictEqual(v('euphonium-bc-4v', 'F2'), ['4', '13']);
  assert.deepStrictEqual(v('euphonium-bc-4v', 'C3'), ['4', '13']);
  assert.strictEqual(v('euphonium-bc-4v', 'Eb2')[0], '14');
  assert.strictEqual(v('euphonium-bc-4v', 'D2')[0], '124');
  assert.strictEqual(v('euphonium-tc-3v', 'C4')[0], '0');
  assert.strictEqual(v('euphonium-tc-4v', 'D4')[0], '4');
  assert.strictEqual(v('piccolo-trumpet-3v', 'G3')[0], '13');
  assert.strictEqual(v('piccolo-trumpet-4v', 'G3')[0], '4');
  assert.strictEqual(v('piccolo-trumpet-4v', 'F#3')[0], '24');
  assert.strictEqual(v('piccolo-trumpet-4v', 'C#3')[0], '1234');
  ['euphonium-tc-3v', 'euphonium-bc-3v', 'tuba-3v', 'piccolo-trumpet-3v'].forEach(id =>
    MF.notesInRange(MF.byId(id), 'full').forEach(n => MF.fingerings(MF.byId(id), n).forEach(f =>
      assert.ok(!/4/.test(f.valves), id + ' uses a 4th valve'))));
});

test('strings, fretted, keyboard and harp spot checks', () => {
  const s = (id, n) => MF.fingerings(MF.byId(id), T.parse(n))[0];
  assert.deepStrictEqual([s('violin', 'F4').string, s('violin', 'F4').finger], ['D', 'low 2']);
  assert.deepStrictEqual([s('violin', 'F#4').string, s('violin', 'F#4').finger], ['D', 'high 2']);
  assert.deepStrictEqual([s('violin', 'Gb4').string, s('violin', 'Gb4').finger], ['D', 'low 3']);
  assert.deepStrictEqual([s('violin', 'E5').string, s('violin', 'E5').finger], ['E', '0']);
  assert.deepStrictEqual([s('viola', 'E3').string, s('viola', 'E3').finger], ['C', 'high 2']);
  assert.deepStrictEqual([s('cello', 'F#3').string, s('cello', 'F#3').finger], ['D', '3']);
  assert.deepStrictEqual([s('double-bass', 'F#2').string, s('double-bass', 'F#2').finger], ['E', '1']);
  assert.deepStrictEqual([s('guitar', 'B4').string, s('guitar', 'B4').fret], [2, 0]);
  assert.deepStrictEqual([s('guitar', 'F4').string, s('guitar', 'F4').fret], [4, 3]);
  assert.deepStrictEqual([s('ukulele', 'G4').string, s('ukulele', 'G4').fret], [4, 0]);
  assert.deepStrictEqual([s('bass-guitar', 'C3').string, s('bass-guitar', 'C3').fret], [3, 3]);
  const h = MF.fingerings(MF.byId('harp'), T.parse('C#4'));
  assert.deepStrictEqual([h[0].letter, h[0].pedal], ['C', 'sharp']);
  assert.deepStrictEqual([h[1].letter, h[1].pedal], ['D', 'flat']);
  assert.strictEqual(s('piano', 'C4').midi, 60);
});

test('fingerings corrected against published charts on 2026-12-25', () => {
  const all = (id, n) => MF.fingerings(MF.byId(id), n);
  const keys = (id, n) => all(id, n).map(f => f.keys.join(' '));
  assert.strictEqual(keys('flute', 'A#6')[0], 'T 4 Tr1');
  assert.ok(keys('alto-sax', 'Bb4').includes('1 2 Sb') && keys('alto-sax', 'Bb5').includes('O 1 2 Sb'));
  assert.deepStrictEqual(['A#1', 'B1', 'C2', 'C#2'].map(n => keys('bassoon', n)[0].split(' 1 ')[0]),
    ['LTbb LTb LTc LTd', 'LTb LTc LTd', 'LTc LTd', 'LTc LTd']);
  const bb = n => all('horn', n).find(f => f.thumb).valves;
  assert.deepStrictEqual(['G#4', 'A4', 'A#4', 'B4', 'C5', 'C#5', 'D5', 'D#5', 'E5', 'F5', 'F#5', 'G5', 'G#5', 'A5', 'A#5'].map(bb),
    ['23', '12', '1', '2', '0', '23', '12', '1', '2', '0', '2', '0', '23', '12', '1']);
  assert.deepStrictEqual(all('tuba-4v', 'D1').map(f => f.valves), ['124', '234']);
  assert.deepStrictEqual(all('euphonium-bc-4v', 'B1').map(f => f.valves), ['1234']);
  assert.deepStrictEqual(all('cello', 'D3').map(f => f.string + f.finger), ['D0', 'G1']);
  assert.deepStrictEqual(['C4', 'C#4', 'D4', 'D#4', 'E4'].map(n => all('double-bass', n)[0].finger), ['1', '2', '4', '2', '4']);
  assert.strictEqual(all('bass-guitar', 'Eb5')[0].fret, 20);
  assert.match(all('harp', T.parse('C#1'))[0].label, /by hand/);
});
