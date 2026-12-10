// Attempt + target -> verdicts.
import { pitchClass } from './music';

export type Verdict = 'ok' | 'x' | 'octave';
export type Arrow = 'up' | 'down' | null;

/** One verdict per note, or null if the number of notes differs. */
export function judge(played: number[], target: number[]): Verdict[] | null {
  if (played.length !== target.length) return null;
  return played.map((p, i) => {
    const t = target[i]!;
    if (p === t) return 'ok';
    if (pitchClass(p) === pitchClass(t)) return 'octave';
    return 'x';
  });
}

export const isSolved = (v: Verdict[]) => v.every((x) => x === 'ok');
export const hasMistake = (v: Verdict[]) => v.includes('x');

/** Arrows for wrong notes: which way to go. */
export function arrows(played: number[], target: number[], verdicts: Verdict[]): Arrow[] {
  return verdicts.map((v, i) => (v === 'x' ? (target[i]! > played[i]! ? 'up' : 'down') : null));
}

export const verdictSymbol = (v: Verdict) => (v === 'ok' ? '✓' : v === 'x' ? 'X' : '~');
export const arrowSymbol = (a: Arrow) => (a === 'up' ? '↑' : a === 'down' ? '↓' : '');
