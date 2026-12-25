// Run: node --test piano/test/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const SONGS = require("../js/songs.js");
const MK = require("../js/music.js");
const P = require("../js/practice.js");
const line = (names, hand) => P.fingers(names.split(" ").map(n => n.split("+").map(MK.midi)), hand).map(o => Object.keys(o).sort((a, b) => a - b).map(k => o[k]).join("")).join(" ");

test("fingers: the first tunes sit in one hand position", () => {
  assert.equal(line("C4 D4 E4 F4 G4 F4 E4 D4 C4"), "1 2 3 4 5 4 3 2 1");
  assert.equal(line("C3 D3 E3 F3 G3", "lh"), "5 4 3 2 1");
  assert.equal(line("E4 D4 C4 D4 E4 E4 E4"), "3 2 1 2 3 3 3");
});
test("fingers: a scale passes the thumb under, chords take the usual shapes", () => {
  assert.equal(line("C4 D4 E4 F4 G4 A4 B4 C5"), "1 2 3 1 2 3 4 5");
  assert.equal(line("C4+E4+G4"), "135");
  assert.equal(line("C3+E3+G3", "lh"), "531");
  assert.equal(line("C4+C5"), "15");
});
test("fingers: every note of every tune gets one, no finger twice in a chord, no thumb crossing inside a chord", () => {
  let notes = 0;
  for (const s of SONGS) for (const L of MK.levels(s)) {
    const moms = MK.moments(MK.arrange(s, L.n), ["rh", "lh"]), f = P.fingerMoments(moms);
    moms.forEach((m, i) => ["rh", "lh"].forEach(h => {
      const ks = [...new Set(m.refs.filter(r => r.hand === h).flatMap(r => r.keys))].sort((a, b) => a - b);
      if (ks.length > 5) return;
      const fs = ks.map(k => f[i][h][k]); notes += fs.length;
      fs.forEach(x => assert.ok(x >= 1 && x <= 5, s.id));
      for (let k = 1; k < fs.length; k++) assert.ok(h === "rh" ? fs[k] > fs[k - 1] : fs[k] < fs[k - 1], `${s.id} ${h} ${ks} ${fs}`);
    }));
  }
  assert.ok(notes > 5000);
});

test("bars remember, and the weakest run is what gets practised", () => {
  assert.deepEqual(P.remember(null, [1, 0.5, null]), [1, 0.5, null]);
  assert.deepEqual(P.remember([0, 1, 0.4], [1, 1, null]), [0.65, 1, 0.4]);
  assert.equal(P.trouble([1, 1, null]), null);
  assert.equal(P.trouble(null), null);
  assert.deepEqual(P.trouble([1, 0.5, 0.2, 1, 0.6]), [1, 2]);
  assert.deepEqual(P.trouble([0, 0, 0, 0, 0, 0]), [0, 3]);
  assert.deepEqual(P.trouble([1, 1, 0.1]), [2, 2]);
});
test("a drill steps up on a good pass, back after three bad ones, and ends", () => {
  let d = { step: 0, fails: 0 }; const good = { misses: 0, total: 8 }, bad = { misses: 5, total: 8 };
  d = P.drillNext(d, bad); assert.deepEqual(d, { step: 0, fails: 1 });
  d = P.drillNext(d, good); assert.equal(d.step, 1);
  d = P.drillNext(P.drillNext(P.drillNext(d, bad), bad), bad); assert.equal(d.step, 0); assert.ok(d.down);
  for (let i = 0; i < 4; i++) d = P.drillNext(d, good);
  assert.ok(d.done);
});

test("reading pieces: 8 full bars, in range, ending at home, the same for the same seed", () => {
  const seen = new Set();
  for (let lv = 1; lv <= 5; lv++) for (let s = 0; s < 200; s++) {
    const p = P.readingPiece(lv, "s" + s), bars = MK.bars(p, "rh");
    assert.equal(bars.length, 8);
    bars.forEach(b => assert.ok(Math.abs(b.notes.reduce((a, n) => a + n.beats, 0) - p.time[0]) < 1e-9));
    if (p.lh) assert.equal(MK.bars(p, "lh").length, 8);
    assert.equal(MK.midi(p.rh.at(-1)[0]) % 12, p.tonic);
    p.rh.forEach(n => { const m = MK.midi(n[0]); assert.ok(m >= 57 && m <= 81, n[0]); if (lv === 1) assert.ok([60, 62, 64, 65, 67].includes(m)); });
    const ms = p.rh.map(n => MK.midi(n[0])), leap = Math.max(...ms.slice(1, -1).map((m, i) => Math.abs(m - ms[i])));
    if (lv === 1) assert.ok(leap <= 2);
    MK.chordSpans(p); MK.arrange(p, 3);   // the chords read, and make a bass
    seen.add(JSON.stringify(p.rh));
  }
  assert.ok(seen.size > 950, "only " + seen.size + " different");
  assert.deepEqual(P.readingPiece(3, "x"), P.readingPiece(3, "x"));
});
test("ear phrases grow and stay on the keys", () => {
  assert.equal(P.earPhrase(1, "a").length, 2);
  for (let n = 1; n < 30; n++) P.earPhrase(n, "b").forEach(m => assert.ok(m >= 60 && m <= 72));
  assert.ok(P.earPhrase(9, "a").length > P.earPhrase(3, "a").length);
});

test("chords are named from the keys held", () => {
  const n = s => P.chordName(s.split(" ").map(MK.midi));
  assert.equal(n("C4"), "C"); assert.equal(n("C4 E4 G4"), "C"); assert.equal(n("E3 G3 C4"), "C/E");
  assert.equal(n("A3 C4 E4 G4"), "Am7"); assert.equal(n("C4 E4 G4 A4"), "C6"); assert.equal(n("G3 B3 D4 F4"), "G7");
  assert.equal(n("F#3 A3 C4"), "F♯°"); assert.equal(n("C4 C#4 D4"), "C D♭ D"); assert.equal(P.chordName([]), "");
});

test("streak: a day needs a minute, today can still come", () => {
  const D = { "2026-02-27": { s: 90 }, "2026-02-28": { s: 90 }, "2026-03-01": { s: 90 } };
  assert.equal(P.streak(D, "2026-03-01"), 3);
  assert.equal(P.streak(D, "2026-03-02"), 3);
  assert.equal(P.streak(D, "2026-03-03"), 0);
  D["2026-03-02"] = { s: 20 };
  assert.equal(P.streak(D, "2026-03-02"), 3);
});
test("today's plan: one first tune for a newcomer, then warm-up, again, next; never a locked tune", () => {
  const base = { songs: SONGS, seen: {}, today: "2026-12-24", progress: {}, locked: s => s.group !== "first" };
  const first = P.plan(base); assert.equal(first.length, 1); assert.equal(first[0].id, "hot-cross-buns");
  const progress = {}; SONGS.filter(s => s.group === "first").forEach(s => progress[s.id] = { L1: 5, L2: 2 });
  for (const today of ["2026-12-24", "2026-12-25"]) {
    const p = P.plan({ ...base, progress, today });
    p.filter(x => x.kind !== "warm").forEach(x => assert.equal(SONGS.find(s => s.id === x.id).group, "first"));
    assert.equal(p[0].kind, "warm"); assert.equal(p[1].kind, "again"); assert.equal(p[1].level, 2);
  }
  const two = P.plan({ ...base, progress: { "hot-cross-buns": { L1: 5 } }, seen: { "hot-cross-buns": "2026-12-20" } });
  assert.deepEqual(two.map(x => x.kind), ["warm", "again", "new"]);
});
