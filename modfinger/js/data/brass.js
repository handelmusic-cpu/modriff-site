/* brass.js — valve and slide charts (WRITTEN pitch).

   Valve instruments follow one rule, the one printed charts follow:
     take the LOWEST open note (partial) of the chart's partial list that is at or above
     the written note, and lower it with the valves:
       0 = open, 2 = ½ step, 1 = 1 step, 12 = 1½, 23 = 2, 13 = 2½, 123 = 3 steps.
   Out-of-tune partials (7th, 11th, 13th, 14th) are left out. Alternates are the same note
   on the next partial up (at most 2½ steps of valves), plus "3" for "12" and, on four-valve
   instruments, "4" for "13" and "24" for "123".
   Instruments that come both ways have two charts (3 valves / 4 valves). The 4-valve chart
   teaches 4 for 1-3 and 2-4 for 1-2-3 (3-valve fingering kept as the alternate) and reaches
   down to 1-2-3-4 (5½ steps below the open note): 1-4, 1-2-4, 2-3-4, 1-3-4, 1-2-3-4. Those
   lowest notes are in tune on compensating instruments and sharp on non-compensating ones.
   Partial lists are written pitches; the trumpet-family list is the standard chart's
   (F♯3 … E6). Horn alternates add the B♭ side of a double horn (thumb valve "T").

   Trombone positions are a literal table (concert pitch), checked against the partials
   B♭2 F3 B♭3 D4 F4 (A♭4) B♭4 C5 D5 F5 and a 13-page school band chart PDF (2026-12-26). Bass trombone with an F trigger uses T1…T6
   for the F side. */
