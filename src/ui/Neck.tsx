import { useEffect, useMemo, useState } from 'react';
import { FRETS, GIG_FRETS, fretConfig, type FretId } from '../core/frets';
import { DAY, gigsPassed, neckLook, rankFor, starsPerFret, suggestedFret, thisWeekDays, totalXp, WEEKLY_GOAL, weeksInARow } from '../core/progress';
import type { Settings } from '../core/settings';
import type { Round } from '../core/types';
import { stars } from './format';

interface Props {
  rounds: Round[];
  settings: Settings;
  onPlay(fret: FretId, gig: boolean): void;
  onCapo(): void;
  onEar(): void;
  onSetup(): void;
}

const EXPORT_EVERY = 28 * DAY;

export function Neck({ rounds, settings, onPlay, onCapo, onEar, onSetup }: Props) {
  const suggested = useMemo(() => suggestedFret(rounds), [rounds]);
  const [selected, setSelected] = useState(suggested);
  const now = Date.now();
  const xp = useMemo(() => totalXp(rounds), [rounds]);
  const rank = rankFor(xp);
  const starMap = useMemo(() => starsPerFret(rounds), [rounds]);
  const pearls = useMemo(() => gigsPassed(rounds), [rounds]);
  const week = thisWeekDays(rounds, now);
  const streak = weeksInARow(rounds, now);
  const cfg = fretConfig(selected);
  const hasGig = GIG_FRETS.includes(selected);

  const oldest = rounds[0]?.at ?? now;
  const needsExport = rounds.length > 0 && now - (settings.lastExport ?? oldest) > EXPORT_EVERY;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowRight') setSelected((f) => Math.min(12, f + 1));
      else if (e.key === 'ArrowLeft') setSelected((f) => Math.max(1, f - 1));
      else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) onPlay(selected, false);
      else if (e.key === 'g' || e.key === 'G') {
        if (GIG_FRETS.includes(selected)) onPlay(selected, true);
      } else if (e.key === 'c' || e.key === 'C') onCapo();
      else if (e.key === 'e' || e.key === 'E') onEar();
      else if (e.key >= '1' && e.key <= '9') setSelected(Number(e.key));
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, onPlay, onCapo, onEar]);

  const progress = rank.next ? (xp - rank.min) / (rank.next - rank.min) : 1;

  return (
    <div className="screen">
      <header className="topbar">
        <div className="rank">
          <b>{rank.name}</b>
          <div className="xpbar" role="progressbar" aria-valuemin={rank.min} aria-valuemax={rank.next ?? xp} aria-valuenow={xp} aria-label="XP to next rank">
            <i style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <span className="num">
            {xp.toLocaleString('en')}
            {rank.next ? ` / ${rank.next.toLocaleString('en')}` : ''} XP
          </span>
        </div>
        <div className="spacer" />
        <div className="week" title={`Goal: sets on ${WEEKLY_GOAL} days a week. Weeks in a row: ${streak}`}>
          <span className="soft">This week</span>
          {Array.from({ length: WEEKLY_GOAL }, (_, i) => (
            <span key={i} className={`d ${i < week ? 'on' : ''}`} aria-hidden="true" />
          ))}
          <span className="sr-only" style={{ position: 'absolute', left: -9999 }}>
            {week} of {WEEKLY_GOAL} days
          </span>
          {streak > 0 && <span className="soft small num">· {streak} wk</span>}
        </div>
        <button className="btn link" onClick={onEar}>
          Ear
        </button>
        <button className="btn link" onClick={onSetup}>
          Setup
        </button>
      </header>

      {needsExport && (
        <div className="banner">
          <span>Your progress lives only in this browser. Export a backup every 4 weeks.</span>
          <button className="btn" onClick={onEar}>
            Export on the Ear page
          </button>
        </div>
      )}

      <div className="neck-wrap">
        <div className={`neck look-${neckLook(rank.index)}`} role="listbox" aria-label="Frets" aria-activedescendant={`fret-${selected}`}>
          <div className="strings" aria-hidden="true">
            {Array.from({ length: 6 }, (_, i) => (
              <i key={i} />
            ))}
          </div>
          {FRETS.map((f) => {
            const n = f.fret as number;
            const dots = n === 12 ? 2 : GIG_FRETS.includes(n) ? 1 : 0;
            const s = starMap.get(n) ?? 0;
            return (
              <button
                key={n}
                id={`fret-${n}`}
                role="option"
                aria-selected={selected === n}
                className={`fret ${selected === n ? 'selected' : ''} ${suggested === n ? 'suggested' : ''}`}
                style={{ flexGrow: 2 ** (-(n - 1) / 12) }}
                onClick={() => setSelected(n)}
                onDoubleClick={() => onPlay(n, false)}
                aria-label={`Fret ${n}: ${f.label}. ${s} stars${pearls.has(n) ? ', gig passed' : ''}${suggested === n ? ', suggested' : ''}`}
              >
                <span className="fret-label">{n}</span>
                <span className="inlays">
                  {Array.from({ length: dots }, (_, i) => (
                    <span key={i} className={`inlay ${pearls.has(n) ? 'pearl' : ''}`} />
                  ))}
                </span>
                <span className="stars">{stars(s)}</span>
              </button>
            );
          })}
        </div>

        <div className="neck-info">
          <div className="title">
            <b>Fret {selected}:</b> {cfg.label}
            {selected === suggested && <span className="soft small"> · suggested</span>}
          </div>
          <button className="btn primary" onClick={() => onPlay(selected, false)} autoFocus>
            Play set <span className="small">⏎</span>
          </button>
          {hasGig && (
            <button className="btn" onClick={() => onPlay(selected, true)}>
              {pearls.has(selected) ? 'Gig again' : 'Play gig'} <kbd>G</kbd>
            </button>
          )}
          <button className="btn" onClick={onCapo}>
            Capo <kbd>C</kbd>
          </button>
        </div>
        <p className="soft small" style={{ margin: 0 }}>
          ← → choose a fret · Enter plays a set · {settings.instrument === 'guitar' ? 'Guitar' : 'Piano'} today, {settings.sound} sound
        </p>
      </div>
    </div>
  );
}
