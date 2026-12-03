// Run: node --test piano/test/
const test = require("node:test");
const assert = require("node:assert/strict");
const SONGS = require("../js/songs.js");
const MK = require("../js/music.js");

test("every bar of every song adds up, every pitch and duration is known", () => {
  for (const s of SONGS) {
    for (const hand of ["rh", "lh"]) {
      if (!s[hand]) continue;
      const bars = MK.bars(s, hand); // throws on a note crossing a bar line
      const full = MK.barBeats(s);
      bars.forEach((b, i) => {
        const sum = b.notes.reduce((a, n) => a + n.beats, 0);
        const want = i === 0 && s.pickup ? s.pickup : full;
        const lastShort = i === bars.length - 1 && s.pickup && Math.abs(sum - (full - s.pickup)) < 1e-9;
        assert.ok(lastShort || Math.abs(sum - want) < 1e-9, `${s.id} ${hand} bar ${i + 1}: ${sum} beats, want ${want}`);
        b.notes.forEach(n => { MK.durCode(n.beats); n.keys.forEach(k => assert.ok(k >= 21 && k <= 108)); });
      });
    }
    if (s.lh) assert.equal(MK.bars(s, "lh").length, MK.bars(s, "rh").length, `${s.id}: hands differ in length`);
  }
});

test("pitch names parse, sharps and flats included", () => {
  assert.equal(MK.midi("C4"), 60);
  assert.equal(MK.midi("A4"), 69);
  assert.equal(MK.midi("F#4"), 66);
  assert.equal(MK.midi("Bb3"), 58);
  assert.equal(MK.midi("Eb4"), 63);
  assert.equal(MK.name(61), "C#4");
});

test("duration codes", () => {
  assert.equal(MK.durCode(4), "w");
  assert.equal(MK.durCode(3), "hd");
  assert.equal(MK.durCode(1.5), "qd");
  assert.equal(MK.durCode(0.25), "16");
  assert.throws(() => MK.durCode(0.3));
});

test("stars follow the owner's rule, in order", () => {
  assert.equal(MK.stars({ misses: 0, firstTry: 10, total: 10 }), 5);
  assert.equal(MK.stars({ misses: 1, firstTry: 9, total: 10 }), 4);
  assert.equal(MK.stars({ misses: 4, firstTry: 6, total: 10 }), 3);
  assert.equal(MK.stars({ misses: 9, firstTry: 6, total: 10 }), 2);
  assert.equal(MK.stars({ misses: 9, firstTry: 5, total: 10 }), 2);
  assert.equal(MK.stars({ misses: 9, firstTry: 4, total: 10 }), 1);
});

test("moments merge hands at the same onset and keep repeated notes apart", () => {
  const hcb = SONGS.find(s => s.id === "hot-cross-buns");
  const both = MK.moments(hcb, ["rh", "lh"]);
  assert.deepEqual(both[0].midis, [48, 64]);           // C3 + E4 together
  assert.deepEqual(both[1].midis, [62]);               // D4 alone, the C3 still holds
  const rh = MK.moments(hcb, ["rh"]);
  const bar3 = rh.filter(m => m.t >= 8 && m.t < 12);
  assert.equal(bar3.length, 8);
  assert.equal(rh.length, 17);              // 3 + 3 + 8 + 3
});

test("rests are not moments", () => {
  const fe = SONGS.find(s => s.id === "fur-elise");
  const ms = MK.moments(fe, ["rh"]);
  const notes = fe.rh.filter(n => n[0] !== "r").length;
  assert.equal(ms.length, notes);
});

test("every level of every song is playable: bars add up, both hands the same length", () => {
  for (const s of SONGS) {
    const lv = MK.levels(s);
    assert.ok(lv.length >= 1);
    if (s.ch) assert.equal(lv.length, 4, s.id);
    for (const L of lv) {
      const a = MK.arrange(s, L.n);
      if (L.n === 1) assert.equal(a.lh, undefined);
      else assert.ok(a.lh, `${s.id} level ${L.n} has a left hand`);
      for (const h of ["rh", "lh"]) if (a[h]) MK.bars(a, h).forEach(b => b.notes.forEach(n => { MK.durCode(n.beats); n.keys.forEach(k => assert.ok(k >= 28 && k <= 96, `${s.id} L${L.n} ${h} ${k}`)); }));
      if (a.lh) assert.equal(MK.bars(a, "lh").length, MK.bars(a, "rh").length, `${s.id} level ${L.n}`);
    }
  }
});

