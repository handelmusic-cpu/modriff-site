export class Player {
  constructor(context, onEnd) {
    this.context = context;
    this.output = context.createGain();
    this.output.connect(context.destination);
    this.onEnd = onEnd;
    this.offset = 0;
    this.source = null;
  }

  get playing() { return this.source !== null; }

  get seconds() {
    if (!this.playing) return this.offset;
    return Math.min(this.buffer.duration, this.offset + this.context.currentTime - this.started);
  }

  load(buffer) {
    this.pause();
    this.buffer = buffer;
    this.offset = 0;
  }

  play() {
    if (!this.buffer || this.playing) return;
    if (this.offset >= this.buffer.duration) this.offset = 0;
    if (this.context.state !== 'running') this.context.resume();
    const source = this.context.createBufferSource();
    source.buffer = this.buffer;
    source.connect(this.output);
    source.onended = () => {
      if (this.source !== source) return;
      this.source = null;
      this.offset = this.buffer.duration;
      source.disconnect();
      this.onEnd();
    };
    this.started = this.context.currentTime;
    source.start(this.started, this.offset);
    this.source = source;
  }

  pause() {
    if (!this.playing) return;
    this.offset = this.seconds;
    this.source.onended = null;
    this.source.stop();
    this.source.disconnect();
    this.source = null;
  }

  seek(seconds) {
    const resume = this.playing;
    this.pause();
    this.offset = Math.max(0, Math.min(this.buffer.duration, seconds));
    if (resume && this.offset < this.buffer.duration) this.play();
  }
}
