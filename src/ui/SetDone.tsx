import { useEffect, useMemo, useState } from 'react';
import { pcName } from '../core/music';
import { observation, polishedInSet, rankFor, sets, totalXp } from '../core/progress';
import type { Settings } from '../core/settings';
import type { Round } from '../core/types';
import { fretTitle, itemLongLabel, stars } from './format';

interface Props {
  setId: string;
  rounds: Round[];
  settings: Settings;
  onAgain(): void;
  onNext: (() => void) | null;
  onNeck(): void;
}

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export function SetDone({ setId, rounds, settings, onAgain, onNext, onNeck }: Props) {
  const summary = useMemo(() => sets(rounds).find((s) => s.setId === setId), [rounds, setId]);
  const polished = useMemo(() => polishedInSet(rounds, setId, Date.now()), [rounds, setId]);
  const total = useMemo(() => totalXp(rounds), [rounds]);
  const before = rankFor(total - (summary?.xp ?? 0));
  const after = rankFor(total);
  const [shown, setShown] = useState(0);
  const xp = summary?.xp ?? 0;

  useEffect(() => {
    if (reduced()) return setShown(xp);
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 1200);
      setShown(Math.round(xp * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [xp]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLButtonElement && e.key === 'Enter') return;
      if (e.key === 'Enter') (onNext ?? onAgain)();
      else if (e.key === 'Escape') onNeck();
      else if (e.key.toLowerCase() === 'r') onAgain();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onAgain, onNext, onNeck]);

  if (!summary) return null;
  const lang = settings.lang;

  return (
    <div className="screen done">
      <div className="soft">
        {fretTitle(summary.fret)}
        {summary.gig ? ' · Gig' : ''} · {summary.rounds.length} rounds
      </div>
      <div className="xp num" aria-label={`${xp} XP`}>
        +{shown} XP
      </div>
      {summary.finished && summary.fret !== 'capo' && (
        <div className="stars-big" aria-label={`${summary.stars} stars`}>
          {stars(summary.stars) || '—'}
        </div>
      )}
      {summary.gig && (
        <div style={{ fontSize: '1.3rem', fontWeight: 700 }} className={summary.gigPassed ? 'v-ok' : ''}>
          {summary.gigPassed ? 'Gig passed. The inlay is pearl now.' : `Gig: ${summary.solvedCount} of 10 solved. 8 pass.`}
        </div>
      )}
      <div className="row">
        <div>
          <div className="soft small">Clean rounds</div>
          <b className="num">
            {summary.clean} / {summary.rounds.length}
          </b>
        </div>
        <div>
          <div className="soft small">Resonance record</div>
          <b className="num">{summary.bestResonance} in a row</b>
        </div>
        <div>
          <div className="soft small">Rank</div>
          <b>{after.index > before.index ? `${before.name} → ${after.name}` : after.name}</b>
        </div>
      </div>
      {polished.length > 0 && (
        <div>
          <span className="soft">Polished: </span>
          {polished.map((p) => `${itemLongLabel(p.item, lang)} (${p.to})`).join(' · ')}
        </div>
      )}
      <p className="obs">{observation(summary.rounds, (pc) => pcName(pc, lang))}</p>
      <div className="buttons">
        <button className="btn" onClick={onAgain}>
          <kbd>R</kbd> Again
        </button>
        {onNext && (
          <button className="btn primary" onClick={onNext} autoFocus>
            Next fret <span className="small">⏎</span>
          </button>
        )}
        <button className="btn" onClick={onNeck} autoFocus={!onNext}>
          <kbd>Esc</kbd> Neck
        </button>
      </div>
    </div>
  );
}
