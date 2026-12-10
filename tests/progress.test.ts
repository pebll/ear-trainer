import { describe, expect, it } from 'vitest';
import {
  badges,
  baseXp,
  DAY,
  earMap,
  fretMastered,
  observation,
  rankFor,
  sets,
  starsPerFret,
  suggestedFret,
  summarizeSet,
  thisWeekDays,
  totalXp,
  weeksInARow,
  weekStart,
} from '../src/core/progress';
import type { Round } from '../src/core/types';
import type { FretId, Kind } from '../src/core/frets';
import { pcName } from '../src/core/music';

let n = 0;
interface Opts {
  setId?: string;
  at?: number;
  fret?: FretId;
  gig?: boolean;
  kind?: Kind;
  target?: number[];
  mistakes?: number;
  revealed?: boolean;
  solved?: boolean;
  instrument?: 'guitar' | 'piano';
}
function round(o: Opts = {}): Round {
  const target = o.target ?? [48];
  const wrong = target.map((t) => t + 1);
  const m = o.mistakes ?? 0;
  const solved = o.solved ?? true;
  const attempts: Round['attempts'] = Array.from({ length: m }, (_, i) => ({
    played: wrong.map((w) => w + i),
    verdicts: target.map(() => 'x' as const),
    counted: true,
  }));
  if (solved) attempts.push({ played: target, verdicts: target.map(() => 'ok' as const), counted: false });
  return {
    id: `r${n++}`,
    setId: o.setId ?? 's1',
    at: o.at ?? 1_700_000_000_000 + n * 1000,
    fret: o.fret ?? 1,
    gig: o.gig ?? false,
    kind: o.kind ?? 'note',
    target,
    attempts,
    replays: 0,
    revealed: o.revealed ?? false,
    solved,
    instrument: o.instrument ?? 'guitar',
  };
}
const set = (mistakes: number[], o: Opts = {}) => mistakes.map((m, i) => round({ ...o, mistakes: m, at: (o.at ?? 1_700_000_000_000) + i * 1000 }));

describe('XP', () => {
  it('per round', () => {
    expect(baseXp(round({ mistakes: 0 }))).toBe(10);
    expect(baseXp(round({ mistakes: 1 }))).toBe(7);
    expect(baseXp(round({ mistakes: 2 }))).toBe(4);
    expect(baseXp(round({ mistakes: 3 }))).toBe(4);
    expect(baseXp(round({ mistakes: 4 }))).toBe(2);
    expect(baseXp(round({ mistakes: 9 }))).toBe(2);
    expect(baseXp(round({ mistakes: 8, revealed: true }))).toBe(0);
  });
  it('fret multiplier, Resonance and set bonus, rounded at the end', () => {
    // Fret 1, all clean: 10 × 10 + resonance 1+2+3+4+5+5+5+5+5+5 = 40, + 20.
    expect(summarizeSet(set(Array(10).fill(0))).xp).toBe(160);
    // Fret 12 pays 2.1×: 210 + 40 + 20.
    expect(summarizeSet(set(Array(10).fill(0), { fret: 12, setId: 'b' })).xp).toBe(270);
    // Resonance resets after a non-clean round.
    const s = summarizeSet(set([0, 0, 1, 0, 0, 0], { setId: 'c' }));
    expect(s.resonance).toEqual([1, 2, 0, 1, 2, 3]);
    expect(s.bestResonance).toBe(3);
    expect(s.finished).toBe(false);
    expect(s.xp).toBe(5 * 10 + 7 + 9); // no set bonus when quitting early
    // Rounding: fret 2 (1.1×), one round with 1 mistake = 7.7 -> 8.
    expect(summarizeSet([round({ fret: 2, mistakes: 1, setId: 'd' })]).xp).toBe(8);
  });
  it('gigs pay double', () => {
    expect(summarizeSet(set(Array(10).fill(0), { fret: 3, gig: true, setId: 'g' })).xp).toBe(2 * (120 + 40 + 20));
  });
  it('a normal low-fret set pays roughly 80–150', () => {
    const xp = summarizeSet(set([0, 1, 2, 0, 0, 1, 4, 0, 1, 0], { setId: 'n' })).xp;
    expect(xp).toBeGreaterThanOrEqual(80);
    expect(xp).toBeLessThanOrEqual(150);
  });
});

