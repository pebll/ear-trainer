// The round state machine (PLAN.md section 6). Pure reducer.
import { arm, emptyConfirm, pushNote, tick, type ConfirmState } from './confirm';
import type { Kind } from './frets';
import { arrows, hasMistake, isSolved, judge, type Arrow, type Verdict } from './judge';

export type Phase = 'PLAYING' | 'LISTENING' | 'ARMED' | 'JUDGED' | 'SOLVED' | 'LOST';

export const REVEAL_AFTER = 8; // mistakes before "show answer"
export const ARROWS_FROM = 4; // arrows from this mistake on
export const GIG_LOSE_AT = 3; // gig: lost after this many mistakes

export interface Attempt {
  played: number[];
  verdicts: Verdict[];
  counted: boolean;
}

export interface Shown extends Attempt {
  arrows: Arrow[];
}

export interface RoundState {
  kind: Kind;
  target: number[];
  gig: boolean;
  phase: Phase;
  attempts: Attempt[];
  /** Every attempt as shown, with arrows, for the row of past attempts. */
  shown: Shown[];
  replays: number;
  revealed: boolean;
  /** "Heard 4 notes, expected 5. Try again." */
  message: string | null;
  confirm: ConfirmState;
}

export type RoundAction =
  | { type: 'played' }
  | { type: 'replay' }
  | { type: 'note'; midi: number; t: number }
  | { type: 'arm'; t: number }
  | { type: 'tick'; t: number }
  | { type: 'resume' }
  | { type: 'reveal' };

export function newRound(kind: Kind, target: number[], gig = false): RoundState {
  return {
    kind,
    target,
    gig,
    phase: 'PLAYING',
    attempts: [],
    shown: [],
    replays: 0,
    revealed: false,
    message: null,
    confirm: emptyConfirm(),
  };
}

export const mistakes = (s: { attempts: Attempt[] }) => s.attempts.filter((a) => a.counted).length;
export const canReveal = (s: RoundState) =>
  !s.gig && !s.revealed && mistakes(s) >= REVEAL_AFTER && s.phase !== 'SOLVED' && s.phase !== 'LOST';
export const isOver = (s: RoundState) => s.phase === 'SOLVED' || s.phase === 'LOST';
export const solved = (s: RoundState) => s.phase === 'SOLVED';

const acceptsNotes = (s: RoundState) => s.phase === 'LISTENING' || s.phase === 'ARMED';

function judged(s: RoundState, played: number[]): RoundState {
  const verdicts = judge(played, s.target);
  if (!verdicts) {
    return {
      ...s,
      phase: 'JUDGED',
      confirm: emptyConfirm(),
      message: `Heard ${played.length} note${played.length === 1 ? '' : 's'}, expected ${s.target.length}. Try again.`,
    };
  }
  const prev = s.attempts[s.attempts.length - 1];
  const repeat = !!prev && hasMistake(prev.verdicts) && prev.played.join() === played.join();
  const counted = hasMistake(verdicts) && !repeat;
  const attempt: Attempt = { played, verdicts, counted };
  const attempts = [...s.attempts, attempt];
  const m = mistakes({ attempts });
  const showArrows = !s.gig && m >= ARROWS_FROM;
  const shown: Shown = {
    ...attempt,
    arrows: showArrows ? arrows(played, s.target, verdicts) : verdicts.map(() => null),
  };
  let phase: Phase = 'JUDGED';
  if (isSolved(verdicts)) phase = 'SOLVED';
  else if (s.gig && m >= GIG_LOSE_AT) phase = 'LOST';
  return { ...s, attempts, shown: [...s.shown, shown], phase, confirm: emptyConfirm(), message: null };
}

export function roundReducer(s: RoundState, a: RoundAction): RoundState {
  if (isOver(s)) return s;
  switch (a.type) {
    case 'played':
      return s.phase === 'PLAYING' ? { ...s, phase: 'LISTENING', confirm: emptyConfirm() } : s;
    case 'replay':
      return { ...s, phase: 'PLAYING', replays: s.replays + 1, confirm: emptyConfirm(), message: null };
    case 'resume':
      return s.phase === 'JUDGED' ? { ...s, phase: 'LISTENING' } : s;
    case 'arm':
      if (s.kind !== 'phrase' || s.phase === 'PLAYING') return s;
      return { ...s, phase: 'ARMED', confirm: arm(a.t), message: null };
    case 'reveal':
      return canReveal(s) ? { ...s, revealed: true } : s;
    case 'note': {
      if (!acceptsNotes(s)) return s;
      const r = pushNote(s.kind, s.confirm, { midi: a.midi, t: a.t });
      return r.attempt ? judged(s, r.attempt) : { ...s, confirm: r.state };
    }
    case 'tick': {
      if (s.phase !== 'ARMED') return s;
      const r = tick(s.kind, s.confirm, a.t);
      return r.attempt ? judged(s, r.attempt) : { ...s, confirm: r.state };
    }
  }
}
