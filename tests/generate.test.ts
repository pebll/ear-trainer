import { describe, expect, it } from 'vitest';
import { FRETS, capoConfig, DEFAULT_CAPO, fretConfig } from '../src/core/frets';
import { generate, generatePhrase, hasTripleRepeat, itemWeight, type Question } from '../src/core/generate';
import { pitchClass } from '../src/core/music';
import { seeded } from './rng';

describe('generate', () => {
  it('keeps every note within E2–E5 and the fret range, on every fret', () => {
    for (const cfg of FRETS) {
      const rng = seeded(cfg.fret as number);
      let prev: Question | null = null;
      for (let i = 0; i < 400; i++) {
        const q = generate(cfg, rng, { previous: prev });
        for (const m of q.target) {
          expect(m).toBeGreaterThanOrEqual(40);
          expect(m).toBeLessThanOrEqual(76);
        }
        if (cfg.kind !== 'interval') for (const m of q.target) expect(m >= cfg.low && m <= cfg.high).toBe(true);
        else {
          expect(q.target[0]! >= cfg.low && q.target[0]! <= cfg.high).toBe(true);
          expect(cfg.intervals).toContain(q.target[1]! - q.target[0]!);
        }
        if (prev) expect(q.target.join()).not.toBe(prev.target.join());
        if (prev && q.item) expect(q.item).not.toBe(prev.item);
        prev = q;
      }
    }
  });
  it('fret 1 covers all 12 notes in C3–B3', () => {
    const rng = seeded(1);
    const seen = new Set<number>();
    for (let i = 0; i < 300; i++) seen.add(generate(fretConfig(1), rng).target[0]!);
    expect([...seen].sort((a, b) => a - b)).toEqual([48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59]);
  });
  it('weights items by mastery and rust', () => {
    expect(itemWeight(undefined)).toBe(3);
    expect(itemWeight({ mastery: 1, rusty: false })).toBe(1);
    expect(itemWeight({ mastery: 1, rusty: true })).toBe(2);
    const stats = new Map(Array.from({ length: 12 }, (_, pc) => [`n${pc}`, { mastery: pc === 0 ? 0 : 1, rusty: false }]));
    const rng = seeded(7);
    let c = 0;
    for (let i = 0; i < 3000; i++) if (generate(fretConfig(1), rng, { stats }).target[0] === 48) c++;
    // C weighs 3, the others 1 each: 3/14 ≈ 21 %.
    expect(c / 3000).toBeGreaterThan(0.17);
    expect(c / 3000).toBeLessThan(0.26);
  });
  it('capo random works for every kind', () => {
    const rng = seeded(3);
    for (const kind of ['note', 'interval', 'phrase'] as const) generate(capoConfig({ ...DEFAULT_CAPO, random: true }, kind), rng);
  });
});

describe('phrase generator', () => {
  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  const MINOR = [0, 2, 3, 5, 7, 8, 10];
  it('follows the rules in section 2', () => {
    const rng = seeded(42);
    const sizes = new Map<number, number>();
    for (let i = 0; i < 2000; i++) {
      const len = 3 + (i % 6);
      const q = generatePhrase(rng, len, 48, 71);
      const scale = q.key!.mode === 'major' ? MAJOR : MINOR;
      const deg = (m: number) => scale.indexOf(pitchClass(m - q.key!.tonic));
      expect(q.target).toHaveLength(len);
      q.target.forEach((m) => {
        expect(deg(m)).toBeGreaterThanOrEqual(0); // one key
        expect(m >= 48 && m <= 71).toBe(true);
      });
      expect([0, 2, 4]).toContain(deg(q.target[0]!));
      expect([0, 2, 4]).toContain(deg(q.target[len - 1]!));
      expect(hasTripleRepeat(q.target)).toBe(false);
      for (let k = 1; k < len; k++) {
        // size in scale steps
        const a = q.target[k - 1]!;
        const b = q.target[k]!;
        let steps = 0;
        for (let m = Math.min(a, b) + 1; m <= Math.max(a, b); m++) if (deg(m) >= 0) steps++;
        sizes.set(steps, (sizes.get(steps) ?? 0) + 1);
        expect(steps).toBeGreaterThanOrEqual(1);
        expect(steps).toBeLessThanOrEqual(4);
      }
    }
    const total = [...sizes.values()].reduce((a, b) => a + b, 0);
    // The end-on-1-3-5 filter shifts the mix a little; steps still dominate.
    expect(sizes.get(1)! / total).toBeGreaterThan(0.55);
    expect(sizes.get(2)! / total).toBeGreaterThan(0.12);
  });
});
