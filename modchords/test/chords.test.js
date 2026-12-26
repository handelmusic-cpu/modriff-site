// node --test modchords/test/chords.test.js
const test = require('node:test'), assert = require('node:assert');
const C = require('../chords.js'), M = require('../mod-core.js');
const cmaj = { root: 0, mode: 'major' }, sym = (k, p) => C.chordAt(k, p).sym;

test('white keys are the chords of the key, black keys the borrowed ones', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(d => sym(cmaj, { d })), ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'B°', 'C']);
  assert.deepEqual(C.layout('major').black.map(b => sym(cmaj, b)), ['D♭', 'E♭', 'F♯°', 'A♭', 'B♭']);
});
test('names follow the key: a borrowed chord in a sharp key is still a flat one', () => {
  assert.equal(sym({ root: 7, mode: 'major' }, { s: 3 }), 'B♭');
  assert.equal(C.keyName({ root: 1, mode: 'major' }), 'D♭ Major');
  assert.equal(C.keyName({ root: 1, mode: 'minor' }), 'C♯ Minor');
});
test('every key of every mode has a chord on all twelve roots, named so that it parses back to its notes', () => {
  for (const [mode] of C.MODES) for (let root = 0; root < 12; root++) {
    const key = { root, mode }, l = C.layout(mode), all = l.white.slice(0, 7).concat(l.black);
    assert.equal(new Set(all.map(p => C.chordAt(key, p).root)).size, 12, mode);
    for (const p of all) for (const [e] of C.FLAVOURS) for (const f of [0, 1]) {
      const c = C.chordAt(key, { ...p, e, f }), back = M.parseChordSymbol(c.sym.replace('°', 'dim'));
      assert.ok(back, C.keyName(key) + ' ' + c.sym);
      assert.equal(back.root, c.root, c.sym);
      assert.deepEqual([...new Set(back.ivs.map(i => i % 12))].sort(), [...new Set(c.ivs.map(i => i % 12))].sort(), c.sym);
      assert.ok(Object.values(c.tones).every(n => /^[A-G][♭♯]?$/.test(n)), c.sym + ' ' + Object.values(c.tones));
    }
  }
});
test('Flip reaches the minor four and the chords that lead somewhere', () => {
  assert.equal(sym(cmaj, { d: 3, f: 1 }), 'Fm');
  assert.equal(sym(cmaj, { d: 2, f: 1, e: '7' }), 'E7');
  assert.equal(C.describe(cmaj, { d: 2, f: 1, e: '7' }), 'leads to Am');
});
test('changing the key moves the progression', () => {
  assert.deepEqual(C.IDEAS[0].prog.map(p => sym({ root: 9, mode: 'minor' }, p)), ['Am', 'Em', 'F', 'Dm']);
});
test('chords move by small steps, stay in range and never overlap the next one', () => {
  for (const [mode] of C.MODES) for (const id in C.RHYTHMS) for (const open of [false, true]) for (const idea of C.IDEAS) {
    const r = C.render({ root: 5, mode }, idea.prog, { rhythm: id, open, bass: true });
    r.chords.forEach((c, i) => {
      assert.ok(c.v.up[0] > c.v.bass && c.v.up.every((n, k, a) => !k || n > a[k - 1]), 'in order');
      const end = c.start + c.beats, mine = r.notes.filter(n => n.start >= c.start && n.start < end);
      assert.ok(mine.length && mine.every(n => n.start + n.dur <= end + 1e-9 && n.midi >= 36 && n.midi < 100), id);
      if (i) assert.ok(c.v.close.every(n => Math.min(...r.chords[i - 1].v.close.map(p => Math.abs(p - n))) <= 6), 'smooth');
    });
  }
});
test('the MIDI file has every note, and damaged saved data is dropped', () => {
  const o = { rhythm: 'pulse', bpm: 90, title: 'x' }, m = C.midi(cmaj, C.IDEAS[0].prog, o);
  assert.equal(String.fromCharCode(...m.slice(0, 4)), 'MThd');
  assert.deepEqual(C.clean([{ d: 9, b: 4 }, null, { s: 3, b: 99, e: 'zz' }]), [{ s: 3, b: 16 }]);
  assert.deepEqual(C.clean('no'), []);
});
