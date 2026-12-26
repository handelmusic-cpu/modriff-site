import { analyze } from './analysis.js?v=913a268c';

self.onmessage = ({ data: { channels, sampleRate, fps } }) => {
  const table = analyze(channels, sampleRate, fps, progress => self.postMessage({ progress }));
  const buffers = Object.values(table).filter(ArrayBuffer.isView).map(array => array.buffer);
  self.postMessage({ table }, buffers);
};
