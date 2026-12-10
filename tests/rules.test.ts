// Every rule in PLAN.md section 1.
import { describe, expect, it } from 'vitest';
import { emptyConfirm, pushNote, arm, tick } from '../src/core/confirm';
import { judge } from '../src/core/judge';
import { canReveal, mistakes, newRound, roundReducer, type RoundAction, type RoundState } from '../src/core/round';

const run = (s: RoundState, ...as: RoundAction[]) => as.reduce(roundReducer, s);
const listening = (kind: 'note' | 'interval' | 'phrase', target: number[], gig = false) =>
  run(newRound(kind, target, gig), { type: 'played' });
/** Plays notes with a gap in ms. */
function play(s: RoundState, notes: number[], start = 0, gap = 500): RoundState {
  return notes.reduce((st, midi, i) => roundReducer(st, { type: 'note', midi, t: start + i * gap }), s);
}
/** Plays a note twice, then lets the verdict show and returns to listening. */
function confirmNote(s: RoundState, midi: number, t = 0): RoundState {
  return run(play(s, [midi, midi], t), { type: 'resume' });
}

describe('judge', () => {
  it('✓ for right note and octave, X for wrong note, ~ for right note wrong octave', () => {
    expect(judge([48], [48])).toEqual(['ok']);
    expect(judge([50], [48])).toEqual(['x']);
    expect(judge([60], [48])).toEqual(['octave']);
    expect(judge([48, 52, 55, 72], [48, 52, 57, 60])).toEqual(['ok', 'ok', 'x', 'octave']);
  });
  it('returns null on a different number of notes', () => {
    expect(judge([48, 50], [48, 50, 52])).toBeNull();
  });
});

describe('confirming a note', () => {
  it('needs the same MIDI number twice, at most 2 s apart', () => {
    let s = emptyConfirm();
    let r = pushNote('note', s, { midi: 48, t: 0 });
    expect(r.attempt).toBeNull();
    r = pushNote('note', r.state, { midi: 48, t: 2000 });
    expect(r.attempt).toEqual([48]);
    s = emptyConfirm();
    r = pushNote('note', s, { midi: 48, t: 0 });
    r = pushNote('note', r.state, { midi: 48, t: 2001 });
    expect(r.attempt).toBeNull();
  });
  it('octave counts: C3 then C4 does not confirm', () => {
    let r = pushNote('note', emptyConfirm(), { midi: 48, t: 0 });
    r = pushNote('note', r.state, { midi: 60, t: 300 });
    expect(r.attempt).toBeNull();
  });
  it('must be in a row: A B A does not confirm', () => {
    let r = pushNote('note', emptyConfirm(), { midi: 48, t: 0 });
    r = pushNote('note', r.state, { midi: 50, t: 300 });
    r = pushNote('note', r.state, { midi: 48, t: 600 });
    expect(r.attempt).toBeNull();
  });
  it('clears the buffer after a verdict: a third hit does not confirm again', () => {
    let s = listening('note', [48]);
    s = play(s, [50, 50]);
    expect(s.attempts).toHaveLength(1);
    s = run(s, { type: 'resume' });
    s = roundReducer(s, { type: 'note', midi: 50, t: 1100 });
    expect(s.attempts).toHaveLength(1);
  });
});

describe('note rounds', () => {
  it('searching is free: single notes are never judged', () => {
    const s = play(listening('note', [48]), [50, 52, 53, 55], 0, 300);
    expect(s.attempts).toHaveLength(0);
    expect(s.phase).toBe('LISTENING');
  });
  it('solves with ✓', () => {
    const s = play(listening('note', [48]), [48, 48]);
    expect(s.phase).toBe('SOLVED');
    expect(s.attempts[0]!.verdicts).toEqual(['ok']);
  });
  it('X counts as a mistake', () => {
    const s = play(listening('note', [48]), [50, 50]);
    expect(s.phase).toBe('JUDGED');
    expect(mistakes(s)).toBe(1);
  });
  it('~ is not a mistake, but the round goes on', () => {
    let s = play(listening('note', [48]), [60, 60]);
    expect(s.attempts[0]!.verdicts).toEqual(['octave']);
    expect(mistakes(s)).toBe(0);
    expect(s.phase).toBe('JUDGED');
    s = confirmNote(run(s, { type: 'resume' }), 48, 5000);
    expect(s.phase).toBe('SOLVED');
  });
  it('the same wrong answer twice in a row shows the verdict but is not another mistake', () => {
    let s = confirmNote(listening('note', [48]), 50, 0);
    s = play(s, [50, 50], 5000);
    expect(s.attempts).toHaveLength(2);
    expect(s.shown).toHaveLength(2);
    expect(mistakes(s)).toBe(1);
    // A different wrong answer counts again, and so does going back to the first.
    s = run(s, { type: 'resume' });
    s = confirmNote(s, 52, 10000);
    s = confirmNote(s, 50, 15000);
    expect(mistakes(s)).toBe(3);
  });
  it('mistakes 1–3 show only X; from mistake 4 on arrows', () => {
    let s = listening('note', [55]);
    const wrong = [48, 50, 52, 53, 60];
    wrong.forEach((m, i) => (s = confirmNote(s, m, i * 5000)));
    expect(s.shown.map((x) => x.arrows[0])).toEqual([null, null, null, 'up', 'down']);
  });
  it('show answer appears after 8 mistakes', () => {
    let s = listening('note', [55]);
    const wrong = [48, 50, 52, 53, 60, 62, 64, 65];
    wrong.forEach((m, i) => {
      expect(canReveal(s)).toBe(false);
      s = confirmNote(s, m, i * 5000);
    });
    expect(mistakes(s)).toBe(8);
    expect(canReveal(s)).toBe(true);
    s = roundReducer(s, { type: 'reveal' });
    expect(s.revealed).toBe(true);
    expect(canReveal(s)).toBe(false);
  });
  it('replay has no penalty and goes back to PLAYING', () => {
    let s = run(listening('note', [48]), { type: 'replay' }, { type: 'replay' });
    expect(s.phase).toBe('PLAYING');
    expect(s.replays).toBe(2);
    s = run(s, { type: 'played' });
    s = play(s, [48, 48]);
    expect(s.phase).toBe('SOLVED');
    expect(mistakes(s)).toBe(0);
  });
  it('only LISTENING and ARMED accept notes', () => {
    const s = play(newRound('note', [48]), [48, 48]);
    expect(s.phase).toBe('PLAYING');
    expect(s.attempts).toHaveLength(0);
    const j = play(listening('note', [48]), [50, 50]);
    const j2 = play(j, [48, 48], 1000);
    expect(j2.phase).toBe('JUDGED');
    expect(j2.attempts).toHaveLength(1);
  });
  it('a replay in the middle of a double hit clears it', () => {
    let s = roundReducer(listening('note', [48]), { type: 'note', midi: 48, t: 0 });
    s = run(s, { type: 'replay' }, { type: 'played' });
    s = roundReducer(s, { type: 'note', midi: 48, t: 500 });
    expect(s.attempts).toHaveLength(0);
  });
});

