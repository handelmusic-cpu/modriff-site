/* The song player and live input of a mõd app's own engine (modriff repo: ModEngine's `deck`, native/modsynth/songdeck.h),
 * for the pages that play a song: mõdFXY and mõdVïd. ModDeck(call) takes the app's plugin caller; on the web nobody
 * calls it. The page decodes the file, the engine plays the samples. */
window.ModDeck = function (call) {
  'use strict';
  const OP = { play: 0, pause: 1, seek: 2, loop: 3, song: 4, mic: 5, pad: 6 };      // DeckOp, songdeck.h
  const PIECE = 192 * 1024;                                                         // frames: 768 KB, whole in base64
  const warn = e => console.warn('mõd deck', e && e.message || e);
  const wait = ms => new Promise(done => setTimeout(done, ms));
  let seq = 0, ended = 0, length = 0, loop = true, playing = false, at = 0, since = 0, peak = 0;
  let wantMic = false, retried = false, polling = false, loading = 0;
  let batch = [];
  const api = {
    sampleRate: 48000, onended: null, onmiclost: null,
    // Resolves false when there is no engine to play on, and then the page plays, as on the web.
    up: null,
    playing: () => playing, micLive: () => wantMic, peak: () => { const p = peak; peak = 0; return p; },
    position() {
      if (!playing) return at;
      const t = at + (performance.now() - since) / 1000;
      return !length ? t : loop ? t % length : Math.min(t, length);
    },
    /* An AudioBuffer. Resolves when the first second or so is over, so a long song starts at once; `whole` follows. */
    async load(buffer) {
      const mine = ++loading, l = buffer.getChannelData(0), r = buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0), n = buffer.length;
      let top = 1; for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(l[i]), Math.abs(r[i]));   // a loud MP3 goes past full scale
      playing = false; at = 0; length = buffer.duration;
      await call('ModEngine', 'deck', { action: 'load', frames: n, rate: buffer.sampleRate, gain: top });
      const k = 32767 / top;
      const piece = from => {
        const m = Math.min(PIECE, n - from), s = new Int16Array(m * 2);
        for (let i = 0; i < m; i++) { s[i * 2] = Math.round(l[from + i] * k); s[i * 2 + 1] = Math.round(r[from + i] * k); }
        const bytes = new Uint8Array(s.buffer); let text = '';
        for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return call('ModEngine', 'deck', { action: 'append', data: btoa(text) });
      };
      await piece(0);
      api.whole = (async () => { for (let from = PIECE; from < n && mine === loading; from += PIECE) { await piece(from); await wait(0); } })().catch(warn);
    },
    whole: null,
    play(from) { at = from; since = performance.now(); playing = true; ask(OP.play, [from]); poll(); },
    pause() { at = api.position(); playing = false; ask(OP.pause, []); },
    seek(to) { at = to; since = performance.now(); ask(OP.seek, [to]); },
    loop(on) { at = api.position(); since = performance.now(); loop = on; ask(OP.loop, [on ? 1 : 0]); },
    level(which, v, through) { ask(OP[which], [v, through ? 1 : 0]); },
    pad(values) { ask(OP.pad, values); },
    master(volume, threshold, ratio) {                                              // native/modsynth/master.h
      [[0, volume], [1, 0], [2, 1], [3, threshold], [4, ratio], [5, 0], [8, 0]].forEach(m => queue({ t: 'master', i: m[0], v: m[1] }));
    },
    async mic(on) {
      if (!on) { wantMic = false; return call('ModEngine', 'deck', { action: 'micOff' }).catch(warn); }
      const p = await call('ModEngine', 'micPermission');
      if (!p.granted) throw Object.assign(new Error('The microphone is not allowed.'), { name: 'NotAllowedError' });
      await call('ModEngine', 'deck', { action: 'mic' });
      wantMic = true; retried = false; poll();
    }
  };
  function queue(m) {
    m.part = 0;
    if (batch.push(m) === 1) api.up.then(ok => { const msgs = batch; batch = []; if (ok) call('ModEngine', 'post', { msgs }).catch(warn); });
  }
  function ask(op, v) { queue({ t: 'deck', i: op, v, id: ++seq }); }
  // Where the engine has got to, while there is anything to follow. An answer from before the last request is old news.
  async function poll() {
    if (polling) return;
    polling = true;
    while (playing || wantMic) {
      try {
        const s = await call('ModEngine', 'deck', { action: 'state' });
        peak = Math.max(peak, s.peak || 0);
        if (s.seq >= seq) {
          if (playing && !s.playing && s.ended !== ended) { playing = false; at = 0; if (api.onended) api.onended(); }
          else if (playing) { at = s.position; since = performance.now() - Math.max(0, Math.min(1000, Date.now() - s.atMs)); }
          ended = s.ended;
        }
        if (wantMic && !s.mic && !document.hidden) {
          // Leaving the app, or headphones coming or going, closes the input. It is opened again once; then it is gone.
          if (retried) { wantMic = false; if (api.onmiclost) api.onmiclost(); }
          else { retried = true; await call('ModEngine', 'deck', { action: 'mic' }).then(() => { retried = false; }, warn); }
        }
      } catch (e) { warn(e); }
      await wait(66);
    }
    polling = false;
  }
  api.up = call('ModEngine', 'start').then(r => { api.sampleRate = (r && r.sampleRate) || api.sampleRate; return true; }, e => { warn(e); return false; });
  return api;
};
