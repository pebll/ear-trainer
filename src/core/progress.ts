// XP, Resonance, stars, gigs, ranks, mastery, rust, weeks and badges.
// Pure functions over Round[]. Nothing here is ever saved.
import { fretMultiplier, type FretId } from './frets';
import { itemOf } from './generate';
import { intervalFamily } from './music';
import { SET_SIZE, type Round, type Instrument } from './types';

export const DAY = 24 * 3600 * 1000;
export const RUST_DAYS = 14;
export const WEEKLY_GOAL = 4;
export const SET_BONUS = 20;
export const RESONANCE_MAX = 5;

export const roundMistakes = (r: Round) => r.attempts.filter((a) => a.counted).length;
export const isClean = (r: Round) => r.solved && !r.revealed && roundMistakes(r) === 0;
/** Solved with at most 1 mistake, answer not shown. */
export const isGood = (r: Round) => r.solved && !r.revealed && roundMistakes(r) <= 1;

/** XP per round before the fret multiplier. */
export function baseXp(r: Round): number {
  if (r.revealed || !r.solved) return 0;
  const m = roundMistakes(r);
  if (m === 0) return 10;
  if (m === 1) return 7;
  if (m <= 3) return 4;
  return 2;
}

/** Score s for mastery: 1 clean, 0.6 one mistake, 0.3 for 2–3, otherwise 0. */
export function masteryScore(r: Round): number {
  if (r.revealed || !r.solved) return 0;
  const m = roundMistakes(r);
  if (m === 0) return 1;
  if (m === 1) return 0.6;
  if (m <= 3) return 0.3;
  return 0;
}

const byTime = (rs: readonly Round[]) => [...rs].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));

// ---------- Sets ----------

export interface SetSummary {
  setId: string;
  fret: FretId;
  gig: boolean;
  start: number;
  end: number;
  rounds: Round[];
  finished: boolean;
  /** XP per round, already including multiplier and Resonance (unrounded). */
  roundXp: number[];
  /** Resonance bonus per round. */
  resonance: number[];
  bestResonance: number;
  xp: number; // rounded total
  clean: number;
  good: number;
  solvedCount: number;
  stars: 0 | 1 | 2 | 3;
  gigPassed: boolean;
  instrument: Instrument;
}

export function summarizeSet(roundsInSet: readonly Round[]): SetSummary {
  const rounds = byTime(roundsInSet);
  const first = rounds[0]!;
  let streak = 0;
  let bestResonance = 0;
  const resonance: number[] = [];
  const roundXp = rounds.map((r) => {
    let bonus = 0;
    if (isClean(r)) {
      streak++;
      bonus = Math.min(streak, RESONANCE_MAX);
    } else streak = 0;
    bestResonance = Math.max(bestResonance, streak);
    resonance.push(bonus);
    return baseXp(r) * fretMultiplier(r.fret) * (r.gig ? 2 : 1) + bonus * (r.gig ? 2 : 1);
  });
  const finished = rounds.length >= SET_SIZE;
  const raw = roundXp.reduce((a, b) => a + b, 0) + (finished ? SET_BONUS * (first.gig ? 2 : 1) : 0);
  const clean = rounds.filter(isClean).length;
  const good = rounds.filter(isGood).length;
  const solvedCount = rounds.filter((r) => r.solved && !r.revealed).length;
  let stars: SetSummary['stars'] = 0;
  if (finished) {
    stars = 1;
    if (good >= 8) stars = 2;
    if (clean >= 9) stars = 3;
  }
  return {
    setId: first.setId,
    fret: first.fret,
    gig: first.gig,
    start: first.at,
    end: rounds[rounds.length - 1]!.at,
    rounds,
    finished,
    roundXp,
    resonance,
    bestResonance,
    xp: Math.round(raw),
    clean,
    good,
    solvedCount,
    stars,
    gigPassed: first.gig && finished && solvedCount >= 8,
    instrument: first.instrument,
  };
}

export function sets(rounds: readonly Round[]): SetSummary[] {
  const groups = new Map<string, Round[]>();
  for (const r of rounds) {
    const g = groups.get(r.setId);
    if (g) g.push(r);
    else groups.set(r.setId, [r]);
  }
  return [...groups.values()].map(summarizeSet).sort((a, b) => a.start - b.start || a.setId.localeCompare(b.setId));
}

export const totalXp = (rounds: readonly Round[]) => sets(rounds).reduce((a, s) => a + s.xp, 0);

