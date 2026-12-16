# modriff.com

The public site for [mõdRïff](https://modriff.com): landing page, support, privacy
policy and terms. Plain static HTML and one stylesheet, no build step and nothing
loaded from other companies (the privacy policy says so, keep it true).

```
index.html      landing page
support.html    FAQ and contact
privacy.html    privacy policy (App Store requires its URL)
terms.html      terms of use
play/           the free browser version of the app. Generated: do not edit by hand.
                Made by `npm run publish:web -- ../modriff-site` in the modriff repo.
score/          mõdScore, copied from the Mobile-Notation repo by build/sync-apps.sh.
archive/        earlier versions kept as they were (noindex, own cache names): archive/score-2026-12/ is
                the mõdScore from before the tabs redesign.
piano/          mõdKeys: a piano teacher. Watch a tune, then play it on a real piano;
                it listens through the mic (or a MIDI cable, the screen or computer keys) and
                gives stars. Four levels per tune, every mõdRïff scale, iReal Pro charts.
                Notes fall onto the keys (js/fall.js) or read as sheet music; key colours are
                a rainbow locked to the tune's key, the root in red.
                Your songs: open a MIDI or MusicXML file (.mid, .musicxml, .mxl) and pick a part
                (js/import.js); kept in this browser.
                Play on the screen: the first keys glow, and touching one starts Your turn
                (several fingers at once for chords). The screen keys always count; phones
                and tablets start on This screen, and the keys scroll into view.
                Tests: node --test piano/test/*.test.js
                Hand-written here. Listed on the home page and in the sitemap.
playground/     Music Playground, copied from the General-Music repo by build/sync-apps.sh
                (without its analytics snippet). Do not edit either copy by hand.
viz/            mõdVïz, a music visualization studio: chord frequencies slowed into
                polyrhythms. Copied from the pulse-lab repo's dist/ by build/sync-apps.sh,
                plus what build/viz/ adds to make it a suite app (icon, links, handoffs).
                Do not edit by hand. Test: node build/viz/viz.test.js (see the file).
                Moving here: pulse-lab is on one Mac, out of reach of the cloud sessions that
                do the work, so mõdVïz is now hand-written in this repo, in lab/viz/ (mõdRïff's
                look, speed as pitch ÷ N, a Pulse sound, a mirror room, 64 lanes of up to 1,000
                pulses). Once it has been tried on a phone it replaces viz/, and the pulse-lab
                sync (`build/sync-apps.sh viz`, no longer part of `all`) goes away.
                Tests: VIZ=lab/viz/ node build/viz/viz.test.js; node build/viz/lab.test.js.
lab/            test versions of the apps, to try on a phone before they go live. noindex,
                kept out of robots.txt and the sitemap. lab/score/ is mõdScore from whatever
                branch the Mobile-Notation checkout is on: `build/sync-apps.sh lab-score`.
                It shares the real mõdScore's songs (same origin, same storage), so a lab
                build must not change the song format. Its service worker uses its own
                cache names, or it and score/ would delete each other's offline copy.
suite/          mod-suite.js, the canonical handoff code every app carries a copy of.
                Test: node --test suite/test/
modharp/        mõdHärp: a touch strum instrument (hold a chord, slide across the strings, a rhythm band
                underneath). One hand-written file with its fonts inlined; the source of truth is this file.
modsinth/       mõdSïnth: mõdRïff's synth as a small studio. Up to six synths, each a full mõdSïnth (every
                factory sound, the app's whole knob panel, the roller) or Mega (the first big stacked-saw
                voice, mega.js); a morph pad, a step sequencer that records notes and pad moves, a mixer,
                Web MIDI, and a load governor that thins voices when the device falls behind.
                index.html, studio.js and mega.js are hand-written here; levels.js (one trim per sound)
                is written by modsinth/test/levels.cjs WRITE=1; engine/ (the app's engine, panel
                and its CSS) is copied from the modriff repo by `build/sync-apps.sh modsinth` (do not edit
                engine/ by hand).
                Test: serve the site on 8790, then node modsinth/test/play.test.cjs; CPU share:
                modsinth/test/load.cjs
modsampler/     mõdSämpler: a sampler. 32 pads and a keyboard, starting from sounds copied from
                mõdRïff's CC0 samples (build/modsampler/copy-sounds.py; sounds/SOURCES.csv), record from
                the mic or the page, load files, chop, a pattern sequencer with songs, effects, WAV
                and project files. Hand-written here. Tests: node --test modsampler/test/*.test.mjs,
                and modsampler/test/browser.cjs (see its header). Design: docs/superpowers/specs/.
modvision/      mõdVision music video studio. Static files from audio-visualizer with
                local lyric recognition. See modvision/README.md before syncing.
modloop/        mõdLoop, a live eight-pad audio looper. Direct-link preview, kept off the
                home page and sitemap. Hand-written here. See modloop/README.md for tests.
modriff/ modscore/ modkeys/ modviz/
                short addresses: each forwards to its app (play/, score/, piano/, viz/),
                keeping the #fragment a handoff rides in. 404.html does the same for the
                names typed with capitals or accents (modriff.com/ModViz, /mõdvïz).
assets/         site.css, icons, screenshots, fonts/ (Outfit, the app's typeface, OFL)
CNAME           the custom domain: leave it in place
```

Served by GitHub Pages from `main` / root. DNS (Namecheap): four `A` records for `@`
(185.199.108.153, .109.153, .110.153, .111.153) and `CNAME www` to `handelmusic-cpu.github.io`.

The app itself lives in the `modriff` repo; the App Store listing text and
screenshots are in its `docs/app-store.md`. When the app is live, put its App Store
URL on the button with `id="get-app"` in `index.html`.

## The mõd suite

modriff.com is the home of the mõd web apps (`play/`, `score/`, `playground/`, `piano/`,
`viz/`, `modharp/`, `modsinth/`, `modloop/`, `modsampler/`, `modvision/`), on one origin on purpose: that is what lets them pass songs to each other in the
browser. `SUITE.md` describes the suite and its handoffs. `build/sync-apps.sh` has the
details; run it after a change to mõdScore, Music Playground or mõdVïz.