describe('stars, gigs, suggestion', () => {
  it('stars per fret, best set counts', () => {
    const rs = [
      ...set([0, 1, 2, 2, 4, 0, 0, 0, 0, 0], { setId: 'a' }), // finished: ★
      ...set([0, 1, 1, 0, 0, 0, 0, 0, 2, 2], { setId: 'b', fret: 2 }), // 8 good: ★★
      ...set([0, 0, 0, 0, 0, 0, 0, 0, 0, 1], { setId: 'c', fret: 3 }), // 9 clean: ★★★
      ...set([0, 0], { setId: 'd', fret: 4 }), // unfinished: none
    ];
    const stars = starsPerFret(rs);
    expect(stars.get(1)).toBe(1);
    expect(stars.get(2)).toBe(2);
    expect(stars.get(3)).toBe(3);
    expect(stars.get(4)).toBe(0);
  });
  it('a gig passes with 8 of 10 solved', () => {
    const pass = [...set(Array(8).fill(0), { setId: 'g', fret: 3, gig: true }), round({ setId: 'g', fret: 3, gig: true, mistakes: 3, solved: false }), round({ setId: 'g', fret: 3, gig: true, mistakes: 3, solved: false })];
    expect(summarizeSet(pass).gigPassed).toBe(true);
    const fail = [...pass.slice(0, 7), ...Array.from({ length: 3 }, () => round({ setId: 'g', fret: 3, gig: true, mistakes: 3, solved: false }))];
    expect(summarizeSet(fail).gigPassed).toBe(false);
  });
  it('suggests the lowest fret without 8 of the last 10 good', () => {
    expect(suggestedFret([])).toBe(1);
    const rs = set([0, 1, 0, 0, 2, 0, 0, 0, 1, 3]);
    expect(fretMastered(rs, 1)).toBe(true);
    expect(suggestedFret(rs)).toBe(2);
    const worse = [...rs, ...set([2, 2], { setId: 'x', at: 1_800_000_000_000 })];
    expect(fretMastered(worse, 1)).toBe(false);
  });
});

describe('ranks', () => {
  it('follow the table', () => {
    expect(rankFor(0).name).toBe('Bedroom player');
    expect(rankFor(79).name).toBe('Bedroom player');
    expect(rankFor(80).name).toBe('Campfire');
    expect(rankFor(620)).toMatchObject({ name: 'Open mic', index: 4, next: 900 });
    expect(rankFor(16000)).toMatchObject({ name: 'Golden ear', index: 12, next: null });
  });
});

describe('ear map', () => {
  it('mastery is a moving average', () => {
    const now = 1_700_000_100_000;
    const m = earMap([round({ mistakes: 0, at: 1 }), round({ mistakes: 1, at: 2 })], now).get('n0')!;
    expect(m.mastery).toBeCloseTo(0.75 * 0.25 + 0.25 * 0.6);
    expect(m.attempts).toBe(2);
  });
  it('gold needs 0.8 and 5 attempts', () => {
    const rs = Array.from({ length: 6 }, (_, i) => round({ at: i, target: [50] }));
    expect(earMap(rs.slice(0, 5), 10).get('n2')!.shine).toBe('bright'); // 1 - 0.75^5 = 0.76
    expect(earMap(rs, 10).get('n2')!.shine).toBe('gold'); // 0.82
  });
  it('intervals are separate items per direction; phrases do not count', () => {
    const map = earMap(
      [round({ kind: 'interval', target: [48, 52] }), round({ kind: 'interval', target: [52, 48] }), round({ kind: 'phrase', target: [48, 50, 52] })],
      2e12,
    );
    expect(map.get('i4')!.attempts).toBe(1);
    expect(map.get('i-4')!.attempts).toBe(1);
    expect([...map.values()].reduce((a, m) => a + m.attempts, 0)).toBe(2);
  });
  it('rust after 14 days; one clean answer removes it', () => {
    const t0 = 1_700_000_000_000;
    const first = round({ at: t0 });
    expect(earMap([first], t0 + 13 * DAY).get('n0')!.rusty).toBe(false);
    expect(earMap([first], t0 + 15 * DAY).get('n0')!.rusty).toBe(true);
    const sloppy = round({ at: t0 + 15 * DAY, mistakes: 1 });
    expect(earMap([first, sloppy], t0 + 15 * DAY).get('n0')!.rusty).toBe(true);
    const clean = round({ at: t0 + 15 * DAY + 1000 });
    const m = earMap([first, sloppy, clean], t0 + 15 * DAY + 2000).get('n0')!;
    expect(m.rusty).toBe(false);
    expect(m.polished).toBe(1);
  });
});

