/* appcore.js — the app's note-moving rules, kept free of the DOM so they can be tested. */
(function (root) {
  var MF = root.MF || (root.MF = {});
  var T = MF.theory;

  function bounds(inst, mode) {
    var r = inst.range[mode || 'full'];
    return [T.parse(r[0]), T.parse(r[1])];
  }

  // A note outside the range snaps to the nearest end of it.
  function clampToRange(inst, note, mode) {
    var b = bounds(inst, mode);
    if (note.midi < b[0].midi) return b[0];
    if (note.midi > b[1].midi) return b[1];
    return note;
  }

  // One staff step up/down (natural). Never moves past the range: at the edge it stays.
  function step(inst, note, dir, mode) {
    var n = T.stepBy(note, dir), b = bounds(inst, mode);
    if (n.midi < b[0].midi || n.midi > b[1].midi) {
      // the natural may be out while an accidental on the same step is in (e.g. range ends on F#)
      var alt = T.withAcc(n, dir > 0 ? -1 : 1);
      if (alt.midi >= b[0].midi && alt.midi <= b[1].midi && alt.midi !== note.midi) return alt;
      return note;
    }
    return n;
  }

  function setAcc(inst, note, acc, mode) {
    var n = T.withAcc(note, acc);
    return MF.inRange(inst, n, mode || 'full') ? n : note;
  }

  // Where the app starts on an instrument: a natural note in the middle of the beginner range.
  function startNote(inst) {
    var b = bounds(inst, 'beginner');
    var mid = Math.round((b[0].step + b[1].step) / 2);
    return clampToRange(inst, T.make(T.LETTERS[mid % 7], 0, Math.floor(mid / 7)), 'beginner');
  }

  function byIdOrFirst(id) { return MF.byId(id) || MF.instruments[0]; }

  MF.app = { clampToRange: clampToRange, step: step, setAcc: setAcc, startNote: startNote, byIdOrFirst: byIdOrFirst };
  if (typeof module !== 'undefined' && module.exports) module.exports = MF;
})(typeof window !== 'undefined' ? window : globalThis);
