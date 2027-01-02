import { shapes } from './dsp.js';
onmessage = ({ data: { id, jobs, rate } }) => {
  try {
    const out = jobs.map(j => j && shapes[j.shape](j.samples, rate, j.by));
    postMessage({ id, out }, [...new Set(out.filter(Boolean).map(o => o.buffer))]);
  } catch (error) { postMessage({ id, error: error.message }); }
};