describe('gigs', () => {
  it('never show arrows or the answer, and the round is lost after 3 mistakes', () => {
    let s = listening('note', [55], true);
    s = confirmNote(s, 48, 0);
    s = confirmNote(s, 50, 5000);
    expect(s.phase).toBe('LISTENING');
    s = play(s, [52, 52], 10000);
    expect(s.phase).toBe('LOST');
    expect(s.shown.every((x) => x.arrows.every((a) => a === null))).toBe(true);
    expect(canReveal(s)).toBe(false);
  });
});

describe('interval rounds', () => {
  it('confirm with A B A B, at most 2 s between notes', () => {
    let r = { state: emptyConfirm(), attempt: null as number[] | null };
    for (const [m, t] of [[48, 0], [52, 1000], [48, 2000], [52, 4000]] as const) r = pushNote('interval', r.state, { midi: m, t });
    expect(r.attempt).toEqual([48, 52]);
    r = { state: emptyConfirm(), attempt: null };
    for (const [m, t] of [[48, 0], [52, 1000], [48, 3100], [52, 4000]] as const) r = pushNote('interval', r.state, { midi: m, t });
    expect(r.attempt).toBeNull();
  });
  it('A B A B can follow searching notes', () => {
    const s = play(listening('interval', [48, 52]), [40, 45, 48, 52, 48, 52]);
    expect(s.phase).toBe('SOLVED');
  });
  it('A A A A does not confirm', () => {
    const s = play(listening('interval', [48, 52]), [48, 48, 48, 48]);
    expect(s.attempts).toHaveLength(0);
  });
  it('one verdict per note, at most one mistake', () => {
    const s = play(listening('interval', [48, 52]), [50, 53, 50, 53]);
    expect(s.attempts[0]!.verdicts).toEqual(['x', 'x']);
    expect(mistakes(s)).toBe(1);
  });
  it('only ✓ and ~ costs no mistake', () => {
    const s = play(listening('interval', [48, 52]), [48, 64, 48, 64]);
    expect(s.attempts[0]!.verdicts).toEqual(['ok', 'octave']);
    expect(mistakes(s)).toBe(0);
    expect(s.phase).toBe('JUDGED');
  });
});

describe('phrase rounds', () => {
  const target = [48, 50, 52, 53, 55];
  it('LISTENING is free search and never confirms', () => {
    let s = listening('phrase', target);
    s = play(s, target);
    s = roundReducer(s, { type: 'tick', t: 99999 });
    expect(s.attempts).toHaveLength(0);
    expect(s.phase).toBe('LISTENING');
  });
  it('Space, the phrase once, a 2 s pause: one verdict per note', () => {
    let s = run(listening('phrase', target), { type: 'arm', t: 0 });
    expect(s.phase).toBe('ARMED');
    s = play(s, [48, 50, 51, 53, 67], 100, 500); // last note at 2100
    s = roundReducer(s, { type: 'tick', t: 4000 });
    expect(s.attempts).toHaveLength(0);
    s = roundReducer(s, { type: 'tick', t: 4100 });
    expect(s.attempts[0]!.verdicts).toEqual(['ok', 'ok', 'x', 'ok', 'octave']);
    expect(mistakes(s)).toBe(1);
  });
  it('wrong number of notes: message, no verdicts, no mistake', () => {
    let s = run(listening('phrase', target), { type: 'arm', t: 0 });
    s = play(s, [48, 50, 52, 55], 100, 500);
    s = roundReducer(s, { type: 'tick', t: 10000 });
    expect(s.message).toBe('Heard 4 notes, expected 5. Try again.');
    expect(s.attempts).toHaveLength(0);
    expect(mistakes(s)).toBe(0);
  });
  it('after a mistake, the whole phrase is played again', () => {
    let s = run(listening('phrase', target), { type: 'arm', t: 0 });
    s = play(s, [48, 50, 51, 53, 55], 100);
    s = run(s, { type: 'tick', t: 10000 }, { type: 'resume' }, { type: 'arm', t: 11000 });
    s = play(s, target, 11100);
    s = roundReducer(s, { type: 'tick', t: 20000 });
    expect(s.phase).toBe('SOLVED');
    expect(s.attempts).toHaveLength(2);
  });
  it('tick before any note does nothing', () => {
    expect(tick('phrase', arm(0), 99999).attempt).toBeNull();
  });
});
