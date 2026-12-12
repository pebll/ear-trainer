import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { capoConfig, fretConfig, type FretConfig, type FretId, type Kind } from '../core/frets';
import { generate, type ItemStat, type Question } from '../core/generate';
import { intervalName, noteName } from '../core/music';
import { earMap, isClean } from '../core/progress';
import { canReveal, isOver, mistakes, newRound, roundReducer, type RoundAction, type RoundState } from '../core/round';
import { arrowSymbol, verdictSymbol } from '../core/judge';
import type { Settings } from '../core/settings';
import { SET_SIZE, type Round } from '../core/types';
import { ensureEngine, MUTE_TAIL_S, type Engine } from '../audio/engine';
import { newId } from '../store/db';
import { PlaybackCancelled } from '../audio/player';
import { StringCanvas, type StringHandle } from './StringCanvas';
import { fretTitle, notesLabel } from './format';

interface Props {
  fret: FretId;
  gig: boolean;
  settings: Settings;
  rounds: Round[];
  onRound(r: Round): void;
  onSettings(p: Partial<Settings>): void;
  onDone(setId: string): void;
  onExit(): void;
}

type Act = RoundAction | { type: 'new'; state: RoundState };
const reducer = (s: RoundState, a: Act) => (a.type === 'new' ? a.state : roundReducer(s, a));

const SOLVED_PAUSE_MS = 1500;
const LOST_PAUSE_MS = 2500;
const JUDGED_PAUSE_MS = 450;

function durations(kind: Kind, slow: boolean): [number, number] {
  if (kind === 'note') return [1500, 1500];
  if (kind === 'interval') return [900, 1300];
  const n = slow ? 800 : 500;
  return [n, Math.max(n, 1000)];
}

function configFor(fret: FretId, settings: Settings): () => FretConfig {
  if (fret !== 'capo') {
    const cfg = fretConfig(fret);
    return () => cfg;
  }
  const kinds: Kind[] = ['note', 'interval', 'phrase'];
  return () => capoConfig(settings.capo, settings.capo.random ? kinds[Math.floor(Math.random() * 3)] : undefined);
}

