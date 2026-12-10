import { useMemo, useRef, useState } from 'react';
import { accuracyPerItem, accuracyPerWeek, BADGES, badges, earMap, INTERVAL_ITEMS, NOTE_ITEMS, type ItemMastery } from '../core/progress';
import type { Settings } from '../core/settings';
import type { Round } from '../core/types';
import { exportData, importData, parseExport } from '../store/db';
import { itemLabel, itemLongLabel } from './format';

interface Props {
  rounds: Round[];
  settings: Settings;
  onBack(): void;
  onSettings(p: Partial<Settings>): void;
  onImported(): Promise<void>;
}

function ItemTile({ m, label, title }: { m: ItemMastery; label: string; title: string }) {
  const spots = m.rusty ? [[12, 30], [70, 55], [40, 70]] : [];
  return (
    <div className={`item ${m.shine}`} title={`${title}: ${Math.round(m.mastery * 100)} %, ${m.attempts} attempts${m.rusty ? ', rusty' : ''}`}>
      <div className="name">{label}</div>
      <div className="wire" />
      <div className="state">
        {m.shine}
        {m.rusty ? ' · rust' : ''}
      </div>
      {spots.map(([x, y], i) => (
        <span key={i} className="rust" style={{ left: `${x}%`, top: `${y}%` }} aria-hidden="true" />
      ))}
    </div>
  );
}

