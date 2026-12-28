// The page's side of the player: one small object with the same calls whether the player is kit.wasm on the audio
// thread (web) or the C++ under AVAudioEngine (app). WAVs are made by the same kit.wasm, faster than real time.
import './wasm-host.js';
import { NATIVE, kit, bytesToB64, b64ToBytes } from './native.js';
import { OP, EV, POSITION_SIZE, packEvent, packPads, packMix, packSeq, unpackPosition } from './wire.js';
import { BAR, BEAT, clipTicks, emptyClip } from './notes.js';

let wasm;
const wasmBytes = () => (wasm ||= fetch('kit.wasm').then(r => r.arrayBuffer()).then(b => { if (b.byteLength < 1000) throw new Error('The player did not load.'); return b; }));

const COMP_DELAY = 0.006;   // the compressor looks ahead by this much, so everything is heard that much later

class WebPlayer {
  constructor(ctx) { this.ctx = ctx; }
  async start() {
    if (!this.node) {
      if (!this.ctx.audioWorklet) throw new Error('mõdKït needs a current browser on a secure connection.');
      const [bytes] = await Promise.all([wasmBytes(), this.ctx.audioWorklet.addModule('kit-worklet.js')]);
      this.node = new AudioWorkletNode(this.ctx, 'modkit-player', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { wasm: bytes } });
      this.node.port.onmessage = ({ data }) => this.onposition?.(unpackPosition(data));
      this.node.connect(this.ctx.destination);
    }
  }
  sound(id, s) { this.node.port.postMessage({ sound: id, rate: s.rate, channels: s.channels.slice(0, 2) }); }
  drop(id) { this.node.port.postMessage({ drop: id }); }
  send(op, d) { this.node.port.postMessage({ op, d }); }
  poll() {}
  get latency() { return (this.ctx.outputLatency || this.ctx.baseLatency || 0) + COMP_DELAY; }
}

class NativePlayer {
  async start() { await kit('start'); }
  sound(id, s) {
    const n = s.channels[0].length, all = new Float32Array(n * Math.min(2, s.channels.length));
    s.channels.slice(0, 2).forEach((c, i) => all.set(c, i * n));
    kit('sound', { id, rate: s.rate, channels: Math.min(2, s.channels.length), data: bytesToB64(all.buffer) }).catch(() => {});
  }
  drop(id) { kit('drop', { id }).catch(() => {}); }
  send(op, d) { kit('send', { op, data: bytesToB64(new Uint8Array(d.buffer, d.byteOffset, d.byteLength)) }).catch(() => {}); }
  poll() {
    if (this.busy) return;
    this.busy = true;
    kit('position').then(r => {
      this.busy = false;
      const p = unpackPosition(new Float64Array(b64ToBytes(r.data).buffer));
      this.lat = p.latency + COMP_DELAY;
      this.onposition?.(p);
    }, () => { this.busy = false; });
  }
  get latency() { return this.lat ?? 0.02; }
}

export const makePlayer = ctx => {
  const p = NATIVE ? new NativePlayer() : new WebPlayer(ctx);
  p.event = (...a) => p.send(OP.EVENT, packEvent(...a));
  return p;
};

// A clip or the song as [left, right] at 44.1 kHz. A clip comes out as a loop: it is played twice and the second
// time round is kept, so the tail of its last hit is under its first. A song keeps its tail at the end.
export async function renderWav(project, sounds, idOf, { song = false, rate = 44100 } = {}) {
  const host = globalThis.modkitHost(await wasmBytes(), rate, 128);
  for (const [id, s] of sounds) host.sound(id, s.rate, s.channels);
  const chain = song ? project.song : [project.clip, project.clip];
  const seq = { ...project, song: chain, songMode: true, click: false };
  host.send(OP.MIX, packMix(project.mix));
  host.send(OP.PADS, packPads(project.pads, idOf));
  host.send(OP.SEQ, packSeq(seq));
  host.send(OP.EVENT, packEvent(EV.PLAY));
  const secs = t => t / BEAT * 60 / project.bpm;
  const lead = Math.round((0.06 + COMP_DELAY) * rate);     // the player starts 60 ms ahead of its first beat
  const body = Math.round(secs(chain.reduce((n, i) => n + clipTicks(project.clips[i]), 0)) * rate);
  const total = lead + body + (song ? rate * 5 : 0);
  const L = new Float32Array(total), R = new Float32Array(total);
  // The chain would start over: just before its end every clip is emptied, and what is ringing rings out.
  const stopAt = Math.floor((lead - Math.round(COMP_DELAY * rate) + body) / 128) * 128;
  host.render(L.subarray(0, stopAt), R.subarray(0, stopAt));
  host.send(OP.SEQ, packSeq({ ...seq, clips: seq.clips.map(() => emptyClip(16)) }));
  host.render(L.subarray(stopAt), R.subarray(stopAt));
  const from = song ? lead : lead + Math.round(body / 2);
  let end = song ? total : from + Math.round(body / 2);
  if (song) { while (end > lead + body && Math.abs(L[end - 1]) < 3e-4 && Math.abs(R[end - 1]) < 3e-4) end--; }
  return [L.slice(from, end), R.slice(from, end)];
}
export { BAR, POSITION_SIZE };
