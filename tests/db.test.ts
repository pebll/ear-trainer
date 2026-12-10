import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { exportData, importData, loadRounds, loadSettings, NachklangDB, parseExport, saveRound, saveSettings } from '../src/store/db';
import { DEFAULT_SETTINGS } from '../src/core/settings';
import type { Round } from '../src/core/types';
import { totalXp, earMap } from '../src/core/progress';

const r = (i: number): Round => ({
  id: `id${i}`,
  setId: `s${Math.floor(i / 10)}`,
  at: 1_700_000_000_000 + i * 1000,
  fret: (i % 3) + 1,
  gig: false,
  kind: 'note',
  target: [48 + (i % 12)],
  attempts: [{ played: [48 + (i % 12)], verdicts: ['ok'], counted: false }],
  replays: i % 2,
  revealed: false,
  solved: true,
  instrument: 'guitar',
});

describe('store', () => {
  it('progress survives reopening the database', async () => {
    const a = new NachklangDB('t1');
    for (let i = 0; i < 25; i++) await saveRound(r(i), a);
    await saveSettings({ ...DEFAULT_SETTINGS, a4: 437, setupDone: true }, a);
    a.close();
    const b = new NachklangDB('t1');
    expect(await loadRounds(b)).toHaveLength(25);
    expect((await loadSettings(b)).a4).toBe(437);
  });

  it('export followed by import gives identical data', async () => {
    const a = new NachklangDB('t2');
    for (let i = 0; i < 37; i++) await saveRound(r(i), a);
    await saveSettings({ ...DEFAULT_SETTINGS, lang: 'de', setupDone: true }, a);
    const exported = await exportData(a);
    const text = JSON.stringify(exported);

    const b = new NachklangDB('t3');
    await saveRound({ ...r(99), id: 'stale' }, b);
    await importData(parseExport(text), b);
    const again = await exportData(b);
    expect({ ...again, exportedAt: 0 }).toEqual({ ...exported, exportedAt: 0 });
    expect(totalXp(again.rounds)).toBe(totalXp(exported.rounds));
    expect(earMap(again.rounds, 2e12)).toEqual(earMap(exported.rounds, 2e12));
  });

  it('rejects other files', () => {
    expect(() => parseExport('{"foo":1}')).toThrow(/not a Nachklang/);
  });
});