describe('weeks', () => {
  const monday = new Date(2026, 10, 2, 12).getTime(); // Mon 2 Nov 2026, noon
  const finishedSetOn = (t: number, id: string) => set(Array(10).fill(0), { setId: id, at: t });
  it('counts days with a finished set this week', () => {
    const rs = [...finishedSetOn(monday, 'a'), ...finishedSetOn(monday + 3600e3, 'b'), ...finishedSetOn(monday + DAY, 'c')];
    expect(thisWeekDays(rs, monday + 2 * DAY)).toBe(2);
    expect(weekStart(monday + 6 * DAY)).toBe(weekStart(monday));
    expect(weekStart(monday + 7 * DAY)).not.toBe(weekStart(monday));
  });
  it('counts weeks in a row; the current week never breaks the run', () => {
    const rs: Round[] = [];
    for (let w = 0; w < 3; w++) for (let d = 0; d < 4; d++) rs.push(...finishedSetOn(monday + w * 7 * DAY + d * DAY, `w${w}d${d}`));
    const week4 = monday + 21 * DAY;
    expect(weeksInARow(rs, week4)).toBe(3);
    const now = monday + 15 * DAY;
    expect(weeksInARow(rs.filter((r) => r.at <= now), now)).toBe(2); // current week (3rd) not yet met: 2 + 0
    expect(weeksInARow(rs, monday + 28 * DAY)).toBe(0); // a missed week breaks it
  });
});

describe('badges', () => {
  it('first clean set, long memory, bilingual', () => {
    const rs = [
      ...set(Array(10).fill(0), { setId: 'a' }),
      ...set(Array(10).fill(1), { setId: 'b', instrument: 'piano' }),
      round({ kind: 'phrase', target: [48, 50, 52, 53, 55, 57, 59, 60], fret: 12, setId: 'c' }),
    ];
    const b = badges(rs, 2e12);
    expect(b.has('first-clean-set')).toBe(true);
    expect(b.has('bilingual')).toBe(true);
    expect(b.has('long-memory')).toBe(true);
    expect(b.has('full-circle')).toBe(false);
  });
  it('full circle, tritone tamer, both ways', () => {
    const rs: Round[] = [];
    let t = 0;
    for (let pc = 0; pc < 12; pc++) for (let k = 0; k < 6; k++) rs.push(round({ target: [48 + pc], at: t++ }));
    for (const semi of [6, 5, -5]) for (let k = 0; k < 6; k++) rs.push(round({ kind: 'interval', target: [55, 55 + semi], at: t++ }));
    const b = badges(rs, t);
    expect(b.has('full-circle')).toBe(true);
    expect(b.has('tritone-tamer')).toBe(true);
    expect(b.has('both-ways')).toBe(true);
  });
  it('rust remover and twelfth fret', () => {
    const rs: Round[] = [];
    for (let pc = 0; pc < 10; pc++) {
      rs.push(round({ target: [48 + pc], at: 0 }));
      rs.push(round({ target: [48 + pc], at: 20 * DAY }));
    }
    rs.push(...set(Array(10).fill(0), { setId: 'gig12', fret: 12, gig: true, kind: 'phrase', target: [48, 50, 52], at: 30 * DAY }));
    const b = badges(rs, 30 * DAY + 1e6);
    expect(b.has('rust-remover')).toBe(true);
    expect(b.has('twelfth-fret')).toBe(true);
  });
});

describe('recalculation', () => {
  it('everything comes from the rounds alone', () => {
    const rs = [...set([0, 1, 2, 0, 0, 0, 0, 1, 0, 4], { setId: 'a' }), ...set([0, 0, 0], { setId: 'b', fret: 5, kind: 'interval', target: [48, 55] })];
    const shuffled = [...rs].reverse();
    expect(totalXp(shuffled)).toBe(totalXp(rs));
    expect(sets(shuffled).map((s) => s.xp)).toEqual(sets(rs).map((s) => s.xp));
    const round2 = JSON.parse(JSON.stringify(rs)) as Round[];
    expect(earMap(round2, 2e12)).toEqual(earMap(rs, 2e12));
  });
});

describe('observation', () => {
  it('names interval confusions', () => {
    const r = (target: number[], played: number[]): Round => ({
      ...round({ kind: 'interval', target }),
      attempts: [
        { played, verdicts: ['ok', 'x'], counted: true },
        { played: target, verdicts: ['ok', 'ok'], counted: false },
      ],
    });
    const rs = [r([48, 53], [48, 55]), r([50, 57], [50, 55]), r([48, 55], [48, 53]), r([48, 52], [48, 51])];
    expect(observation(rs, (pc) => pcName(pc))).toBe('You confuse fifths and fourths. 3 of 4 mistakes.');
  });
  it('praises a clean set', () => {
    expect(observation(set(Array(10).fill(0)), (pc) => pcName(pc))).toMatch(/Not a single mistake/);
  });
});
