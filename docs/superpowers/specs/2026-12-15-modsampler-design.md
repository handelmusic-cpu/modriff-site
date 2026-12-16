# mõdSämpler: design

Status: approved by the owner on 2026-12-15, in a design conversation (the answers are recorded in
"Decisions" below). The web app is built in this repo under `modsampler/`. The App Store app
is a separate, later project: this document designs it but does not build it.

## Decisions

| Question | Owner's answer |
|---|---|
| What does a first-time visitor do in the first minute? | Start from a sound: the page opens with sounds already loaded, so you can play straight away without a mic. Record and load come second. |
| Where do the first sounds come from? | The same sounds mõdRïff ships (`modriff` repo, `samples/`). Every file there has a row in `samples/SOURCES.csv`, and all of them are VERIFIED. The web app takes only CC0 files plus two the project owner made, so it needs no credits screen. |
| How does the paid app relate to mõdRïff's Sampler Engine add-on? | It doesn't, apart from syncing with mõdRïff over Ableton Link. Two separate products, no unlock between them. |
| A "Send to mõdRïff" button? | Not needed. If one is added later, it sends to the iPhone/iPad/Mac app, not to the web page (the web mõdRïff locks its Sampler). |
| Listed or preview? | Listed now: home page, sitemap, 404 forwarder, SUITE.md, README. |
| How much does the free web page do? | Everything the full app does, apart from multisampled instruments: pads and keyboard, record/load/trim, chop and slice, a pattern sequencer with song chaining, and effects. |
| What does the paid app add? | Nothing in features. The app is for people who want it installed on iPhone, iPad or Mac. |

## The web app: modriff.com/modsampler/

### First minute

The page opens on a 4 by 4 grid of pads, each already holding a sound. Pad 1 is selected, and a
two-octave keyboard under the grid plays the selected pad at every pitch. Tap a pad to hear it.
Tap another pad to select it, and the keyboard plays that one. No permission prompt appears until
you record.

Bank A's factory sounds: Kick, Snare, Hat, Open hat, Clap, Rim, Conga, Shaker, Kalimba, Vibes,
E-piano, Nylon guitar, Tenor sax, Upright bass, Marimba, Pandeiro loop. Bank B starts empty: it is
where chopped slices land by default.

### Views

One page with four views, chosen from the header: **Pads**, **Sound**, **Sequence**, **Mix**. A
transport row (play/stop, tempo, pattern, record) stays visible in every view.

- **Pads.** Two banks of 16 pads (A, B). A pad shows its name, colour and a small waveform. Below
  the pads is the keyboard: touch, mouse, computer keys (A W S E D F T G Y H U J K; Z and X change
  the octave) or a MIDI keyboard. The key that plays the sound at its own pitch is marked.
