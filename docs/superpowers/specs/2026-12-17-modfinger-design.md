# Fingering app ("mõdFïnger", working name): design

Status: approved by the owner on 2026-12-17 in a design conversation. The web app is built in this
repo under `modfinger/` (working name; the owner picks the final name before listing). The
iPhone/iPad/Mac app is a later project, wrapped the way mõdSïnth and mõdKeys were.

## Why

A friend of the owner (a music educator) said a fingering chart on its own would be very useful.
Students need to look up how to play a note between lessons, and teachers need a reliable chart to
point at. The app should look like the student's method book, so what they see on screen matches
what's on their stand.

## Decisions

| Question | Owner's answer |
|---|---|
| Which instruments? | All band and orchestra instruments, plus common commercial instruments: guitar, piano, bass and similar. |
| What does the screen show? | One staff with the instrument's clef and a single quarter-note notehead. The student moves the note; the fingering for it appears. |
| Who is it for? | Mostly beginners. |
| What range? | Opens on the beginner range; a Full range switch reaches the range proficient players use. |
| Note names | Show the note name as written for the instrument (its own key), and also show the concert pitch. |
| Sound | Simple: a sine or square wave is enough. |
| Who checks the charts? | The owner checks the built app and reports fixes; friends may help. Nothing is hidden while unchecked. |
| Standalone? | Yes, its own app. Part of the plan to sell mõdRïff's pieces separately (mõdChords and mõdFx are next in that line, separate projects). |

## The screen

```
 [ Instrument: B♭ Clarinet ▾ ]          [ Beginner | Full range ]   (Beginner is the default)

   𝄞  ─────────────────────────
      ─────────────────────────
      ──────────●──────────────      ▲  (step up)
      ─────────────────────────      ▼  (step down)
      ─────────────────────────      ♯ ♮ ♭

   Written:  G4   (your key)
   Concert:  F4   (sounds)                     ▶ hear it

   ┌───────── fingering chart ─────────┐
   │  (key diagram / valves / fret …)  │
   └───────────────────────────────────┘
   Alternate fingerings:  [1] [2]
```

- **Instrument picker** at the top, grouped by family: woodwinds, brass, strings, percussion with
  pitch (mallets), guitar/bass/keyboard. The choice is remembered.
- **Staff**: five lines, the instrument's usual clef, and one quarter note (filled notehead with
  stem; stem direction follows engraving rules: down at or above the middle line). Ledger lines
  appear as needed. Drag the note vertically, or tap ▲/▼ to move one staff step; ♯/♮/♭ changes the
  accidental. Keyboard arrows work on a computer.
- **Clef switching**: instruments that read more than one clef (cello, bassoon, trombone: bass and
  tenor; viola: alto and treble) switch to the clef the method books use when the note leaves the
  current clef's comfortable range, and the student can pin a clef.
- **Note names**: "Written" is the pitch as printed for that instrument. "Concert" is the sounding
  pitch. For non-transposing instruments both are the same and the concert line is shown greyed
  (still visible, so the layout doesn't jump). Octave-transposing instruments (guitar, bass,
  piccolo, glockenspiel, double bass) say so in the concert line, e.g. "sounds an octave lower".
- **Range**: the app opens on Beginner, the range a first- or second-year method book covers. Full range adds
  the extended range a proficient player uses; notes outside the beginner range get a small marker.
  The note cannot be moved past the instrument's full range.
- **Fingering chart**, in the style that family's books use:
  - woodwinds: the standard key diagram (flute, clarinet, sax, oboe, bassoon), closed keys filled
  - brass: valve numbers (trumpet, horn, euphonium, tuba), slide position for trombone
  - strings: fingerboard with string name and finger number (violin, viola, cello, bass)
  - guitar/electric bass: fretboard with string and fret, other positions for the same pitch listed
  - piano: the key highlighted on a keyboard (single notes have no fixed fingering)
  - mallets: the bar highlighted on a keyboard-style layout
  - timpani (added 2026-12-20): a five-drum set (32, 29, 26, 23, 20 inch), with every drum that
    reaches the note filled in
- **Enharmonics** (added 2026-12-20): the written note has an "= B♭4" button that respells it. Review
  charts show both names and both noteheads, in separate boxes only where the spelling changes the
  fingering (violin, viola, harp).
- **Alternate fingerings** in a row under the main chart when the instrument has them. In Beginner,
  only the one fingering the method books teach is shown; alternates appear in Full range.
- **Sound**: ▶ (or tapping the note) plays the concert pitch with a simple sine or square wave, about
  one second with a short fade. No samples.

## Approaches considered

1. **Web app in this repo, then wrapped (chosen).** Plain HTML/JS like every other app here, no
   build step, works offline, reuses the Playground's Bravura clef outlines and staff drawing.
   The native app wraps it the way mõdSïnth and mõdKeys did. Fastest path and matches the suite.
