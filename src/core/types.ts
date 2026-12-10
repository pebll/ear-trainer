import type { FretId, Kind } from './frets';
import type { Attempt } from './round';

export type Instrument = 'guitar' | 'piano';

/** The only thing that is saved. Everything else is calculated from it. */
export interface Round {
  id: string;
  setId: string;
  at: number; // timestamp, ms
  fret: FretId;
  gig: boolean;
  kind: Kind;
  target: number[]; // MIDI
  attempts: Attempt[];
  replays: number;
  revealed: boolean;
  solved: boolean;
  instrument: Instrument;
}

export const SET_SIZE = 10;
