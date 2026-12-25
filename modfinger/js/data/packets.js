/* packets.js — the review, split so each player checks only their own instrument.
   A packet has sections; a section shows one chart (inst).
     covers: other instruments whose fingerings are the same, so nobody checks them twice
             (tests hold them to it). shift = semitones from their written note to inst's;
             skip4 = the 3-valve horn, which is this chart without its 4th-valve fingerings.
     only:   show just these written notes (default: the whole range).
     unsure: the notes we are least sure of; they come first.
   ask: questions a player can answer in words. */
(function (root) {
  var MF = root.MF || (root.MF = {});
  var VALVE4 = 'On 4 valves, are the lowest notes right for your horn? They depend on whether it is compensating.';
  var POS = 'Above 1st position we followed a standard hand pattern. Would you teach different positions or fingers?';
  var BAR = 'Any problem with the range or the octave it sounds in?';

  MF.PACKETS = [
    { id: 'flute', name: 'Flute & piccolo', family: 'woodwinds',
      sections: [{ inst: 'flute', covers: [{ inst: 'piccolo' }], unsure: ['A#4', 'A#5', 'C#6', 'A#6', 'B6', 'C7'] }],
      ask: ['We show thumb B♭ first. Should one-and-one come first for students?', 'Does piccolo need different fingerings anywhere, especially high up?'] },
    { id: 'oboe', name: 'Oboe & English horn', family: 'woodwinds',
      sections: [{ inst: 'oboe', covers: [{ inst: 'english-horn' }], unsure: ['F#6', 'G6'] }],
      ask: ['Does English horn need different fingerings anywhere?'] },
    { id: 'bassoon', name: 'Bassoon', family: 'woodwinds',
      sections: [{ inst: 'bassoon', unsure: ['F#4', 'B4', 'C5', 'C#5', 'D5', 'D#5', 'E5'] }],
      ask: ['Which F♯4 should students learn first?'] },
    { id: 'clarinet', name: 'Clarinets', family: 'woodwinds',
      sections: [{ inst: 'clarinet', covers: [{ inst: 'eb-clarinet' }, { inst: 'bass-clarinet', except: ['D#3'] }],
        unsure: ['E3', 'F3', 'F#3', 'G3', 'G#3', 'G#6', 'A6', 'A#6', 'B6', 'C7'] },
      { inst: 'bass-clarinet', only: ['D#3'], unsure: ['D#3'] }],
      ask: ['Does bass clarinet need different fingerings anywhere, especially above the break?'] },
    { id: 'sax', name: 'Saxophones', family: 'woodwinds',
      sections: [{ inst: 'bari-sax', title: 'All saxophones', covers: [{ inst: 'soprano-sax' }, { inst: 'alto-sax' }, { inst: 'tenor-sax' }],
        unsure: ['A3', 'A#4', 'A#5', 'F#6'] }],
      ask: ['We show bis B♭ first, with side B♭ and one-and-one as alternates. Is that the right order for students?'] },

    { id: 'trumpet', name: 'Trumpet, flugelhorn, mellophone & piccolo trumpet', family: 'brass',
      sections: [{ inst: 'trumpet', title: 'All 3-valve trumpets', covers: [{ inst: 'flugelhorn' }, { inst: 'mellophone' }, { inst: 'piccolo-trumpet-3v' },
          { inst: 'piccolo-trumpet-4v', except: ['C#3', 'D3', 'D#3', 'E3', 'F3', 'F#3', 'G3', 'C#4', 'D4'] }], unsure: ['C#6', 'D6', 'D#6', 'E6'] },
        { inst: 'piccolo-trumpet-4v', title: '4-valve piccolo trumpet: the notes that differ', only: ['C#3', 'D3', 'D#3', 'E3', 'F3', 'F#3', 'G3', 'C#4', 'D4'], unsure: ['C#3', 'D3', 'D#3', 'E3', 'F3'] }],
      ask: ['Any alternate fingerings that students should not be shown?'] },
    { id: 'horn', name: 'Horn', family: 'brass',
      sections: [{ inst: 'horn', unsure: ['G#4', 'A4', 'A#4', 'B4', 'C5', 'C#5', 'D5'] }],
      ask: ['We show the F side first and the B♭ side (thumb) as an alternate. From which note up should the B♭ side come first?'] },
    { id: 'trombone', name: 'Trombone & bass trombone', family: 'brass',
      sections: [{ inst: 'trombone', covers: [{ inst: 'bass-trombone' }, { inst: 'bass-trombone-trigger', except: ['C2', 'C#2', 'D2', 'D#2', 'E2', 'F2', 'B2', 'C3'] }], unsure: ['C5', 'C#5', 'D5', 'D#5', 'E5', 'F5'] },
        { inst: 'bass-trombone-trigger', title: 'F trigger: the notes that differ', only: ['C2', 'C#2', 'D2', 'D#2', 'E2', 'F2', 'B2', 'C3'], unsure: ['C2', 'C#2', 'D2', 'D#2'] }],
      ask: ['Which alternate positions are missing, or not worth showing to students?'] },
    { id: 'euphonium', name: 'Baritone & euphonium', family: 'brass',
      sections: [{ inst: 'euphonium-bc-4v', title: 'All baritones and euphoniums (shown in bass clef, 4 valves)',
        covers: [{ inst: 'euphonium-bc-3v', skip4: true }, { inst: 'euphonium-tc-4v', shift: -14 }, { inst: 'euphonium-tc-3v', shift: -14, skip4: true }],
        unsure: ['B1', 'C2', 'C#2', 'D2', 'D#2', 'C5'] }],
      ask: [VALVE4, 'Three-valve players see the fingerings without the 4th valve. Treble clef has the same fingerings, written a major ninth higher. Anything wrong with that?'] },
    { id: 'tuba', name: 'Tuba (BB♭)', family: 'brass',
      sections: [{ inst: 'tuba-4v', title: 'Tuba (shown with 4 valves)', covers: [{ inst: 'tuba-3v', skip4: true }], unsure: ['B0', 'C1', 'C#1', 'D1', 'D#1', 'D#4', 'E4', 'F4'] }],
      ask: [VALVE4] },

    { id: 'violin', name: 'Violin', family: 'strings', sections: [{ inst: 'violin', unsure: ['C6', 'D6', 'E6', 'F6', 'G6', 'A6', 'B6'] }], ask: [POS] },
    { id: 'viola', name: 'Viola', family: 'strings', sections: [{ inst: 'viola', unsure: ['F5', 'G5', 'A5', 'B5', 'C6', 'D6', 'E6'] }], ask: [POS] },
    { id: 'cello', name: 'Cello', family: 'strings', sections: [{ inst: 'cello', unsure: ['C#2', 'F#2', 'E4', 'F4', 'F#4', 'G4', 'G#4', 'A4'] }],
      ask: ['Are the extensions, and the fingers above 1st position, what you would teach?'] },
    { id: 'double-bass', name: 'Double bass', family: 'strings', sections: [{ inst: 'double-bass', unsure: ['G2', 'C4', 'C#4', 'D4', 'D#4', 'E4'] }],
      ask: ['G on the E string: 2 in 1st position, or 4 in half position?'] },
    { id: 'harp', name: 'Harp', family: 'strings', sections: [{ inst: 'harp', title: 'One octave (the pedals repeat in every octave)', from: 'C4', to: 'B4', unsure: ['C#4', 'Db4'] }],
      ask: ['Is one pedal setting per note useful to a student, or should this show something else?'] },

    { id: 'timpani', name: 'Timpani (5 drums)', family: 'mallets', sections: [{ inst: 'timpani', unsure: ['D2', 'A2', 'A#2', 'C#3', 'B3', 'C4'] }],
      ask: ['What range does each of your drums really give (32″, 29″, 26″, 23″, 20″)?', 'Where a note is on two or three drums, should we say which one is best?'] },
    { id: 'mallets', name: 'Mallet instruments', family: 'mallets',
      sections: ['glockenspiel', 'xylophone', 'marimba', 'vibraphone'].map(function (i) { return { inst: i, ends: true, unsure: [] }; }), ask: [BAR] },

    { id: 'guitar', name: 'Guitar', family: 'commercial', sections: [{ inst: 'guitar', unsure: ['A5', 'B5', 'C6', 'E6', 'G6', 'B6'] }],
      ask: ['We show the lowest position first for each note. Is that right for students?'] },
    { id: 'bass-guitar', name: 'Electric bass', family: 'commercial', sections: [{ inst: 'bass-guitar', unsure: ['G3', 'A3', 'B3', 'C4', 'D4'] }],
      ask: ['We show the lowest position first for each note. Is that right for students?'] },
    { id: 'ukulele', name: 'Ukulele', family: 'commercial', sections: [{ inst: 'ukulele', unsure: ['G4', 'A4', 'G5', 'A5'] }],
      ask: ['This is high-G tuning, 12 frets. Should we add low G?'] },
    { id: 'piano', name: 'Piano', family: 'commercial', sections: [{ inst: 'piano', ends: true, unsure: [] }],
      ask: ['We show the key but no finger numbers, because single notes have no fixed fingering. Is that all right?'] }
  ];

  MF.packetById = function (id) {
    return MF.PACKETS.filter(function (p) { return p.id === id; })[0] || null;
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = MF;
})(typeof window !== 'undefined' ? window : globalThis);
