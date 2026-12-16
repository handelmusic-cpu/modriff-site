// Run: node --test piano/test/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const IR = require("../js/ireal.js");
const MK = require("../js/music.js");

// iReal Pro scrambles each 50-character block; the scramble undoes itself, so the
// reader's own unscramble also builds a test link.
function scramble(s) {
  const swap = p => { const n = p.split(""); for (let i = 0; i < 5; i++) { n[49 - i] = p[i]; n[i] = p[49 - i]; } for (let i = 10; i < 24; i++) { n[49 - i] = p[i]; n[i] = p[49 - i]; } return n.join(""); };
  let r = ""; while (s.length > 50) { const p = s.substring(0, 50); s = s.substring(50); r += s.length < 2 ? p : swap(p); } return r + s;
}
function link(songs, playlist) {
  const body = songs.map(s => [s.title, s.composer, s.style, s.key, "1r34LbKcu7" + scramble(s.music), s.bpm || 120, 0].join("=")).join("===");
  return "irealb://" + encodeURIComponent(body + (playlist ? "===" + playlist : ""));
}
const blue = { title: "Little Blue Tune", composer: "Test Person", style: "Medium Swing", key: "F",
  music: "*A{T44F7 |Bb7 |F7 |C-7 F7 |Bb7 |Bdo7 |F7 |D7 |G-7 |C7 |F7 D7 |G-7 C7 }" };
const waltz = { title: "Small Waltz", composer: "Someone Else", style: "Jazz Waltz", key: "C",
  music: "*A[T34C^7 |A-7 |D-7 G7 |C^7 Z" };

test("reads a playlist link: every song, its bars and chords", () => {
  const r = IR.read("<a href=\"" + link([blue, waltz], "Practice") + "\">x</a>");
  assert.equal(r.charts.length, 2);
  const b = r.charts[0];
  assert.equal(b.title, "Little Blue Tune");
  const bars = b.secs.flatMap(s => s.b);
  assert.equal(bars.length, 24);                      // the { } repeat is played twice
  assert.deepEqual(bars[3], ["C-7", "F7"]);
  assert.equal(r.charts[1].ts, "34");
});

test("a chart becomes a tune with four levels that all play", () => {
  const r = IR.read(link([blue, waltz], "Practice"));
  r.charts.forEach(st => {
    const s = IR.toSong(st, MK);
    assert.ok(s.chart);
    MK.levels(s).forEach(L => {
      const a = MK.arrange(s, L.n);
      const rb = MK.bars(a, "rh");
      assert.ok(rb.every(b => b.notes.every(n => n.rest || n.keys.length >= 3)), "right hand plays chords");
      if (a.lh) assert.equal(MK.bars(a, "lh").length, rb.length);
    });
  });
  const w = IR.toSong(r.charts[1], MK);
  assert.deepEqual(w.time, [3, 4]);
  const spans = MK.chordSpans(w);
  assert.deepEqual(spans.slice(2, 4).map(x => x.len), [2, 1]);     // D-7 G7 in a bar of three
});

test("text with no link reads nothing, and says when it is the old format", () => {
  assert.equal(IR.read("hello").charts.length, 0);
  assert.equal(IR.read("irealbook://abc").old, true);
});