function WeekChart({ data }: { data: { week: number; accuracy: number; rounds: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length) return <p className="soft">Play a set to see your weeks.</p>;
  const W = 520;
  const H = 180;
  const pad = { l: 36, r: 12, t: 12, b: 26 };
  const x = (i: number) => pad.l + (data.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (data.length - 1));
  const y = (a: number) => pad.t + (1 - a) * (H - pad.t - pad.b);
  const path = data.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(d.accuracy)}`).join('');
  const fmt = (t: number) => new Date(t).toLocaleDateString('en', { month: 'short', day: 'numeric' });
  const h = hover !== null ? data[hover] : null;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Accuracy per week" onMouseLeave={() => setHover(null)}>
      {[0, 0.5, 1].map((g) => (
        <g key={g}>
          <line x1={pad.l} x2={W - pad.r} y1={y(g)} y2={y(g)} stroke="var(--fret)" strokeWidth="1" />
          <text x={pad.l - 6} y={y(g) + 4} textAnchor="end" fontSize="11" fill="var(--ink-soft)">
            {g * 100}%
          </text>
        </g>
      ))}
      <path d={path} fill="none" stroke="var(--ring)" strokeWidth="2" strokeLinejoin="round" />
      {data.map((d, i) => (
        <g key={d.week} onMouseEnter={() => setHover(i)}>
          <rect x={x(i) - 14} y={pad.t} width="28" height={H - pad.t - pad.b} fill="transparent" />
          <circle cx={x(i)} cy={y(d.accuracy)} r="4" fill="var(--ring)" stroke="var(--wood)" strokeWidth="2" />
        </g>
      ))}
      <text x={x(0)} y={H - 6} fontSize="11" fill="var(--ink-soft)" textAnchor={data.length === 1 ? 'middle' : 'start'}>
        {fmt(data[0]!.week)}
      </text>
      {data.length > 1 && (
        <text x={x(data.length - 1)} y={H - 6} fontSize="11" fill="var(--ink-soft)" textAnchor="end">
          {fmt(data[data.length - 1]!.week)}
        </text>
      )}
      {h && hover !== null && (
        <g pointerEvents="none">
          <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="var(--ink-soft)" strokeDasharray="3 3" />
          <rect x={Math.min(x(hover) + 8, W - 150)} y={pad.t} width="140" height="38" rx="6" fill="var(--panel)" stroke="var(--fret)" />
          <text x={Math.min(x(hover) + 16, W - 142)} y={pad.t + 16} fontSize="12" fill="var(--ink)">
            Week of {fmt(h.week)}
          </text>
          <text x={Math.min(x(hover) + 16, W - 142)} y={pad.t + 31} fontSize="12" fill="var(--ink)">
            {Math.round(h.accuracy * 100)}% of {h.rounds} rounds
          </text>
        </g>
      )}
    </svg>
  );
}

export function Ear({ rounds, settings, onBack, onSettings, onImported }: Props) {
  const now = Date.now();
  const map = useMemo(() => earMap(rounds, now), [rounds]); // eslint-disable-line react-hooks/exhaustive-deps
  const weeks = useMemo(() => accuracyPerWeek(rounds), [rounds]);
  const perItem = useMemo(() => accuracyPerItem(rounds), [rounds]);
  const won = useMemo(() => badges(rounds, now), [rounds]); // eslint-disable-line react-hooks/exhaustive-deps
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const lang = settings.lang;

  const doExport = async () => {
    const data = await exportData();
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `nachklang-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    onSettings({ lastExport: Date.now() });
    setMsg(`Exported ${data.rounds.length} rounds.`);
  };

  const doImport = async (f: File) => {
    try {
      const data = parseExport(await f.text());
      if (!confirm(`Replace everything here with ${data.rounds.length} rounds from ${f.name}?`)) return;
      await importData(data);
      await onImported();
      setMsg(`Imported ${data.rounds.length} rounds.`);
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const itemRows = [...NOTE_ITEMS, ...INTERVAL_ITEMS].filter((i) => perItem.has(i));

  return (
    <div className="screen">
      <header className="topbar">
        <button className="btn link" onClick={onBack}>
          ← Neck
        </button>
        <h2>Your ear</h2>
        <div className="spacer" />
        <button className="btn" onClick={doExport}>
          Export
        </button>
        <button className="btn" onClick={() => file.current?.click()}>
          Import
        </button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && void doImport(e.target.files[0])} />
      </header>
      {msg && <div className="banner">{msg}</div>}

      <section>
        <h3 style={{ margin: '0 0 8px' }}>Notes</h3>
        <div className="ear-grid">
          {NOTE_ITEMS.map((i) => (
            <ItemTile key={i} m={map.get(i)!} label={itemLabel(i, lang)} title={itemLongLabel(i, lang)} />
          ))}
        </div>
      </section>
      <section>
        <h3 style={{ margin: '0 0 8px' }}>Intervals up</h3>
        <div className="ear-grid">
          {INTERVAL_ITEMS.slice(0, 12).map((i) => (
            <ItemTile key={i} m={map.get(i)!} label={itemLabel(i, lang)} title={itemLongLabel(i, lang)} />
          ))}
        </div>
        <h3 style={{ margin: '12px 0 8px' }}>Intervals down</h3>
        <div className="ear-grid">
          {INTERVAL_ITEMS.slice(12).map((i) => (
            <ItemTile key={i} m={map.get(i)!} label={itemLabel(i, lang)} title={itemLongLabel(i, lang)} />
          ))}
        </div>
        <p className="soft small">Dull below 50 %, bright from 50 %, gold from 80 % with at least 5 attempts. Rust: not met for 14 days; one clean answer polishes it.</p>
      </section>

      <div className="charts">
        <div className="card">
          <h3>Rounds solved with at most 1 mistake, per week</h3>
          <WeekChart data={weeks} />
        </div>
        <div className="card">
          <h3>Clean rounds per note and interval</h3>
          {itemRows.length ? (
            <div className="bars">
              {itemRows.map((i) => {
                const e = perItem.get(i)!;
                return (
                  <div key={i} style={{ display: 'contents' }} title={`${itemLongLabel(i, lang)}: ${e.clean} of ${e.n} clean`}>
                    <span>{itemLabel(i, lang)}</span>
                    <span className="bar">
                      <i style={{ width: `${(100 * e.clean) / e.n}%` }} />
                    </span>
                    <span className="num soft">
                      {e.clean}/{e.n}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="soft">Nothing yet.</p>
          )}
        </div>
      </div>

      <section>
        <h3 style={{ margin: '0 0 8px' }}>Badges</h3>
        <div className="badges">
          {BADGES.map((b) => (
            <div key={b.id} className={`badge ${won.has(b.id) ? 'won' : ''}`}>
              <b>
                {won.has(b.id) ? '✓ ' : ''}
                {b.name}
              </b>
              <span className="small soft">{b.desc}</span>
            </div>
          ))}
        </div>
      </section>
      <p className="soft small">
        Everything is stored only in this browser, at this address (localhost:5180). Export a backup every 4 weeks.
        {settings.lastExport ? ` Last export: ${new Date(settings.lastExport).toLocaleDateString('en')}.` : ' Never exported.'}
      </p>
    </div>
  );
}
