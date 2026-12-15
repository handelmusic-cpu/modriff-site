// Records whatever is connected to its input (the microphone, or the page's own output) and posts
// it to the page in blocks of about 0.1 s. Silent until told to start; "wait" starts at the
// first block louder than the threshold, keeping the 50 ms before it.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.state = 'idle';
    this.chunks = [[], []];
    this.pending = 0;
    this.history = [];
    this.blocks = 0;
    this.port.onmessage = ({ data }) => {
      if (data.type === 'start') {
        this.state = data.wait ? 'wait' : 'record';
        this.threshold = data.threshold ?? 0.02;
        this.history = [];
      } else if (data.type === 'stop') {
        this.flush();
        this.state = 'idle';
        this.port.postMessage({ type: 'done' });
      }
    };
  }
  flush() {
    if (!this.pending) return;
    const join = list => {
      const out = new Float32Array(this.pending);
      let at = 0;
      for (const b of list) { out.set(b, at); at += b.length; }
      return out;
    };
    const left = join(this.chunks[0]), right = join(this.chunks[1]);
    this.port.postMessage({ type: 'data', left, right }, [left.buffer, right.buffer]);
    this.chunks = [[], []];
    this.pending = 0;
  }
  process(inputs) {
    const input = inputs[0];
    let level = 0;
    if (input.length) for (const v of input[0]) level = Math.max(level, Math.abs(v));
    this.meter = Math.max(this.meter || 0, level);
    if (++this.blocks >= 12) {
      this.port.postMessage({ type: 'level', level: this.meter });
      this.meter = this.blocks = 0;
    }
    if (this.state === 'idle' || !input.length) return true;
    const l = input[0].slice(), r = (input[1] || input[0]).slice();
    if (this.state === 'wait') {
      this.history.push([l, r]);
      const keep = Math.ceil(sampleRate * 0.05 / l.length);
      while (this.history.length > keep) this.history.shift();
      if (level < this.threshold) return true;
      this.state = 'record';
      this.port.postMessage({ type: 'heard' });
      for (const [a, b] of this.history) { this.chunks[0].push(a); this.chunks[1].push(b); this.pending += a.length; }
      this.history = [];
      return true;
    }
    this.chunks[0].push(l);
    this.chunks[1].push(r);
    this.pending += l.length;
    if (this.pending >= sampleRate * 0.1) this.flush();
    return true;
  }
}
registerProcessor('modsampler-capture', Capture);