// ---------- Stars, gigs, suggestion ----------

export function starsPerFret(rounds: readonly Round[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const s of sets(rounds)) {
    if (s.fret === 'capo') continue;
    out.set(s.fret, Math.max(out.get(s.fret) ?? 0, s.stars));
  }
  return out;
}

export function gigsPassed(rounds: readonly Round[]): Set<number> {
  const out = new Set<number>();
  for (const s of sets(rounds)) if (s.gigPassed && s.fret !== 'capo') out.add(s.fret);
  return out;
}

/** At least 8 of the last 10 rounds on this fret solved with at most 1 mistake. */
export function fretMastered(rounds: readonly Round[], fret: number): boolean {
  const last = byTime(rounds.filter((r) => r.fret === fret)).slice(-10);
  return last.length >= 10 && last.filter(isGood).length >= 8;
}

/** The lowest fret that isn't mastered yet. 12 when all are. */
export function suggestedFret(rounds: readonly Round[]): number {
  for (let f = 1; f <= 12; f++) if (!fretMastered(rounds, f)) return f;
  return 12;
}

// ---------- Ranks ----------

export const RANKS = [
  ['Bedroom player', 0],
  ['Campfire', 80],
  ['Busker', 250],
  ['Open mic', 500],
  ['Garage band', 900],
  ['Local support', 1500],
  ['Club night', 2400],
  ['Touring', 3700],
  ['Festival slot', 5500],
  ['Headliner', 8000],
  ['Session legend', 11500],
  ['Golden ear', 16000],
] as const;

export interface RankInfo {
  index: number; // 1..12
  name: string;
  min: number;
  next: number | null;
  nextName: string | null;
}

export function rankFor(xp: number): RankInfo {
  let i = 0;
  while (i + 1 < RANKS.length && xp >= RANKS[i + 1]![1]) i++;
  const next = RANKS[i + 1];
  return { index: i + 1, name: RANKS[i]![0], min: RANKS[i]![1], next: next?.[1] ?? null, nextName: next?.[0] ?? null };
}

/** Ranks 4, 7 and 10 unlock a new neck look. */
export function neckLook(rankIndex: number): 'rosewood' | 'maple-board' | 'ebony-board' | 'gold' {
  if (rankIndex >= 10) return 'gold';
  if (rankIndex >= 7) return 'ebony-board';
  if (rankIndex >= 4) return 'maple-board';
  return 'rosewood';
}

// ---------- Ear map: mastery and rust ----------

export const NOTE_ITEMS = Array.from({ length: 12 }, (_, pc) => `n${pc}`);
export const INTERVAL_ITEMS = [
  ...Array.from({ length: 12 }, (_, i) => `i${i + 1}`),
  ...Array.from({ length: 12 }, (_, i) => `i${-(i + 1)}`),
];
export const ALL_ITEMS = [...NOTE_ITEMS, ...INTERVAL_ITEMS];

export type Shine = 'dull' | 'bright' | 'gold';

export interface ItemMastery {
  item: string;
  mastery: number;
  attempts: number;
  lastSeen: number | null;
  rusty: boolean;
  shine: Shine;
  /** How often a rusty item was polished with a clean answer. */
  polished: number;
}

export function shineOf(mastery: number, attempts: number): Shine {
  if (mastery >= 0.8 && attempts >= 5) return 'gold';
  if (mastery >= 0.5) return 'bright';
  return 'dull';
}

/** Mastery for every ear-map item, as of `now`. Phrases don't count. */
export function earMap(rounds: readonly Round[], now: number): Map<string, ItemMastery> {
  const map = new Map<string, ItemMastery>();
  for (const item of ALL_ITEMS) {
    map.set(item, { item, mastery: 0, attempts: 0, lastSeen: null, rusty: false, shine: 'dull', polished: 0 });
  }
  for (const r of byTime(rounds)) {
    const item = itemOf(r.kind, r.target);
    if (!item) continue;
    const m = map.get(item);
    if (!m) continue;
    if (m.lastSeen !== null && r.at - m.lastSeen > RUST_DAYS * DAY) m.rusty = true;
    const s = masteryScore(r);
    m.mastery = 0.75 * m.mastery + 0.25 * s;
    m.attempts++;
    m.lastSeen = r.at;
    if (m.rusty && isClean(r)) {
      m.rusty = false;
      m.polished++;
    }
  }
  for (const m of map.values()) {
    if (m.lastSeen !== null && now - m.lastSeen > RUST_DAYS * DAY) m.rusty = true;
    m.shine = shineOf(m.mastery, m.attempts);
  }
  return map;
}

