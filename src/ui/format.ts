import type { FretId } from '../core/frets';
import { noteName, pcName, shortIntervalName, intervalName, type NoteLang } from '../core/music';

export function itemLabel(item: string, lang: NoteLang): string {
  if (item.startsWith('n')) return pcName(Number(item.slice(1)), lang);
  return shortIntervalName(Number(item.slice(1)));
}

export function itemLongLabel(item: string, lang: NoteLang): string {
  if (item.startsWith('n')) return pcName(Number(item.slice(1)), lang);
  return intervalName(Number(item.slice(1)));
}

export const notesLabel = (target: number[], lang: NoteLang) => target.map((m) => noteName(m, lang)).join(' ');

export const fretTitle = (fret: FretId) => (fret === 'capo' ? 'Capo' : `Fret ${fret}`);

export const stars = (n: number) => '★'.repeat(n);
