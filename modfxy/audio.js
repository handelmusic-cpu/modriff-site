/* mõdFXY's sound: a song and a microphone, each sent through the effects or round them, then a
 * safety limiter, the speakers, and a recorder that writes a WAV. The effects are engine/fx.js. */
(function () {
  'use strict';

  // Collects the output while recording. Posts blocks of 4096 frames, so a take is made of a few
  // messages a second and not of hundreds.
  const RECORDER = `
class ModFxyRecorder extends AudioWorkletProcessor {
  constructor(){ super(); this.on = false; this.n = 0; this.b = [new Float32Array(4096), new Float32Array(4096)];
    this.port.onmessage = e => { if (e.data === 'start') { this.on = true; this.n = 0; } else { this.on = false; this.send(); this.port.postMessage('done'); } }; }
  send(){ if (!this.n) return; const l = this.b[0].slice(0, this.n), r = this.b[1].slice(0, this.n); this.port.postMessage([l, r], [l.buffer, r.buffer]); this.n = 0; }
  process(inputs){
    if (!this.on) return true;
    const i = inputs[0], l = i[0], r = i[1] || l;
    for (let k = 0; k < 128; k++) { this.b[0][this.n] = l ? l[k] : 0; this.b[1][this.n] = r ? r[k] : 0; if (++this.n === 4096) this.send(); }
    return true;
  }
}
registerProcessor('modfxy-recorder', ModFxyRecorder);`;

  // 16-bit stereo WAV from [left, right] blocks.
  function wav(blocks, rate) {
    const frames = blocks.reduce((n, b) => n + b[0].length, 0), v = new DataView(new ArrayBuffer(44 + frames * 4));
    const text = (at, s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
    text(0, 'RIFF'); v.setUint32(4, 36 + frames * 4, true); text(8, 'WAVEfmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, rate, true);
    v.setUint32(28, rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, frames * 4, true);
    let at = 44;
    for (const b of blocks) for (let i = 0; i < b[0].length; i++) for (let c = 0; c < 2; c++) {
      const s = Math.max(-1, Math.min(1, b[c][i]));
      v.setInt16(at, Math.round(s * 32767), true); at += 2;
    }
    return new Blob([v.buffer], { type: 'audio/wav' });
  }

  // A song's tempo, from the spacing of its hits: how strongly the rise in loudness repeats at each
  // tempo from 70 to 180, with a mild lean to the middle so it doesn't answer half or double.
  function findTempo(buffer) {
    const rate = buffer.sampleRate, hop = Math.round(rate / 200), fps = rate / hop;
    const from = Math.max(0, Math.floor(buffer.length / 2 - rate * 30)), to = Math.min(buffer.length, from + rate * 60);
    const n = Math.floor((to - from) / hop);
    if (n < fps * 4) return null;
    const d = buffer.getChannelData(0), rise = new Float32Array(n);
    let before = 0;
    for (let i = 0; i < n; i++) {
      let e = 0;
      for (let k = from + i * hop, end = k + hop; k < end; k++) e += d[k] * d[k];
      const level = Math.log(1e-5 + e / hop);
      rise[i] = i ? Math.max(0, level - before) : 0; before = level;
    }
    let mean = 0; for (const r of rise) mean += r / n;
    for (let i = 0; i < n; i++) rise[i] -= mean;
    const at = lag => {                             // autocorrelation at a lag that isn't whole
      const i0 = Math.floor(lag), f = lag - i0; let a = 0, b = 0;
      for (let i = 0; i + i0 + 1 < n; i++) { a += rise[i] * rise[i + i0]; b += rise[i] * rise[i + i0 + 1]; }
      return (a * (1 - f) + b * f) / (n - i0);
    };
    const power = at(0);
    if (!(power > 1e-6)) return null;
    let best = null;
    for (let bpm = 70; bpm <= 180; bpm += 0.5) {
      const beat = 60 / bpm * fps, lean = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 118) / 0.7, 2));
      const score = (at(beat) + 0.5 * at(beat * 2) + 0.5 * at(beat * 4)) * lean;
      if (!best || score > best.score) best = { bpm, score };
    }
    if (best.score / power < 0.15) return null;
    return Math.abs(best.bpm - Math.round(best.bpm)) <= 0.5 ? Math.round(best.bpm) : best.bpm;
  }

  window.ModFxyAudio = function () {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    let ctx = null, engine = null, ready = null, fxIn, sum, meter, tap, take = null;
    let state = null, bpm = 120;
    const song = { level: 0.8, fx: true, buffer: null, node: null, at: 0, began: 0, playing: false, loop: true };
    const mic = { level: 0.8, fx: true, stream: null, node: null };
    const api = { onended: null, onmiclost: null };

    // One source's way in: its level, then through the effects or round them.
    function strip(s) {
      s.gain = ctx.createGain(); s.wet = ctx.createGain(); s.dry = ctx.createGain();
      s.gain.gain.value = s.level; s.wet.gain.value = s.fx ? 1 : 0; s.dry.gain.value = s.fx ? 0 : 1;
      s.gain.connect(s.wet); s.gain.connect(s.dry); s.wet.connect(fxIn); s.dry.connect(sum);
    }
    function start() {
      if (ready) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return ready; }
      ctx = new Ctx({ latencyHint: 'interactive' });
      ctx.resume().catch(() => {});
      fxIn = ctx.createGain(); fxIn.channelCount = 2; fxIn.channelCountMode = 'explicit';
      sum = ctx.createGain(); sum.channelCount = 2; sum.channelCountMode = 'explicit';
      // The effects can get loud (a ringing filter, a long delay), so the way out is limited. The
      // browser's compressor adds make-up gain of its own; `trim` takes exactly that back.
      const limit = ctx.createDynamicsCompressor(), trim = ctx.createGain();
      limit.threshold.value = -3; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.12;
      trim.gain.value = Math.pow(10, -2.85 * 0.6 / 20);
      meter = ctx.createAnalyser(); meter.fftSize = 1024;
      sum.connect(limit); limit.connect(trim); trim.connect(meter); trim.connect(ctx.destination);
      strip(song); strip(mic);
      engine = window.ModFxyEngine(ctx, fxIn, sum);
      if (state) engine.state(state);
      engine.tempo(bpm);
      const url = URL.createObjectURL(new Blob([RECORDER], { type: 'application/javascript' }));
      ready = engine.ready().then(async full => {
        try {
          await ctx.audioWorklet.addModule(url);
          tap = new AudioWorkletNode(ctx, 'modfxy-recorder', { numberOfOutputs: 1, outputChannelCount: [2] });
          trim.connect(tap); tap.connect(ctx.destination);   // it plays silence; connected so it runs
        } catch (e) { console.warn('mõdFXY recorder', e); }
        return full;
      });
      return ready;
    }
    const glide = (param, v) => param.setTargetAtTime(v, ctx.currentTime, 0.015);

    function stopNode() { if (song.node) { song.node.onended = null; try { song.node.stop(); } catch (e) {} song.node.disconnect(); song.node = null; } }
    function position() {
      if (!song.buffer) return 0;
      if (!song.playing) return song.at;
      const t = song.at + ctx.currentTime - song.began, d = song.buffer.duration;
      return song.loop ? t % d : Math.min(t, d);
    }
    function playFrom(at) {
      stopNode();
      const n = song.node = ctx.createBufferSource();
      n.buffer = song.buffer; n.loop = song.loop; n.connect(song.gain);
      n.onended = () => { song.playing = false; song.at = 0; song.node = null; if (api.onended) api.onended(); };
      song.at = at; song.began = ctx.currentTime; song.playing = true;
      n.start(0, at);
    }

    return Object.assign(api, {
      start, findTempo,
      context: () => ctx, engine: () => engine, meter: () => meter,
      setState(F) { state = F; if (engine) engine.state(F); },
      setTempo(v) { bpm = v; if (engine) engine.tempo(v); },
      // ── Song
      async open(bytes) {
        await start();
        const buffer = await ctx.decodeAudioData(bytes);
        stopNode(); song.playing = false; song.buffer = buffer; song.at = 0;
        return buffer;
      },
      hasSong: () => !!song.buffer, playing: () => song.playing, position,
      duration: () => song.buffer ? song.buffer.duration : 0,
      async play() { if (!song.buffer) return; await start(); if (!song.playing) playFrom(song.at >= song.buffer.duration - 0.02 ? 0 : song.at); },
      pause() { if (!song.playing) return; song.at = position(); song.playing = false; stopNode(); },
      seek(t) { if (!song.buffer) return; t = Math.max(0, Math.min(song.buffer.duration - 0.01, t)); if (song.playing) playFrom(t); else song.at = t; },
      setLoop(on) { const t = position(); song.loop = on; if (song.playing) playFrom(t); },
      looping: () => song.loop,
      // ── Microphone (or whatever is plugged in)
      async micOn() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('No microphone here.');
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        await start();
        mic.stream = stream; mic.node = ctx.createMediaStreamSource(stream); mic.node.connect(mic.gain);
        stream.getAudioTracks().forEach(t => { t.onended = () => { this.micOff(); if (api.onmiclost) api.onmiclost(); }; });
      },
      micOff() {
        if (mic.node) mic.node.disconnect();
        if (mic.stream) mic.stream.getTracks().forEach(t => { t.onended = null; t.stop(); });
        mic.node = mic.stream = null;
      },
      micLive: () => !!mic.stream,
      // ── Either: 'song' or 'mic'
      setLevel(which, v) { const s = which === 'mic' ? mic : song; s.level = v; if (ctx) glide(s.gain.gain, v); },
      setThrough(which, on) { const s = which === 'mic' ? mic : song; s.fx = on; if (ctx) { glide(s.wet.gain, on ? 1 : 0); glide(s.dry.gain, on ? 0 : 1); } },
      // ── Recording what you hear
      async recordStart() {
        await start();
        if (!tap) throw new Error('This browser can’t record.');
        take = [];
        tap.port.onmessage = e => { if (take && Array.isArray(e.data)) take.push(e.data); };
        tap.port.postMessage('start');
      },
      recordStop() {
        return new Promise(done => {
          tap.port.onmessage = e => {
            if (Array.isArray(e.data)) { take.push(e.data); return; }
            const blocks = take; take = null;
            done(blocks.length ? wav(blocks, ctx.sampleRate) : null);
          };
          tap.port.postMessage('stop');
        });
      },
      recording: () => !!take
    });
  };
})();