// ---------- Weeks ----------

/** Monday 00:00 local time of the week containing t. */
export function weekStart(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow);
  return d.getTime();
}

const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/** Days with at least one finished set, per week start. */
export function daysPerWeek(rounds: readonly Round[]): Map<number, number> {
  const days = new Map<number, Set<string>>();
  for (const s of sets(rounds)) {
    if (!s.finished) continue;
    const w = weekStart(s.end);
    const set = days.get(w) ?? new Set<string>();
    set.add(dayKey(s.end));
    days.set(w, set);
  }
  return new Map([...days].map(([w, d]) => [w, d.size]));
}

export function thisWeekDays(rounds: readonly Round[], now: number): number {
  return daysPerWeek(rounds).get(weekStart(now)) ?? 0;
}

/** Weeks in a row that met the goal. The current week counts once met, and never breaks the run. */
export function weeksInARow(rounds: readonly Round[], now: number): number {
  const per = daysPerWeek(rounds);
  const met = (w: number) => (per.get(w) ?? 0) >= WEEKLY_GOAL;
  let w = weekStart(now);
  let n = met(w) ? 1 : 0;
  for (;;) {
    // Step back one week (safe across DST: go to Sunday noon, then find its Monday).
    w = weekStart(w - DAY / 2);
    if (!met(w)) break;
    n++;
  }
  return n;
}

// ---------- Badges ----------

export const BADGES = [
  { id: 'first-clean-set', name: 'First clean set', desc: 'A whole set without a single mistake' },
  { id: 'tritone-tamer', name: 'Tritone tamer', desc: 'The tritone polished to gold' },
  { id: 'full-circle', name: 'Full circle', desc: 'All 12 notes gold' },
  { id: 'both-ways', name: 'Both ways', desc: 'An interval gold up and down' },
  { id: 'long-memory', name: 'Long memory', desc: 'A clean 8-note phrase' },
  { id: 'bilingual', name: 'Bilingual', desc: 'A set each on guitar and piano' },
  { id: 'rust-remover', name: 'Rust remover', desc: '10 rusty items polished' },
  { id: 'twelfth-fret', name: 'Twelfth fret', desc: 'The last gig passed' },
] as const;

export type BadgeId = (typeof BADGES)[number]['id'];

export function badges(rounds: readonly Round[], now: number): Set<BadgeId> {
  const out = new Set<BadgeId>();
  const all = sets(rounds);
  const map = earMap(rounds, now);
  const gold = (item: string) => map.get(item)?.shine === 'gold';

  if (all.some((s) => s.finished && s.clean === s.rounds.length)) out.add('first-clean-set');
  if (gold('i6') || gold('i-6')) out.add('tritone-tamer');
  if (NOTE_ITEMS.every(gold)) out.add('full-circle');
  for (let i = 1; i <= 12; i++) if (gold(`i${i}`) && gold(`i${-i}`)) out.add('both-ways');
  if (rounds.some((r) => r.kind === 'phrase' && r.target.length === 8 && isClean(r))) out.add('long-memory');
  const instruments = new Set(all.filter((s) => s.finished).map((s) => s.instrument));
  if (instruments.has('guitar') && instruments.has('piano')) out.add('bilingual');
  const polished = [...map.values()].reduce((a, m) => a + m.polished, 0);
  if (polished >= 10) out.add('rust-remover');
  if (all.some((s) => s.fret === 12 && s.gigPassed)) out.add('twelfth-fret');
  return out;
}

// ---------- Stats for the Ear page ----------

/** Share of good rounds (solved with ≤ 1 mistake) per week. */
export function accuracyPerWeek(rounds: readonly Round[]): { week: number; accuracy: number; rounds: number }[] {
  const per = new Map<number, { good: number; n: number }>();
  for (const r of rounds) {
    const w = weekStart(r.at);
    const e = per.get(w) ?? { good: 0, n: 0 };
    e.n++;
    if (isGood(r)) e.good++;
    per.set(w, e);
  }
  return [...per].sort((a, b) => a[0] - b[0]).map(([week, e]) => ({ week, accuracy: e.good / e.n, rounds: e.n }));
}

