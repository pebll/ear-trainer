// Simulated laptop mic: bass cut and noise, with sampled guitar and piano.
// This is NOT a real microphone in a real room. That is what /debug is for.
import { describe, expect, it } from 'vitest';
import { HOP, NoteDetector, type NoteEvent } from '../src/audio/detector';
import { readWav } from './wav';

const dir = new URL('./fixtures/', import.meta.url).pathname;
const sample = (inst: string, midi: number) => readWav(`${dir}${inst}-${midi}.wav`);

function seededNoise(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 2 ** 32 - 0.5;
  };
}

/** Places strikes on a timeline. Each new strike damps the previous one within 30 ms. */
function render(sr: number, strikes: { data: Float32Array; at: number; gain?: number }[], seconds: number, seed = 1) {
  const out = new Float32Array(Math.ceil(seconds * sr));
  strikes.forEach((s, i) => {
    const start = Math.round(s.at * sr);
    const next = strikes[i + 1] ? Math.round(strikes[i + 1]!.at * sr) : Infinity;
    for (let k = 0; k < s.data.length && start + k < out.length; k++) {
      const pos = start + k;
      let g = s.gain ?? 1;
      if (pos >= next) g *= Math.max(0, 1 - (pos - next) / (0.03 * sr));
      out[pos]! += s.data[k]! * g;
    }
  });
  // Laptop mic: one-pole high-pass around 150 Hz, plus noise.
  const rc = 1 / (2 * Math.PI * 150);
  const alpha = rc / (rc + 1 / sr);
  const noise = seededNoise(seed);
  let prevX = 0;
  let prevY = 0;
  for (let i = 0; i < out.length; i++) {
    const x = out[i]!;
    const y = alpha * (prevY + x - prevX);
    prevX = x;
    prevY = y;
    out[i] = 0.5 * y + 0.004 * noise();
  }
  return out;
}

function detect(sr: number, signal: Float32Array): NoteEvent[] {
  const d = new NoteDetector(sr);
  const events: NoteEvent[] = [];
  for (let i = 0; i + HOP <= signal.length; i += HOP) {
    const e = d.push(signal.subarray(i, i + HOP));
    if (e) events.push(e);
  }
  return events;
}

describe('detector on sampled instruments (simulated mic)', () => {
  for (const inst of ['guitar', 'piano']) {
    it(`${inst}: double hits C3–B3 give at least 18 of 20 correct pairs`, () => {
      let ok = 0;
      let total = 0;
      const gaps = [0.5, 0.7, 0.9, 1.1];
      for (let midi = 48; midi < 60; midi++) {
        const s = sample(inst, midi);
        const gap = gaps[midi % gaps.length]!;
        const sig = render(s.sr, [{ data: s.data, at: 0.5 }, { data: s.data, at: 0.5 + gap }], 0.5 + gap + 1.5, midi);
        const ev = detect(s.sr, sig);
        total++;
        if (ev.length === 2 && ev.every((e) => e.midi === midi)) ok++;
        else console.log(inst, midi, ev.map((e) => `${e.midi}@${e.onsetMs.toFixed(0)}`));
      }
      expect(ok / total).toBeGreaterThanOrEqual(18 / 20);
    });
  }

  it('a held note appears once', () => {
    for (const inst of ['guitar', 'piano']) {
      for (const midi of [48, 52, 57]) {
        const s = sample(inst, midi);
        const ev = detect(s.sr, render(s.sr, [{ data: s.data, at: 0.5 }], 2.5));
        expect(ev.map((e) => e.midi)).toEqual([midi]);
      }
    }
  });

  it('interval A B A B with damped strings', () => {
    let ok = 0;
    const pairs = [[48, 52], [50, 53], [52, 55], [55, 59], [49, 51], [57, 58]] as const;
    for (const inst of ['guitar', 'piano']) {
      for (const [a, b] of pairs) {
        const A = sample(inst, a);
        const B = sample(inst, b);
        const strikes = [A, B, A, B].map((s, i) => ({ data: s.data, at: 0.5 + i * 0.7 }));
        const ev = detect(A.sr, render(A.sr, strikes, 4.5));
        if (ev.map((e) => e.midi).join() === [a, b, a, b].join()) ok++;
        else console.log(inst, a, b, ev.map((e) => e.midi));
      }
    }
    expect(ok).toBeGreaterThanOrEqual(11);
  });
});
