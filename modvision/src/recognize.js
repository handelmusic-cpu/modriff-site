// The recognition runtime is fetched only on explicit request. A disposable
// worker keeps inference off the UI thread and makes cancellation immediate.
async function recognize() {
  try {
    const { pipeline, env } = await import(
      '../vendor/transformers.min.js?v=0e360f52'
    );
    env.allowLocalModels = true;
    env.allowRemoteModels = false;
    env.localModelPath = new URL('../', self.location.href).href;
    env.backends.onnx.wasm.wasmPaths = new URL('../vendor/', self.location.href).href;
    env.backends.onnx.wasm.numThreads = 1;
    const model = await pipeline(
      'automatic-speech-recognition',
      'model',
      {
        device: 'wasm',
        dtype: 'q8',
        progress_callback: (event) => {
          if (event.status === 'progress' && event.total > 1e6)
            postMessage({ log: 'Loading model · ' + Math.round(event.progress) + '%' });
        },
      },
    );
    self.onmessage = async ({ data }) => {
      try {
        const output = await model(data.pcm, {
          language: data.language,
          chunk_length_s: 30,
          stride_length_s: 5,
          return_timestamps: 'word',
          task: 'transcribe',
        });
        postMessage({ chunks: output.chunks || [] });
      } catch (e) {
        postMessage({ error: String(e) });
      }
    };
    postMessage({ ready: true });
  } catch (e) {
    postMessage({ error: String(e) });
  }
}
recognize();
