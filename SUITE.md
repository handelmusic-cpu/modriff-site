# The mõd apps

| App | What it's for | Web | Source |
|---|---|---|---|
| mõd*Rïff* | play it: groovebox, every part in key | `/play/` (+ iPhone, iPad, Mac) | `modriff` repo |
| mõd*Stäff* | write it down: notation | `/score/` | `Mobile-Notation` repo |
| Music Playground | teach it: games for music class | `/playground/` | `General-Music` repo |
| mõd*Keys* | learn it: a piano teacher that listens | `/piano/` | `modriff-site` repo, `piano/`; design in `General-Music` `docs/superpowers/specs/` |
| mõd*Ratio* | see it: chord frequencies slowed into polyrhythms, 3D views, video clips | `/viz/` (also `/modratio/`, and the old `/modpulsar/`, `/pulsar/`, `/modviz/`; iPhone, iPad, Mac app: `modriff` `ios/apps/modpulsar`, `viz/native.js`) | `modriff-site` `viz/` (written there since December 2026; was the `pulse-lab` repo) |
| mõd*Härp* | strum it: hold a chord, slide across the strings, a band plays along | `/modharp/` | `modriff-site` repo, `modharp/` |
| mõd*Sïnth* | shape it: up to six of mõdRïff's synths (or Mega) with the full panel, a morph pad, a step sequencer and a mixer | `/modsinth/` | page: `modriff-site` repo, `modsinth/` (`studio.js`, `mega.js`); engine: `modriff` repo `modsynth/`, copied by `build/sync-apps.sh modsinth` |
| mõd*Loop* | record and overdub live audio on eight pads | `/modloop/` | `modriff-site` repo, `modloop/` |
| mõd*Sämpler* | sample it: pads and a keyboard, record, chop, sequence, effects | `/modsampler/` | `modriff-site` repo, `modsampler/`; design in `docs/superpowers/specs/2026-12-15-modsampler-design.md` |
| mõd*Sëquencer* | sequence it: drum lanes and piano rolls, each at its own speed and direction, tuplets, MIDI out | `/modsequencer/` (unlisted preview) | `modriff-site` repo, `modsequencer/`; notes to mõdSïnth over `suite/mod-mux.js` (modMux) |
| mõd*FXY* | play effects: mõdRïff's X/Y effects pad on your own songs and the microphone | `/modfxy/` (unlisted preview) | `modriff-site` repo, `modfxy/`; effects: `modriff` repo `index.html`, cut out by `build/sync-apps.sh modfxy` |
| mõd*Chörds* | find chords: a piano whose keys are the chords of your key, and the borrowed ones between them | `/modchords/` (unlisted preview) | `modriff-site` repo, `modchords/`; theory: `modSuite` repo `packages/mod-core`, copied by `build/sync-apps.sh modchords`; sound: `modsinth/engine/` |
| mõd*Vision* | Turn audio into music videos with timed lyrics | `/modvision/` | `audio-visualizer` repo with self-hosted lyric recognition here |

## What makes them one suite today

- **One home.** All the web apps are served from modriff.com, so they share one browser
  origin. dutdutrecords.com/apps/ links here. Each app also answers at its name:
  modriff.com/modriff, /modstaff, /modkeys, /modratio forward to `/play/`, `/score/`, `/piano/`,
  `/viz/`, and so do the old names' addresses: /modscore (mõdStäff was mõdScore until 2026-12-22) and /modpulsar,
  /pulsar, /modviz (mõdRatio was mõdPülsär until 2026-12-22 and mõdVïz until 2026-12-16; its ids, `viz` and
  `modviz`, did not change) with the fragment intact, so a handoff link works at either address.
