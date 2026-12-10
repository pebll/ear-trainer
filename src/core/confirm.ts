// Note events -> confirmed attempts. Pure: time is passed in (ms).
import type { Kind } from './frets';

export const MAX_GAP_MS = 2000; // note and interval: at most 2 s between notes
export const PHRASE_PAUSE_MS = 2000; // phrase: a 2 s pause ends the attempt

export interface Heard {
  midi: number;
  t: number;
}

export interface ConfirmState {
  heard: Heard[];
  /** Phrases: when Space was pressed, or null when not armed. */
  armedAt: number | null;
}

export const emptyConfirm = (): ConfirmState => ({ heard: [], armedAt: null });

export interface ConfirmResult {
  state: ConfirmState;
  /** A confirmed attempt, or null. */
  attempt: number[] | null;
}

/** Feed one detected note. */
export function pushNote(kind: Kind, s: ConfirmState, e: Heard): ConfirmResult {
  if (kind === 'phrase') {
    if (s.armedAt === null) return { state: s, attempt: null }; // free search, never confirms
    return { state: { ...s, heard: [...s.heard, e] }, attempt: null };
  }
  const last = s.heard[s.heard.length - 1];
  let heard = last && e.t - last.t > MAX_GAP_MS ? [e] : [...s.heard, e];

  if (kind === 'note') {
    heard = heard.slice(-2);
    const [a, b] = heard;
    if (a && b && a.midi === b.midi) return { state: emptyConfirm(), attempt: [a.midi] };
    return { state: { ...s, heard }, attempt: null };
  }

  // Interval: A B A B.
  heard = heard.slice(-4);
  if (heard.length === 4) {
    const [a, b, c, d] = heard as [Heard, Heard, Heard, Heard];
    if (a.midi === c.midi && b.midi === d.midi && a.midi !== b.midi) {
      return { state: emptyConfirm(), attempt: [a.midi, b.midi] };
    }
  }
  return { state: { ...s, heard }, attempt: null };
}

/** Phrases: press Space. Clears what was heard. */
export const arm = (t: number): ConfirmState => ({ heard: [], armedAt: t });

/** Phrases: call regularly. After a 2 s pause following at least one note, the attempt is done. */
export function tick(kind: Kind, s: ConfirmState, t: number): ConfirmResult {
  if (kind !== 'phrase' || s.armedAt === null || !s.heard.length) return { state: s, attempt: null };
  const last = s.heard[s.heard.length - 1]!;
  if (t - last.t < PHRASE_PAUSE_MS) return { state: s, attempt: null };
  return { state: emptyConfirm(), attempt: s.heard.map((h) => h.midi) };
}
