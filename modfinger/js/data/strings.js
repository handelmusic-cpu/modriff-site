/* strings.js — violin, viola, cello and double bass (WRITTEN pitch; the bass sounds an
   octave lower). These charts follow the spelling on the page, as string players read:
   F♯4 on the D string is "high 2", G♭4 is "low 3".

   Violin and viola: positions are named by letter, the way method books count them
   (in 3rd position the 1st finger sits three letters above the open string). In 1st
   position the finger is marked low/high from its distance to the open string:
     1: ½ step = low 1, 1 step = 1, 1½ = high 1      2: 1½ steps = low 2, 2 steps = high 2
     3: 2 steps = low 3, 2½ = 3, 3 steps = high 3     4: 3 steps = low 4, 3½ = 4, 4 = high 4
   An open string is preferred over 4th finger (the 4th finger is listed as an alternate).
   Notes above 1st position on the top string prefer 3rd position, then 2nd, then 4th up.

   Cello: 1st position puts fingers 1-2-3-4 a half step apart starting a whole step above
   the open string; a half step above the open string is a backward extension, and the
   note a tritone above is 4 in forward extension. Higher on the A string the chart names
   the note the 1st finger sits on.

   Double bass (Simandl): half position (1st finger a half step up) and 1st position
   (1st finger a whole step up), fingers 1-2-4 a half step apart. On the G string 3rd position
   covers C C♯ D and 4th position D E♭ E. */
