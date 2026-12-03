# mõdKeys play-along: design

Status: draft for the owner's approval, 2026-12-03. Code: `piano/` in this repo.

## Intent, and why

mõdKeys listens to a child play a real (electric) piano and gives feedback. Today
"Your turn" stops and waits for each right note. The owner, who teaches, says that is
the wrong lesson: real music does not wait. If a note is missed, the player keeps
going. The app should keep a steady beat, with an audible click, listen while the
child plays along, and show afterwards what landed and what did not.

The first user is the owner's young son, at home, on an iPad or phone with
Safari, playing a keyboard that is always in tune. Reading and keeping the beat
matter more than perfect scores.

## Goals

1. One **Play along** mode replaces "Your turn" (waits) and "In time" (silent beat).
   "Watch" stays as it is.
2. An **audible click** (count-in, then through the tune) that the microphone does not
   mistake for notes, and that does not hide a note played right on the beat.
3. The app **never waits or stops**. A missed note is marked and the music moves on.
4. **Forgiving octaves**: the right note in any octave counts.
5. **Timing is measured** from when each note is struck (the attack), against the click.
6. **Stars matter little**: only a note very far from its beat loses a star. Rhythm gets
   its own plain-words readout.
7. The **music scrolls** half a line ahead, so the next bars are always already
   on screen.

## Non-goals

- Measuring how long a note is held (release). Attack only, for now.
- A latency calibration screen, adaptive tempo that follows the player, a metronome
  settings page, or any new input type.
- New songs, levels or arrangements. Free play, the shelf and charts are untouched.

## Anti-goals (failure even if it "works")

- The app stops, waits, scolds or interrupts while the child is playing.
- A click, or a stray sound, is counted as a note or costs a star.
- A correct note is marked missed because it was in another octave, or because the
  click covered it.
- It looks or sounds like a generic app: see the suite look in `SUITE.md` (plain
  buttons like the existing `seg` buttons, no gradient text, no emoji tiles).

## What exists today (for the builder)

- `piano/js/listen.js` (`MKListen`): hears strikes by spectral flux (reads about
  150 Hz to 5 kHz), then checks the notes the app expects (`expectChord`). Reports
  `onNote({t, midi})` for one expected note and `onChord({t, ok, found, extras})` for
  two or more. `t` is `performance.now()` at the strike. Recently changed so a note
  that was in the previous moment and still ringing skips the "got louder" test.
- `piano/js/app.js`: `#turn` (waits, `turnPlayed`), `#intime` (beat clock `S.start`,
  count-in, window ±0.25 beat, `timePlayed`, `timeChord`, silent `#beatdot`),
  `finish`/`celebrate`, `S.moms = MK.moments(...)` (each: `t` in beats, `midis`,
  `refs` = hand + note index).
- `piano/js/music.js`: `matchMic` (right letter, written octave ±1), `timing`
  (on ≤ 1/8 beat, early/late ≤ 1/4, else miss), `stars` (the owner's rule: 0 misses 5,
  1 miss 4, ≤ 4 misses 3, half or more first-try 2, else 1).
- `piano/js/staff.js` (`MKStaff`): draws one line of up to 4 bars (2 on a phone) and
  swaps to the next line when the player reaches it; notes can be marked
  (`mk-now`, `mk-done`, `mk-early`, `mk-late`, `mk-miss`).
- Tests: `node --test piano/test/*.test.js` (pure music code only). Nothing tests
  the microphone engine inside the repo.

## Constraints

- Static site, plain scripts, no build step, nothing loaded from other companies
  (the privacy page says so). Old-iPad Safari must work. Match the existing code
  style (`var`, no modules).
- Microphone only hears the speaker and the piano; the click comes out of the
  same device the mic is on, so it will be heard.
- Each fixed timing constant (latency, windows) lives in one named place so it
  can be tuned after the owner tries it on the real piano.

## Approaches considered

**How the click stays out of the way of the mic**
1. Ignore the mic around each click. Simple, but a note played on the beat is
   dropped, and the beat is where timing is measured. Rejected.
2. **Keep the click out of the piano's range. Chosen by the owner.** The click is a
   short, high wood-block tick; the engine reads only a range below it. Hammer
   strikes still show clearly in that range, the click does not, and on-beat notes
   are heard. Cost: the click is thin and high, not a deep thud.
