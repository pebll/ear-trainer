import { DEFAULT_CAPO, type CapoSettings } from './frets';
import type { NoteLang } from './music';
import type { Instrument } from './types';

export interface Settings {
  setupDone: boolean;
  deviceId: string | null;
  /** From the tuning check. Sets the detector and detunes the app's sound. */
  a4: number;
  sound: Instrument;
  /** The instrument you play today. */
  instrument: Instrument;
  lang: NoteLang;
  /** Phrases without the first note's name. */
  hardMode: boolean;
  slow: boolean;
  theme: 'system' | 'dark' | 'light';
  dampingTipShown: boolean;
  lastExport: number | null;
  capo: CapoSettings;
}

export const DEFAULT_SETTINGS: Settings = {
  setupDone: false,
  deviceId: null,
  a4: 440,
  sound: 'piano',
  instrument: 'guitar',
  lang: 'en',
  hardMode: false,
  slow: false,
  theme: 'system',
  dampingTipShown: false,
  lastExport: null,
  capo: DEFAULT_CAPO,
};
