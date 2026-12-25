# mõdVïd (formerly mõdVision) at /modvision/, also /modvid/

The studio runs from static files on this origin. It keeps audio in the current tab.
The optional lyric generator loads roughly 65 MB when first requested.

Built from the standalone audio-visualizer (branch claude/charming-shannon-73ld3u): the files
in src/ are copied from there. When updating it, preserve the site metadata, suite links,
no-tap-zoom.js and icon, and keep the local worker in src/recognize.js.
The scenes, eras and Watch (gpu, deep, savers, eras, live, watch) were written here, not there, so this
folder is now the source; see docs/modvid-looks.md. After any edit run node build/stamp-modvision.mjs.
The worker loads only the local model directory with remote models disabled.
Test with a fresh browser profile and a short spoken or sung WAV. Confirm that
Generate lyrics produces timed text and that all requests stay on this origin.
Apply the lyrics, then export a short clip to check the timing.

Dependencies served with this page

- mp4-muxer 5.2.2 with the studio's edit list patch for audio timing. See vendor/mp4-muxer.LICENSE.
- @huggingface/transformers 3.7.6 distribution, including its ONNX Runtime Web
  WebAssembly files. See vendor/transformers.LICENSE.txt, vendor/ort.LICENSE.txt
  and vendor/ort.NOTICES.txt.
- onnx-community/whisper-tiny_timestamped, quantized encoder and merged decoder
  with model and tokenizer configs from revision 517244293732ee2d58139af5814231b7e6830a0d.
  See model/LICENSE.txt.
