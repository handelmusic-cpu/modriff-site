# mõdLoop

Direct-link preview at [modriff.com/modloop/](https://modriff.com/modloop/). Plain static files, served over HTTPS or localhost. No build step. Tap **Play demo** for four synthesized parts. It opens audio without requesting the microphone.

## Try a percussion set

1. Plug in headphones. Set BPM, choose **2 bars**, and turn on **Click**.
2. Tap **Percussion**. Allow the microphone. Play after the four-beat count. The first pass closes and repeats automatically.
3. Tap the playing ring for one overdub. Tap again before it ends to discard the new layer, or use **Undo** after it closes. Try **1 bar** on Shaker over the two-bar part.
4. In the slider menu, choose **Click left · Music right**. Check each side on headphones before sending the right channel to the PA. Use **Input offset** to compensate for a measured round-trip delay.
5. For a paired pedal in a browser with MIDI input, choose **Connect MIDI**, an action, then **Learn**. Press and release a momentary switch. Note On or CC 64–127 triggers once. Note Off or CC 0–63 rearms the switch.
6. **Stop all** releases the microphone. **Save WAV** renders one cycle of the longest audible part as 16-bit mono PCM at the context sample rate. Stopped parts are included. Mute or solo to choose the parts. Save before leaving, as the tab holds the only copy of the session.

## Implementation

- `engine.js` handles the transport, pad state, capture, mixing and output routing. The bar length is an integer number of frames. Scheduling, transitions and audio share one clock inside `worklet.js`. All loops are 1, 2, 4, 8 or 16 bars of 4/4. Set tempo before recording. The clock stays fixed until the transport stops and all tracks are empty.
- `app.js` owns input permission, the audio graph and the commands shared by touch, keyboard and MIDI. Only microphone input enters the recorder. There is no live input monitoring. Use wired headphones to prevent acoustic bleed.
- `pads.js` draws measured envelope peaks and phase. `audio.js` synthesizes the demo and renders the mix. `midi.js` binds notes and CCs. The only stored values are `modloop-route` and `modloop-midi`.
- The browser clock is local. The next integration step is to drive quantized actions from the native host's tempo and beat phase, using the same session as mõdRïff. There is no native Link, background playback guarantee, multichannel device selection or cross-device remote in this preview.

## Checks

From the website root run `node --test modloop/test/engine.test.mjs` for deterministic PCM and clock tests.

Start `python3 -m http.server 8777 --bind 127.0.0.1` from the same directory. In another terminal run `node modloop/test/browser.cjs`. It uses Chrome with synthetic input, CDP touch and a simulated MIDI port. Set `PLAYWRIGHT` to the path of playwright-core if it is outside the sibling mõdRïff checkout. An optional first argument selects a different page URL, including the trailing slash.

On a phone, check a real transient against the click after repeated wraps, the two physical output channels, the mic indicator after Stop all, and the exported file in Files. Check pedal pairing on a device that exposes MIDI inputs to the browser.
