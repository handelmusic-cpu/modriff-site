// The player on the page's audio thread: native/modsynth (C++, the same code the app and the plugins run) compiled
// to kit.wasm. This file only carries messages in and sound out.
import './wasm-host.js';

class KitPlayer extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.kit = globalThis.modkitHost(processorOptions.wasm, sampleRate, 128);
    this.count = 0;
    this.port.onmessage = ({ data }) => {
      if (data.op) this.kit.send(data.op, data.d);
      else if (data.sound) this.kit.sound(data.sound, data.rate, data.channels);
      else if (data.drop) this.kit.drop(data.drop);
    };
  }
  process(_, [out]) {
    this.kit.render(out[0], out[1] || out[0]);
    // About 60 times a second, and at once after a played hit is due: the page paints and records from it.
    if (++this.count >= 6) { this.count = 0; this.port.postMessage(this.kit.position(0)); }
    return true;
  }
}
registerProcessor('modkit-player', KitPlayer);