(function (root) {
  var MF = root.MF || (root.MF = {});
  var T = MF.theory;

  function ord(n) { return n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'); }

  var QUAL = {
    1: { 1: 'low 1', 2: '1', 3: 'high 1' },
    2: { 3: 'low 2', 4: 'high 2' },
    3: { 4: 'low 3', 5: '3', 6: 'high 3' },
    4: { 6: 'low 4', 7: '4', 8: 'high 4' }
  };

  function sf(stringName, idx, finger, position, label) {
    return { kind: 'string', string: stringName, stringIndex: idx, finger: finger, position: position, label: label || '' };
  }

  // ---- Violin / viola ------------------------------------------------------------
  function violinRule(openNames) {
    var opens = openNames.map(T.parse);
    var PREF = [3, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    function firstPos(note, i) {
      var o = note.midi - opens[i].midi, steps = note.step - opens[i].step;
      if (o < 0) return null;
      if (steps === 0 && o === 0) return sf(opens[i].letter, i, '0', 'open string');
      if (steps === 0 && o === 1) return sf(opens[i].letter, i, 'low 1', '1st position');
      if (steps >= 1 && steps <= 4) {
        var q = QUAL[steps][o];
        if (q) return sf(opens[i].letter, i, q, '1st position');
      }
      return null;
    }
    function upper(note, i) {
      var steps = note.step - opens[i].step, o = note.midi - opens[i].midi;
      if (o < 0) return null;
      for (var k = 0; k < PREF.length; k++) {
        var p = PREF[k], f = steps - p + 1;
        if (f >= 1 && f <= 4) return sf(opens[i].letter, i, String(f), ord(p) + ' position');
      }
      return null;
    }
    return function (note) {
      var out = [], i, fp;
      // 1. open string
      for (i = 0; i < opens.length; i++) {
        fp = firstPos(note, i);
        if (fp && fp.finger === '0') out.push(fp);
      }
      // 2. first position fingers 1-3 (and low 4 / high-string 4 when nothing else works)
      var firsts = [];
      for (i = 0; i < opens.length; i++) {
        fp = firstPos(note, i);
        if (fp && fp.finger !== '0') firsts.push(fp);
      }
      firsts.sort(function (a, b) { return (/4/.test(a.finger) ? 1 : 0) - (/4/.test(b.finger) ? 1 : 0) || b.stringIndex - a.stringIndex; });
      firsts.forEach(function (x) { out.push(x); });
      // 3. upper positions: on the top string as the primary when nothing above worked,
      //    and one on the next string down as an alternate.
      var top = opens.length - 1;
      if (!out.length) {
        var u = upper(note, top);
        if (u) out.push(u);
        if (top > 0) { var u2 = upper(note, top - 1); if (u2) { u2.label = 'Upper position on the ' + u2.string + ' string'; out.push(u2); } }
      } else if (out.length === 1 && out[0].finger !== '0') {
        var below = out[0].stringIndex - 1;
        if (below >= 0) { var u3 = upper(note, below); if (u3) { u3.label = 'Upper position on the ' + u3.string + ' string'; out.push(u3); } }
      }
      out.forEach(function (x) { x.semis = note.midi - opens[x.stringIndex].midi; });
      return out.slice(0, 3);
    };
  }

  // ---- Cello ---------------------------------------------------------------------
  var CELLO_FIRST = { 1: ['1', '1st position, backward extension'], 2: ['1', '1st position'], 3: ['2', '1st position'],
    4: ['3', '1st position'], 5: ['4', '1st position'], 6: ['4', '1st position, forward extension'] };
  function celloRule(openNames) {
    var opens = openNames.map(T.parse);
    function frame(i, o, frames, span) {
      for (var k = 0; k < frames.length; k++) {
        var s = frames[k], d = o - s;
        var f = span(d);
        if (f) return sf(opens[i].letter, i, f, 'hand with the 1st finger on ' + T.prettyNoOctave(T.fromMidiSharp(opens[i].midi + s)));
      }
      return null;
    }
    var span4 = function (d) { return d >= 0 && d <= 3 ? String(d + 1) : null; };
    return function (note) {
      var out = [], i, o;
      for (i = 0; i < opens.length; i++) {
        o = note.midi - opens[i].midi;
        if (o === 0) out.push(sf(opens[i].letter, i, '0', 'open string'));
        else if (CELLO_FIRST[o]) out.push(sf(opens[i].letter, i, CELLO_FIRST[o][0], CELLO_FIRST[o][1]));
      }
      var top = opens.length - 1;
      o = note.midi - opens[top].midi;
      if (o >= 7) {
        var u = frame(top, o, [7, 5, 9], span4);
        if (u) out.push(u);
      }
      // alternate: same note on the next string down, higher up the neck
      if (out.length && out[0].finger !== '0' && out[0].stringIndex > 0 && out.length < 2) {
        var j = out[0].stringIndex - 1, oj = note.midi - opens[j].midi;
        var alt = frame(j, oj, [5, 7, 4, 9], span4);
        if (alt) { alt.label = 'Up the neck on the ' + alt.string + ' string'; out.push(alt); }
      }
      if (out.length && out[0].finger === '0' && out[0].stringIndex > 0) {
        var k = out[0].stringIndex - 1, ok = note.midi - opens[k].midi;
        if (ok === 7) out.push(sf(opens[k].letter, k, '1', '4th position', '1st finger in 4th position instead of the open string'));
      }
      out.forEach(function (x) { x.semis = note.midi - opens[x.stringIndex].midi; });
      return out.slice(0, 3);
    };
  }

  // ---- Double bass (written pitch) ----------------------------------------------
  var BASS_FIRST = { 1: [['1', 'half position']], 2: [['1', '1st position']], 3: [['2', '1st position'], ['4', 'half position']],
    4: [['4', '1st position']] };
  function bassRule(openNames) {
    var opens = openNames.map(T.parse);
    return function (note) {
      var out = [], i, o;
      for (i = 0; i < opens.length; i++) {
        o = note.midi - opens[i].midi;
        if (o === 0) out.push(sf(opens[i].letter, i, '0', 'open string'));
        else if (BASS_FIRST[o]) BASS_FIRST[o].forEach(function (x) { out.push(sf(opens[i].letter, i, x[0], x[1])); });
      }
      var top = opens.length - 1;
      o = note.midi - opens[top].midi;
      if (o >= 5) {
        var frames = [[5, '3rd position'], [7, '4th position']];
        for (var k = 0; k < frames.length; k++) {
          var d = o - frames[k][0], f = d === 0 ? '1' : d === 1 ? '2' : d === 2 ? '4' : null;
          if (f) {
            out.push(sf(opens[top].letter, top, f, frames[k][1]));
            break;
          }
        }
      }
      out.forEach(function (x) { x.semis = note.midi - opens[x.stringIndex].midi; });
      return out.slice(0, 3);
    };
  }

  function str(def) { def.family = 'strings'; def.chart = 'fingerboard'; def.spellingAware = true; return MF.register(def); }

  str({ id: 'violin', name: 'Violin', strings: ['G3', 'D4', 'A4', 'E5'], clefs: [{ clef: 'treble' }],
    range: { beginner: ['G3', 'B5'], full: ['G3', 'E7'] }, rule: violinRule(['G3', 'D4', 'A4', 'E5']),
    source: 'Builder-made from standard violin finger patterns (1st position low/high fingers; positions counted by letter, as in method books)' });
  str({ id: 'viola', name: 'Viola', strings: ['C3', 'G3', 'D4', 'A4'], clefs: [{ clef: 'alto', to: 'D#5' }, { clef: 'treble', from: 'E5' }],
    range: { beginner: ['C3', 'E5'], full: ['C3', 'E6'] }, rule: violinRule(['C3', 'G3', 'D4', 'A4']),
    source: 'Builder-made from standard viola finger patterns (same patterns as violin, a fifth lower)' });
  str({ id: 'cello', name: 'Cello', strings: ['C2', 'G2', 'D3', 'A3'], clefs: [{ clef: 'bass', to: 'C#4' }, { clef: 'tenor', from: 'D4' }],
    range: { beginner: ['C2', 'D4'], full: ['C2', 'A4'] }, rule: celloRule(['C2', 'G2', 'D3', 'A3']),
    source: 'Builder-made from standard cello 1st position with extensions; upper notes by hand frame' });
  str({ id: 'double-bass', name: 'Double Bass', strings: ['E2', 'A2', 'D3', 'G3'], transpose: -12,
    clefs: [{ clef: 'bass', to: 'C#4' }, { clef: 'tenor', from: 'D4' }],
    range: { beginner: ['E2', 'D4'], full: ['E2', 'E4'] }, rule: bassRule(['E2', 'A2', 'D3', 'G3']),
    source: 'Builder-made from Simandl half and 1st position fingering (1-2-4); 3rd and 4th position on the G string' });

  if (typeof module !== 'undefined' && module.exports) module.exports = MF;
})(typeof window !== 'undefined' ? window : globalThis);
