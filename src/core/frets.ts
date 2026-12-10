// The level table from PLAN.md section 2.
import { parseNote } from './music';

export type Kind = 'note' | 'interval' | 'phrase';
export type FretId = number | 'capo';

export interface FretConfig {
  fret: FretId;
  kind: Kind;
  label: string;
  /** Frets with an inlay dot offer a gig. */
  gig: boolean;
  /** Note frets: allowed pitch classes. */
  pcs?: number[];
  /** Interval frets: allowed signed semitones. */
  intervals?: number[];
  /** Note frets: range of the note. Interval frets: range of the first note. Phrase frets: range of every note. */
  low: number;
  high: number;
  /** Phrase frets: number of notes. */
  lengths?: number[];
}

const ALL_PCS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const up = (xs: number[]) => xs;
const down = (xs: number[]) => xs.map((x) => -x);
const C3 = parseNote('C3');
const B3 = parseNote('B3');
const B4 = parseNote('B4');
const E2 = parseNote('E2');
const E5 = parseNote('E5');
const ALL12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export const FRETS: FretConfig[] = [
  { fret: 1, kind: 'note', label: 'All 12 notes, C3–B3', gig: false, pcs: ALL_PCS, low: C3, high: B3 },
  { fret: 2, kind: 'note', label: 'All 12 notes, C3–B4', gig: false, pcs: ALL_PCS, low: C3, high: B4 },
  { fret: 3, kind: 'note', label: 'All 12 notes, E2–E5', gig: true, pcs: ALL_PCS, low: E2, high: E5 },
  { fret: 4, kind: 'interval', label: '2nds and 3rds, up', gig: false, intervals: up([1, 2, 3, 4]), low: C3, high: B3 },
  { fret: 5, kind: 'interval', label: '2nds to 5ths, up', gig: true, intervals: up([1, 2, 3, 4, 5, 7]), low: C3, high: B3 },
  { fret: 6, kind: 'interval', label: 'All 12, up', gig: false, intervals: up(ALL12), low: C3, high: B3 },
  { fret: 7, kind: 'interval', label: '2nds to 5ths, down', gig: true, intervals: down([1, 2, 3, 4, 5, 7]), low: C3, high: B4 },
  { fret: 8, kind: 'interval', label: 'All 12, down', gig: false, intervals: down(ALL12), low: C3, high: B4 },
  { fret: 9, kind: 'interval', label: 'All 12, up and down', gig: true, intervals: [...up(ALL12), ...down(ALL12)], low: E2, high: E5 },
  { fret: 10, kind: 'phrase', label: 'Phrases of 3–4 notes', gig: false, lengths: [3, 4], low: C3, high: B4 },
  { fret: 11, kind: 'phrase', label: 'Phrases of 5–6 notes', gig: false, lengths: [5, 6], low: C3, high: B4 },
  { fret: 12, kind: 'phrase', label: 'Phrases of 7–8 notes', gig: true, lengths: [7, 8], low: E2, high: E5 },
];

export const fretConfig = (fret: number): FretConfig => {
  const f = FRETS.find((x) => x.fret === fret);
  if (!f) throw new Error(`No fret ${fret}`);
  return f;
};

export const GIG_FRETS = FRETS.filter((f) => f.gig).map((f) => f.fret as number);

/** Capo settings, chosen by the player. */
export interface CapoSettings {
  kind: Kind;
  pcs: number[];
  intervals: number[];
  low: number;
  high: number;
  lengths: number[];
  /** Ignore the other choices: any kind, anything in E2–E5. */
  random: boolean;
}

export const DEFAULT_CAPO: CapoSettings = {
  kind: 'note',
  pcs: ALL_PCS,
  intervals: [...up(ALL12), ...down(ALL12)],
  low: C3,
  high: B4,
  lengths: [3, 4, 5],
  random: false,
};

export function capoConfig(c: CapoSettings, kind?: Kind): FretConfig {
  if (c.random) {
    const k = kind ?? 'note';
    return {
      fret: 'capo',
      kind: k,
      label: 'Capo: fully random',
      gig: false,
      pcs: ALL_PCS,
      intervals: [...up(ALL12), ...down(ALL12)],
      low: E2,
      high: E5,
      lengths: [3, 4, 5, 6, 7, 8],
    };
  }
  return {
    fret: 'capo',
    kind: c.kind,
    label: 'Capo: free play',
    gig: false,
    pcs: c.pcs.length ? c.pcs : ALL_PCS,
    intervals: c.intervals.length ? c.intervals : [1],
    low: Math.min(c.low, c.high),
    high: Math.max(c.low, c.high),
    lengths: c.lengths.length ? c.lengths : [4],
  };
}

/** Multiplier for XP: 1 + 0.1 × (fret − 1); capo pays 1×. */
export const fretMultiplier = (fret: FretId) => (fret === 'capo' ? 1 : 1 + 0.1 * (fret - 1));
