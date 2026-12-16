"use strict";

const seventhDegrees = [0, 2, 4, 6];
const ninthDegrees = [0, 2, 4, 6, 8];
const diatonicDegrees = [0, 1, 2, 3, 4, 5, 6];
const harmonicSeventh = "The seventh is tuned to the 7th harmonic.";
const symmetricTuning = "Equal temperament keeps this scale’s step pattern exact.";

const pitchGroups = [
  {
    label: "Triads and fifths",
    sets: {
      major: { label: "Major triad", ratios: [4, 5, 6], semitones: [0, 4, 7], degrees: [0, 2, 4], suffix: " major" },
      minor: { label: "Minor triad", ratios: [10, 12, 15], semitones: [0, 3, 7], degrees: [0, 2, 4], suffix: " minor" },
      diminished: { label: "Diminished triad", ratios: [25, 30, 36], semitones: [0, 3, 6], degrees: [0, 2, 4], suffix: "dim" },
      augmented: { label: "Augmented triad", ratios: [16, 20, 25], semitones: [0, 4, 8], degrees: [0, 2, 4], suffix: "aug" },
      sus2: { label: "Suspended 2nd", ratios: [8, 9, 12], semitones: [0, 2, 7], degrees: [0, 1, 4], suffix: "sus2" },
      sus4: { label: "Suspended 4th", ratios: [6, 8, 9], semitones: [0, 5, 7], degrees: [0, 3, 4], suffix: "sus4" },
      power: { label: "Power chord", ratios: [2, 3], semitones: [0, 7], degrees: [0, 4], suffix: "5" },
    },
  },
  {
    label: "Sixths and sevenths",
    sets: {
      sixth: { label: "Major 6th", ratios: [12, 15, 18, 20], semitones: [0, 4, 7, 9], degrees: [0, 2, 4, 5], suffix: "6" },
      minor6: { label: "Minor 6th", ratios: [30, 36, 45, 50], semitones: [0, 3, 7, 9], degrees: [0, 2, 4, 5], suffix: "m6" },
      major7: { label: "Major 7th", ratios: [8, 10, 12, 15], semitones: [0, 4, 7, 11], degrees: seventhDegrees, suffix: "maj7" },
      minor7: { label: "Minor 7th", ratios: [10, 12, 15, 18], semitones: [0, 3, 7, 10], degrees: seventhDegrees, suffix: "m7" },
      harmonic7: { label: "Dominant 7th", ratios: [4, 5, 6, 7], semitones: [0, 4, 7, 10], degrees: seventhDegrees, suffix: "7", tuningNote: harmonicSeventh },
      dominant7sus4: { label: "Dominant 7 sus4", ratios: [12, 16, 18, 21], semitones: [0, 5, 7, 10], degrees: [0, 3, 4, 6], suffix: "7sus4", tuningNote: harmonicSeventh },
      halfDiminished7: { label: "Half-diminished 7th", ratios: [25, 30, 36, 45], semitones: [0, 3, 6, 10], degrees: seventhDegrees, suffix: "m7♭5" },
      diminished7: { label: "Diminished 7th", ratios: [125, 150, 180, 216], semitones: [0, 3, 6, 9], degrees: seventhDegrees, suffix: "dim7", tuningNote: "This voicing stacks three pure minor thirds of 6:5." },
      minorMajor7: { label: "Minor-major 7th", ratios: [40, 48, 60, 75], semitones: [0, 3, 7, 11], degrees: seventhDegrees, suffix: "m(maj7)" },
    },
  },
  {
    label: "Added and extended chords",
    sets: {
      add9: { label: "Add 9", ratios: [4, 5, 6, 9], semitones: [0, 4, 7, 14], degrees: [0, 2, 4, 8], suffix: "add9" },
      minorAdd9: { label: "Minor add 9", ratios: [20, 24, 30, 45], semitones: [0, 3, 7, 14], degrees: [0, 2, 4, 8], suffix: "m(add9)" },
      major9: { label: "Major 9th", ratios: [8, 10, 12, 15, 18], semitones: [0, 4, 7, 11, 14], degrees: ninthDegrees, suffix: "maj9" },
      minor9: { label: "Minor 9th", ratios: [20, 24, 30, 36, 45], semitones: [0, 3, 7, 10, 14], degrees: ninthDegrees, suffix: "m9" },
      dominant9: { label: "Dominant 9th", ratios: [4, 5, 6, 7, 9], semitones: [0, 4, 7, 10, 14], degrees: ninthDegrees, suffix: "9", tuningNote: harmonicSeventh },
      dominant13: { label: "Dominant 13th", ratios: [12, 15, 18, 21, 27, 40], semitones: [0, 4, 7, 10, 14, 21], degrees: [0, 2, 4, 6, 8, 12], suffix: "13", tuningNote: harmonicSeventh },
    },
  },
  {
    label: "Modes and minor scales",
    scale: true,
    sets: {
      majorScale: { label: "Major scale (Ionian)", ratios: [24, 27, 30, 32, 36, 40, 45], semitones: [0, 2, 4, 5, 7, 9, 11], degrees: diatonicDegrees, suffix: " major scale" },
      dorian: { label: "Dorian", ratios: [120, 135, 144, 160, 180, 200, 216], semitones: [0, 2, 3, 5, 7, 9, 10], degrees: diatonicDegrees, suffix: " Dorian" },
      phrygian: { label: "Phrygian", ratios: [30, 32, 36, 40, 45, 48, 54], semitones: [0, 1, 3, 5, 7, 8, 10], degrees: diatonicDegrees, suffix: " Phrygian" },
      lydian: { label: "Lydian", ratios: [96, 108, 120, 135, 144, 160, 180], semitones: [0, 2, 4, 6, 7, 9, 11], degrees: diatonicDegrees, suffix: " Lydian" },
      mixolydian: { label: "Mixolydian", ratios: [120, 135, 150, 160, 180, 200, 216], semitones: [0, 2, 4, 5, 7, 9, 10], degrees: diatonicDegrees, suffix: " Mixolydian" },
      minorScale: { label: "Natural minor (Aeolian)", ratios: [120, 135, 144, 160, 180, 192, 216], semitones: [0, 2, 3, 5, 7, 8, 10], degrees: diatonicDegrees, suffix: " natural minor" },
      locrian: { label: "Locrian", ratios: [45, 48, 54, 60, 64, 72, 81], semitones: [0, 1, 3, 5, 6, 8, 10], degrees: diatonicDegrees, suffix: " Locrian" },
      harmonicMinor: { label: "Harmonic minor", ratios: [120, 135, 144, 160, 180, 192, 225], semitones: [0, 2, 3, 5, 7, 8, 11], degrees: diatonicDegrees, suffix: " harmonic minor" },
      melodicMinor: { label: "Melodic minor (ascending)", ratios: [120, 135, 144, 160, 180, 200, 225], semitones: [0, 2, 3, 5, 7, 9, 11], degrees: diatonicDegrees, suffix: " melodic minor" },
    },
  },
  {
    label: "Pentatonic and blues",
    scale: true,
    sets: {
      majorPentatonic: { label: "Major pentatonic", ratios: [24, 27, 30, 36, 40], semitones: [0, 2, 4, 7, 9], degrees: [0, 1, 2, 4, 5], suffix: " major pentatonic" },
      minorPentatonic: { label: "Minor pentatonic", ratios: [30, 36, 40, 45, 54], semitones: [0, 3, 5, 7, 10], degrees: [0, 2, 3, 4, 6], suffix: " minor pentatonic" },
      majorBlues: { label: "Major blues", ratios: [120, 135, 144, 150, 180, 200], semitones: [0, 2, 3, 4, 7, 9], degrees: [0, 1, 2, 2, 4, 5], suffix: " major blues" },
      minorBlues: { label: "Minor blues", ratios: [90, 108, 120, 128, 135, 162], semitones: [0, 3, 5, 6, 7, 10], degrees: [0, 2, 3, 4, 4, 6], suffix: " minor blues" },
    },
  },
  {
    label: "Symmetric scales",
    scale: true,
    sets: {
      wholeTone: { label: "Whole tone", ratios: [160, 180, 200, 225, 250, 288], semitones: [0, 2, 4, 6, 8, 10], degrees: [0, 1, 2, 3, 4, 6], suffix: " whole tone", tuningNote: symmetricTuning },
      halfWhole: { label: "Diminished (half–whole)", ratios: [180, 192, 216, 225, 256, 270, 300, 324], semitones: [0, 1, 3, 4, 6, 7, 9, 10], degrees: [0, 1, 2, 2, 4, 4, 5, 6], suffix: " half–whole diminished", tuningNote: symmetricTuning },
      wholeHalf: { label: "Diminished (whole–half)", ratios: [360, 405, 432, 480, 512, 576, 600, 675], semitones: [0, 2, 3, 5, 6, 8, 9, 11], degrees: [0, 1, 2, 3, 4, 5, 5, 6], suffix: " whole–half diminished", tuningNote: symmetricTuning },
    },
  },
];

const pitchSets = Object.fromEntries(pitchGroups.flatMap(({ scale = false, sets }) =>
  Object.entries(sets).map(([id, set]) => [id, { ...set, scale }]),
));
