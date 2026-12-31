# mõdSëquencer preview

Step sequencer for drums and piano rolls, with tuplets, modMux to mõdSïnth and MIDI out. First version by ChatGPT, December 2026. The page is unlisted (noindex, no link from the site) until v1.0.

## Try it

Run these commands at the root of this repository.

    node tests/modsequencer.cjs
    node tests/modmux.cjs
    node tests/modsinth-input.cjs
    node build/modsequencer-portable.mjs /tmp/modSequencer.html
    python3 -m http.server 8123 --bind 127.0.0.1

Open http://127.0.0.1:8123/modsequencer/ and http://127.0.0.1:8123/modsinth/ in the same browser. The portable HTML runs on its own with the synth embedded. Use Chrome on Mac for the MIDI test.

1. Play the drum exercise. The kick goes through eight eighth notes while the closed hat goes through sixteen sixteenths. Select Repeat and drag up on a hat. Select Offset and move a snare left of the beat with the slider.
2. Set Steps, Rate, Direction and Swing next to a drum lane, or tap S to solo. Swing delays alternate steps from straight (0%) to half a step late (100%). Repeat divides the swung interval. Offset moves a single event by a percentage of a straight step. Solo applies across the project.
3. Draw notes on Piano roll 1. Enable B, C and D with the round buttons. Each reads the same notes, with its own speed, direction, transpose, volume, channel and destination. Endpoints play once per reversal. Use the plus button for up to four rolls. All enabled lanes run, including hidden tabs.
4. In modSinth tap modMux, then return to modSequencer. Set the Output for A to modSinth. Only the focused synth receives those notes. Slide the keyboard between the octave keys and the status text. The left note moves by white keys. Each synth saves its own position.
5. In Routing, connect a dedicated MIDI output. Set individual lanes to MIDI or use All MIDI. On Mac enable a bus in the IAC Driver in Audio MIDI Setup, choose it here and listen to the same bus in the destination. Avoid returning its output to itself. modSampler listens to notes 36 through 51 on channel 10 for its current bank. For consecutive pads set the drum lane Note fields to 36, 37, 38 and so on.
6. Project exports a JSON session or a type 1 standard MIDI file at 960 PPQ over 1, 4, 8 or 16 bars. Each active part with sounded notes gets a track. Chance is sampled once per source note per pass. The last transport seed is reused on export. The bounce starts at zero.

## Tuplets

Choose Tuplet and click an existing note or empty step in Drums or a piano roll. Select 3:2 for three hits across two steps, 5:4 for five across four, or set Hits (2–9) and Steps (1–64) and click Apply. Repeat subdivides a single hit. Tuplet changes the span as well.

Or hold any note, as in mõdKït. A tuplet shows one numbered block a hit. In Draw a tap switches that hit on or off, as in mõdRïff; in Velocity, Pitch, Repeat and Chance a drag edits it alone. Offset and Length move the whole group. The later hits play at 75% of the first until they get a velocity of their own, and so do repeats: mõdRïff's rule (`TAIL` in engine.js). The group must fit inside the pattern and cannot cross another group on its row. Remove tuplet gives back a plain note with what hit 1 had, and any notes under the group. Reverse reads the hits in reverse order, including rests.

At 120 BPM, choose a sixteenth-note lane and 5:4. Rest hit 2 and set hit 3 to +7. The group lasts 500 ms. Listen for attacks at 0, 200, 300 and 400 ms. The same event generator drives internal playback, modMux, MIDI out and file export.

## Integration

Open file accepts the modStep1 and modSeek1 project formats and migrates it in memory. Original files are unchanged. The rhythm adapter reads the modRiff main kit's first six rows by position and its cell velocity, repeat, pitch and probability. Drum rs/hits and pitched len/sub groups import their spans and individual hits, including rests. The built-in drum voices adapt the Digital 1 kit. Bass and melody use absolute note and octave, without harmonic follow. Local import reads modo-seq-autosave only on the same browser origin. JSON also accepts rhythm, savedRhythm, sqState or a kit template. Import is a copy. No source project is overwritten. There is no automatic conversion of auxiliary layers, custom sounds, mix, ornaments or swing.

The suite/mod-mux.js transport uses BroadcastChannel across tabs on the same site and a private MessageChannel in the portable build. Each message carries a finite note lifetime, velocity, pitch, channel, sender and intended onset. There is no cloud service or loopback. Multiple armed tabs will each sound. The same module provides the external Web MIDI output adapter. Select one dedicated output and assign each lane its own channel. For MIDI input in modSinth, tap MIDI and select Omni or a channel. The direct modMux shortcut plays the focused synth independently of this filter. Browser buffers, suspended tabs and CPU overload can affect timing. Late events are skipped to avoid bursts. This is a browser preview. No native app packaging, audio routing, MIDI clock, Ableton Link or AUv3 integration is included.

## How MIDI stays reliable

- **Dates.** An AudioContext's clock moves in buffer-sized jumps. `ModMux.clock` keeps the smallest gap to performance time from the last two seconds and dates every note from that, at both ends of modMux.
- **Stop.** Chrome has no `MIDIOutput.clear()`, so notes already queued (up to 150 ms) still go out. Each gets a note-off at its own time, and Play waits until they are past. The Stop notes button also sends All Notes Off and All Sound Off on every channel.
- **Tempo changes.** A note never lands before a note-off already sent for the same key.
- **Unplugging.** The chosen port comes back by itself. The port and the MIDI timing offset are remembered per computer (`modSequencer.midi`), not in the project.

`node tests/modmux.cjs` covers all four.

## Before release

- Confirm the public name and store availability.
- Try it with real gear: Mac IAC into Live, a hardware synth, two notes of one pitch on one channel, a phone going to the background.
- Bring over mõdRïff's CoreMIDI bridge for the Apple apps: Safari and iOS web views have no Web MIDI, and modMux between tabs does not reach another app.
- Decide whether modMux channels should reach separate mõdSïnth slots. Today it plays the focused one.
- No MIDI clock, Ableton Link or AUv3 yet.
