# mõdFïnger Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A standalone, offline fingering-chart web app in `modfinger/` covering every instrument the spec lists, with a printable check sheet per instrument.

**Architecture:** Plain static HTML/JS, no build step. Small UMD-style files share one namespace `MF` (`window.MF` in the browser, `module.exports` in Node). Woodwind fingerings are literal tables (key lists per note); brass, strings, fretted, keyboard, mallet and harp charts are produced by small rule functions from plain data (open partials, tunings, ranges), so a reviewer reads the rule once and checks the output on the check sheet. Drawing is SVG.

**Tech Stack:** HTML, CSS, vanilla JS (ES5-compatible style like the Playground), Web Audio, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-17-modfinger-design.md`

## Global Constraints

- Nothing loaded from other companies; no third-party scripts, fonts or images.
- Clef outlines are copied from `playground/js/clefs.js` (Bravura, SIL OFL); `playground/` is not edited. Alto/tenor (C) clef outline from Bravura (via the vendored VexFlow glyph table in `score/lib/vexflow.js`), credited the same way.
- Unlisted: `<meta name="robots" content="noindex">`; home page, sitemap, SUITE.md and README untouched.
- Every instrument has `source` filled and `verifiedBy: ""`; unchecked instruments show "Not checked yet".
- Every semitone of each instrument's full range has at least one fingering; nothing beyond full range is reachable.
- Beginner shows only the primary fingering; Full range shows alternates and marks notes outside the beginner range.
- Concert spelling: transpose keeping the written accidental direction; simplify only when the result needs a double accidental or F♭/C♭/E♯/B♯.
- Tests: `node --test modfinger/test/`.
- Commits on `claude/modfinger-design` by path, message ending `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; push after each commit.

## Review Focus

- Enharmonic input (G♭ vs F♯, E♯, C♭): woodwind/brass lookups by pitch must give the same chart; strings/harp must follow the spelling (low 3 vs high 2; D♭ pedal vs C♯ pedal). Tested in Task 1 and Task 4.
- Range edges: stepping ▲ at the top of full range or ▼ at the bottom must not move; toggling Full → Beginner with the note outside beginner range snaps it to the nearest beginner note. Tested in Task 6 (`clampToRange`).
- Clef switching at boundaries and pinned clef far from its range (ledger lines up to 5+). Tested in Task 2.
- Octave-transposing instruments' concert line ("sounds an octave lower/higher", "two octaves higher"). Tested in Task 1.
- Remembered instrument id that no longer exists in localStorage → fall back to the first instrument. Handled in Task 6.

---

### Task 1: Note theory (`modfinger/js/theory.js`)

**Files:** Create `modfinger/js/theory.js`; Test `modfinger/test/theory.test.js`

**Interfaces — Produces (on `MF.theory`):**
- `parse(name) -> {letter:'C'..'B', acc:-1|0|1, octave:int, midi:int, step:int}` (name like `F#4`, `Bb3`, `E4`; `step = octave*7 + letterIndex`)
- `name(n) -> string` ASCII (`F#4`), `pretty(n) -> string` (`F♯4`)
- `fromMidiSharp(midi) -> note`
- `transpose(n, semitones) -> note` with the spec's spelling rule
- `stepBy(n, ±1) -> note` (natural, next staff step), `withAcc(n, acc) -> note`
- `concertLabel(instrument, writtenNote) -> {text, same:boolean, octaveNote:string}`

- [ ] Tests: `parse('Bb3').midi === 58`; `transpose(parse('F#4'),-2)` → `E4`; `transpose(parse('Gb4'),-2)` → `E4` (F♭ simplified); `transpose(parse('C4'),-2)` → `Bb3`; `transpose(parse('C4'),-9)` → `Eb3` (alto sax); `concertLabel(guitar,'E3').octaveNote === 'sounds an octave lower'`.
- [ ] Implement, run tests, commit.

### Task 2: Clefs and staff layout (`modfinger/js/clefs.js`, `modfinger/js/staff.js`)

