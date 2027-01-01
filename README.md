# modriff.com

The public site for [mõdRïff](https://modriff.com): landing page, support, privacy
policy and terms. Plain static HTML and one stylesheet, no build step. Two things come from other
companies, both switched on in `assets/site.js` and both described in `privacy.html` (keep it true):
cookieless visit counts (Cloudflare Web Analytics, every public page but Music Playground) and the
optional email sign-up on the home page (Kit; `thanks.html` is its success page). Nothing else.

```
index.html      landing page
support.html    FAQ and contact
privacy.html    privacy policy (App Store requires its URL)
terms.html      terms of use
devices/        the mõd devices for Live 12. mõdChörds links to the Gumroad shop (shop.modriff.com);
                its demo is assets/video/modchords-demo.mp4.
play/           the free browser version of the app. Generated: do not edit by hand.
                Made by `npm run publish:web -- ../modriff-site` in the modriff repo.
score/          mõdStäff, copied from the Mobile-Notation repo by build/sync-apps.sh.
archive/        earlier versions kept as they were (noindex, own cache names): archive/score-2026-12/ is
                the mõdStäff from before the tabs redesign.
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
                The song map (js/map.js) shows every bar and how well it is known; bars picked on it
                loop, and "Fix bars 3-4" drills the shaky ones from finding the notes to full speed.
                Finger numbers, the backing under one hand, a metronome, a daily three-item plan with
                a streak, new pieces to sight-read (#read), play by ear (#ear), and in free play chord
                names, a sustain pedal and takes saved as MIDI. The logic is js/practice.js.
                Tests: node --test piano/test/*.test.js, and in a browser node piano/test/play.test.cjs
                (see its header).
                Hand-written here. Listed on the home page and in the sitemap.
playground/     Music Playground, copied from the General-Music repo by build/sync-apps.sh
                (without its analytics snippet). Do not edit either copy by hand.
viz/            mõdRatio, a music visualization studio: chord frequencies slowed into
                rhythms you can see and hear. Written in this repo (it was synced from the
                pulse-lab repo until December 2026; build/viz/ still holds its suite icons and
                the handoff receiver it was given then). lab/viz/ now forwards here.
                Tests: node build/viz/viz.test.js; node build/viz/lab.test.js.
lab/            test versions of the apps, to try on a phone before they go live. noindex,
                kept out of robots.txt and the sitemap. lab/score/ is mõdStäff from whatever
                branch the Mobile-Notation checkout is on: `build/sync-apps.sh lab-score`.
                It shares the real mõdStäff's songs (same origin, same storage), so a lab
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
modkit/         mõdKït: a drum machine and sampler. 16 pads in two banks, a sound editor, a full-screen roll,
                eight clips and a song. Its player is C++ (modriff native/modsynth/kitapi.h) compiled to
                kit.wasm by modriff's build/modkit-wasm.sh; wire.js and kitapi.h change together. Sounds are
                copied by `build/modsampler/copy-sounds.py <modriff> modkit`. Unlisted (noindex) until it ships.
                Built-in grooves (grooves-list.js) are written by modriff's build/grooves.mjs, which gives mõdRïff the same.
                Tests: node --test modkit/test/modkit.test.mjs and modkit/test/browser.cjs (see its header).
modvision/      mõdVision music video studio. Static files from audio-visualizer with
                local lyric recognition. See modvision/README.md before syncing.
modchords/      mõdChörds: a piano whose keys are chords. White keys are the chords of the key, black keys the
                borrowed ones between them; flavours, Flip, a song strip, rhythms, MIDI in and out, MIDI files,
                and Open in mõdStäff. Direct-link preview, kept off the home page and sitemap. Hand-written
                here, except mod-core.js (modSuite's, copied by build/sync-apps.sh modchords); it plays
                through mõdSïnth's engine next door (modsinth/engine/, modsinth/levels.js).
                Tests: node --test modchords/test/chords.test.js; node modchords/test/play.test.cjs (see its header).
modfxy/         mõdFXY: mõdRïff's X/Y effects pad for your own songs and the microphone. Direct-link
                preview, kept off the home page and sitemap. Hand-written here, except engine/
                (build/sync-apps.sh modfxy). Test: node modfxy/test/play.test.cjs (see its header).
modloop/        mõdLoop, a live eight-pad audio looper. Direct-link preview, kept off the
                home page and sitemap. Hand-written here. See modloop/README.md for tests.
modriff/ modstaff/ modkeys/ modratio/, and the old names modscore/ modpulsar/ pulsar/ modviz/
                short addresses: each forwards to its app (play/, score/, piano/, viz/),
                keeping the #fragment a handoff rides in. 404.html does the same for the
                names typed with capitals or accents (modriff.com/ModRatio, /mõdstäff).
assets/         site.css, icons, screenshots, fonts/ (Outfit, the app's typeface, OFL)
CNAME           the custom domain: leave it in place
```

Served by GitHub Pages from `main` / root. DNS (Namecheap): four `A` records for `@`
(185.199.108.153, .109.153, .110.153, .111.153) and `CNAME www` to `handelmusic-cpu.github.io`.

The app itself lives in the `modriff` repo; the App Store listing text and
screenshots are in its `docs/app-store.md`. The iOS App Store page is
https://apps.apple.com/app/id6828620379, on the button with `id="get-app"` in `index.html`.

## What the free pages leave out

The paid mõd apps are copies of these pages, so what the free page holds back is decided in one file,
`assets/web-free.js`, which runs on modriff.com only and never in an app. Its `APPS` table has a line per app:
`on` switches that page's limits off, and `store` is the App Store link to fill in when the app is out. The
sampler, looper, piano and video pages ask `window.ModFree` where their apps ask for the unlock.
Test: `node assets/test/web-free.test.cjs`.

## The mõd suite

modriff.com is the home of the mõd web apps (`play/`, `score/`, `playground/`, `piano/`,
`viz/`, `modharp/`, `modsinth/`, `modloop/`, `modsampler/`, `modfxy/`, `modvision/`), on one origin on purpose: that is what lets them pass songs to each other in the
browser. `SUITE.md` describes the suite and its handoffs. `build/sync-apps.sh` has the
details; run it after a change to mõdStäff, Music Playground or mõdRatio.