- **One look.** Names are mõd + an italic word. The icon is the mõdRïff tile: dark rounded
  square (`#0b0d18`), the rainbow tilde, one white glyph (ring, whole note, tone bars, and
  for mõdRatio a 3:2 Lissajous figure, drawn by `build/viz/make-icons.js`; a harp for mõdHärp,
  piano keys for mõdKeys, their `icon.svg` beside them). The
  rainbow is the seven part colours, `#ff5a5f #ff9a3c #ffd23f #5fdc6a #2ad4c8 #3a9bff #b46bff`.
- **Links both ways.** Each app points at the others. Every app at a modriff.com address is on the
  home page and on dutdutrecords.com/apps/; only `lab/` stays unlisted. mõdLoop is the one exception
  for now: a direct-link preview (noindex) until the owner says to list it. Links to mõdRatio from
  mõdStäff and Music Playground wait on their repos, as does mõdSämpler's entry on dutdutrecords.com/apps/
  (that site is another repo).
- **Same promise.** No accounts, no analytics, nothing loaded from other companies, work
  kept on the device (privacy.html says so for every app on the site).

## Integration

### How a handoff works (built)

One app opens another with the work in the link's fragment:

    https://modriff.com/score/#mod=1&kind=midi&from=playground&title=My%20tune&data=<base64url>

- `kind` is `midi` (data: the `.mid` bytes), `musicxml` (data: the UTF-8 text), or one of
  the two below whose data is a small UTF-8 JSON object (`ModSuite.url` takes the object,
  `ModSuite.receive` gives it back parsed).
- `pitchset`, a chord or scale: `{"set":"minor7","root":"Eb","tuning":"pure"}`
  - `set` is a pitch set id. mõdRatio's `pitch-sets.js` and mod-core's pitch sets share them:
    `major minor diminished augmented sus2 sus4 power sixth minor6 major7 minor7 harmonic7`
    (the dominant 7th, its 7th tuned 7:4) `dominant7sus4 halfDiminished7 diminished7
    minorMajor7 add9 minorAdd9 major9 minor9 dominant9 dominant13`, the modes
    `majorScale dorian phrygian lydian mixolydian minorScale locrian harmonicMinor
    melodicMinor`, `majorPentatonic minorPentatonic majorBlues minorBlues wholeTone
    halfWhole wholeHalf`.
  - Or, for anything else, the notes: `semitones` above the root (root included, past 12
    for upper extensions: `[0,3,7,10,20]`) or whole-number `ratios`, lowest first
    (`[10,12,15,18]`), with `name`, the chord symbol's suffix to show (`m7♭13`). mõdRatio uses
    the named set when the notes match one, and tunes other semitones to 5-limit just
    ratios (♭7 = 9:5, ♭13 = 8:5 up an octave).
  - `root`: `C`, `F#`, `Bb` (`♯` `♭` too) or a pitch class 0–11. mõdRatio's roots are
    C D♭ D E♭ E F F♯ G A♭ A B♭ B, so C♯ opens as D♭.
  - `tuning`: `pure` (the default) or `equal`.