- **Sound.** The selected pad in detail:
  - A waveform with start and end handles (trim). Slice markers appear while chopping.
  - **Record.** Source is the microphone or this app's own output (resample). "Start when I play"
    waits for sound before it starts. Up to 30 seconds. After a take, leading and trailing silence
    is cut, the peak is normalised to -1 dBFS, and the pitch is detected. If the take is pitched,
    its note becomes the root, so the keyboard plays it in tune.
  - **Load file** (any format the browser can decode, or drag and drop), and **Sounds**: the
    starter library, listed by category.
  - **Normalize**, **Reverse**, **Clear**.
  - **Chop.** By hits (onset detection, with a sensitivity control) or evenly into 2, 4, 8 or 16.
    Slices go onto the other bank from pad 1 (with a confirmation if that bank isn't empty). Slices
    share the original recording and keep their own start and end. "Fit tempo" sets the BPM so the
    sound lasts 1, 2 or 4 bars. "Write a pattern" fills the current pattern with the slices in
    order, so pressing play rebuilds the loop at the new tempo.
  - **Effects per pad:** pitch (±24 semitones), fine tune, root note, level, pan, attack, release,
    filter (off, low-pass, high-pass, band-pass, with cutoff and resonance), play mode (one-shot or
    hold), mono (a new hit cuts the last one), delay send, reverb send.
- **Sequence.** Eight patterns, with the bank switch at the top. Each is 1, 2 or 4 bars of 16th-note steps, with swing. The grid has
  one row for each pad in the current bank and 16 steps a page. Tap a step to turn it on or off.
  With **Rec** on, pads, the keyboard and MIDI write into the pattern as it plays, quantised to the
  nearest step, with their pitch and velocity. A pitched step shows its interval. Click is a
  metronome while recording. **Song** chains patterns in order (for example 1 1 2 3). Play
  switches between looping the pattern and playing the song.
- **Mix.** Master delay (time in note values, feedback, tone), reverb (size, level), a compressor
  (amount) and master volume. Each pad has a level and a mute. This view also holds Save WAV (the
  selected pad's sound, the current pattern as one loop, or the whole song) and project files.

### Keeping work

- The project (pads, patterns, song, mix, tempo) saves itself in this browser as you work, in
  IndexedDB database `modsampler`. Recordings and loaded files are stored there too, as PCM. Factory
  sounds are stored only as a reference to their file. **New project** starts again from the
  factory pads.
- **Save project** writes a `.modsampler` file: the project JSON and every user recording in one
  file. **Open project** reads one back. This moves a project between browsers and devices, and it
  is the format the App Store app opens and saves (see below).
- WAV files are 16-bit stereo at the audio context's rate. The pad export is the trimmed sound as
  it plays, with reverse and level applied, at its root pitch. The pattern and song exports are
  rendered offline through the same effects, so they sound the way the page sounds. A pattern loop
  is exactly the pattern's length, so it loops cleanly. A song adds the delay and reverb tail, up
  to 4 seconds, until it goes quiet.
- Storage names do not collide with the other suite apps: database `modsampler`, localStorage
  `modsampler-*`.

### MIDI

On channel 10, notes 36 to 51 play pads 1 to 16 of the current bank. Notes on other channels play
the keyboard for the selected pad, with velocity. No sysex. MIDI is offered only where the browser
has Web MIDI.

### Sounds shipped with the page

The files are copied byte for byte from the `modriff` repo's `samples/` into `modsampler/sounds/`,
keeping their pack folders. `modsampler/sounds/SOURCES.csv` carries their rows from mõdRïff's
`SOURCES.csv` unchanged. Only CC0 rows and the owner's own rows are taken, so no credit line is
owed. The page's help still names where the recordings come from, as a courtesy. 94 files,
1.2 MB, fetched only when a pad uses them: one note of each pitched instrument (the pad's root is the note named in the file), the
drum and percussion one-shots, six samba loops and a few effects. They are levelled as they decode
(the first 300 ms after the attack brought to the same loudness), because mõdRïff evens its files out
with its own gain tables. The files themselves stay as shipped, so their hashes match SOURCES.csv.

### Look and rules

- The suite's look: the dark tile icon with the rainbow tilde and one white glyph (a waveform cut
  by two trim handles), Outfit, mõd + italic word in the header.
- No emoji in the interface, and no other companies' product names anywhere a user sees.
- No requests to other companies' servers, no analytics, no accounts. The privacy policy already
  covers the web apps (work is kept on the device).
- Plain static files with no build step, like `modloop/`. Reused from mõdLoop: the WAV writer, the
  shape of its microphone handling (a permission request that a later Stop cancels), its MIDI
  input handling, and its stylesheet's controls.

### Code

| File | Job |
|---|---|
| `index.html` | the page and its dialogs |
| `sampler.css` | the look |
| `app.js` | state, views, wiring |
| `engine.js` | the Web Audio graph: pad strips, voices, sends, master; the same code renders WAV offline |
| `dsp.js` | pure: silence trim, normalise, pitch detection, onsets, slices, tempo fit, WAV encode |
| `seq.js` | pure: patterns, swing timing, live-record quantise, song event list |
| `project.js` | pure: the default project, project file pack and unpack |
| `store.js` | IndexedDB |
| `library.js` | the starter sounds and the factory pads |
| `wave.js` | the waveform editor (canvas) |
| `capture.js` | the recording worklet |
| `midi.js` | MIDI input |

Tests: `node --test modsampler/test/` covers the pure modules. `modsampler/test/browser.cjs` drives
the page in Chromium: it plays pads, loads a sound, chops it, sequences a pattern, renders the WAVs
and checks the project survives a reload.

## The App Store app (later, separate project)

- The same features as the web page, multisampled instruments included only if the web page gets
  them too. The owner's rule is that the two do not differ in features.
- Built as a second target in the `modriff` Xcode project, so it shares the C++ engine and the
  Capacitor shell. It has its own bundle ID, App Store record, icon and privacy label.
- Native audio for lower latency, background audio, and Ableton Link so it plays in time with
  mõdRïff and other Link apps. Link is the only connection to mõdRïff. Buying one does not unlock
  the other.
- Opens and saves the same `.modsampler` project files through Files and AirDrop, so a project made
  on the web page carries over.
- The full sample library: every CC0 sound mõdRïff ships, and packs from the `sample-libraries`
  repo once each pack's licence has been recorded the way `samples/SOURCES.csv` records them.
- Price and whether it is free with in-app purchase: not decided.

## Not in this version

- Multisampled instruments (more than one recording across the keyboard).
- Sending a sound to mõdRïff.
- dutdutrecords.com/apps/ lives in another repo: its link to mõdSämpler is a follow-up there.
