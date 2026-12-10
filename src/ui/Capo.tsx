import { DEFAULT_CAPO, type CapoSettings, type Kind } from '../core/frets';
import { LOWEST, HIGHEST, noteName, pcName, shortIntervalName } from '../core/music';
import type { Settings } from '../core/settings';

interface Props {
  settings: Settings;
  onSettings(p: Partial<Settings>): void;
  onPlay(): void;
  onBack(): void;
}

const toggle = (xs: number[], x: number) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x].sort((a, b) => a - b));

export function Capo({ settings, onSettings, onPlay, onBack }: Props) {
  const c = { ...DEFAULT_CAPO, ...settings.capo };
  const set = (p: Partial<CapoSettings>) => onSettings({ capo: { ...c, ...p } });
  const notes = Array.from({ length: HIGHEST - LOWEST + 1 }, (_, i) => LOWEST + i);
  const ok =
    c.random ||
    (c.kind === 'note' && c.pcs.length > 0) ||
    (c.kind === 'interval' && c.intervals.length > 0) ||
    (c.kind === 'phrase' && c.lengths.length > 0 && c.high - c.low >= 7);

  return (
    <div className="screen setup" onKeyDown={(e) => e.key === 'Escape' && onBack()}>
      <header className="topbar">
        <button className="btn link" onClick={onBack}>
          ← Neck
        </button>
        <h2>Capo: free play</h2>
      </header>
      <section className="step">
        <label className="toggle">
          <input type="checkbox" checked={c.random} onChange={(e) => set({ random: e.target.checked })} />
          <b>Fully random</b> <span className="soft">: any type, anything in E2–E5</span>
        </label>
      </section>
      <fieldset className="step" disabled={c.random} style={{ opacity: c.random ? 0.5 : 1 }}>
        <h3>Type</h3>
        <div className="chips">
          {(['note', 'interval', 'phrase'] as Kind[]).map((k) => (
            <button key={k} className="chip" aria-pressed={c.kind === k} onClick={() => set({ kind: k })}>
              {k[0]!.toUpperCase() + k.slice(1)}
            </button>
          ))}
        </div>
        {c.kind === 'note' && (
          <>
            <h3>Notes</h3>
            <div className="chips">
              {Array.from({ length: 12 }, (_, pc) => (
                <button key={pc} className="chip" aria-pressed={c.pcs.includes(pc)} onClick={() => set({ pcs: toggle(c.pcs, pc) })}>
                  {pcName(pc, settings.lang)}
                </button>
              ))}
            </div>
          </>
        )}
        {c.kind === 'interval' && (
          <>
            <h3>Intervals</h3>
            {[1, -1].map((dir) => (
              <div className="chips" key={dir}>
                {Array.from({ length: 12 }, (_, i) => (i + 1) * dir).map((s) => (
                  <button key={s} className="chip" aria-pressed={c.intervals.includes(s)} onClick={() => set({ intervals: toggle(c.intervals, s) })}>
                    {shortIntervalName(s)}
                  </button>
                ))}
              </div>
            ))}
          </>
        )}
        {c.kind === 'phrase' && (
          <>
            <h3>Length</h3>
            <div className="chips">
              {[3, 4, 5, 6, 7, 8].map((n) => (
                <button key={n} className="chip" aria-pressed={c.lengths.includes(n)} onClick={() => set({ lengths: toggle(c.lengths, n) })}>
                  {n} notes
                </button>
              ))}
            </div>
          </>
        )}
        <h3>Range{c.kind === 'interval' ? ' of the first note' : ''}</h3>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <select value={c.low} onChange={(e) => set({ low: Number(e.target.value) })} aria-label="Lowest note">
            {notes.map((m) => (
              <option key={m} value={m}>
                {noteName(m, settings.lang)}
              </option>
            ))}
          </select>
          to
          <select value={c.high} onChange={(e) => set({ high: Number(e.target.value) })} aria-label="Highest note">
            {notes.map((m) => (
              <option key={m} value={m}>
                {noteName(m, settings.lang)}
              </option>
            ))}
          </select>
        </div>
      </fieldset>
      <div>
        <button className="btn primary" disabled={!ok} onClick={onPlay} autoFocus>
          Play set
        </button>
        {!ok && <span className="soft small"> Pick at least one item{c.kind === 'phrase' ? ' and a range of an octave or more' : ''}.</span>}
      </div>
    </div>
  );
}
