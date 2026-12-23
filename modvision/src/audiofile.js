const RATE = 48000;

// Chrome's decoder refuses AIFF, the format many studios export. Uncompressed AIFF is
// simple enough to read here.
function readAIFF(bytes) {
  const v = new DataView(bytes);
  const tag = i => String.fromCharCode(...new Uint8Array(bytes, i, 4));
  if (tag(0) !== 'FORM' || !['AIFF', 'AIFC'].includes(tag(8))) throw Error('Unsupported audio');
  let channels, length, bits, sampleRate, start, end, little;
  for (let i = 12; i + 8 <= v.byteLength;) {
    const n = v.getUint32(i + 4), p = i + 8;
    if (tag(i) === 'COMM') {
      channels = v.getUint16(p);
      length = v.getUint32(p + 2);
      bits = v.getUint16(p + 6);
      sampleRate = Math.round(v.getUint32(p + 10) * 2 ** (v.getUint16(p + 8) - 16383 - 31));
      const encoding = tag(8) === 'AIFC' ? tag(p + 18) : 'NONE';
      little = encoding === 'sowt';
      if (!little && !['NONE', 'twos'].includes(encoding)) throw Error('Compressed AIFF');
    }
    if (tag(i) === 'SSND') {
      start = p + 8 + v.getUint32(p);
      end = p + n;
    }
    i = p + n + (n % 2);
  }
  if (!start || ![8, 16, 24, 32].includes(bits) || start + length * channels * bits / 8 > Math.min(end, bytes.byteLength)) {
    throw Error('Invalid AIFF');
  }
  const buffer = new AudioBuffer({ numberOfChannels: channels, length, sampleRate });
  const size = bits / 8;
  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i++) {
      const pos = start + (i * channels + c) * size;
      let value = 0;
      for (let j = 0; j < size; j++) value = (value << 8) | v.getUint8(pos + (little ? size - 1 - j : j));
      data[i] = (value << (32 - bits)) / 2147483648;
    }
  }
  return buffer;
}

// One rate and at most two channels, so every encoder on every device accepts the audio as is.
export async function decodeFile(file) {
  const bytes = await file.arrayBuffer();
  let buffer;
  try {
    buffer = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(bytes.slice(0));
  } catch {
    buffer = readAIFF(bytes);
  }
  if (buffer.sampleRate === RATE && buffer.numberOfChannels <= 2) return buffer;
  const mix = new OfflineAudioContext(Math.min(2, buffer.numberOfChannels), Math.ceil(buffer.duration * RATE), RATE);
  const source = mix.createBufferSource();
  source.buffer = buffer;
  source.connect(mix.destination);
  source.start();
  return mix.startRendering();
}
