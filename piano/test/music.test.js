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
        assert.ok(Math.abs(sum - want) < 1e-9, `${s.id} ${hand} bar ${i + 1}: ${sum} beats, want ${want}`);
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

test("unlocks: four open, a star opens the next, right hand opens the others", () => {
  const u0 = MK.unlocked({}, SONGS);
  const open = SONGS.filter(s => u0[s.id].open).map(s => s.id);
  assert.deepEqual(open, SONGS.slice(0, 4).map(s => s.id));
  assert.equal(u0["hot-cross-buns"].hands.lh, false);
  assert.equal(u0["hot-cross-buns"].hands.rh, true);
  const u1 = MK.unlocked({ "ode-to-joy": { rh: 2 } }, SONGS);
  assert.equal(u1["london-bridge"].open, true);
  assert.equal(u1["ode-to-joy"].hands.lh, true);
  assert.equal(u1["ode-to-joy"].hands.both, true);
  assert.equal(u1["old-macdonald"].open, false);
  const u2 = MK.unlocked({ "london-bridge": { rh: 1 } }, SONGS);  // no left hand part
  assert.equal(u2["london-bridge"].hands.lh, false);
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
