// Saves rounds and settings in IndexedDB. Only facts are saved.
import Dexie, { type Table } from 'dexie';
import { DEFAULT_SETTINGS, type Settings } from '../core/settings';
import type { Round } from '../core/types';

interface KV {
  key: string;
  value: unknown;
}

export class NachklangDB extends Dexie {
  rounds!: Table<Round, string>;
  kv!: Table<KV, string>;
  constructor(name = 'nachklang') {
    super(name);
    this.version(1).stores({ rounds: 'id, setId, at, fret', kv: 'key' });
  }
}

export const db = new NachklangDB();

export async function loadRounds(d = db): Promise<Round[]> {
  return d.rounds.orderBy('at').toArray();
}

export async function saveRound(r: Round, d = db) {
  await d.rounds.put(r);
}

export async function loadSettings(d = db): Promise<Settings> {
  const row = await d.kv.get('settings');
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) };
}

export async function saveSettings(s: Settings, d = db) {
  await d.kv.put({ key: 'settings', value: s });
}

export interface ExportFile {
  app: 'nachklang';
  version: 1;
  exportedAt: number;
  settings: Settings;
  rounds: Round[];
}

export async function exportData(d = db): Promise<ExportFile> {
  return { app: 'nachklang', version: 1, exportedAt: Date.now(), settings: await loadSettings(d), rounds: await loadRounds(d) };
}

export function parseExport(text: string): ExportFile {
  const data = JSON.parse(text) as Partial<ExportFile>;
  if (data.app !== 'nachklang' || data.version !== 1 || !Array.isArray(data.rounds)) {
    throw new Error('This is not a Nachklang export file.');
  }
  for (const r of data.rounds) {
    if (typeof r.id !== 'string' || typeof r.setId !== 'string' || !Array.isArray(r.target) || !Array.isArray(r.attempts)) {
      throw new Error('The export file is damaged.');
    }
  }
  return data as ExportFile;
}

/** Replaces everything with the file's contents. */
export async function importData(file: ExportFile, d = db) {
  await d.transaction('rw', d.rounds, d.kv, async () => {
    await d.rounds.clear();
    await d.rounds.bulkPut(file.rounds);
    await d.kv.put({ key: 'settings', value: { ...DEFAULT_SETTINGS, ...file.settings } });
  });
}

/** Trap 5: ask the browser not to evict our data. */
export async function askPersistence(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