- `rhythm`, polyrhythm lanes: `{"lanes":[3,4],"bpm":120,"beats":4}`
  - `lanes`: pulses per cycle, one number a lane (1–64 each, up to 30 lanes).
  - `bpm`, `beats`: one cycle lasts `beats` beats at `bpm`. Without `beats` it's lane 2's
    count (lane 1's when there is one lane), so lane 2 pulses at `bpm`: mõdRatio's own
    convention. mõdRatio's tempo runs 35–220 for that pulse; outside that it clamps.
  - Optionally a pitch set as above (`set` or `semitones`/`ratios`, `root`): the notes the
    strikes play.
- The fragment never reaches a server, so a song stays on the device. The same link works
  from the iPhone app, which can't see the browser's storage: it just opens Safari.
- The receiving app imports it as a new song, says where it came from, and clears the
  fragment so a reload doesn't import it twice.
- Sending is synchronous, straight from the click: Safari blocks a tab opened after an await.

The code is `suite/mod-suite.js` (`ModSuite.url / send / receive`, plus a small MIDI writer
and `noteNumber`). mõdStäff and Music Playground carry identical copies as `js/suite.js`,
mõdRatio as `suite.js`; mõdRïff inlines the send half (`_modSuiteUrl`). Change the canonical
copy, then copy it: `build/sync-apps.sh` installs it into every app it copies here (and says
when an app's own copy differed, so its repo can take the new one). Tests:
`node --test suite/test/` (the format), `node build/viz/viz.test.js` (mõdRatio opening links).

### Flows

| From | To | What | Where |
|---|---|---|---|
| mõdRïff | mõdStäff | the chart's chords, in the song's key | Song > File > Open in mõdStäff (v2.0g) |
| mõdRïff | mõdStäff | a Bounce take, one staff a part, drums as a Drum Set staff, starting on a bar line | the toast when a Bounce with MIDI ends (v2.0h, v2.3) |
| mõdStäff | mõdRïff | the part being edited, into the melody roll (16th steps, up to 64, Follow off) | Songs > More mõd apps > Open this part in mõdRïff |
| Music Playground | mõdStäff | the Song Maker tune, each square an eighth note | Song Maker > Open in mõdStäff |
| mõdRïff | mõdRatio | the chord playing now, as a `pitchset` (root and semitones, named set when it is one), opening on it in Chord frequencies | not built yet: mõdRatio receives it; mõdRïff's send side is next |
| mõdRïff | mõdRatio | the groove's polyrhythm as a `rhythm` (lanes, tempo, the bar as the cycle) with the chord for the strikes | not built yet: mõdRatio receives it; mõdRïff's send side is next |
| mõdChörds | mõdStäff | the song's chords in the chosen rhythm, as MIDI with its key signature | Export > Open in mõdStäff |
| any page | mõdRatio | a link with a `pitchset` or `rhythm` fragment (a lesson, a post) | `/viz/#mod=1&kind=…` |

Every MIDI mõdRïff writes (chart and Bounce) carries a key signature: the major scale that
holds the most of the mode's notes, marked minor for a minor key. mõdStäff's MIDI import
reads it and spells notes in that key, and names parts after their tracks. A drum track
(channel 10) becomes a Drum Set part in the common drum key (hi-hat with foot D4, bass F4,
floor tom A4, snare C5, tom 2 D5, tom 1 E5, ride F5, hi-hat G5, crash 1 A5, crash 2 B5,
cymbals x-headed, stems up; `GM_TO_DRUM_POS` in mõdStäff's core.js),
which plays by staff position and exports back as the same GM drums. The copy of a Bounce
sent to mõdStäff is moved onto the bar grid of mõdRïff's master clock (`_recBarShiftMs`);
the saved .mid is the take as recorded. mõdRïff reads MIDI with `_smfNotes` and takes a
handed-over part through the same path as a pasted tab (`tabToMelodyGrid`), with Undo.

The flows are tested in `modriff/tests/suite/handoff.test.js` and end to end by hand on a
local copy of this site (see the commits that added them).

### Later

- A shared `mod-suite` IndexedDB store for work too big for a link (a long Bounce says to
  save the .mid instead today), and one "Library" listing songs from all three apps.
- mõdStäff drum parts into mõdRïff's drum grid (the other way round from what is built).
- Chords from mõdStäff into mõdRïff's chart (chord symbols, not just the notes).
- mõdRatio back to the others: its pitch set into mõdRïff's chart, its lanes as a drum pattern.
- The web apps take pitch sets, chord parsing and spelling from mod-core (`modSuite`
  `packages/mod-core/mod-core.js`, which already holds mõdRatio's pitch sets with the same ids)
  instead of their own copies: ROADMAP item 9.

Storage keys must not collide: mõdRïff uses `modo-*` (and never renames them), mõdStäff
`mn_*` and the `modscore` database, Music Playground `mp_*`; mõdRatio stores nothing, mõdChörds `modchords-v1`, mõdSämpler uses the `modsampler` database and `modsampler-*` keys; new shared data goes under `mod-suite` only.