(function (root) {
  var MF = root.MF || (root.MF = {});
  var T = MF.theory;

  var COMBO = { 0: '0', 1: '2', 2: '1', 3: '12', 4: '23', 5: '13', 6: '123',
    7: '14', 8: '124', 9: '234', 10: '134', 11: '1234' };

  // Below 2-4, the 4th valve makes the horn so long that the other valves come out sharp. A
  // compensating instrument corrects that; without it players use the next longer combination,
  // and the lowest note is out of reach. (Micah Everett's charts, olemiss.edu/lowbrass.)
  var COMP = { '14': '124', '124': '234', '234': '134', '134': '1234', '1234': '' };

  function midis(list) { return list.map(function (n) { return T.parse(n).midi; }); }

  // Trumpet-family written partials: C4 G4 C5 E5 G5 C6 E6 G6 (2nd 3rd 4th 5th 6th 8th 10th 12th;
  // G6 is only reached by the tuba's top notes)
  var TPT_PRIMARY = midis(['C4', 'G4', 'C5', 'E5', 'G5', 'C6', 'E6', 'G6']);
  var TPT_EXTRA = midis(['D6']);            // 9th: alternates only
  // Horn in F written partials: C3 G3 C4 E4 G4 C5 E5 G5 C6 (2 3 4 5 6 8 10 12 16)
  var HORN_PRIMARY = midis(['C3', 'G3', 'C4', 'E4', 'G4', 'C5', 'E5', 'G5', 'C6']);
  var HORN_EXTRA = midis(['D5']);
  // B♭ side of a double horn, written in F: F3 C4 F4 A4 C5 F5 G5 A5 C6
  var HORN_BB = midis(['F3', 'C4', 'F4', 'A4', 'C5', 'F5', 'G5', 'A5', 'C6']);

  // The B♭ side's A4 and A5 (5th and 10th partials) are flat, so charts never use them open or
  // with valve 2: written A4 is thumb 1-2 and G♯4 thumb 2-3, from the C above.
  var HORN_FLAT = midis(['A4', 'A5']);

  function valveFor(midi, partials, maxOffset, flat) {
    for (var i = 0; i < partials.length; i++) {
      var off = partials[i] - midi;
      if (flat && off < 2 && flat.indexOf(partials[i]) >= 0) continue;
      if (off >= 0 && off <= maxOffset) return COMBO[off];
    }
    return null;
  }

  function valveSet(midi, primary, extra, fourValve, comp) {
    var out = [], seen = {};
    function add(v, label) {
      if (v == null || seen[v]) return;
      seen[v] = 1; out.push({ kind: 'valves', valves: v, label: label || '' });
    }
    var first = valveFor(midi, primary, 6);
    if (first == null && fourValve) first = valveFor(midi, primary, 11);
    // Four-valve charts teach 4 for 1-3 and 2-4 for 1-2-3; the 3-valve fingering stays as an alternate.
    if (fourValve && first === '13') { add('4'); add('13', 'Without the 4th valve'); }
    else if (fourValve && first === '123') { add('24'); add('123', 'Without the 4th valve'); }
    else if (fourValve && COMP[first] !== undefined && comp) {
      add(first, COMP[first] ? 'Compensating instruments' : 'Compensating instruments only');
      if (COMP[first]) add(COMP[first], 'Non-compensating instruments');
    }
    else add(first);
    if (first === '12') add('3', 'Third valve instead of 1-2');
    var others = 0;
    primary.concat(extra).sort(function (a, b) { return a - b; }).forEach(function (p) {
      var off = p - midi;
      if (others < 1 && off >= 0 && off <= 5 && COMBO[off] !== first && !seen[COMBO[off]]) {
        add(COMBO[off], 'Same note on the next partial'); others++;
      }
    });
    return out.slice(0, 3);
  }

  // shift: semitones added to the written note before using the trumpet-family partials
  // (bass-clef euphonium +14, BB♭ tuba +26).
  function valveRule(primary, extra, opts) {
    opts = opts || {};
    return function (note) {
      var m = note.midi + (opts.shift || 0);
      var list = valveSet(m, primary, extra, opts.fourValve, opts.comp);
      if (opts.hornBb) {
        var bb = valveFor(m, HORN_BB, 6, HORN_FLAT);
        if (bb != null && note.midi >= T.parse('F3').midi) {
          list.push({ kind: 'valves', valves: bb, thumb: true, label: 'B♭ side of a double horn (thumb valve)' });
        }
      }
      return list;
    };
  }

  function brass(def) { def.family = 'brass'; return MF.register(def); }
  var RULE_SRC = 'Builder-made from the standard partial series and valve chart (lowest partial first), as printed B♭ trumpet charts show it';

  brass({ id: 'trumpet', name: 'Trumpet / Cornet', chart: 'valves', valveCount: 3, transpose: -2, clefs: [{ clef: 'treble' }],
    range: { beginner: ['F#3', 'G5'], full: ['F#3', 'E6'] }, rule: valveRule(TPT_PRIMARY, TPT_EXTRA), source: RULE_SRC });
  brass({ id: 'piccolo-trumpet-4v', name: 'Piccolo Trumpet (B♭), 4 valves', chart: 'valves', valveCount: 4, transpose: 10,
    clefs: [{ clef: 'treble' }], range: { beginner: ['C4', 'G5'], full: ['C#3', 'C6'] },
    rule: valveRule(TPT_PRIMARY, TPT_EXTRA, { fourValve: true }),
    source: RULE_SRC + '; written for piccolo in B♭ (sounds an octave above B♭ trumpet); 4-valve chart, low range to C♯3 with 1-2-3-4' });
  brass({ id: 'piccolo-trumpet-3v', name: 'Piccolo Trumpet (B♭), 3 valves', chart: 'valves', valveCount: 3, transpose: 10,
    clefs: [{ clef: 'treble' }], range: { beginner: ['C4', 'G5'], full: ['F#3', 'C6'] },
    rule: valveRule(TPT_PRIMARY, TPT_EXTRA),
    source: RULE_SRC + '; written for piccolo in B♭ (sounds an octave above B♭ trumpet); 3-valve chart' });
  brass({ id: 'flugelhorn', name: 'Flugelhorn', chart: 'valves', valveCount: 3, transpose: -2, clefs: [{ clef: 'treble' }],
    range: { beginner: ['F#3', 'G5'], full: ['F#3', 'C6'] }, rule: valveRule(TPT_PRIMARY, TPT_EXTRA), source: RULE_SRC });
  brass({ id: 'mellophone', name: 'Mellophone (F)', chart: 'valves', valveCount: 3, transpose: -7, clefs: [{ clef: 'treble' }],
    range: { beginner: ['F#3', 'G5'], full: ['F#3', 'C6'] }, rule: valveRule(TPT_PRIMARY, TPT_EXTRA),
    source: RULE_SRC + ' (mellophone reads trumpet fingerings)' });
  brass({ id: 'horn', name: 'Horn in F', chart: 'valves', valveCount: 3, transpose: -7, clefs: [{ clef: 'treble' }],
    range: { beginner: ['G3', 'C5'], full: ['F#2', 'C6'] }, rule: valveRule(HORN_PRIMARY, HORN_EXTRA, { hornBb: true }),
    source: 'Builder-made from the F horn partial series (single F horn fingerings first; double horn B♭ side as alternates)' });
  [3, 4].forEach(function (v) {
    var four = v === 4, tag = v + ' valves', vid = '-' + v + 'v';
    var why = four ? '; 4-valve chart (4 for 1-3, 2-4 for 1-2-3), low range to 1-2-3-4 (compensating)' : '; 3-valve chart';
    brass({ id: 'euphonium-tc' + vid, name: 'Baritone / Euphonium, ' + tag + ' (treble clef)', chart: 'valves', valveCount: v, transpose: -14,
      clefs: [{ clef: 'treble' }], range: { beginner: ['G3', 'G5'], full: [four ? 'C#3' : 'F#3', 'D6'] },
      rule: valveRule(TPT_PRIMARY, TPT_EXTRA, { fourValve: four, comp: true }),
      source: RULE_SRC + ' (treble-clef baritone/euphonium reads trumpet fingerings)' + why });
    brass({ id: 'euphonium-bc' + vid, name: 'Baritone / Euphonium, ' + tag + ' (bass clef)', chart: 'valves', valveCount: v, clefs: [{ clef: 'bass' }],
      range: { beginner: ['F2', 'F4'], full: [four ? 'B1' : 'E2', 'C5'] }, rule: valveRule(TPT_PRIMARY, TPT_EXTRA, { shift: 14, fourValve: four, comp: true }),
      source: RULE_SRC + ' (concert pitch: B♭2 F3 B♭3 D4 F4 B♭4 D5 partials)' + why });
  });
  [3, 4].forEach(function (v) {
    var four = v === 4;
    brass({ id: 'tuba-' + v + 'v', name: 'Tuba (BB♭), ' + v + ' valves', chart: 'valves', valveCount: v, clefs: [{ clef: 'bass' }],
      range: { beginner: ['F1', 'D3'], full: [four ? 'B0' : 'E1', 'F4'] }, rule: valveRule(TPT_PRIMARY, TPT_EXTRA, { shift: 26, fourValve: four, comp: true }),
      source: RULE_SRC + ' (concert pitch: B♭1 F2 B♭2 D3 F3 B♭3 D4 partials)' +
        (four ? '; 4-valve chart (4 for 1-3, 2-4 for 1-2-3), low range to 1-2-3-4 (compensating); no 5th valve' : '; 3-valve chart') });
  });

  // ---- Trombones ---------------------------------------------------------------
  // 'note': [primary, alternates…]   (positions 1–7; T = F trigger on bass trombone)
  var TROMBONE = {
    'E2': ['7'], 'F2': ['6'], 'F#2': ['5'], 'G2': ['4'], 'G#2': ['3'], 'A2': ['2'], 'A#2': ['1'],
    'B2': ['7'], 'C3': ['6'], 'C#3': ['5'], 'D3': ['4'], 'D#3': ['3'], 'E3': ['2'], 'F3': ['1', '6'],
    'F#3': ['5'], 'G3': ['4'], 'G#3': ['3'], 'A3': ['2', '6'], 'A#3': ['1', '5'], 'B3': ['4'],
    'C4': ['3', '6'], 'C#4': ['2', '5'], 'D4': ['1', '4'], 'D#4': ['3'], 'E4': ['2', '5'], 'F4': ['1', '4'],
    'F#4': ['3', '5'], 'G4': ['2', '4'], 'G#4': ['3'], 'A4': ['2'], 'A#4': ['1'], 'B4': ['2', '4'],
    'C5': ['1', '3'], 'C#5': ['2'], 'D5': ['1', '4'], 'D#5': ['3'], 'E5': ['2'], 'F5': ['1']
  };
  // With F trigger: trigger takes the 6th/7th-position notes and fills C2–E♭2.
  var TRIGGER_PRIMARY = { 'C2': 'T6', 'C#2': 'T5', 'D2': 'T4', 'D#2': 'T3', 'E2': 'T2', 'F2': 'T1', 'B2': 'T2', 'C3': 'T1' };

  function slideRule(withTrigger) {
    return function (note) {
      var key = T.name(T.fromMidiSharp(note.midi)), out = [];
      var row = TROMBONE[key] || [];
      if (withTrigger && TRIGGER_PRIMARY[key]) {
        out.push({ kind: 'slide', position: TRIGGER_PRIMARY[key], label: 'F trigger' });
      }
      row.forEach(function (p) { out.push({ kind: 'slide', position: p, label: '' }); });
      return out;
    };
  }

  brass({ id: 'trombone', name: 'Trombone', chart: 'slide', clefs: [{ clef: 'bass', to: 'C#4' }, { clef: 'tenor', from: 'D4' }],
    range: { beginner: ['F2', 'F4'], full: ['E2', 'F5'] }, rule: slideRule(false),
    source: 'Standard tenor trombone position chart (builder-written, checked against the B♭ partial series)' });
  brass({ id: 'bass-trombone', name: 'Bass Trombone (no trigger)', chart: 'slide', clefs: [{ clef: 'bass' }],
    range: { beginner: ['F2', 'D4'], full: ['E2', 'C5'] }, rule: slideRule(false),
    source: 'Standard trombone position chart (builder-written); without the trigger the low range stops at E2' });
  brass({ id: 'bass-trombone-trigger', name: 'Bass Trombone (F trigger)', chart: 'slide', trigger: true, clefs: [{ clef: 'bass' }],
    range: { beginner: ['C2', 'D4'], full: ['C2', 'C5'] }, rule: slideRule(true),
    source: 'Standard trombone position chart plus F-attachment positions T1–T6 (builder-written)' });

  MF.brassInternals = { valveFor: valveFor, COMBO: COMBO };
  if (typeof module !== 'undefined' && module.exports) module.exports = MF;
})(typeof window !== 'undefined' ? window : globalThis);