3. Subtract the click from what the mic hears. Most exact, depends on the speaker
   and the room, fragile. Rejected.

**How playing is judged**
- Chosen: a beat clock; each note in the music owns a window around its beat; a
  strike goes to the nearest open one. (This is how "In time" already works.)
- Rejected: record everything, align afterwards. No live marks, harder to be forgiving.

**How the music scrolls** (the owner's wording: scroll while bars 3 and 4 are
played so the next bars are already there)
- Chosen: **half-line steps.** The view always shows the bars being played and the
  next ones; when the player reaches the second half, the view slides by half.
- Rejected: continuous scrolling with a fixed playhead (constant motion is hard for a
  child to read); a second line below the first (needs more screen height than a
  phone has).

## Design

### 1. Play along

One button, "Play along", replaces `#turn` and `#intime`. It starts a count-in of one
bar with an audible click (accent on the first beat; same count rule as today's
"In time", including 6/8), then plays through the tune with the click continuing.
The click keeps its own tempo (speed buttons Full / A bit slower / Slow still set
it; slow is the beginner's help that waiting used to be). The app does not follow the
player's tempo. A plain **Click** on/off button (like the other `seg` buttons, saved in
`prefs`) turns the click off after the count-in; the count-in is always audible.

While playing, the on-screen keyboard still lights the notes wanted now (`kb.want`).
The status line says only the count-in numbers and "Play!"; no messages during play.
The mode ends by itself one beat after the last window closes, then shows the
finish card. Stop works as today. Input can be the mic, a MIDI cable or the screen;
all three go through the same rules below. (Octave leniency applies to the mic only.
MIDI and screen notes are exact.)

If the mic has heard no strike at all by the end of the first bar after the count-in,
say once, softly, "I can't hear the piano yet. Is the volume up?", and keep going.

### 2. The click and the mic

- The click is scheduled on the Web Audio clock (look-ahead scheduling), not with
  timers, so it stays steady.
- The click is a short tick (about 15 to 25 ms) whose energy sits above everything
  the engine reads. The engine's reading ceiling comes down from 5 kHz as far as the
  tests below require (high partials of notes above about C6 are not needed for
  this app's tunes). The first beat of each bar is accented (louder or higher, still
  above the reading range).
- Beat clock and latency: the beat the player hears is the scheduled click time plus
  output latency (`ctx.outputLatency` plus `baseLatency` where Safari provides
  them, else one default constant). Strike time `t` from the engine is compared to
  that. The rig (below) measures the engine's own detection delay so it can be
  subtracted. One named constant holds the remaining unknown (mic and speaker of the
  real device); no calibration screen.

### 3. Matching and error logic

For a strike heard at beat `b` (minus latency) and a note of the music written at
beat `m.t`, `d = b - m.t`:

| `|d|` | result | star effect |
|---|---|---|
| ≤ 1/8 beat | on time | none |
| 1/8 to 1/2 beat | early or late, still a hit | none |
| beyond 1/2 beat | not matched; the note is missed | counts as a miss |

A note's window therefore opens 1/2 beat before its written beat and closes 1/2 beat after it.

- The expectation given to the engine at every moment is the **open moment nearest to
  the beat clock** (an open moment is one with notes still unplayed whose window has
  not closed). The app updates it every frame, so the engine captures the right set
  at the instant of a strike.
- A moment's notes are tracked **one by one**. Each note the engine finds (`found[i].ok`,
  or the single note's pitch class) becomes a hit and is marked on the staff (`mk-done`
  on time, `mk-early` or `mk-late` otherwise). Further strikes inside the window can
  still fill in the remaining notes (hands that are a little apart).
- When a moment's window closes (`m.t + 1/2 beat`), notes still open are marked
  `mk-miss`. Nothing else happens.
- A strike that fits no open note (wrong note, extra note, click leak, noise) is
  **ignored**: not marked, not counted. The mic is imperfect, and a false positive
  must never cost a child a star.
- No wobble, no "Try ...", no hints, no stopping: those go away with the waiting mode.

### 4. Octaves

