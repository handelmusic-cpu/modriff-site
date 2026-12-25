/* fretted.js — guitar, electric bass and ukulele (WRITTEN pitch; guitar and bass sound
   an octave lower than written, ukulele sounds as written).

   Rule: list every string/fret that plays the note, up to the last fret. The primary is
   the 1st-position one (frets 0–4: the lowest fret wins, so an open string beats the
   4th fret of the string below); above 1st position it is the highest string. The other
   positions follow, lowest fret first. Strings are numbered as players do: 1 = highest. */
(function (root) {
  var MF = root.MF || (root.MF = {});
  var T = MF.theory;

  function fretRule(openNames, frets) {
    var opens = openNames.map(T.parse);     // listed low string first
    var n = opens.length;
    return function (note) {
      var all = [];
      opens.forEach(function (o, i) {
        var f = note.midi - o.midi;
        if (f >= 0 && f <= frets) all.push({ kind: 'fret', string: n - i, stringName: o.letter + (o.acc ? T.prettyNoOctave(o).slice(1) : ''), stringIndex: i, fret: f, label: '' });
      });
      if (!all.length) return [];
      var first = all.filter(function (x) { return x.fret <= 4; }).sort(function (a, b) { return a.fret - b.fret; })[0];
      if (!first) first = all.slice().sort(function (a, b) { return a.string - b.string; })[0];
      var rest = all.filter(function (x) { return x !== first; }).sort(function (a, b) { return a.fret - b.fret; });
      rest.forEach(function (x) { x.label = 'Other position'; });
      return [first].concat(rest);
    };
  }

  function fr(def) { def.family = 'commercial'; def.chart = 'fretboard'; return MF.register(def); }

  fr({ id: 'guitar', name: 'Guitar', strings: ['E3', 'A3', 'D4', 'G4', 'B4', 'E5'], frets: 19, transpose: -12,
    clefs: [{ clef: 'treble' }], range: { beginner: ['E3', 'A5'], full: ['E3', 'B6'] },
    rule: fretRule(['E3', 'A3', 'D4', 'G4', 'B4', 'E5'], 19),
    source: 'Builder-made from standard tuning E A D G B E (written an octave above sounding), 19 frets' });
  fr({ id: 'bass-guitar', name: 'Electric Bass', strings: ['E2', 'A2', 'D3', 'G3'], frets: 20, transpose: -12,
    clefs: [{ clef: 'bass' }], range: { beginner: ['E2', 'C4'], full: ['E2', 'Eb5'] },
    rule: fretRule(['E2', 'A2', 'D3', 'G3'], 20),
    source: 'Builder-made from standard 4-string tuning E A D G (written an octave above sounding), 20 frets' });
  fr({ id: 'ukulele', name: 'Ukulele', strings: ['G4', 'C4', 'E4', 'A4'], frets: 12, reentrant: true,
    clefs: [{ clef: 'treble' }], range: { beginner: ['C4', 'C5'], full: ['C4', 'A5'] },
    rule: fretRule(['G4', 'C4', 'E4', 'A4'], 12),
    source: 'Builder-made from standard re-entrant tuning G C E A (high G), 12 frets' });

  if (typeof module !== 'undefined' && module.exports) module.exports = MF;
})(typeof window !== 'undefined' ? window : globalThis);
