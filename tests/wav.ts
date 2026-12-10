import { readFileSync } from 'node:fs';

/** Reads a 16-bit PCM mono WAV. */
export function readWav(path: string): { sr: number; data: Float32Array } {
  const b = readFileSync(path);
  let p = 12;
  let sr = 44100;
  let channels = 1;
  while (p < b.length) {
    const id = b.toString('ascii', p, p + 4);
    const size = b.readUInt32LE(p + 4);
    if (id === 'fmt ') {
      channels = b.readUInt16LE(p + 10);
      sr = b.readUInt32LE(p + 12);
    }
    if (id === 'data') {
      const n = size / 2 / channels;
      const data = new Float32Array(n);
      for (let i = 0; i < n; i++) data[i] = b.readInt16LE(p + 8 + i * 2 * channels) / 32768;
      return { sr, data };
    }
    p += 8 + size + (size & 1);
  }
  throw new Error('No data chunk');
}
