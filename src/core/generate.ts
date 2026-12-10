// Question generation. Takes a random function, so tests are repeatable.
import type { FretConfig, Kind } from './frets';
import { HIGHEST, LOWEST, pitchClass } from './music';

export type Rng = () => number;

export interface Question {
  kind: Kind;
  target: number[];
  /** Ear-map item ("n4", "i-7"); phrases have none. */
  item: string | null;
  /** Phrases only. */
  key?: { tonic: number; mode: 'major' | 'minor' };
}

export interface ItemStat {
  mastery: number;
  rusty: boolean;
}

export const noteItem = (midi: number) => `n${pitchClass(midi)}`;
export const intervalItem = (semitones: number) => `i${semitones}`;

/** Ear-map item of a question target, or null for phrases. */
export function itemOf(kind: Kind, target: number[]): string | null {
  if (kind === 'note') return noteItem(target[0]!);
  if (kind === 'interval') return intervalItem(target[1]! - target[0]!);
  return null;
}

/** Weight = 1 + 2 × (1 − mastery) + (rusty ? 1 : 0). */
export const itemWeight = (s: ItemStat | undefined) => 1 + 2 * (1 - (s?.mastery ?? 0)) + (s?.rusty ? 1 : 0);

export const randInt = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
export const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.min(xs.length - 1, Math.floor(rng() * xs.length))]!;

export function weightedPick<T>(rng: Rng, xs: readonly T[], weight: (x: T) => number): T {
  const ws = xs.map(weight);
  const total = ws.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < xs.length; i++) {
    r -= ws[i]!;
    if (r < 0) return xs[i]!;
  }
  return xs[xs.length - 1]!;
}

const clampRange = (cfg: FretConfig) => ({ low: Math.max(LOWEST, cfg.low), high: Math.min(HIGHEST, cfg.high) });

function notesInRange(low: number, high: number, pc: number): number[] {
  const out: number[] = [];
  for (let m = low; m <= high; m++) if (pitchClass(m) === pc) out.push(m);
  return out;
}

function firstNotesFor(cfg: FretConfig, semitones: number): number[] {
  const { low, high } = clampRange(cfg);
  const out: number[] = [];
  for (let m = low; m <= high; m++) {
    const b = m + semitones;
    if (b >= LOWEST && b <= HIGHEST) out.push(m);
  }
  return out;
}

export interface GenerateOptions {
  stats?: ReadonlyMap<string, ItemStat>;
  /** The previous question, so the same one never comes twice in a row. */
  previous?: Question | null;
}

export function generate(cfg: FretConfig, rng: Rng, opts: GenerateOptions = {}): Question {
  if (cfg.kind === 'phrase') {
    const len = pick(rng, cfg.lengths ?? [4]);
    for (let i = 0; i < 20; i++) {
      const q = generatePhrase(rng, len, cfg.low, cfg.high);
      if (!opts.previous || q.target.join() !== opts.previous.target.join()) return q;
    }
    return generatePhrase(rng, len, cfg.low, cfg.high);
  }
  const stats = opts.stats ?? new Map<string, ItemStat>();
  const prevItem = opts.previous?.item ?? null;

  if (cfg.kind === 'note') {
    const { low, high } = clampRange(cfg);
    let pcs = (cfg.pcs ?? []).filter((pc) => notesInRange(low, high, pc).length > 0);
    if (pcs.length > 1 && prevItem) pcs = pcs.filter((pc) => `n${pc}` !== prevItem);
    if (!pcs.length) throw new Error('No notes fit this range');
    const pc = weightedPick(rng, pcs, (p) => itemWeight(stats.get(`n${p}`)));
    let options = notesInRange(low, high, pc);
    const prevNote = opts.previous?.target[0];
    if (options.length > 1) options = options.filter((m) => m !== prevNote);
    const midi = pick(rng, options);
    return { kind: 'note', target: [midi], item: noteItem(midi) };
  }

  let ints = (cfg.intervals ?? []).filter((s) => s !== 0 && firstNotesFor(cfg, s).length > 0);
  if (ints.length > 1 && prevItem) ints = ints.filter((s) => intervalItem(s) !== prevItem);
  if (!ints.length) throw new Error('No intervals fit this range');
  const semi = weightedPick(rng, ints, (s) => itemWeight(stats.get(intervalItem(s))));
  const first = pick(rng, firstNotesFor(cfg, semi));
  return { kind: 'interval', target: [first, first + semi], item: intervalItem(semi) };
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const CHORD_DEGREES = [0, 2, 4]; // scale degrees 1, 3 and 5

/** Scale step size: 70 % one step, 20 % a third, 10 % a fourth or fifth. */
function stepSize(rng: Rng): number {
  const r = rng();
  if (r < 0.7) return 1;
  if (r < 0.9) return 2;
  return rng() < 0.5 ? 3 : 4;
}

/**
 * Phrase generator from PLAN.md section 2. All notes stay within [low, high] ∩ E2–E5.
 */
export function generatePhrase(rng: Rng, length: number, low: number, high: number): Question {
  const lo = Math.max(LOWEST, low);
  const hi = Math.min(HIGHEST, high);
  for (let attempt = 0; attempt < 500; attempt++) {
    const tonic = randInt(rng, 0, 11);
    const mode = rng() < 0.5 ? 'major' : 'minor';
    const steps = mode === 'major' ? MAJOR : MINOR;
    // All scale notes in range, with their degree (0-based).
    const scale: { midi: number; degree: number }[] = [];
    for (let m = lo; m <= hi; m++) {
      const d = steps.indexOf(pitchClass(m - tonic));
      if (d >= 0) scale.push({ midi: m, degree: d });
    }
    const starts = scale.map((s, i) => ({ ...s, i })).filter((s) => CHORD_DEGREES.includes(s.degree));
    if (scale.length < 5 || !starts.length) continue;

    let idx = pick(rng, starts).i;
    let dir = rng() < 0.5 ? 1 : -1;
    const out = [scale[idx]!.midi];
    for (let n = 1; n < length; n++) {
      if (rng() < 0.25) dir = -dir;
      const size = stepSize(rng);
      let next = idx + dir * size;
      if (next < 0 || next >= scale.length) {
        dir = -dir; // turn around at the range limits
        next = idx + dir * size;
      }
      if (next < 0 || next >= scale.length) next = idx + dir; // tiny range fallback
      if (next < 0 || next >= scale.length) break;
      idx = next;
      out.push(scale[idx]!.midi);
    }
    if (out.length !== length) continue;
    if (!CHORD_DEGREES.includes(scale[idx]!.degree)) continue; // end on 1, 3 or 5
    if (hasTripleRepeat(out)) continue;
    return { kind: 'phrase', target: out, item: null, key: { tonic, mode } };
  }
  throw new Error('Could not generate a phrase');
}

export const hasTripleRepeat = (xs: number[]) => xs.some((x, i) => i >= 2 && x === xs[i - 1] && x === xs[i - 2]);
