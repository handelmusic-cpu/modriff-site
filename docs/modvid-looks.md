# mõdVïd update 1: The look

Approved 2026-12-24. Updates 2 (photos, drawing, camera) and 3 (MIDI notes, maths) come after it.

**Why.** Be the best visualizer there is: the pleasure of the old screen savers and player visuals, the
depth of the best current plugins, and an interface anybody can use in one press.

**What**
- Four eras, Vintage, Retro, Modern and Future. One press gives a song scenes, colours and a finish.
- 13 new scenes: Oil Lamp, Kaleido, Meltdown, Starfield, Pipes, Drift Lines, Plasma, Night Drive, Ink, Chrome,
  Swarm, Black Hole, Cathedral.
- Three dials: React, Chaos, Glow. Surprise me, and Back. Everything else sits under More.
- Watch: full screen, drifting between scenes, driven by the song or by the microphone.

**Rules**
- A frame depends on the table, the frame number and the settings, and on nothing else. A seek and an export must
  show what playback showed. Trails are therefore worked out backwards from history, never kept in a buffer.
- Chaos and Glow start at 0 and the finish at Clean, so work saved by 1.0 looks the same.
- Lyrics and titles are drawn after the finish and stay sharp.
- The microphone is asked for only when Microphone is pressed; nothing is recorded or sent.
- No other product is named in anything a user sees.

**Approaches.** Port an existing preset format (instant library, but licences are unclear and the presets need a
feedback buffer, which breaks seeking); rewrite the renderer on the GPU (faster, but every shipped style changes);
or add one shared GPU module beside the current styles (chosen).

**Order.** 1.0 ships first and unchanged. This branch stays out of the app until then.
