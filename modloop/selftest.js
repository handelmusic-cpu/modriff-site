// A measured check of the app in the simulator, with no microphone: loaded only when the
// debug app is launched with MODLOOP_SELFTEST=1 (AppViewController). The engine plays a
// test player into the looper's input (a 20-frame hit 500 frames after every beat, then
// after every off-beat); the page records and overdubs through its own buttons; what
// leaves the engine is read back and every hit is placed against the clock's grid.
// Results go to the console ("[modloop-selftest] ...").
export async function run({ perform, $, state }) {
  const log = (...a) => console.log('[modloop-selftest] ' + a.join(' '));
  const C = window.Capacitor;
  const engine = (m, o = {}) => C.nativePromise('ModEngine', m, o);
  const loop = o => engine('liveLoop', o);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const until = async (test, ms, what) => {
    const end = Date.now() + ms;
    while (!test()) { if (Date.now() > end) throw new Error('timed out waiting for ' + what); await sleep(20); }
  };
  try {
    window.__modloopTestInput = true;
    // The free tier first: a third pad, 4 bars and the WAV ask for the unlock.
    const free = document.body.classList.contains('free');
    if (free) {
      await perform('pad', 4);
      const askedPad = $('upsell').open; $('upsell').close();
      $('save').hidden = false; $('save').click();
      const askedWav = $('upsell').open; $('upsell').close(); $('save').hidden = true;
      $('connect').click();
      const askedMidi = $('upsell').open; $('upsell').close();
      const long = [...$('length').options].filter(o => o.disabled).map(o => o.value).join(',');
      log('free tier: pad 5 asks', askedPad, '| WAV asks', askedWav, '| MIDI asks', askedMidi, '| lengths locked', long,
        '| pad 5 still', state().tracks[4].state);
    } else log('unlocked: lengths locked', [...$('length').options].filter(o => o.disabled).length);

    $('bpm').value = '120'; $('bpm').onchange();
    $('length').value = '1';
    $('count').value = '1';
    const sr = (await engine('captureStart', { mask: 1 })).sampleRate;
    const out = new Map();                 // engine frame -> left sample
    let reading = true;
    const reader = (async () => {
      while (reading) {
        const r = await engine('captureRead');
        for (const s of r.streams || []) {
          if (s.id !== 0) continue;
          const bytes = Uint8Array.from(atob(s.data), c => c.charCodeAt(0));
          const pcm = new Float32Array(bytes.buffer, 0, s.frames);
          for (let i = 0; i < s.frames; i++) if (Math.abs(pcm[i]) > .02) out.set(s.frame0 + i, pcm[i]);
        }
        await sleep(100);
      }
    })();

    await loop({ action: 'testInput', pattern: 1 });
    await perform('pad', 0);
    const t0 = Date.now();
    await until(() => state().tracks[0].state === 'record', 6000, 'the take to start');
    log('count-in to take:', Date.now() - t0, 'ms');
    await until(() => state().tracks[0].state === 'playing', 6000, 'the take to close');
    const firstLoop = (await loop({ action: 'state' })).clock;
    await loop({ action: 'testInput', pattern: 0 });
    await sleep(4500);                      // about two loops of 1 bar at 120 BPM, input silent
    await loop({ action: 'testInput', pattern: 2 });
    await perform('pad', 0);                // overdub the off-beats
    await until(() => state().tracks[0].state === 'overdub', 6000, 'the overdub to start');
    await until(() => state().tracks[0].state === 'playing', 6000, 'the overdub to close');
    const dubbed = (await loop({ action: 'state' })).clock;
    await loop({ action: 'testInput', pattern: 0 });
    await sleep(4500);
    const last = (await loop({ action: 'state' })).clock;
    reading = false;
    await reader;
    await engine('captureStop');

    // Onsets: the first loud sample after 2000 quiet frames.
    const frames = [...out.keys()].sort((a, b) => a - b);
    const onsets = [];
    for (const f of frames) if (!onsets.length || f - onsets.at(-1).last > 2000) onsets.push({ at: f, last: f }); else onsets.at(-1).last = f;
    const spb = 60 * sr / last.bpm, origin = last.origin;
    const barFrame = b => origin + b * 4 * spb;
    const place = f => { const x = (f - origin) / spb; return { beat: Math.floor(x), into: f - origin - Math.floor(x) * spb }; };
    const sum = (from, to) => {
      const hits = onsets.filter(o => o.at >= from && o.at < to).map(o => place(o.at));
      const on = hits.filter(h => h.into < spb / 4), off = hits.filter(h => h.into > spb / 4);
      const dev = hits.map(h => Math.round(h.into - (h.into < spb / 4 ? 500 : spb / 2 + 500)));
      return { on: on.length, off: off.length, dev };
    };
    // After the first take closed, before the overdub: beats only. After the overdub: both.
    const a = sum(barFrame(firstLoop.bar), barFrame(firstLoop.bar + 2));
    const b = sum(barFrame(dubbed.bar), barFrame(last.bar));
    // The master (its look-ahead) delays everything that leaves the engine by the same
    // amount, the click too. The count-in's four clicks measure it.
    const clicks = onsets.filter(o => o.at >= barFrame(0) - 100 && o.at < barFrame(1) - 100).map(o => Math.round(o.at - origin - Math.round((o.at - origin) / spb) * spb));
    const master = clicks.length ? clicks[0] : NaN;
    a.dev = a.dev.map(d => d - master); b.dev = b.dev.map(d => d - master);
    const worst = d => d.length ? Math.max(...d.map(Math.abs)) : NaN;
    // Each part's channel (its effects and strip) adds a small delay of its own, the same for every
    // hit. A late but steady loop is that delay; a spread is a loop off the grid.
    const devs = a.dev.concat(b.dev), steady = Math.max(...devs) - Math.min(...devs) <= 2 && worst(devs) <= 8;
    log('rate', sr, 'bpm', last.bpm, 'frames per beat', spb, 'onsets', onsets.length);
    log('count-in clicks:', clicks.length, 'at', clicks.join(' '), 'frames from the beat (the master\'s delay, taken off below)');
    log('take looped:', a.on, 'beats,', a.off, 'off-beats in 2 bars; offset from the grid', a.dev.join(' '), '| worst', worst(a.dev), 'frames');
    log('overdub looped:', b.on, 'beats,', b.off, 'off-beats in', last.bar - dubbed.bar, 'bars; worst', worst(b.dev), 'frames; offsets', [...new Set(b.dev)].join(' '));
    // Export without the share sheet: the files the WAV button would hand over.
    const x = await loop({ action: 'export', name: 'selftest' });
    log('export files:', (x.files || []).join(', '));
    const pass = clicks.length === 4 && clicks.every(c => c === master) && a.on === 8 && a.off === 0 && b.on === b.off && b.on >= 4 * (last.bar - dubbed.bar - 1) && steady;
    await perform('stop');
    // The demo: four parts, playing without a microphone.
    $('reset').click();
    await sleep(500);
    await perform('demo');
    await until(() => state().tracks.filter(t => t.state === 'playing').length === 4, 6000, 'the demo');
    log('demo playing on pads', state().tracks.map((t, i) => t.state === 'playing' ? i + 1 : '').filter(Boolean).join(' '));
    await perform('stop');
    log(pass ? 'PASS' : 'FAIL');
  } catch (e) {
    log('FAIL', e.message);
  }
}