2. **Native Swift app first.** Best feel on iPhone, but no web edition, and the suite's pattern is
   web first.
3. **Module inside mõdRïff first.** Reaches existing users, but the point is a standalone product.

## Goals, non-goals, anti-goals

- Goals: accurate fingerings for every listed instrument; matches what a student's book shows;
  works offline; fast to open and use with one hand.
- Non-goals (v1): tuning tendencies, trill charts, microphone pitch detection, lessons or quizzes,
  sampled instrument sounds, user accounts.
- Anti-goal: a wrong fingering. A wrong chart is worse than no chart; every instrument's data must
  be checked against a published standard chart before it ships.

## Constraints

- Nothing loaded from other companies (site rule; privacy policy depends on it).
- Clef outlines come from the Playground's Bravura-derived paths (`playground/js/clefs.js`, SIL OFL,
  already credited). Alto and tenor (C) clef outlines need adding from Bravura, credited the same way.
- The Playground is synced from the General-Music repo: copy what's needed into `modfinger/`,
  don't edit `playground/`.
- Fingering data is the main work and the main risk. It lives in one data file per instrument
  family, as plain data, so it can be reviewed by a player without reading code.
- Build every instrument at once (owner, 2026-12-17: "Write the app with all the fingerings, and I'll
  check it. Don't hide anything."). Band: piccolo, flute, oboe, English horn, bassoon, E♭/B♭/bass
  clarinet, soprano/alto/tenor/baritone sax, trumpet/cornet, piccolo trumpet (two charts: 3 valves
  and 4 valves), flugelhorn, mellophone, horn in F, trombone, bass trombone (two charts: with trigger
  and without), baritone/euphonium (treble and bass clef, each as a 3-valve and a 4-valve chart),
  tuba (3-valve and 4-valve charts; a 5th valve only ever as an alternate), mallets (glockenspiel,
  xylophone, marimba, vibraphone). Owner, 2026-12-17: "make sure there are 3 valve and 4 valve
  versions of fingerings when appropriate."
  Orchestra: violin, viola, cello, double bass, harp (pedal note only). Commercial: guitar,
  electric bass, piano, ukulele.

## Calls made after review (builder's questions, settled by Claude; owner may override)

- **Default position**: guitar and bass show the most common first-position fingering first, other
  positions listed after (by fret, lowest first). Strings show first position with finger number;
  upper positions are listed as alternates. Piano and mallets have one answer (the key/bar).
- **Concert spelling**: the concert name is the written note transposed by the instrument's interval,
  keeping the accidental direction of the written note (written F♯ on B♭ clarinet → concert E;
  written G♭ → concert F♭ is simplified to E only when the result would need a double accidental or
  F♭/C♭/E♯/B♯). No key signatures in v1: accidentals are always shown on the note.
- **Full range**: every semitone in the full range has at least one fingering. The full range ends
  where standard published fingerings end (e.g. clarinet to C7 written, alto sax altissimo to about
  F♯6 written, trumpet to about E6 written); nothing beyond that is reachable.
- **Clef switching**: each instrument's data has its clefs and the written-pitch boundary where the
  books switch (e.g. cello/bassoon/trombone into tenor clef above about A3/D4), plus a "pin clef"
  toggle. Every instrument that switches clef uses it.
- **Sound**: generated in the browser (Web Audio), so it works offline; the first tap unlocks audio
  on iPhone.
- **Data review**: each instrument's data carries `verifiedBy` and `source` fields; an instrument is
  never hidden. Until `verifiedBy` is filled the instrument shows a small "Not checked yet" note, so
  students know. The builder makes a
  printable check sheet per instrument (every note's chart on one page) for the reviewer to mark up.
  Since 2026-12-20 players review on `review.html`: 21 short packets, one per kind of player, answered
  by tapping and sent from the reviewer's own share sheet or mail app. Shared fingerings are checked
  once; `booklet.html?p=<packet>` is the printed version.
  Since 2026-12-25 `quick.html` puts every chart on one page for the owner, doubtful notes first
  with the reason (`why` and `doubt` in `data/packets.js`).
  A small "Report a wrong fingering" link opens an email to the owner, so mistakes found after
  launch come back.

## Left to the builder

- File layout under `modfinger/`, test layout (`node --test modfinger/test/`), and drawing approach
  (SVG recommended, matching the Playground).
- Exact beginner-range boundaries per instrument, taken from common first-year method books and
  noted in the data file with their source.
- Woodwind key-diagram artwork (drawn as SVG shapes, not images).
- Listing on the home page, sitemap, SUITE.md and README waits for the owner's go-ahead and final
  name; until then it is unlisted (noindex).
