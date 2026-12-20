/* theory.js — spelled notes, transposition and concert names for mõdFïnger.
   A note is {letter, acc, octave, midi, step}; step = octave*7 + letter index,
   which is what the staff needs. acc is -1 (flat), 0 or +1 (sharp); transposed
   results may briefly hold ±2 before they are simplified. */
(function (root) {
  var MF = root.MF || (root.MF = {});
  var LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  var PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  // Semitones -> diatonic steps of the usual transposing interval (M2, m3, P5, M6, m7…).
  var STEPS_FOR = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6];

  function make(letter, acc, octave) {
    var li = LETTERS.indexOf(letter);
    return { letter: letter, acc: acc, octave: octave,
      midi: 12 * (octave + 1) + PC[letter] + acc, step: octave * 7 + li };
  }

  function parse(s) {
    var m = /^([A-Ga-g])(#|b|♯|♭)?(-?\d+)$/.exec(String(s).trim());
    if (!m) throw new Error('Bad note name: ' + s);
    var acc = m[2] === '#' || m[2] === '♯' ? 1 : (m[2] === 'b' || m[2] === '♭' ? -1 : 0);
    return make(m[1].toUpperCase(), acc, parseInt(m[3], 10));
  }

  function accText(acc, pretty) {
    if (acc === 1) return pretty ? '♯' : '#';
    if (acc === -1) return pretty ? '♭' : 'b';
    if (acc === 2) return pretty ? '𝄪' : '##';
    if (acc === -2) return pretty ? '𝄫' : 'bb';
    return '';
  }
  function name(n) { return n.letter + accText(n.acc, false) + n.octave; }
  function pretty(n) { return n.letter + accText(n.acc, true) + n.octave; }
  function prettyNoOctave(n) { return n.letter + accText(n.acc, true); }

  function fromMidiSharp(midi) { return parse(SHARP_NAMES[midi % 12] + (Math.floor(midi / 12) - 1)); }
  function fromMidiFlat(midi) {
    var n = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'][midi % 12];
    return parse(n + (Math.floor(midi / 12) - 1));
  }

  // Natural spelling of a midi number if one exists, else null.
  function naturalFor(midi) {
    var pc = ((midi % 12) + 12) % 12;
    for (var l in PC) if (PC[l] === pc) return make(l, 0, Math.floor(midi / 12) - 1);
    return null;
  }

  // Spec rule: transpose by the interval, keeping the written accidental's direction;
  // simplify only when the result needs a double accidental or is F♭/C♭/E♯/B♯.
  function transpose(n, semis) {
    if (!semis) return make(n.letter, n.acc, n.octave);
    var a = Math.abs(semis);
    var steps = STEPS_FOR[a % 12] + 7 * Math.floor(a / 12);
    if (semis < 0) steps = -steps;
    var newStep = n.step + steps;
    var oct = Math.floor(newStep / 7), li = ((newStep % 7) + 7) % 7;
    var letter = LETTERS[li];
    var targetMidi = n.midi + semis;
    var base = 12 * (oct + 1) + PC[letter];
    var acc = targetMidi - base;
    var awkward = Math.abs(acc) > 1 ||
      (acc === -1 && (letter === 'F' || letter === 'C')) ||
      (acc === 1 && (letter === 'E' || letter === 'B'));
    if (!awkward) return make(letter, acc, oct);
    var nat = naturalFor(targetMidi);
    if (nat) return nat;
    return acc > 0 ? fromMidiSharp(targetMidi) : fromMidiFlat(targetMidi);
  }

  function stepBy(n, d) {
    var s = n.step + d;
    return make(LETTERS[((s % 7) + 7) % 7], 0, Math.floor(s / 7));
  }
  function withAcc(n, acc) { return make(n.letter, acc, n.octave); }
  function sameNote(a, b) { return a.letter === b.letter && a.acc === b.acc && a.octave === b.octave; }

  // The other everyday spelling of the same pitch (F♯ = G♭, E♯ = F, C = B♯), or null (D, G, A).
  function enharmonic(n) {
    for (var d = -1; d <= 1; d += 2) {
      var s = stepBy(n, d), acc = n.midi - s.midi;
      if (Math.abs(acc) <= 1) return withAcc(s, acc);
    }
    return null;
  }
  // "F♯4/G♭4" for a black key, "F4" for a white one.
  function bothNames(midi) {
    var s = fromMidiSharp(midi);
    return s.acc ? pretty(s) + '/' + pretty(fromMidiFlat(midi)) : pretty(s);
  }

  function concertLabel(inst, written) {
    var t = inst.transpose || 0;
    var concert = transpose(written, t);
    var octaveNote = '';
    if (t === -12) octaveNote = 'sounds an octave lower';
    else if (t === 12) octaveNote = 'sounds an octave higher';
    else if (t === 24) octaveNote = 'sounds two octaves higher';
    else if (t === -24) octaveNote = 'sounds two octaves lower';
    return { note: concert, text: name(concert), pretty: pretty(concert), same: t === 0, octaveNote: octaveNote };
  }

  MF.theory = { LETTERS: LETTERS, parse: parse, make: make, name: name, pretty: pretty,
    prettyNoOctave: prettyNoOctave, fromMidiSharp: fromMidiSharp, fromMidiFlat: fromMidiFlat,
    transpose: transpose, stepBy: stepBy, withAcc: withAcc, sameNote: sameNote, enharmonic: enharmonic, bothNames: bothNames, concertLabel: concertLabel };
  if (typeof module !== 'undefined' && module.exports) module.exports = MF;
})(typeof window !== 'undefined' ? window : globalThis);
