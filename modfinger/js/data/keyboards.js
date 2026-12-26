/* keyboards.js — piano, mallet percussion, timpani and harp.
   Timpani: every drum of a five-drum set whose pedal reaches the note, low drum first.
   Piano and mallets: one answer, the key/bar for the note (written pitch; glockenspiel
   sounds two octaves higher, xylophone one octave higher).
   Harp: the string is the note's letter; its pedal goes up for flat, middle for natural,
   down for sharp (left foot D C B, right foot E F G A). The enharmonic string is listed
   as the alternate (C♯ = D♭). The harp follows the spelling on the page. */
(function (root) {
  var MF = root.MF || (root.MF = {});
  var T = MF.theory;

  function keyRule(kind) {
    return function (note) { return [{ kind: kind, midi: note.midi, label: '' }]; };
  }

  var PEDAL = { '-1': 'flat', '0': 'natural', '1': 'sharp' };
  var HARP_LO = T.parse('Cb1').midi, HARP_HI = T.parse('G#7').midi;

  // The lowest C and D and the top G have no pedal; they are tuned by hand.
  var NO_PEDAL = ['C1', 'D1', 'G7'];
  function harpEntry(n, label) {
    return { kind: 'harp', letter: n.letter, pedal: PEDAL[String(n.acc)], acc: n.acc, string: T.pretty(n),
      label: n.acc && NO_PEDAL.indexOf(n.letter + n.octave) >= 0 ? 'No pedal on this string: tune it by hand before playing' : label || '' };
  }
  function harpRule(note) {
    var out = [harpEntry(note)];
    // enharmonic strings: one letter above (flat side) or below (sharp side)
    [1, -1].forEach(function (d) {
      var n = T.stepBy(note, d);
      var acc = note.midi - T.withAcc(n, 0).midi;
      if (acc >= -1 && acc <= 1 && !(n.letter === note.letter)) {
        var e = T.withAcc(n, acc);
        if (e.midi >= HARP_LO && e.midi <= HARP_HI) out.push(harpEntry(e, ''));
      }
    });
    return out;
  }

  function kb(def) { return MF.register(def); }
  var GRAND = [{ clef: 'bass', to: 'B3' }, { clef: 'treble', from: 'C4' }];

  kb({ id: 'piano', name: 'Piano', family: 'commercial', chart: 'keyboard', clefs: GRAND,
    range: { beginner: ['C3', 'C6'], full: ['A0', 'C8'] }, rule: keyRule('key'),
    source: 'Standard 88-key piano (A0–C8); single notes have no fixed fingering' });
  kb({ id: 'glockenspiel', name: 'Glockenspiel / Bells', family: 'mallets', chart: 'mallet', transpose: 24, clefs: [{ clef: 'treble' }],
    range: { beginner: ['G3', 'C6'], full: ['G3', 'C6'] }, rule: keyRule('bar'),
    source: 'Standard 2½-octave glockenspiel, written G3–C6, sounds two octaves higher' });
  kb({ id: 'xylophone', name: 'Xylophone', family: 'mallets', chart: 'mallet', transpose: 12, clefs: [{ clef: 'treble' }],
    range: { beginner: ['F3', 'C6'], full: ['F3', 'C7'] }, rule: keyRule('bar'),
    source: 'Standard 3½-octave xylophone, written F3–C7, sounds an octave higher' });
  kb({ id: 'marimba', name: 'Marimba', family: 'mallets', chart: 'mallet', clefs: GRAND,
    range: { beginner: ['C3', 'C6'], full: ['C2', 'C7'] }, rule: keyRule('bar'),
    source: 'Standard 5-octave marimba C2–C7 (4⅓-octave instruments start at A2)' });
  kb({ id: 'vibraphone', name: 'Vibraphone', family: 'mallets', chart: 'mallet', clefs: [{ clef: 'treble' }],
    range: { beginner: ['F3', 'F6'], full: ['F3', 'F6'] }, rule: keyRule('bar'),
    source: 'Standard 3-octave vibraphone F3–F6' });
  // Typical usable pedal ranges, a fifth each. Makers differ: Adams lists D2–B2, F2–D3, A2–F3, C3–A3, E3–C4.
  var DRUMS = [{ size: 32, range: ['D2', 'A2'] }, { size: 29, range: ['F2', 'C3'] }, { size: 26, range: ['Bb2', 'F3'] },
    { size: 23, range: ['D3', 'A3'] }, { size: 20, range: ['F3', 'C4'] }];
  function drumRule(note) {
    var on = DRUMS.filter(function (d) {
      return note.midi >= T.parse(d.range[0]).midi && note.midi <= T.parse(d.range[1]).midi;
    }).map(function (d) { return d.size; });
    return on.length ? [{ kind: 'drums', sizes: on, midi: note.midi, label: '' }] : [];
  }
  kb({ id: 'timpani', name: 'Timpani (5 drums)', family: 'mallets', chart: 'timpani', clefs: [{ clef: 'bass' }], drums: DRUMS,
    range: { beginner: ['F2', 'F3'], full: ['D2', 'C4'] }, rule: drumRule,
    source: 'Typical ranges for a 32″, 29″, 26″, 23″ and 20″ set (rareinstrument.com/timpani); ranges vary by maker and head' });
  kb({ id: 'harp', name: 'Harp (pedal)', family: 'strings', chart: 'harp', spellingAware: true, clefs: GRAND,
    range: { beginner: ['C3', 'C6'], full: ['C1', 'G7'] }, rule: harpRule,
    source: 'Standard 47-string pedal harp; pedal setting from the note spelling' });

  if (typeof module !== 'undefined' && module.exports) module.exports = MF;
})(typeof window !== 'undefined' ? window : globalThis);