/** Share of clean rounds per ear-map item. */
export function accuracyPerItem(rounds: readonly Round[]): Map<string, { clean: number; n: number }> {
  const out = new Map<string, { clean: number; n: number }>();
  for (const r of rounds) {
    const item = itemOf(r.kind, r.target);
    if (!item) continue;
    const e = out.get(item) ?? { clean: 0, n: 0 };
    e.n++;
    if (isClean(r)) e.clean++;
    out.set(item, e);
  }
  return out;
}

// ---------- Set finished: what got polished, one observation ----------

/** Items whose shine went up during this set. */
export function polishedInSet(rounds: readonly Round[], setId: string, now: number): { item: string; from: Shine; to: Shine }[] {
  const inSet = rounds.filter((r) => r.setId === setId);
  if (!inSet.length) return [];
  const start = Math.min(...inSet.map((r) => r.at));
  const before = earMap(
    rounds.filter((r) => r.setId !== setId && r.at < start),
    start,
  );
  const after = earMap(
    rounds.filter((r) => r.setId === setId || r.at < start),
    now,
  );
  const rank: Record<Shine, number> = { dull: 0, bright: 1, gold: 2 };
  const out: { item: string; from: Shine; to: Shine }[] = [];
  for (const [item, a] of after) {
    const b = before.get(item)!;
    if (rank[a.shine] > rank[b.shine] || (b.rusty && !a.rusty && inSet.some((r) => itemOf(r.kind, r.target) === item))) {
      out.push({ item, from: b.shine, to: a.shine });
    }
  }
  return out;
}

/** One concrete observation about a set. */
export function observation(roundsInSet: readonly Round[], noteName: (pc: number) => string): string {
  const rs = byTime(roundsInSet);
  const wrong: { target: number[]; played: number[]; kind: Round['kind'] }[] = [];
  for (const r of rs) for (const a of r.attempts) if (a.counted) wrong.push({ target: r.target, played: a.played, kind: r.kind });
  const total = wrong.length;
  if (!rs.length) return 'No rounds played.';
  if (total === 0) {
    const clean = rs.filter(isClean).length;
    return clean === rs.length ? 'Not a single mistake. Your ear is warmed up.' : `No counted mistakes. ${clean} of ${rs.length} rounds clean.`;
  }

  const counts = new Map<string, number>();
  const bump = (k: string) => counts.set(k, (counts.get(k) ?? 0) + 1);
  for (const w of wrong) {
    if (w.kind === 'interval') {
      const t = Math.abs(w.target[1]! - w.target[0]!);
      const p = Math.abs(w.played[1]! - w.played[0]!);
      if (w.played[0] !== w.target[0]) bump('start');
      else if (Math.sign(w.played[1]! - w.played[0]!) !== Math.sign(w.target[1]! - w.target[0]!)) bump('direction');
      else if (t !== p) {
        const [a, b] = [intervalFamily(t), intervalFamily(p)];
        if (a !== b) bump(`confuse:${[a, b].sort().join('|')}`);
        else bump(`size:${a}`);
      }
    } else if (w.kind === 'note') {
      const diff = w.played[0]! - w.target[0]!;
      if (Math.abs(diff) === 1) bump('semitone');
      else bump(`miss:${((w.target[0]! % 12) + 12) % 12}`);
    } else {
      const firstWrong = w.played.findIndex((p, i) => p !== w.target[i]);
      if (firstWrong === w.target.length - 1) bump('phrase-end');
      else if (firstWrong <= 1) bump('phrase-start');
      else bump('phrase-middle');
    }
  }
  const [key, n] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  const share = total === 1 ? 'Your only mistake.' : `${n} of ${total} mistakes.`;
  if (key.startsWith('confuse:')) {
    const [a, b] = key.slice(8).split('|');
    return `You confuse ${a} and ${b}. ${share}`;
  }
  if (key.startsWith('size:')) return `You get the type right but not the size of ${key.slice(5)}. ${share}`;
  if (key === 'start') return `You started on the wrong first note. ${share}`;
  if (key === 'direction') return `You went the wrong direction. ${share}`;
  if (key === 'semitone') return `Most misses were just one semitone off. ${share}`;
  if (key.startsWith('miss:')) return `${noteName(Number(key.slice(5)))} was the hardest note. ${share}`;
  if (key === 'phrase-end') return `The last note of the phrase was the tricky part. ${share}`;
  if (key === 'phrase-start') return `Phrases went wrong right at the start. ${share}`;
  if (key === 'phrase-middle') return `Phrases went wrong in the middle. ${share}`;
  return `${total} mistake${total === 1 ? '' : 's'} in this set.`;
}
