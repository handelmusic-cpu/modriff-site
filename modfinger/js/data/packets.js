/* packets.js — the review, split so each player checks only their own instrument.
   A packet has sections; a section shows one chart (inst).
     covers: other instruments whose fingerings are the same, so nobody checks them twice
             (tests hold them to it). shift = semitones from their written note to inst's;
             skip4 = the 3-valve horn, which is this chart without its 4th-valve fingerings.
     only:   show just these written notes (default: the whole range).
     unsure: the notes we are least sure of; they come first.
     why:    what makes them doubtful, in words a player can answer.
     doubt:  'choice' (both answers are right, someone has to pick), 'fixed' (we changed it on
             2026-12-25 after checking published charts) or 'thin' (few or no published sources).
   ask: questions a player can answer in words. */
(function (root) {
  var MF = root.MF || (root.MF = {});
  var VALVE4 = 'Which should students see first for the lowest notes: compensating or non-compensating?';
  var LOW4 = 'The lowest notes depend on the horn. We show the compensating fingering first and have added the non-compensating one as an alternate.';
  var HIGHPOS = 'Above 1st position there is more than one good place to play each note. These follow one standard pattern.';
  var POS = 'Above 1st position we followed a standard hand pattern. Would you teach different positions or fingers?';
  var BAR = 'Any problem with the range or the octave it sounds in?';

  MF.PACKETS = [
    { id: 'flute', name: 'Flute & piccolo', family: 'woodwinds',
      sections: [{ inst: 'flute', covers: [{ inst: 'piccolo' }], unsure: ['A#4', 'A#5'], doubt: 'choice',
        why: 'All three B♭ fingerings are right. We now show one-and-one first, as a school band chart and The Woodwind Fingering Guide do. It was thumb B♭ before.' }],
      ask: ['We show one-and-one B♭ first, then thumb B♭. Is that the right order for students?', 'Does piccolo need different fingerings anywhere, especially high up?'] },
    { id: 'oboe', name: 'Oboe & English horn', family: 'woodwinds',
      sections: [{ inst: 'oboe', covers: [{ inst: 'english-horn' }], unsure: ['F#6', 'G6'], doubt: 'thin',
        why: 'Published charts give many fingerings for these and call none of them basic. We show the first one listed.' }],
      ask: ['Does English horn need different fingerings anywhere?'] },
    { id: 'bassoon', name: 'Bassoon', family: 'woodwinds',
      sections: [{ inst: 'bassoon', unsure: ['A#1', 'B1', 'C2', 'C#2', 'F#4', 'D#5', 'E5'], doubt: 'fixed',
        why: 'We corrected the four lowest notes: the left thumb now holds every low key it should, not just one. F♯4 has two basic fingerings. D♯5 and E5 come from a single source.' }],
      ask: ['Which F♯4 should students learn first?'] },
    { id: 'clarinet', name: 'Clarinets', family: 'woodwinds',
      sections: [{ inst: 'clarinet', covers: [{ inst: 'eb-clarinet' }, { inst: 'bass-clarinet', except: ['D#3', 'A#4', 'D6', 'D#6', 'E6', 'F6', 'F#6', 'G6', 'G#6', 'A6', 'A#6', 'B6', 'C7'] }],
        unsure: ['D#4', 'A#5', 'G#6', 'A6', 'A#6', 'B6', 'C7'], doubt: 'fixed',
        why: 'We corrected the sliver-key E♭4: it needs left fingers 1 and 2, and we had only 1. We also added one-and-one E♭ and B♭ from a school band chart. From G♯6 up, players use many different fingerings; we show the first ones The Woodwind Fingering Guide lists.' },
      { inst: 'bass-clarinet', title: 'Bass clarinet: the notes that differ', only: ['D#3', 'A#4', 'D6', 'D#6', 'E6', 'F6', 'F#6', 'G6', 'G#6', 'A6', 'A#6', 'B6', 'C7'], unsure: ['D#3', 'D#6', 'G6', 'G#6', 'A6', 'A#6', 'B6', 'C7'], doubt: 'thin',
        why: 'On bass clarinet, low E♭ and everything from D6 up come from one school band chart. It gives E♭6 and A♭6 the same fingering.' }],
      ask: ['Does bass clarinet need different fingerings anywhere, especially above the break?'] },
    { id: 'sax', name: 'Saxophones', family: 'woodwinds',
      sections: [{ inst: 'bari-sax', title: 'All saxophones', covers: [{ inst: 'soprano-sax' }, { inst: 'alto-sax' }, { inst: 'tenor-sax' }],
        unsure: ['A#4', 'A#5'], doubt: 'fixed',
        why: 'We corrected side B♭: it needs left fingers 1 and 2, and we had only 1. We now show it first, as a school band chart and The Woodwind Fingering Guide do. It was bis before.' }],
      ask: ['We show side B♭ first, with one-and-one and bis as alternates. Is that the right order for students?'] },

    { id: 'trumpet', name: 'Trumpet, flugelhorn, mellophone & piccolo trumpet', family: 'brass',
      sections: [{ inst: 'trumpet', title: 'All 3-valve trumpets', covers: [{ inst: 'flugelhorn' }, { inst: 'mellophone' }, { inst: 'piccolo-trumpet-3v' },
          { inst: 'piccolo-trumpet-4v', except: ['C#3', 'D3', 'D#3', 'E3', 'F3', 'F#3', 'G3', 'C#4', 'D4'] }], unsure: [] },
        { inst: 'piccolo-trumpet-4v', title: '4-valve piccolo trumpet: the notes that differ', only: ['C#3', 'D3', 'D#3', 'E3', 'F3', 'F#3', 'G3', 'C#4', 'D4'], unsure: ['C#3', 'D3', 'D#3', 'E3', 'F3'], doubt: 'thin',
          why: 'These follow the usual 4-valve pattern. On a real piccolo the lowest ones may need a different combination to be in tune.' }],
      ask: ['Any alternate fingerings that students should not be shown?'] },
    { id: 'horn', name: 'Horn', family: 'brass',
      sections: [{ inst: 'horn', unsure: ['G#4', 'A4', 'A#4', 'B4', 'C5', 'C#5', 'D5'], doubt: 'choice',
        why: 'We show the F side first because it also works on a single F horn. Two published band references switch to the thumb (B♭) side from G♯4 up. For C♯5 a school band chart lists 2 before 1-2, and for D5 it lists open before 1; we show those second.' }],
      ask: ['We show the F side first and the B♭ side (thumb) as an alternate. From which note up should the B♭ side come first?'] },
    { id: 'trombone', name: 'Trombone & bass trombone', family: 'brass',
      sections: [{ inst: 'trombone', covers: [{ inst: 'bass-trombone' }, { inst: 'bass-trombone-trigger', except: ['C2', 'C#2', 'D2', 'D#2', 'E2', 'F2', 'B2', 'C3'] }], unsure: [] },
        { inst: 'bass-trombone-trigger', title: 'F trigger: the notes that differ', only: ['C2', 'C#2', 'D2', 'D#2', 'E2', 'F2', 'B2', 'C3'], unsure: ['C2', 'C#2', 'D2', 'D#2'], doubt: 'thin',
          why: 'With the trigger down the real slide positions sit a little past these numbers. Is a plain number enough for students?' }],
      ask: ['Which alternate positions are missing, or not worth showing to students?'] },
    { id: 'euphonium', name: 'Baritone & euphonium', family: 'brass',
      sections: [{ inst: 'euphonium-bc-4v', title: 'All baritones and euphoniums (shown in bass clef, 4 valves)',
        covers: [{ inst: 'euphonium-bc-3v', skip4: true }, { inst: 'euphonium-tc-4v', shift: -14 }, { inst: 'euphonium-tc-3v', shift: -14, skip4: true }],
        unsure: ['B1', 'C2', 'C#2', 'D2', 'D#2'], doubt: 'fixed', why: LOW4 }],
      ask: [VALVE4, 'Three-valve players see the fingerings without the 4th valve. Treble clef has the same fingerings, written a major ninth higher. Anything wrong with that?'] },
    { id: 'tuba', name: 'Tuba (BB♭)', family: 'brass',
      sections: [{ inst: 'tuba-4v', title: 'Tuba (shown with 4 valves)', covers: [{ inst: 'tuba-3v', skip4: true }], unsure: ['B0', 'C1', 'C#1', 'D1', 'D#1'], doubt: 'fixed', why: LOW4 }],
      ask: [VALVE4] },

    { id: 'violin', name: 'Violin', family: 'strings', sections: [{ inst: 'violin', unsure: ['C6', 'E6', 'G6', 'B6'], doubt: 'choice', why: HIGHPOS }], ask: [POS] },
    { id: 'viola', name: 'Viola', family: 'strings', sections: [{ inst: 'viola', unsure: ['F5', 'A5', 'C6', 'E6'], doubt: 'choice', why: HIGHPOS }], ask: [POS] },
    { id: 'cello', name: 'Cello', family: 'strings', sections: [{ inst: 'cello', unsure: ['G2', 'D3', 'A3', 'C#2', 'F#2', 'E4', 'G4', 'A4'], doubt: 'fixed',
        why: 'We corrected the alternate for open G, D and A: 1st finger in 4th position, not 4th finger. The others are extensions and higher notes, where teachers differ.' }],
      ask: ['Are the extensions, and the fingers above 1st position, what you would teach?'] },
    { id: 'double-bass', name: 'Double bass', family: 'strings', sections: [{ inst: 'double-bass', unsure: ['G2', 'C4', 'C#4', 'D4', 'D#4', 'E4'], doubt: 'fixed',
        why: 'We moved C4 to E4 into 3rd and 4th position (Simandl), where they had been in between positions. G2 can be 2 in 1st position or 4 in half position.' }],
      ask: ['G on the E string: 2 in 1st position, or 4 in half position?'] },
    { id: 'harp', name: 'Harp', family: 'strings', sections: [{ inst: 'harp', title: 'One octave (the pedals repeat in every octave)', from: 'C4', to: 'B4', unsure: ['C#4', 'Db4'], doubt: 'choice', why: 'The picture shows the pedal for one note. A harpist sets all seven for the key.' }],
      ask: ['Is one pedal setting per note useful to a student, or should this show something else?'] },

    { id: 'timpani', name: 'Timpani (5 drums)', family: 'mallets', sections: [{ inst: 'timpani', unsure: ['D2', 'A2', 'C4'], doubt: 'thin', why: 'Every maker gives slightly different ranges. We fill in every drum that reaches the note.' }],
      ask: ['What range does each of your drums really give (32″, 29″, 26″, 23″, 20″)?', 'Where a note is on two or three drums, should we say which one is best?'] },
    { id: 'mallets', name: 'Mallet instruments', family: 'mallets',
      sections: ['glockenspiel', 'xylophone', 'marimba', 'vibraphone'].map(function (i) { return { inst: i, ends: true, unsure: [] }; }), ask: [BAR] },

    { id: 'guitar', name: 'Guitar', family: 'commercial', sections: [{ inst: 'guitar', unsure: ['A5', 'E6', 'B6'], doubt: 'choice', why: 'Above the 4th fret we show the highest string first, then list the other places.' }],
      ask: ['We show the lowest position first for each note. Is that right for students?'] },
    { id: 'bass-guitar', name: 'Electric bass', family: 'commercial', sections: [{ inst: 'bass-guitar', unsure: ['C4', 'G4', 'D#5'], doubt: 'fixed',
        why: 'Full range stopped at the 8th fret by mistake. It now goes to the 20th.' }],
      ask: ['We show the lowest position first for each note. Is that right for students?'] },
    { id: 'ukulele', name: 'Ukulele', family: 'commercial', sections: [{ inst: 'ukulele', unsure: ['G4'], doubt: 'choice', why: 'We show the open 4th string first. Many books teach this note as the 3rd fret of the E string.' }],
      ask: ['This is high-G tuning, 12 frets. Should we add low G?'] },
    { id: 'piano', name: 'Piano', family: 'commercial', sections: [{ inst: 'piano', ends: true, unsure: [] }],
      ask: ['We show the key but no finger numbers, because single notes have no fixed fingering. Is that all right?'] }
  ];

  MF.packetById = function (id) {
    return MF.PACKETS.filter(function (p) { return p.id === id; })[0] || null;
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = MF;
})(typeof window !== 'undefined' ? window : globalThis);