For the mic, a note counts as right if its letter is heard in **any octave**. The
engine's chord check (`analyseChord`) tries each expected note at its written pitch
and one or more octaves either side (within the keyboard range the engine reads, MIDI
33 to 96); `MK.matchMic` accepts any difference that is a multiple of 12. The
"fundamental must be a real peak" rule for notes from C4 up applies to whichever octave
passed. The existing repeated-note rule (a note that was just wanted and is still
ringing skips the "got louder" test) stays.

### 5. Stars and the rhythm readout

- Stars keep the owner's rule through `MK.stars`, now fed per note: `misses` is the
  number of notes missed (as in section 3), `total` the number of notes, `firstTry`
  the notes hit. Old saved stars stay (best is kept).
- The finish card keeps its lines ("Every note right.", "n slips, and you kept going.")
  and adds one **rhythm line**, computed only from hit notes (skipped under 4 hits):
  at least 80% on time, "Rhythm: steady"; otherwise median offset at least +0.1 beat,
  "a bit behind the beat"; at most -0.1, "a bit ahead of the beat"; else "uneven".
  It never changes the stars.

### 6. Scrolling

- The tune is laid out as one continuous strip of bars (clef and key at the left),
  bars sized by how many notes they hold, as today. The viewport shows as many bars as
  fit today's line (up to 4, 2 on a phone). That is a **view**; the **half step** is
  half of it, on a bar line.
- While the current moment is in the first half of the view nothing moves. When it
  reaches the second half the strip slides one half step, so the second half becomes
  the first and the next bars appear on the right. The slide starts about one beat
  before the bar line (the eye should never chase it) and takes about 400 ms.
  With `prefers-reduced-motion` it jumps instead, at the same moment.
- The last half has no next bars; it just stays.
- Watch mode scrolls the same way, driven by the app's own playback.
- Marks live on notes in the strip, so they never need re-applying after a slide.
  `staff.show`, `staff.reset` and `staff.follow` keep working for other callers (the
  finish card's "again").
- Long pieces must still draw quickly on an old iPad. If one wide drawing is too slow,
  draw the strip in chunks of bars, but the view must never show a blank.

## Testing and acceptance

**In `node --test` (pure code, added to `piano/test/music.test.js`):** the timing
table (boundaries at 1/8 and 1/2 beat), nearest-open-moment matching, per-note hit and
miss bookkeeping, `matchMic` in any octave, `stars` fed per note, the rhythm line's
rules, the half-step scroll rule (which view for which bar).

**Microphone rig (manual, outside `node --test`):** a Playwright and Chromium script
and page committed under `piano/test/rig/`, with a fake mic fed real Salamander
samples and the click through the same stream. Run it before and after every change to
`listen.js` or the click. Acceptance:
1. No false strikes: 16 silent bars of click at 60, 90 and 120 BPM and at a click level
   as loud as a mezzo-forte note give **zero** reported notes.
2. Notes on the beat are still heard: bass plus melody struck exactly on the click give
   the same results as without the click (all 12 baseline pairs ok, in 3 runs out of 3).
3. Repeated-bass sequences (500, 800, 1200 ms) are all ok, as measured on 2026-12-03.
4. Octaves: each of those pairs also passes with either or both notes played an octave
   up or down.
5. Timing: the engine's reported strike time is within 40 ms of the true strike time in
   the rig, and the typical error is recorded in the code comment next to the latency
   constant.

**Real device (owner):** the owner tries one tune on the real piano and reports. The
constants in one place are the tuning knobs.

## Calls I made (owner, please check)

- Windows: on time 1/8 beat, hit up to 1/2 beat, then missed.
- Stray or wrong notes are ignored, never counted against the player.
- Stars use the old rule, per note, and a hit within half a beat never loses one.
- Rhythm wording and thresholds (80%, 0.1 beat).
- Count-in is one bar and is always audible; the Click button controls the rest.
- The "can't hear the piano" nudge.
- The click is a high tick above the engine's range; a thin sound is the price.
- Octave leniency is for the mic only, any octave.
- The old "Your turn" and "In time" modes are removed, not hidden.

## Left to the builder

Click scheduling mechanics, the click's exact pitch and envelope (within the
acceptance tests), the engine's new reading ceiling, how the strip is drawn and
chunked, file and function names, CSS, the exact finish-card layout.
