import { Looper } from './engine.js';

class LoopProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions: { count, bpm } }) {
    super();
    this.engine = new Looper(sampleRate, count, bpm);
    this.peak = this.elapsed = 0;
    this.port.onmessage = ({ data }) => {
      if (data.type === 'pcm') {
        // Copies for the page to work on: reverse, another speed, another tempo.
        const { tracks, rev } = this.engine;
        this.port.postMessage({ pcm: data.id, rev, clips: tracks.map((t, i) => t.clip && (data.index === undefined || data.index === i)
          ? { samples: data.source && t.clip.src || t.clip.samples, bars: t.clip.samples.length / this.engine.clock.bar } : null) });
      } else if (data.type === 'export') {
        // This is the only time full-length PCM leaves the audio thread.
        const clips = this.engine.tracks.map(t => ({
          samples: t.clip?.samples, origin: t.origin, level: t.level, mute: t.mute, solo: t.solo
        }));
        this.port.postMessage({ clips });
      } else {
        this.engine.command(data);
        this.publish();
      }
    };
  }
  publish() {
    this.port.postMessage({ ...this.engine.state(), peak: this.peak });
    this.peak = this.elapsed = 0;
  }
  process(inputs, outputs) {
    if (!this.engine.clock.running && !inputs[0].length) return true;
    const [left, right] = outputs[0];
    this.peak = Math.max(this.peak, this.engine.render(inputs[0][0], left, right));
    this.elapsed += left.length;
    if (this.elapsed >= sampleRate / 30) this.publish();
    return true;
  }
}
registerProcessor('modloop', LoopProcessor);
