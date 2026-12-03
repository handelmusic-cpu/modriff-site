/* mõdKeys songs. Public-domain melodies, arranged for the app (simple left-hand
   parts written here). Each note is [pitch, beats], beats in quarter notes:
   4 whole, 2 half, 1 quarter, .5 eighth, .25 sixteenth, 1.5 and 3 dotted.
   A pitch can be a list for a chord, or "r" for a rest. Bars must add up to the
   time signature (test/music.test.js checks); `pickup` is a short first bar.
   Each has a `ch` line of chords, one group per bar, from which the levels' bass
   and harmony parts are made (music.js, arrange). Grouped on the shelf by `group`. */
(function (root) {
  var SONGS = [
    { id: "hot-cross-buns", group: "first", ch: "C | C | C G | C", title: "Hot Cross Buns", by: "Traditional", time: [4, 4], tempo: 92,
      rh: [["E4",1],["D4",1],["C4",2], ["E4",1],["D4",1],["C4",2],
           ["C4",.5],["C4",.5],["C4",.5],["C4",.5],["D4",.5],["D4",.5],["D4",.5],["D4",.5],
           ["E4",1],["D4",1],["C4",2]],
      lh: [["C3",4],["C3",4],["C3",2],["G2",2],["C3",4]] },

    { id: "mary", group: "first", ch: "C | C | G | C | C | C | G | C", title: "Mary Had a Little Lamb", by: "Traditional", time: [4, 4], tempo: 100,
      rh: [["E4",1],["D4",1],["C4",1],["D4",1], ["E4",1],["E4",1],["E4",2],
           ["D4",1],["D4",1],["D4",2], ["E4",1],["G4",1],["G4",2],
           ["E4",1],["D4",1],["C4",1],["D4",1], ["E4",1],["E4",1],["E4",1],["E4",1],
           ["D4",1],["D4",1],["E4",1],["D4",1], ["C4",4]],
      lh: [["C3",4],["C3",4],["G2",4],["C3",4],["C3",4],["C3",4],["G2",4],["C3",4]] },

    { id: "twinkle", group: "first", ch: "C | F C | F C | G C | C G | C G | C G | C G | C | F C | F C | G C", title: "Twinkle, Twinkle, Little Star", by: "Traditional", time: [4, 4], tempo: 100,
      rh: [["C4",1],["C4",1],["G4",1],["G4",1], ["A4",1],["A4",1],["G4",2],
           ["F4",1],["F4",1],["E4",1],["E4",1], ["D4",1],["D4",1],["C4",2],
           ["G4",1],["G4",1],["F4",1],["F4",1], ["E4",1],["E4",1],["D4",2],
           ["G4",1],["G4",1],["F4",1],["F4",1], ["E4",1],["E4",1],["D4",2],
           ["C4",1],["C4",1],["G4",1],["G4",1], ["A4",1],["A4",1],["G4",2],
           ["F4",1],["F4",1],["E4",1],["E4",1], ["D4",1],["D4",1],["C4",2]],
      lh: [["C3",4], ["F3",2],["C3",2], ["F3",2],["C3",2], ["G2",2],["C3",2],
           ["C3",2],["G2",2], ["C3",2],["G2",2], ["C3",2],["G2",2], ["C3",2],["G2",2],
           ["C3",4], ["F3",2],["C3",2], ["F3",2],["C3",2], ["G2",2],["C3",2]] },

    { id: "ode-to-joy", group: "first", ch: "C | G | C | C G | C | G | C | G C", title: "Ode to Joy", by: "Beethoven", time: [4, 4], tempo: 104,
      rh: [["E4",1],["E4",1],["F4",1],["G4",1], ["G4",1],["F4",1],["E4",1],["D4",1],
           ["C4",1],["C4",1],["D4",1],["E4",1], ["E4",1.5],["D4",.5],["D4",2],
           ["E4",1],["E4",1],["F4",1],["G4",1], ["G4",1],["F4",1],["E4",1],["D4",1],
           ["C4",1],["C4",1],["D4",1],["E4",1], ["D4",1.5],["C4",.5],["C4",2]],
      lh: [["C3",4],["G2",4],["C3",4],["C3",2],["G2",2],["C3",4],["G2",4],["C3",4],["G2",2],["C3",2]] },

    { id: "london-bridge", group: "first", ch: "C | C | G | C | C | C | G | C", title: "London Bridge", by: "Traditional", time: [4, 4], tempo: 100,
      rh: [["G4",1.5],["A4",.5],["G4",1],["F4",1], ["E4",1],["F4",1],["G4",2],
           ["D4",1],["E4",1],["F4",2], ["E4",1],["F4",1],["G4",2],
           ["G4",1.5],["A4",.5],["G4",1],["F4",1], ["E4",1],["F4",1],["G4",2],
           ["D4",2],["G4",2], ["E4",1],["C4",3]] },

    { id: "old-macdonald", group: "first", ch: "G | C G | G D | G", title: "Old MacDonald", by: "Traditional", time: [4, 4], tempo: 108,
      rh: [["G4",1],["G4",1],["G4",1],["D4",1], ["E4",1],["E4",1],["D4",2],
           ["B4",1],["B4",1],["A4",1],["A4",1], ["G4",4]],
      lh: [["G2",4], ["C3",2],["G2",2], ["G2",2],["D3",2], ["G2",4]] },

    { id: "frere-jacques", group: "first", ch: "C | C | C | C | C | C | C | C", title: "Frère Jacques", by: "Traditional", time: [4, 4], tempo: 104,
      rh: [["C4",1],["D4",1],["E4",1],["C4",1], ["C4",1],["D4",1],["E4",1],["C4",1],
           ["E4",1],["F4",1],["G4",2], ["E4",1],["F4",1],["G4",2],
           ["G4",.5],["A4",.5],["G4",.5],["F4",.5],["E4",1],["C4",1],
           ["G4",.5],["A4",.5],["G4",.5],["F4",.5],["E4",1],["C4",1],
           ["C4",1],["G3",1],["C4",2], ["C4",1],["G3",1],["C4",2]] },

    { id: "jingle-bells", group: "holiday", ch: "C | C | C | C | F | C | G | G | C | C | C | C | F | C | G | C", title: "Jingle Bells", by: "James Lord Pierpont", time: [4, 4], tempo: 112,
      rh: [["E4",1],["E4",1],["E4",2], ["E4",1],["E4",1],["E4",2],
           ["E4",1],["G4",1],["C4",1.5],["D4",.5], ["E4",4],
           ["F4",1],["F4",1],["F4",1.5],["F4",.5], ["F4",1],["E4",1],["E4",1],["E4",.5],["E4",.5],
           ["E4",1],["D4",1],["D4",1],["E4",1], ["D4",2],["G4",2],
           ["E4",1],["E4",1],["E4",2], ["E4",1],["E4",1],["E4",2],
           ["E4",1],["G4",1],["C4",1.5],["D4",.5], ["E4",4],
           ["F4",1],["F4",1],["F4",1],["F4",1], ["F4",1],["E4",1],["E4",1],["E4",.5],["E4",.5],
           ["G4",1],["G4",1],["F4",1],["D4",1], ["C4",4]],
      lh: [["C3",4],["C3",4],["C3",4],["C3",4],["F3",4],["C3",4],["G2",4],["G2",4],
           ["C3",4],["C3",4],["C3",4],["C3",4],["F3",4],["C3",4],["G2",4],["C3",4]] },

    { id: "yankee-doodle", group: "folk", ch: "C | C G | C | C G | C | F C | G | C", title: "Yankee Doodle", by: "Traditional", time: [4, 4], tempo: 112,
      rh: [["C4",1],["C4",1],["D4",1],["E4",1], ["C4",1],["E4",1],["D4",1],["G3",1],
           ["C4",1],["C4",1],["D4",1],["E4",1], ["C4",2],["B3",2],
           ["C4",1],["C4",1],["D4",1],["E4",1], ["F4",1],["E4",1],["D4",1],["C4",1],
           ["B3",1],["G3",1],["A3",1],["B3",1], ["C4",2],["C4",2]] },

    { id: "mountain-king", group: "classic", ch: "Am | Am | B | Bb | Am | Am | C | G | Am", title: "In the Hall of the Mountain King", by: "Grieg", time: [4, 4], tempo: 96,
      rh: [["A3",1],["B3",1],["C4",1],["D4",1], ["E4",1],["C4",1],["E4",2],
           ["Eb4",1],["B3",1],["Eb4",2], ["D4",1],["Bb3",1],["D4",2],
           ["A3",1],["B3",1],["C4",1],["D4",1], ["E4",1],["C4",1],["E4",1],["A4",1],
           ["G4",1],["E4",1],["C4",1],["E4",1], ["G4",4],
           ["A3",1],["E4",1],["A4",2]] },

    { id: "fur-elise", group: "classic", ch: "- | - | Am | E | Am | - | Am | E | Am", title: "Für Elise", by: "Beethoven", time: [3, 8], tempo: 56, pickup: .5,
      rh: [["E5",.25],["D#5",.25],
           ["E5",.25],["D#5",.25],["E5",.25],["B4",.25],["D5",.25],["C5",.25],
           ["A4",.5],["r",.25],["C4",.25],["E4",.25],["A4",.25],
           ["B4",.5],["r",.25],["E4",.25],["G#4",.25],["B4",.25],
           ["C5",.5],["r",.25],["E4",.25],["E5",.25],["D#5",.25],
           ["E5",.25],["D#5",.25],["E5",.25],["B4",.25],["D5",.25],["C5",.25],
           ["A4",.5],["r",.25],["C4",.25],["E4",.25],["A4",.25],
           ["B4",.5],["r",.25],["E4",.25],["C5",.25],["B4",.25],
           ["A4",1.5]] }
  ];

  // More tunes, written as text to keep them short: "E4:1 D4:1 C4:2 | ...",
  // pitch:beats, "r" a rest, "C4+E4" two keys at once. The bar lines are for
  // reading; the test checks every bar adds up.
  function t(str) {
    return str.split(/\s+/).filter(function (w) { return w && w !== "|"; }).map(function (w) {
      var a = w.split(":"), p = a[0].indexOf("+") > 0 ? a[0].split("+") : a[0];
      return [p, parseFloat(a[1])];
    });
  }
  var MORE = [
    { id: "lightly-row", group: "first", title: "Lightly Row", by: "Traditional", time: [4, 4], tempo: 100,
      rh: t("G4:1 E4:1 E4:2 | F4:1 D4:1 D4:2 | C4:1 D4:1 E4:1 F4:1 | G4:1 G4:1 G4:2 | G4:1 E4:1 E4:2 | F4:1 D4:1 D4:2 | C4:1 E4:1 G4:1 G4:1 | C4:4 | D4:1 D4:1 D4:1 D4:1 | D4:1 E4:1 F4:2 | E4:1 E4:1 E4:1 E4:1 | E4:1 F4:1 G4:2 | G4:1 E4:1 E4:2 | F4:1 D4:1 D4:2 | C4:1 E4:1 G4:1 G4:1 | C4:4"),
      ch: "C | G | C | C | C | G | C | C | G | G7 | C | C | C | G | C | C" },
    { id: "au-clair", group: "first", title: "Au Clair de la Lune", by: "Traditional, France", time: [4, 4], tempo: 96,
      rh: t("C4:1 C4:1 C4:1 D4:1 | E4:2 D4:2 | C4:1 E4:1 D4:1 D4:1 | C4:4 | C4:1 C4:1 C4:1 D4:1 | E4:2 D4:2 | C4:1 E4:1 D4:1 D4:1 | C4:4 | D4:1 D4:1 D4:1 D4:1 | A3:2 A3:2 | D4:1 C4:1 B3:1 A3:1 | G3:4 | C4:1 C4:1 C4:1 D4:1 | E4:2 D4:2 | C4:1 E4:1 D4:1 D4:1 | C4:4"),
      ch: "C | C G | C G | C | C | C G | C G | C | G | D | G D | G | C | C G | C G | C" },
    { id: "row-your-boat", group: "first", title: "Row, Row, Row Your Boat", by: "Traditional", time: [6, 8], tempo: 96,
      rh: t("C4:1.5 C4:1.5 | C4:1 D4:.5 E4:1.5 | E4:1 D4:.5 E4:1 F4:.5 | G4:3 | C5:.5 C5:.5 C5:.5 G4:.5 G4:.5 G4:.5 | E4:.5 E4:.5 E4:.5 C4:.5 C4:.5 C4:.5 | G4:1 F4:.5 E4:1 D4:.5 | C4:3"),
      ch: "C | C | C G | C | C | C | G | C" },
    { id: "wheels-on-the-bus", group: "first", title: "The Wheels on the Bus", by: "Traditional", time: [4, 4], tempo: 112, pickup: 1,
      rh: t("C4:1 | F4:1 F4:.5 F4:.5 F4:1 A4:1 | C5:1 A4:1 F4:2 | G4:1 E4:1 C4:2 | C5:1 A4:1 F4:1 C4:1 | F4:1 F4:.5 F4:.5 F4:1 A4:1 | C5:1 A4:1 F4:2 | G4:2 C4:2 | F4:3"),
      ch: "- | F | F | C | F | F | F | C7 | F" },

    { id: "happy-birthday", group: "folk", title: "Happy Birthday", by: "Mildred and Patty Hill", time: [3, 4], tempo: 100, pickup: 1,
      rh: t("G3:.75 G3:.25 | A3:1 G3:1 C4:1 | B3:2 G3:.75 G3:.25 | A3:1 G3:1 D4:1 | C4:2 G3:.75 G3:.25 | G4:1 E4:1 C4:1 | B3:1 A3:1 F4:.75 F4:.25 | E4:1 C4:1 D4:1 | C4:2"),
      ch: "- | C | G | G | C | C | F | C G | C" },
    { id: "saints", group: "folk", title: "When the Saints Go Marching In", by: "Traditional", time: [4, 4], tempo: 120,
      rh: t("r:1 C4:1 E4:1 F4:1 | G4:4 | r:1 C4:1 E4:1 F4:1 | G4:4 | r:1 C4:1 E4:1 F4:1 | G4:2 E4:2 | C4:2 E4:2 | D4:4 | r:1 E4:1 E4:1 D4:1 | C4:3 C4:1 | E4:2 G4:1 G4:1 | F4:4 | r:2 E4:1 F4:1 | G4:2 E4:2 | C4:2 D4:2 | C4:4"),
      ch: "C | C | C | C | C | C | C | G | G | C | C7 | F | C | C | G | C" },
    { id: "oh-susanna", group: "folk", title: "Oh! Susanna", by: "Stephen Foster", time: [4, 4], tempo: 112, pickup: 1,
      rh: t("C4:.5 D4:.5 | E4:1 G4:1 G4:1.5 A4:.5 | G4:1 E4:1 C4:1.5 D4:.5 | E4:1 E4:1 D4:1 C4:1 | D4:3 C4:.5 D4:.5 | E4:1 G4:1 G4:1.5 A4:.5 | G4:1 E4:1 C4:1.5 D4:.5 | E4:1 E4:1 D4:1 D4:1 | C4:3 r:1 | F4:2 F4:2 | A4:1 A4:2 A4:1 | G4:1 G4:1 E4:1 C4:1 | D4:3 C4:.5 D4:.5 | E4:1 G4:1 G4:1.5 A4:.5 | G4:1 E4:1 C4:1.5 D4:.5 | E4:1 E4:1 D4:1 D4:1 | C4:3"),
      ch: "- | C | C | C | G | C | C | G | C | F | F | C | G | C | C | G | C" },
    { id: "pop-goes-the-weasel", group: "folk", title: "Pop Goes the Weasel", by: "Traditional", time: [6, 8], tempo: 100,
      rh: t("C4:1 C4:.5 D4:1 D4:.5 | E4:.5 G4:.5 E4:.5 C4:1.5 | C4:1 C4:.5 D4:1 D4:.5 | E4:1.5 C4:1.5 | C4:1 C4:.5 D4:1 D4:.5 | E4:.5 G4:.5 E4:.5 C4:1.5 | A4:1.5 D4:1 F4:.5 | E4:1.5 C4:1.5"),
      ch: "C | C | G | C | C | C | F G | C" },
    { id: "three-blind-mice", group: "folk", title: "Three Blind Mice", by: "Traditional", time: [6, 8], tempo: 100,
      rh: t("E4:1.5 D4:1.5 | C4:3 | E4:1.5 D4:1.5 | C4:3 | G4:1 F4:.5 F4:1.5 | E4:3 | G4:1 F4:.5 F4:1.5 | E4:2 G4:1 | C5:1 C5:.5 B4:.5 A4:.5 B4:.5 | C5:1 G4:.5 G4:1 G4:.5 | C5:.5 C5:.5 C5:.5 B4:.5 A4:.5 B4:.5 | C5:1 G4:.5 G4:1 F4:.5 | E4:1.5 D4:1.5 | C4:3"),
      ch: "C G | C | C G | C | G | C | G | C | C G | C | C G | C | C G | C" },
    { id: "boogie-blues", group: "folk", title: "Boogie Blues", by: "mõdKeys", time: [4, 4], tempo: 100, boogie: true,
      rh: t("C4:.5 Eb4:.5 E4:1 G4:1 C4:1 | C4:.5 Eb4:.5 E4:1 G4:1 C4:1 | C4:.5 Eb4:.5 E4:1 G4:1 C4:1 | C4:.5 Eb4:.5 E4:1 G4:1 C4:1 | F4:.5 Ab4:.5 A4:1 C5:1 F4:1 | F4:.5 Ab4:.5 A4:1 C5:1 F4:1 | C4:.5 Eb4:.5 E4:1 G4:1 C4:1 | C4:.5 Eb4:.5 E4:1 G4:1 C4:1 | G4:.5 Bb4:.5 B4:1 D5:1 G4:1 | F4:.5 Ab4:.5 A4:1 C5:1 F4:1 | C4:.5 Eb4:.5 E4:1 G4:1 C4:1 | C4:4"),
      ch: "C7 | C7 | C7 | C7 | F7 | F7 | C7 | C7 | G7 | F7 | C7 | C7" },
    { id: "my-bonnie", group: "folk", title: "My Bonnie Lies Over the Ocean", by: "Traditional, Scotland", time: [3, 4], tempo: 120, pickup: 1,
      rh: t("G4:1 | E5:1.5 D5:.5 C5:1 | D5:1 C5:1 A4:1 | G4:1 E4:2 | r:2 G4:1 | E5:1.5 D5:.5 C5:1 | C5:1 B4:1 C5:1 | D5:3 | r:2 G4:1 | E5:1.5 D5:.5 C5:1 | D5:1 C5:1 A4:1 | G4:1 E4:2 | r:2 G4:1 | A4:1 D5:1 C5:1 | B4:1 A4:1 B4:1 | C5:3"),
      ch: "- | C | F | C | C | C | D7 | G | G | C | F | C | A7 | Dm | G7 | C" },
    { id: "amazing-grace", group: "folk", title: "Amazing Grace", by: "Traditional", time: [3, 4], tempo: 80, pickup: 1,
      rh: t("D4:1 | G4:2 B4:.5 G4:.5 | B4:2 A4:1 | G4:2 E4:1 | D4:2 D4:1 | G4:2 B4:.5 G4:.5 | B4:2 A4:1 | D5:3 | D5:2 B4:1 | D5:2 B4:.5 G4:.5 | B4:2 A4:1 | G4:2 E4:1 | D4:2 D4:1 | G4:2 B4:.5 G4:.5 | B4:2 A4:1 | G4:2"),
      ch: "- | G | G | C | G | G | D | D | G | G | G7 | C | G | G | D | G" },
    { id: "auld-lang-syne", group: "folk", title: "Auld Lang Syne", by: "Traditional, Scotland", time: [4, 4], tempo: 84, pickup: 1,
      rh: t("C4:1 | F4:1.5 F4:.5 F4:1 A4:1 | G4:1.5 F4:.5 G4:1 A4:1 | F4:1.5 F4:.5 A4:1 C5:1 | D5:3 D5:1 | C5:1.5 A4:.5 A4:1 F4:1 | G4:1.5 F4:.5 G4:1 A4:1 | F4:1.5 D4:.5 D4:1 C4:1 | F4:3"),
      ch: "- | F | C | F | Bb | F | C | Bb C7 | F" },
    { id: "greensleeves", group: "folk", title: "Greensleeves", by: "Traditional, England", time: [3, 4], tempo: 100, pickup: 1,
      rh: t("A4:1 | C5:2 D5:1 | E5:1.5 F5:.5 E5:1 | D5:2 B4:1 | G4:1.5 A4:.5 B4:1 | C5:2 A4:1 | A4:1.5 G#4:.5 A4:1 | B4:2 G#4:1 | E4:2 A4:1 | C5:2 D5:1 | E5:1.5 F5:.5 E5:1 | D5:2 B4:1 | G4:1.5 A4:.5 B4:1 | C5:1.5 B4:.5 A4:1 | G#4:1.5 F#4:.5 G#4:1 | A4:3 | r:3 | G5:3 | G5:1.5 F#5:.5 E5:1 | D5:2 B4:1 | G4:1.5 A4:.5 B4:1 | C5:2 A4:1 | A4:1.5 G#4:.5 A4:1 | B4:2 G#4:1 | E4:3 | G5:3 | G5:1.5 F#5:.5 E5:1 | D5:2 B4:1 | G4:1.5 A4:.5 B4:1 | C5:1.5 B4:.5 A4:1 | G#4:1.5 F#4:.5 G#4:1 | A4:3"),
      ch: "- | Am | C | G | Em | Am | Am | E | E | Am | C | G | Em | Am | E | Am | - | C | C | G | Em | Am | Am | E | E | C | C | G | Em | Am | E | Am" },

    { id: "deck-the-halls", group: "holiday", title: "Deck the Halls", by: "Traditional, Wales", time: [4, 4], tempo: 112,
      rh: t("G4:1.5 F4:.5 E4:1 D4:1 | C4:1 D4:1 E4:1 C4:1 | D4:.5 E4:.5 F4:.5 D4:.5 E4:1.5 D4:.5 | C4:1 B3:1 C4:2 | G4:1.5 F4:.5 E4:1 D4:1 | C4:1 D4:1 E4:1 C4:1 | D4:.5 E4:.5 F4:.5 D4:.5 E4:1.5 D4:.5 | C4:1 B3:1 C4:2 | D4:1.5 E4:.5 F4:1 D4:1 | E4:1.5 F4:.5 G4:1 D4:1 | E4:.5 F4:.5 G4:1 A4:.5 B4:.5 C5:1 | B4:1 A4:1 G4:2 | G4:1.5 F4:.5 E4:1 D4:1 | C4:1 D4:1 E4:1 C4:1 | A4:.5 A4:.5 A4:.5 A4:.5 G4:1.5 F4:.5 | E4:1 D4:1 C4:2"),
      ch: "C | C | G C | G C | C | C | G C | G C | G | C | C | G | C | C | F | C" },
    { id: "we-wish-you", group: "holiday", title: "We Wish You a Merry Christmas", by: "Traditional, England", time: [3, 4], tempo: 132, pickup: 1,
      rh: t("G4:1 | C5:1 C5:.5 D5:.5 C5:.5 B4:.5 | A4:1 A4:1 A4:1 | D5:1 D5:.5 E5:.5 D5:.5 C5:.5 | B4:1 G4:1 G4:1 | E5:1 E5:.5 F5:.5 E5:.5 D5:.5 | C5:1 A4:1 G4:.5 G4:.5 | A4:1 D5:1 B4:1 | C5:2"),
      ch: "- | C | F | D7 | G | E7 | Am | F G | C" },
    { id: "good-king-wenceslas", group: "holiday", title: "Good King Wenceslas", by: "Traditional", time: [4, 4], tempo: 100,
      rh: t("G4:1 G4:1 G4:1 A4:1 | G4:1 G4:1 D4:2 | E4:1 D4:1 E4:1 F#4:1 | G4:2 G4:2 | G4:1 G4:1 G4:1 A4:1 | G4:1 G4:1 D4:2 | E4:1 D4:1 E4:1 F#4:1 | G4:2 G4:2 | D5:1 C5:1 B4:1 A4:1 | B4:1 A4:1 G4:2 | E4:1 D4:1 E4:1 F#4:1 | G4:2 G4:2 | D4:1 D4:1 E4:1 F#4:1 | G4:1 G4:1 A4:2 | D5:1 C5:1 B4:1 A4:1 | G4:2 C5:2 | G4:4"),
      ch: "G | G D | C D | G | G | G D | C D | G | G D | G | C D | G | D | G D | G D | G C | G" },
    { id: "silent-night", group: "holiday", title: "Silent Night", by: "Franz Gruber", time: [6, 8], tempo: 90,
      rh: t("G4:1.5 A4:.5 G4:1 | E4:3 | G4:1.5 A4:.5 G4:1 | E4:3 | D5:2 D5:1 | B4:3 | C5:2 C5:1 | G4:3 | A4:2 A4:1 | C5:1.5 B4:.5 A4:1 | G4:1.5 A4:.5 G4:1 | E4:3 | A4:2 A4:1 | C5:1.5 B4:.5 A4:1 | G4:1.5 A4:.5 G4:1 | E4:3 | D5:2 D5:1 | F5:1.5 D5:.5 B4:1 | C5:3 | E5:3 | C5:1 G4:1 E4:1 | G4:1.5 F4:.5 D4:1 | C4:3"),
      ch: "C | C | C | C | G | G | C | C | F | F | C | C | F | F | C | C | G | G | C | C | C | G | C" },

    { id: "goin-home", group: "classic", title: "Largo, New World Symphony", by: "Dvořák", time: [4, 4], tempo: 60,
      rh: t("E4:1.5 G4:.5 G4:2 | E4:1.5 D4:.5 C4:2 | D4:1.5 E4:.5 G4:1.5 E4:.5 | D4:4 | E4:1.5 G4:.5 G4:2 | E4:1.5 D4:.5 C4:2 | D4:1.5 E4:.5 D4:1.5 C4:.5 | C4:4"),
      ch: "C | C | G | G | C | C | G | C" },
    { id: "beethoven-five", group: "classic", title: "Symphony No. 5", by: "Beethoven", time: [2, 4], tempo: 108,
      rh: t("r:.5 G4:.5 G4:.5 G4:.5 | Eb4:2 | r:.5 F4:.5 F4:.5 F4:.5 | D4:2 | r:.5 G4:.5 G4:.5 G4:.5 | C4+Eb4+G4:2"),
      lh: t("r:.5 G3:.5 G3:.5 G3:.5 | Eb3:2 | r:.5 F3:.5 F3:.5 F3:.5 | D3:2 | r:.5 G3:.5 G3:.5 G3:.5 | C3:2") },
    { id: "toccata", group: "classic", title: "Toccata in D minor", by: "J. S. Bach", time: [4, 4], tempo: 60,
      rh: t("A4:.25 G4:.25 A4:1.5 r:2 | G4:.25 F4:.25 E4:.25 D4:.25 C#4:1 D4:2 | A4:.25 G4:.25 A4:1.5 r:2 | G4:.25 F4:.25 E4:.25 D4:.25 C#4:1 D4:2"),
      lh: t("A3:.25 G3:.25 A3:1.5 r:2 | G3:.25 F3:.25 E3:.25 D3:.25 C#3:1 D3:2 | A3:.25 G3:.25 A3:1.5 r:2 | G3:.25 F3:.25 E3:.25 D3:.25 C#3:1 D3:2") },
    { id: "minuet-in-g", group: "classic", title: "Minuet in G", by: "Petzold", time: [3, 4], tempo: 112,
      rh: t("D5:1 G4:.5 A4:.5 B4:.5 C5:.5 | D5:1 G4:1 G4:1 | E5:1 C5:.5 D5:.5 E5:.5 F#5:.5 | G5:1 G4:1 G4:1 | C5:1 D5:.5 C5:.5 B4:.5 A4:.5 | B4:1 C5:.5 B4:.5 A4:.5 G4:.5 | F#4:1 G4:.5 A4:.5 B4:.5 G4:.5 | A4:3 | D5:1 G4:.5 A4:.5 B4:.5 C5:.5 | D5:1 G4:1 G4:1 | E5:1 C5:.5 D5:.5 E5:.5 F#5:.5 | G5:1 G4:1 G4:1 | C5:1 D5:.5 C5:.5 B4:.5 A4:.5 | B4:1 C5:.5 B4:.5 A4:.5 G4:.5 | A4:1 B4:.5 A4:.5 G4:.5 F#4:.5 | G4:3"),
      ch: "G | G | C | G | C | G | D | D | G | G | C | G | C | G | D7 | G" },
    { id: "eine-kleine", group: "classic", title: "Eine kleine Nachtmusik", by: "Mozart", time: [4, 4], tempo: 120,
      rh: t("G4:1 r:.5 D4:.5 G4:1 r:.5 D4:.5 | G4:.5 D4:.5 G4:.5 B4:.5 D5:1 r:1 | C5:1 r:.5 A4:.5 C5:1 r:.5 A4:.5 | C5:.5 A4:.5 F#4:.5 A4:.5 D4:1 r:1 | G4:2 r:2"),
      ch: "G | G | D | D | G" },
    { id: "morning-mood", group: "classic", title: "Morning Mood", by: "Grieg", time: [6, 8], tempo: 100,
      rh: t("G4:.5 E4:.5 D4:.5 C4:.5 D4:.5 E4:.5 | G4:.5 E4:.5 D4:.5 C4:.5 D4:.5 E4:.5 | D4:.5 E4:.5 G4:.5 E4:.5 G4:.5 A4:.5 | E4:.5 A4:.5 G4:.5 E4:.5 D4:.5 C4:.5 | C4:3"),
      ch: "C | C | C | Am C | C" },
    { id: "canon", group: "classic", title: "Canon in D (in C)", by: "Pachelbel", time: [4, 4], tempo: 66,
      rh: t("E5:1 D5:1 C5:1 B4:1 | A4:1 G4:1 A4:1 B4:1 | C5:1 B4:1 A4:1 G4:1 | F4:1 E4:1 F4:1 D4:1 | C5:.5 E5:.5 G5:.5 F5:.5 E5:.5 C5:.5 E5:.5 D5:.5 | C5:.5 A4:.5 C5:.5 G4:.5 F4:.5 A4:.5 G4:.5 F4:.5 | E4:4"),
      ch: "C G | Am Em | F C | F G | C G | Am Em | C" },
    { id: "turkish-march", group: "classic", title: "Turkish March", by: "Mozart", time: [2, 4], tempo: 96, pickup: 1,
      rh: t("B3:.25 A3:.25 G#3:.25 A3:.25 | C4:1 D4:.25 C4:.25 B3:.25 C4:.25 | E4:1 F4:.25 E4:.25 D#4:.25 E4:.25 | B4:.25 A4:.25 G#4:.25 A4:.25 B4:.25 A4:.25 G#4:.25 A4:.25 | C5:1 A4:.5 C5:.5 | B4:.5 A4:.5 G4:.5 A4:.5 | B4:.5 A4:.5 G4:.5 A4:.5 | B4:.5 A4:.5 G4:.5 F#4:.5 | E4:2 | B3:.25 A3:.25 G#3:.25 A3:.25 C4:1 | B3:.5 G#3:.5 A3:1"),
      ch: "- | Am | Am | E Am | Am | Em | Em | B7 | Em | Am | E Am" }
  ];
  var GROUPS = ["first", "folk", "holiday", "classic"];
  SONGS = SONGS.concat(MORE);
  var editions = typeof module !== "undefined" && module.exports ? require("./editions.js") : root.MK.EDITIONS;
  // The part of each published score that matches the tune at levels 1-3: bars from..to,
  // moved by `shift` semitones into the tune's key (`flat` spells black keys as flats),
  // with an optional closing bar (len in ticks, source pitches) so it lands on home.
  var EXCERPTS = {
    "fur-elise": { from: 0, to: 8, note: "first theme, ending on A",
      end: { len: 144, rh: "0:0:144:qd:A4", lh: "0:0:144:qd:A2+E3+A3" } },
    "mountain-king": { from: 1, to: 9, shift: 22, flat: true, note: "moved to A minor, closing chord added",
      end: { len: 384, rh: "0:0:384:w:B2+B3", lh: "0:0:384:w:B0+B1+F#1" } },
    "turkish-march": { from: 0, to: 9, shift: -12, note: "opening theme an octave lower, closing chord added",
      end: { len: 192, rh: "0:0:192:h:A4+C5+E5", lh: "0:0:192:h:A3+E4" } },
    "minuet-in-g": { from: 0, to: 16, note: "first part" },
    "ode-to-joy": { from: 0, to: 8, shift: -7, note: "moved to C" },
    "good-king-wenceslas": { shift: -2, note: "moved to G" },
    "silent-night": { shift: 2, note: "moved to C" },
    greensleeves: { shift: 5, note: "first verse, moved to A minor" }
  };
  SONGS.forEach(function (song) {
    if (editions[song.id]) song.edition = editions[song.id];
    if (EXCERPTS[song.id]) song.excerpt = EXCERPTS[song.id];
  });
  SONGS = GROUPS.reduce(function (all, g) { return all.concat(SONGS.filter(function (s) { return s.group === g; })); }, []);
  SONGS.GROUPS = { first: "First tunes", folk: "Folk, blues & fun", holiday: "Holidays", classic: "Classics" };
  if (typeof module !== "undefined" && module.exports) module.exports = SONGS;
  else { root.MK = root.MK || {}; root.MK.SONGS = SONGS; }
})(this);
