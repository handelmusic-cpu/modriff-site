const test = require('node:test');
const assert = require('node:assert');
const MF = require('../js/load-node.js');
const T = MF.theory;
const words = (inst, n, skip4) => MF.fingerings(inst, n).filter(f => !skip4 || !/4/.test(f.valves)).map(f => MF.charts.text(inst, f)).join('/');

test('enharmonic names', () => {
  const e = s => { const n = T.enharmonic(T.parse(s)); return n && T.name(n); };
  assert.deepStrictEqual(['F#4', 'Gb4', 'C4', 'B#3', 'E4', 'Fb4', 'E#4', 'F4', 'B4', 'Cb5', 'A#3'].map(e),
    ['Gb4', 'F#4', 'B#3', 'C4', 'Fb4', 'E4', 'F4', 'E#4', 'Cb5', 'B4', 'Bb3']);
  assert.deepStrictEqual(['D4', 'G4', 'A4'].map(e), [null, null, null]);
  assert.strictEqual(T.bothNames(66), 'F♯4/G♭4');
});

test('a review box pairs F♯ with G♭ only when both are fingered the same', () => {
  const has = (id, t) => MF.sheet.rows(MF.byId(id)).some(r => MF.sheet.title(r) === t);
  assert.ok(has('trumpet', 'F♯4 / G♭4'));
  assert.ok(has('violin', 'F♯4') && has('violin', 'G♭4'));
  assert.ok(has('harp', 'C♯4') && has('harp', 'D♭4'));
});

test('timpani: which of the five drums reach each note', () => {
  const d = n => MF.fingerings(MF.byId('timpani'), n)[0].sizes;
  assert.deepStrictEqual(d('D2'), [32]);
  assert.deepStrictEqual(d('F2'), [32, 29]);
  assert.deepStrictEqual(d('Bb2'), [29, 26]);
  assert.deepStrictEqual(d('F3'), [26, 23, 20]);
  assert.deepStrictEqual(d('C4'), [20]);
});

test('packets speak for every instrument and every note of its range', () => {
  MF.instruments.forEach(inst => {
    const seen = new Set();
    let partial = false;
    MF.PACKETS.forEach(p => p.sections.forEach(sec => {
      const lead = MF.byId(sec.inst), shown = new Set(MF.sheet.sectionRows(sec).map(r => r[0].midi));
      if (sec.inst === inst.id) { shown.forEach(m => seen.add(m)); if (sec.ends || sec.from) partial = true; }
      (sec.covers || []).filter(c => c.inst === inst.id).forEach(c => {
        const except = (c.except || []).map(n => T.parse(n).midi);
        MF.notesInRange(inst, 'full').filter(n => !except.includes(n.midi)).forEach(n => {
          const m = n.midi + (c.shift || 0);
          assert.ok(shown.has(m), inst.id + ' ' + T.name(n) + ' not shown on ' + lead.id);
          assert.strictEqual(words(inst, n), words(lead, T.fromMidiSharp(m), c.skip4), inst.id + ' ' + T.name(n) + ' differs from ' + lead.id);
          seen.add(n.midi);
        });
      });
    }));
    assert.ok(seen.size > 0, inst.id + ' is in no packet');
    if (!partial) MF.notesInRange(inst, 'full').forEach(n => assert.ok(seen.has(n.midi), inst.id + ' ' + T.name(n) + ' is in no packet'));
  });
});

test('unsure notes are really shown; keys are unique', () => {
  MF.PACKETS.forEach(p => {
    const items = MF.review.items(p);
    assert.strictEqual(new Set(items.map(i => i.key)).size, items.length, p.id);
    p.sections.forEach((sec, si) => sec.unsure.forEach(u =>
      assert.ok(items.some(i => i.sec === si && i.unsure && i.row[0].midi === T.parse(u).midi), p.id + ' ' + u)));
  });
});

test('the message lists fixes, answers and what was not checked', () => {
  const p = MF.packetById('horn');
  const m = MF.review.message(p, { name: 'Sam', marks: { 'horn:F#4': 'fix', 'horn:F4': 'ok' }, notes: { 'horn:F#4': 'use 1-2' }, asks: { 0: 'G♯4' } });
  assert.match(m, /From: Sam/);
  assert.match(m, /Right: 1 · Needs a fix: 1 · Not checked: \d+/);
  assert.match(m, /- F♯4 \/ G♭4 \(we show: Valve 2\): use 1-2/);
  assert.match(m, /A: G♯4/);
  assert.match(m, /NOT CHECKED/);
});
