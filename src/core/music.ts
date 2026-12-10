// MIDI numbers, note names and interval names. Sharps only.

export const LOWEST = 40; // E2
export const HIGHEST = 76; // E5

export type NoteLang = 'en' | 'de';

const NAMES_EN = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const;
const NAMES_DE = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'H'] as const;

export const pitchClass = (midi: number) => ((midi % 12) + 12) % 12;
export const octaveOf = (midi: number) => Math.floor(midi / 12) - 1;

/** Name without octave, e.g. "C♯". */
export function pcName(pc: number, lang: NoteLang = 'en'): string {
  return (lang === 'de' ? NAMES_DE : NAMES_EN)[pitchClass(pc)]!;
}

/** Name with octave, e.g. "C♯4". MIDI 60 = C4. */
export function noteName(midi: number, lang: NoteLang = 'en'): string {
  return pcName(midi, lang) + octaveOf(midi);
}

/** Parses "C3", "C#3", "C♯3", "H2". */
export function parseNote(name: string): number {
  const m = /^([A-Ha-h])([#♯]?)(-?\d)$/.exec(name.trim());
  if (!m) throw new Error(`Bad note name: ${name}`);
  const letter = m[1]!.toUpperCase();
  const base: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, H: 11 };
  return (Number(m[3]) + 1) * 12 + base[letter]! + (m[2] ? 1 : 0);
}

export const INTERVAL_NAMES = [
  'unison',
  'minor second',
  'major second',
  'minor third',
  'major third',
  'perfect fourth',
  'tritone',
  'perfect fifth',
  'minor sixth',
  'major sixth',
  'minor seventh',
  'major seventh',
  'octave',
] as const;

export const INTERVAL_SHORT = ['P1', 'm2', 'M2', 'm3', 'M3', 'P4', 'TT', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8'] as const;

/** Signed semitones, e.g. -4 -> "major third, down". */
export function intervalName(semitones: number): string {
  const size = Math.abs(semitones);
  const name = INTERVAL_NAMES[size] ?? `${size} semitones`;
  if (size === 0) return name;
  return `${name}, ${semitones > 0 ? 'up' : 'down'}`;
}

export function shortIntervalName(semitones: number): string {
  const size = Math.abs(semitones);
  return `${INTERVAL_SHORT[size] ?? size}${semitones > 0 ? '↑' : semitones < 0 ? '↓' : ''}`;
}

/** Family name used in observations, e.g. 5 and 7 -> "fourths", "fifths". */
export function intervalFamily(size: number): string {
  return ['unisons', 'seconds', 'seconds', 'thirds', 'thirds', 'fourths', 'tritones', 'fifths', 'sixths', 'sixths', 'sevenths', 'sevenths', 'octaves'][
    Math.abs(size)
  ] ?? 'intervals';
}

export const inRange = (midi: number) => midi >= LOWEST && midi <= HIGHEST;

/** Hz for a MIDI number. */
export const midiToHz = (midi: number, a4 = 440) => a4 * 2 ** ((midi - 69) / 12);
