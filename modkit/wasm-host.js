// kit.wasm behind five plain calls. Used on the audio thread (kit-worklet.js) and on the page for WAVs (engine.js),
// so it hangs off globalThis: a worklet module cannot always share imports with the page.
globalThis.modkitHost = (bytes, rate, block) => {
  // The C++ library asks for a console it never writes to.
  const wasi = { fd_close: () => 8, fd_seek: () => 8, fd_write: () => 8 };
  const x = new WebAssembly.Instance(new WebAssembly.Module(bytes), { wasi_snapshot_preview1: wasi }).exports;
  x._initialize();
  const me = x.kit_new(rate, block);
  const left = x.kit_alloc(block * 4), right = x.kit_alloc(block * 4), pos = x.kit_alloc(8 * 600);
  // Memory can move when the player allocates, so a view is made fresh each time it is used.
  const put = (arr) => {
    const p = x.kit_alloc(Math.max(8, arr.byteLength));
    new arr.constructor(x.memory.buffer, p, arr.length).set(arr);
    return p;
  };
  return {
    send(op, d) { const p = put(d); x.kit_send(me, op, p, d.length); x.kit_free(p); },
    sound(id, soundRate, channels) {
      const n = channels[0].length, all = new Float32Array(n * Math.min(2, channels.length));
      all.set(channels[0]);
      if (channels.length > 1) all.set(channels[1], n);
      const p = put(all);
      x.kit_sound(me, id, soundRate, p, n, Math.min(2, channels.length));
      x.kit_free(p);
    },
    drop(id) { x.kit_drop(me, id); },
    render(l, r) {
      for (let at = 0; at < l.length; at += block) {
        const n = Math.min(block, l.length - at);
        x.kit_render(me, left, right, n);
        l.set(new Float32Array(x.memory.buffer, left, n), at);
        r.set(new Float32Array(x.memory.buffer, right, n), at);
      }
    },
    position(latency) { const n = x.kit_position(me, latency, pos); return new Float64Array(x.memory.buffer, pos, n).slice(); },
  };
};