export function Practice({ fret, gig, settings, rounds, onRound, onSettings, onDone, onExit }: Props) {
  const [engine] = useState<Engine>(() => ensureEngine());
  const setId = useMemo(newId, []);
  const nextConfig = useMemo(() => configFor(fret, settings), [fret, settings.capo]); // eslint-disable-line react-hooks/exhaustive-deps
  const statsRef = useRef<Map<string, ItemStat>>(new Map());
  const [index, setIndex] = useState(0);
  const [question, setQuestion] = useState<Question | null>(null);
  const [setRounds, setSetRounds] = useState<Round[]>([]);
  const [micError, setMicError] = useState<string | null>(null);
  const [rs, dispatch] = useReducer(reducer, newRound('note', [60], gig));
  const stringRef = useRef<StringHandle>(null);
  const playToken = useRef(0);
  const finished = useRef(false);
  const timer = useRef<number | null>(null);
  const roundsRef = useRef(rounds);
  roundsRef.current = rounds;
  const rsRef = useRef(rs);
  rsRef.current = rs;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const clearTimer = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };

  const play = useCallback(
    async (q: Question, isReplay: boolean) => {
      const token = ++playToken.current;
      if (isReplay) dispatch({ type: 'replay' });
      const s = settingsRef.current;
      engine.player.instrument = s.sound;
      engine.player.a4 = s.a4;
      const [noteMs, lastMs] = durations(q.kind, s.slow);
      try {
        const pb = await engine.player.play(q.target, noteMs, lastMs);
        if (token !== playToken.current) return;
        stringRef.current?.pluck(1, (pb.end - pb.start) * 0.9 + 0.3);
        await pb.done;
        // Hand over only once the mic listens again (sound + 250 ms), on the audio clock.
        const until = pb.end + MUTE_TAIL_S + 0.02;
        while (engine.ctx.currentTime < until && token === playToken.current) {
          await new Promise((r) => setTimeout(r, Math.max(5, (until - engine.ctx.currentTime) * 1000)));
        }
      } catch (err) {
        if (err instanceof PlaybackCancelled) return;
        console.error(err);
      }
      if (token === playToken.current) dispatch({ type: 'played' });
    },
    [engine],
  );

  const startQuestion = useCallback(
    (previous: Question | null) => {
      clearTimer();
      finished.current = false;
      const stats = new Map<string, ItemStat>();
      for (const [k, m] of earMap(roundsRef.current, Date.now())) stats.set(k, { mastery: m.mastery, rusty: m.rusty });
      statsRef.current = stats;
      const q = generate(nextConfig(), Math.random, { stats, previous });
      setQuestion(q);
      dispatch({ type: 'new', state: newRound(q.kind, q.target, gig) });
      void play(q, false);
    },
    [gig, nextConfig, play],
  );

  // Start the mic and the first question.
  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      if (!engine.mic.running) {
        try {
          await engine.mic.start(settingsRef.current.deviceId ?? undefined);
        } catch (err) {
          if (!cancelled) setMicError((err as Error).message || 'Microphone not available');
        }
      }
      if (!cancelled) startQuestion(null);
    };
    void start();
    return () => {
      cancelled = true;
      playToken.current++;
      engine.player.stop();
      clearTimer();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Mic notes and the phrase clock.
  useEffect(() => {
    const off = engine.mic.onNote((n) => dispatch({ type: 'note', midi: n.midi, t: n.timeMs }));
    const id = window.setInterval(() => dispatch({ type: 'tick', t: engine.now() }), 100);
    return () => {
      off();
      window.clearInterval(id);
    };
  }, [engine]);

  const finishRound = useCallback(
    (s: RoundState) => {
      if (finished.current || !question) return;
      finished.current = true;
      const r: Round = {
        id: newId(),
        setId,
        at: Date.now(),
        fret,
        gig,
        kind: s.kind,
        target: s.target,
        attempts: s.attempts,
        replays: s.replays,
        revealed: s.revealed,
        solved: s.phase === 'SOLVED',
        instrument: settingsRef.current.instrument,
      };
      onRound(r);
      setSetRounds((xs) => [...xs, r]);
    },
    [question, setId, fret, gig, onRound],
  );

  const next = useCallback(() => {
    clearTimer();
    if (index + 1 >= SET_SIZE) {
      engine.player.stop();
      onDone(setId);
      return;
    }
    setIndex((i) => i + 1);
    startQuestion(question);
  }, [index, question, setId, onDone, startQuestion, engine]);

  // React to phase changes.
  useEffect(() => {
    if (rs.phase === 'JUDGED') {
      const last = rs.shown[rs.shown.length - 1];
      if (last?.verdicts.includes('x')) stringRef.current?.thud();
      clearTimer();
      timer.current = window.setTimeout(() => dispatch({ type: 'resume' }), JUDGED_PAUSE_MS);
    } else if (rs.phase === 'SOLVED' || rs.phase === 'LOST') {
      if (rs.phase === 'SOLVED') stringRef.current?.ring();
      finishRound(rs);
      clearTimer();
      timer.current = window.setTimeout(next, rs.phase === 'SOLVED' ? SOLVED_PAUSE_MS : LOST_PAUSE_MS);
    }
  }, [rs.phase, rs.shown.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const skipRevealed = useCallback(() => {
    if (!rsRef.current.revealed || isOver(rsRef.current)) return;
    playToken.current++;
    engine.player.stop();
    finishRound(rsRef.current);
    next();
  }, [engine, finishRound, next]);

  const reveal = useCallback(() => {
    if (!canReveal(rsRef.current) || !question) return;
    dispatch({ type: 'reveal' });
  }, [question]);

  const replay = useCallback(() => {
    if (!question || isOver(rsRef.current)) return;
    void play(question, true);
  }, [question, play]);

  const armIt = useCallback(() => {
    const s = rsRef.current;
    if (s.kind !== 'phrase' || s.phase === 'PLAYING' || isOver(s)) return;
    dispatch({ type: 'arm', t: engine.now() });
  }, [engine]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === ' ' || k === 'r') replay();
      else if (k === 'a') reveal();
      else if (k === 'enter') {
        if (isOver(rsRef.current)) next();
        else if (rsRef.current.revealed) skipRevealed();
        else armIt();
      } else if (k === 'escape') onExit();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [replay, armIt, reveal, next, skipRevealed, onExit]);

  const lang = settings.lang;
  const showFirst = question && (question.kind === 'interval' || (question.kind === 'phrase' && !settings.hardMode));
  const last = rs.shown[rs.shown.length - 1];
  const bigShown = (rs.phase === 'JUDGED' || rs.phase === 'SOLVED' || rs.phase === 'LOST') && last && !rs.message;
  const history = bigShown ? rs.shown.slice(0, -1) : rs.shown;

  let streak = 0;
  for (let i = setRounds.length - 1; i >= 0 && isClean(setRounds[i]!); i--) streak++;

  let status: React.ReactNode = 'Your turn';
  if (rs.phase === 'PLAYING') status = 'Listen';
  else if (rs.phase === 'JUDGED') status = 'Checking';
  else if (rs.phase === 'ARMED')
    status = (
      <>
        Play it now
        <span className="armed-dots" aria-label={`${rs.confirm.heard.length} notes heard`}>
          {rs.confirm.heard.map((_, i) => (
            <i key={i} />
          ))}
        </span>
      </>
    );
  else if (rs.phase === 'SOLVED') status = 'Solved';
  else if (rs.phase === 'LOST') status = 'Round lost';

  let answer: React.ReactNode = null;
  if (question && rs.phase === 'SOLVED') {
    if (question.kind === 'note') answer = noteName(question.target[0]!, lang);
    else if (question.kind === 'interval')
      answer = (
        <>
          {intervalName(question.target[1]! - question.target[0]!)}
          <small>{notesLabel(question.target, lang)}</small>
        </>
      );
    else answer = notesLabel(question.target, lang);
  } else if (question && (rs.revealed || rs.phase === 'LOST')) {
    answer = (
      <>
        {notesLabel(question.target, lang)}
        <small>{rs.phase === 'LOST' ? 'The answer. Next round coming.' : 'Play it, or press Enter for the next round.'}</small>
      </>
    );
  }

  const m = mistakes(rs);
  if (typeof window !== 'undefined' && location.search.includes('e2e')) {
    (window as unknown as { __nk: unknown }).__nk = { target: rs.target, phase: rs.phase, kind: rs.kind, index };
  }

  return (
    <div className="practice">
      <div className="practice-top">
        <div>
          <b>{fretTitle(fret)}</b>
          {gig && <span className="soft"> · Gig</span>}
        </div>
        <div className="progress-dots" aria-label={`Round ${index + 1} of ${SET_SIZE}`}>
          {Array.from({ length: SET_SIZE }, (_, i) => (
            <i key={i} className={i < setRounds.length ? (isClean(setRounds[i]!) ? 'done clean' : 'done') : i === index ? 'now' : ''} />
          ))}
        </div>
        <div className="right">
          <button className="btn link" onClick={onExit}>
            <kbd>Esc</kbd>
          </button>
        </div>
      </div>

      <div className="cue">
        {showFirst && question ? (
          <>
            Starts on<b>{noteName(question.target[0]!, lang)}</b>
          </>
        ) : null}
        {micError && <div className="v-x small">Microphone: {micError}. Check Setup.</div>}
      </div>

      <div className="stage">
        <StringCanvas ref={stringRef} level={() => engine.mic.level} listening={rs.phase === 'LISTENING' || rs.phase === 'ARMED'} glow={streak} />
        {bigShown && last && (
          <div className="big-verdicts" aria-live="polite">
            {last.verdicts.map((v, i) => (
              <span key={i} className={`v-${v}`}>
                {verdictSymbol(v)}
                {arrowSymbol(last.arrows[i] ?? null)}
              </span>
            ))}
          </div>
        )}
        {answer && (
          <div className="answer" aria-live="polite">
            {answer}
          </div>
        )}
      </div>

      <div className="message" aria-live="polite">
        {rs.message}
      </div>

      <div>
        <div className="history" aria-label="Past attempts">
          {history.map((a, i) => (
            <span key={i} className={`att ${a.counted || !a.verdicts.includes('x') ? '' : 'repeat'}`}>
              {a.verdicts.map((v, j) => (
                <span key={j} className={`v-${v}`}>
                  {verdictSymbol(v)}
                  {arrowSymbol(a.arrows[j] ?? null)}
                </span>
              ))}
            </span>
          ))}
        </div>
        <div className="practice-bottom">
          <button className="btn" onClick={replay} disabled={isOver(rs)}>
            <kbd>Space</kbd> Replay
          </button>
          {canReveal(rs) && (
            <button className="btn" onClick={reveal}>
              <kbd>A</kbd> Show answer
            </button>
          )}
          {rs.revealed && !isOver(rs) && (
            <button className="btn" onClick={skipRevealed}>
              <kbd>⏎</kbd> Next round
            </button>
          )}
          <div className="status" role="status">
            {status}
            {gig && m > 0 && !isOver(rs) && <span className="soft small"> · {3 - m} left</span>}
          </div>
          {question?.kind === 'phrase' && (
            <>
              <label className="toggle small">
                <input type="checkbox" checked={settings.slow} onChange={(e) => onSettings({ slow: e.target.checked })} /> slow
              </label>
              <button className="btn primary" onClick={armIt} disabled={rs.phase === 'PLAYING' || isOver(rs)}>
                <kbd>⏎</kbd> I'm ready
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