**Interfaces — Produces:** `MF.clefs[key] = {d, top, bottom, left, right, line, refStep}` for `treble|bass|alto|tenor` (`line` = staff line 1..5 from bottom the outline origin sits on; `refStep` = staff step of that line's pitch: G4, F3, C4, C4). `MF.staff.layout(note, clef) -> {pos, ledgers:[pos...], stemUp}` where `pos` = half-spaces above the bottom line (0 = bottom line, 8 = top line). `MF.staff.svg(note, clef, opts) -> SVGElement`. `MF.staff.pickClef(instrument, note, pinned) -> clef`.

- [ ] Tests: treble E4 → pos 0, no ledgers; treble C4 → pos -2, ledgers [-2]; treble A5 → pos 10, ledgers [10]; B4 treble → stemUp false (middle line stems down); bass C4 → pos 10; alto C4 → pos 4; tenor C4 → pos 6; cello `pickClef` D4 → tenor, C4 → bass, pinned bass with D5 → bass.
- [ ] Implement (C clef outline converted from Bravura `cClef`, 360 units per staff space, Y flipped), run tests, commit.

### Task 3: Instrument registry + woodwind data

**Files:** `modfinger/js/instruments.js`, `modfinger/js/data/woodwinds.js`; Test `modfinger/test/data.test.js`

**Interfaces — Produces:** `MF.register(def)`, `MF.instruments` (ordered array), `MF.byId(id)`, `MF.FAMILIES`, `MF.fingerings(inst, note) -> [{kind, ..., label?}]` (first = primary), `MF.inRange(inst, note, 'beginner'|'full')`, `MF.notesInRange(inst, mode) -> note[]` (sharp spelling, chromatic).
Instrument def: `{id, name, family, transpose, octaveNote, clefs:[{clef, from?, to?}], range:{beginner:[lo,hi], full:[lo,hi]}, chart, keys?, table? | rule(note)->[...], source, verifiedBy:'' , notes?}`.
Woodwind fingering: `{kind:'keys', chart:'flute'|'clarinet'|'sax'|'oboe'|'bassoon', keys:[...names], label?}`; key names exactly as the reference charts (see `woodwinds.js` legend).

- [ ] Tests (generic, loop over all instruments): every chromatic note of full range has ≥1 fingering; beginner ⊆ full; every woodwind key name exists in that chart's key layout; flute `A4` primary keys = `T 1 2 Eb`; clarinet `B4` = `R T 1 2 3 LE 4 5 6`; alto sax `D5` = `O 1 2 3 4 5 6`; bassoon `G3` = `W H 2 3 LEb 4 5 6`; oboe `D5` = `H 2 3 4 5 6`.
- [ ] Implement data from The Woodwind Fingering Guide basic charts (bassoon cross-checked with IDRS), run, commit.

### Task 4: Brass, strings, fretted, keyboard, mallets, harp data

**Files:** `modfinger/js/data/brass.js`, `strings.js`, `fretted.js`, `keyboards.js`; tests appended to `data.test.js`.

- Brass rule: open partials per instrument (written), valve combos by semitones below a partial (`0,2,1,12,23,13,123`; 4th valve `4`=5, `24`=6, `14`=7, `124`=8, `234`=9, `134`=10, `1234`=11); primary from the instrument's explicit `primary` table (literal, reviewable) with computed alternates. Trombone positions 1–7 per partial; bass trombone with F trigger (`T1`…`T6`). Instruments that come both ways get two charts, like bass trombone's trigger pair: piccolo trumpet, baritone/euphonium (treble and bass clef) and tuba each as `-3v` and `-4v`. The 4-valve chart teaches `4` for `13` and `24` for `123` (3-valve fingering as the alternate) and extends the low range to `1234`; the 3-valve chart never uses valve 4.
- Strings rule: violin/viola by letter positions (1st position low/high finger names), cello and bass by hand frames; spelled-note aware.
- Fretted: tuning + frets; first-position primary, other positions by fret.
- Keyboard/mallets: key/bar; harp: string letter + pedal (flat/natural/sharp) with enharmonic alternate.

- [ ] Tests: trumpet `E4` primary `12` alt `3`; euphonium-bc-4v `F2` = `4` alt `13`, euphonium-bc-3v `F2` = `13` only; tuba-4v `B0` = `1234`; no 3-valve chart uses valve 4; trumpet `F#3` = `123`; trombone `F4` = `1`, `B3` = `4`; bass trombone (trigger) `C2` = `T6`; horn `F3` = `1`; tuba `E1` = `123`; violin `F4` → string D, finger "low 2"; violin `F#4` → D, "high 2"; violin `Gb4` → D, "low 3"; cello `F#3` on D string finger 3; guitar `B3` → string 2 fret 0; ukulele `G4` → string 4 fret 0; harp `C#4` → C string sharp, alt D♭ (D string flat); piano `C4` key C4.
- [ ] Implement, run, commit.

### Task 5: Chart drawings (`modfinger/js/charts.js`)

`MF.charts.render(inst, fingering) -> SVGElement` for each `kind`/`chart`: woodwind key diagrams (flute, clarinet, sax, oboe, bassoon layouts: circles for tone holes, rounded keys for others, closed = filled), valves, slide position, fingerboard (string + finger), fretboard, keyboard highlight (piano and mallets), harp pedals.
- [ ] Test: every key in each layout has coordinates; `render` returns an `<svg>` string for one note of every instrument without throwing (string output via `MF.charts.svgString`).
- [ ] Implement, run, commit.

### Task 6: App UI + audio (`modfinger/index.html`, `css/app.css`, `js/audio.js`, `js/app.js`)

Picker grouped by family (remembered in `localStorage['modfinger.instrument']`, falls back to first), Beginner|Full toggle, staff with drag/▲▼/♯♮♭/arrow keys, Written/Concert lines, ▶ play (sine/square toggle, ~1 s with fade, unlock on first tap), chart + alternates row (Full only), "Not checked yet" note, "Report a wrong fingering" mailto link, link to check sheet. `MF.app.clampToRange(inst, note, mode)` tested.
- [ ] Test `clampToRange`; implement; verify in browser; commit.

### Task 7: Printable check sheet (`modfinger/check.html`, `js/check.js`)

`check.html?i=<id>` (index of all instruments without `i`): every note of the full range in a grid, each cell: staff with note, written/concert names, primary chart, alternates small, beginner marker, a blank "OK / fix" box. `@media print` fits one instrument per page (A4/Letter, small cells).
- [ ] Verify print preview in browser; commit; push; `git status -sb` shows 0/0.