test("chords: plain and iReal Pro symbols, spelt from their root", () => {
  const tones = sym => MK.chord(sym).tones.map(t => t[0]);
  assert.deepEqual(tones("C"), [0, 4, 7]);
  assert.deepEqual(tones("Am"), [0, 3, 7]);
  assert.deepEqual(tones("G7"), [0, 4, 7, 10]);
  assert.deepEqual(tones("C-7"), [0, 3, 7, 10]);
  assert.deepEqual(tones("F^7"), [0, 4, 7, 11]);
  assert.deepEqual(tones("Bh7"), [0, 3, 6, 10]);
  assert.deepEqual(tones("Eo7"), [0, 3, 6, 9]);
  assert.deepEqual(tones("G7b9"), [0, 4, 7, 10]);
  assert.deepEqual(tones("Csus"), [0, 5, 7]);
  assert.equal(MK.chord("D/F#").bass, "F#");
  assert.equal(MK.chord("nonsense"), null);
  assert.equal(MK.spell(68, "E", 3), "G#4");
  assert.equal(MK.spell(60, "Ab", 3), "C4");
  assert.equal(MK.spell(63, "C", 3), "Eb4");
  assert.equal(MK.chordLabel("Bb-7"), "B♭m7");
});

test("levels: bass on the chord root, moving bass walks, full piano adds harmony", () => {
  const tw = SONGS.find(s => s.id === "twinkle");
  const two = MK.arrange(tw, 2), three = MK.arrange(MK.levels(tw).length && Object.assign({}, tw, { lh: undefined }), 3), four = MK.arrange(tw, 4);
  assert.deepEqual(MK.bars(three, "lh")[0].notes.map(n => n.names[0]), ["C3", "G3", "C4", "G3"]);
  assert.deepEqual(MK.bars(four, "lh")[0].notes.map(n => n.names[0]), ["C3", "G3", "E3", "G3", "C3", "G3", "E3", "G3"]);
  assert.equal(MK.bars(four, "rh")[0].notes[0].keys.length, 2);             // harmony on beat 1
  assert.equal(MK.bars(four, "rh")[0].notes[1].keys.length, 1);             // not on beat 2
  assert.ok(two.lh);
});

test("every scale from mõdRïff makes a playable scale tune in every key", () => {
  assert.equal(MK.SCALES.length, 36);
  for (const r of MK.ROOTS) for (const sc of MK.SCALES) {
    const s = MK.scaleSong(r, sc);
    for (const h of ["rh", "lh"]) MK.bars(s, h).forEach(b => {
      assert.equal(b.notes.reduce((a, n) => a + n.beats, 0), 4, s.id);
      b.notes.forEach(n => MK.durCode(n.beats));
    });
    const notes = s.rh.map(n => MK.midi(n[0]));
    assert.equal(notes[0] + 12, notes[sc.deg.split(" ").length], s.id);   // up an octave exactly
  }
});

test("matching: mic forgives an octave, exact does not", () => {
  assert.equal(MK.matchMic([60], 48), true);
  assert.equal(MK.matchMic([60], 72), true);
  assert.equal(MK.matchMic([60], 84), false);
  assert.equal(MK.matchMic([60], 62), false);
  assert.equal(MK.matchExact([48, 64], new Set([48, 64, 70])), true);
  assert.equal(MK.matchExact([48, 64], new Set([64])), false);
});

test("timing windows", () => {
  assert.equal(MK.timing(0.1), "on");
  assert.equal(MK.timing(-0.125), "on");
  assert.equal(MK.timing(-0.2), "early");
  assert.equal(MK.timing(0.2), "late");
  assert.equal(MK.timing(0.3), "miss");
});

test("every tune ends at home: the last note is in the last chord, and the bass holds it", () => {
  for (const s of SONGS) {
    const notes = s.rh.filter(n => n[0] !== "r"), last = notes[notes.length - 1][0];
    const lastMidis = (Array.isArray(last) ? last : [last]).map(MK.midi);
    if (!s.ch) continue;
    const spans = MK.chordSpans(s).filter(x => x.sym), fin = spans[spans.length - 1], c = MK.chord(fin.sym);
    const pcs = c.tones.map(t => (c.pc + t[0]) % 12);
    assert.ok(lastMidis.some(m => pcs.includes(m % 12)), `${s.id}: ends on ${last} over ${fin.sym}`);
    for (const L of [3, 4]) {
      const a = MK.arrange(s, L), lh = MK.bars(a, "lh"), endBar = lh[lh.length - 1].notes;
      const held = endBar.filter(n => n.start >= fin.t - 1e-9);
      assert.ok(held.every(n => n.keys[0] % 12 === MK.pcOf(c.bass || c.root)), `${s.id} level ${L}: bass ends on the root`);
      assert.ok(held.every(n => n.beats >= Math.min(fin.len, 1)), `${s.id} level ${L}: bass holds the last chord`);
    }
  }
});
