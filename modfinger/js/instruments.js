/* instruments.js — the instrument registry and lookups shared by the app, the check
   sheet and the tests. Data files call MF.register(def). */
(function (root) {
  var MF = root.MF || (root.MF = {});
  var T = MF.theory;

  MF.FAMILIES = [
    { id: 'woodwinds', name: 'Woodwinds' },
    { id: 'brass', name: 'Brass' },
    { id: 'strings', name: 'Strings' },
    { id: 'mallets', name: 'Mallet percussion' },
    { id: 'commercial', name: 'Guitar, bass & keyboard' }
  ];
  MF.instruments = [];
  MF.KEYSETS = MF.KEYSETS || {};

  MF.register = function (def) {
    if (!def.id || !def.family || !def.range || !def.clefs) throw new Error('Bad instrument ' + def.id);
    def.transpose = def.transpose || 0;
    def.verifiedBy = def.verifiedBy || '';
    MF.instruments.push(def);
    return def;
  };

  MF.byId = function (id) {
    for (var i = 0; i < MF.instruments.length; i++) if (MF.instruments[i].id === id) return MF.instruments[i];
    return null;
  };

  // Parses a woodwind table entry "T 1 2 Eb | label" into a fingering object.
  function keysEntry(chart, s) {
    var parts = s.split('|');
    var keys = parts[0].trim() ? parts[0].trim().split(/\s+/) : [];
    return { kind: 'keys', chart: chart, keys: keys, label: parts[1] ? parts[1].trim() : '' };
  }
  MF.keysEntry = keysEntry;

  // All fingerings for a written note, primary first. Empty array if none.
  MF.fingerings = function (inst, note) {
    if (typeof note === 'string') note = T.parse(note);
    if (inst.rule) return inst.rule(note) || [];
    var key = T.name(T.fromMidiSharp(note.midi));
    var row = inst.table && inst.table[key];
    if (!row) return [];
    return row.map(function (e) {
      return typeof e === 'string' ? keysEntry(inst.chart, e) : e;
    });
  };

  MF.inRange = function (inst, note, mode) {
    var r = inst.range[mode || 'full'];
    return note.midi >= T.parse(r[0]).midi && note.midi <= T.parse(r[1]).midi;
  };

  MF.notesInRange = function (inst, mode) {
    var r = inst.range[mode || 'full'], out = [];
    for (var m = T.parse(r[0]).midi; m <= T.parse(r[1]).midi; m++) out.push(T.fromMidiSharp(m));
    return out;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = MF;
})(typeof window !== 'undefined' ? window : globalThis);
