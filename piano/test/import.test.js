// Run: node --test piano/test/
const test = require("node:test");
const assert = require("node:assert/strict");
const MK = require("../js/music.js");
const IM = require("../js/import.js");

// A small Standard MIDI File, built by hand: tracks of [delta, ...bytes] events.
function vlq(n) { const out = [n & 127]; while ((n >>= 7)) out.unshift((n & 127) | 128); return out; }
function smf(ppq, tracks) {
  const bytes = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, ppq >> 8, ppq & 255];
  for (const tr of tracks) {
    const body = [];
    for (const [delta, ...ev] of tr) body.push(...vlq(delta), ...ev);
    body.push(0, 0xff, 0x2f, 0);
    bytes.push(0x4d, 0x54, 0x72, 0x6b, (body.length >>> 24) & 255, (body.length >> 16) & 255, (body.length >> 8) & 255, body.length & 255, ...body);
  }
  return new Uint8Array(bytes);
}
const name = s => [0xff, 0x03, s.length, ...Buffer.from(s)];
const ppq = 480;
const file = smf(ppq, [
  [[0, ...name("Little tune")], [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20], [0, 0xff, 0x58, 4, 3, 2, 24, 8], [0, 0xff, 0x59, 2, 1, 0]],   // 120 bpm, 3/4, G major
  // a melody, played a little loose: E4 D4 C4 (quarters), then G4 dotted half
  [[0, ...name("Flute")], [0, 0xc0, 73], [5, 0x90, 64, 90], [470, 0x80, 64, 0], [10, 0x90, 62, 90], [470, 0x90, 62, 0], [0, 0x90, 60, 90], [480, 0x80, 60, 0], [0, 0x90, 67, 80], [1440, 0x80, 67, 0]],
  // a piano with a bass note and a chord
  [[0, 0xc1, 0], [0, 0x91, 43, 70], [0, 0x91, 59, 70], [0, 0x91, 62, 70], [1440, 0x81, 43, 0], [0, 0x81, 59, 0], [0, 0x81, 62, 0]],
  // drums are left out
  [[0, 0x99, 36, 100], [240, 0x89, 36, 0]]
]);

test("a MIDI file: its parts, tempo, time and key", () => {
  const f = IM.midi(file);
  assert.equal(f.title, "Little tune");
  assert.equal(f.tempo, 120);
  assert.deepEqual(f.time, [3, 4]);
  assert.deepEqual(f.key, { fifths: 1, minor: false });
  assert.deepEqual(f.parts.map(p => p.name), ["Flute", "Piano (channel 2)"]);
  assert.equal(f.parts[0].notes.length, 4);
  assert.deepEqual(f.bars, [3, 3]);
  assert.deepEqual(IM.describe(f).map(d => [d.count, d.lo, d.hi]), [[4, 60, 67], [3, 43, 62]]);
});

test("the chosen part becomes a tune, snapped to the beat, in the edition form", () => {
  const f = IM.midi(file);
  const song = IM.toSong(f, 0, { midi: true });
  assert.equal(song.tonic, 7);   // G major
  assert.deepEqual(song.edition.lengths, [288, 288]);
  assert.deepEqual(song.rh, ["0:0:96:q:E4 0:96:96:q:D4 0:192:96:q:C4", "0:0:288:hd:G4"]);
  assert.equal(song.lh, undefined);
  const play = MK.arrange(song, 1);
  const moms = MK.moments(play, ["rh"]);
  assert.deepEqual(moms.map(m => [m.t, m.midis]), [[0, [64]], [1, [62]], [2, [60]], [3, [67]]]);
  assert.equal(MK.songBeats(play), 6);
  assert.deepEqual(MK.levels(song).map(L => L.n), [1]);
});

test("a part on both sides of middle C is split between the hands", () => {
  const song = IM.toSong(IM.midi(file), 1, { midi: true });
  assert.deepEqual(song.rh, ["0:0:288:hd:D4", ""]);   // B3 is below middle C, so it goes left
  assert.deepEqual(song.lh, ["0:0:288:hd:G2+B3", ""]);
});

test("overlapping notes in one hand go to separate voices", () => {
  const f = { title: "x", tempo: 90, time: [4, 4], key: null, bars: [4], parts: [{ name: "P", staves: 1, notes: [
    { t: 0, d: 4, m: 72 }, { t: 0, d: 1, m: 76 }, { t: 1, d: 1, m: 77 }, { t: 3.5, d: 0.5, m: 79 }] }] };
  const song = IM.toSong(f, 0);
  assert.equal(song.rh[0], "0:0:384:w:C5 1:0:96:q:E5 1:96:96:q:F5 1:336:48:8:G5");
  assert.equal(song.tonic, 7);   // no key given: the lowest of the last notes (G5)
});

test("not a MIDI file", () => {
  assert.throws(() => IM.midi(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14])), /not a MIDI file/);
});

test("all the parts together, as a piano reduction", () => {
  const f = IM.midi(file);
  const song = IM.toSong(f, "all", { midi: true });
  // two parts: the flute (higher) in the right hand, the piano in the left
  assert.equal(song.rh[0], "0:0:96:q:E4 0:96:96:q:D4 0:192:96:q:C4");
  assert.equal(song.lh[0], "0:0:288:hd:G2+B3+D4");
  assert.deepEqual(IM.describe(f).map(d => d.hands), ["rh", "both"]);
});
