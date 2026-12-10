import { useEffect, useRef, useState } from 'react';
import { noteName } from '../core/music';
import type { Settings } from '../core/settings';
import type { Instrument } from '../core/types';
import { ensureEngine, getEngine } from '../audio/engine';
import { listInputs } from '../audio/mic';

interface Props {
  settings: Settings;
  onSettings(p: Partial<Settings>): void;
  onDone(): void;
}

function Chips<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange(v: T): void }) {
  return (
    <div className="chips">
      {options.map(([v, label]) => (
        <button key={v} className="chip" aria-pressed={value === v} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[s.length >> 1]! : 0;
};

export function Setup({ settings, onSettings, onDone }: Props) {
  const [micOn, setMicOn] = useState(!!getEngine()?.mic.running);
  const [error, setError] = useState<string | null>(null);
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [db, setDb] = useState(-100);
  const [floor, setFloor] = useState<number | null>(null);
  const [peak, setPeak] = useState(-100);
  const [quiet, setQuiet] = useState(false);
  const [tuning, setTuning] = useState<{ cents: number[]; midis: number[] } | null>(null);
  const tuningRef = useRef(tuning);
  tuningRef.current = tuning;

  const startMic = async (deviceId?: string) => {
    setError(null);
    try {
      const e = ensureEngine();
      e.mic.configure({ a4: settings.a4 });
      await e.mic.start(deviceId ?? settings.deviceId ?? undefined);
      setMicOn(true);
      setInputs(await listInputs());
    } catch (err) {
      setError((err as Error).message || String(err));
      setMicOn(false);
    }
  };

  useEffect(() => {
    if (micOn) void listInputs().then(setInputs);
  }, [micOn]);

  // Level meter and peak.
  useEffect(() => {
    if (!micOn) return;
    let raf = 0;
    const loop = () => {
      const e = getEngine();
      if (e) {
        setDb(e.mic.db);
        setPeak((p) => Math.max(p - 0.3, e.mic.db));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [micOn]);

  // Tuning check: collect notes.
  useEffect(() => {
    const e = getEngine();
    if (!micOn || !e) return;
    return e.mic.onNote((n) => {
      const t = tuningRef.current;
      if (!t || t.cents.length >= 5) return;
      setTuning({ cents: [...t.cents, n.cents], midis: [...t.midis, n.midi] });
    });
  }, [micOn]);

  const measureQuiet = () => {
    const e = getEngine();
    if (!e) return;
    setQuiet(true);
    const samples: number[] = [];
    const off = e.mic.onBlock(() => samples.push(e.mic.db));
    setTimeout(() => {
      off();
      setFloor(median(samples));
      setQuiet(false);
      setPeak(-100);
    }, 2000);
  };

  const toPct = (d: number) => Math.max(0, Math.min(100, ((d + 80) / 80) * 100));
  const loudEnough = floor !== null && peak - floor > 20;
  const tuningDone = tuning && tuning.cents.length >= 5;
  const off = tuningDone ? median(tuning.cents) : 0;

  const adjust = () => {
    const a4 = Math.round(settings.a4 * 2 ** (off / 1200) * 10) / 10;
    onSettings({ a4 });
    const e = getEngine();
    e?.mic.configure({ a4 });
    if (e) e.player.a4 = a4;
    setTuning(null);
  };

  const playTest = async () => {
    const e = ensureEngine();
    e.player.instrument = settings.sound;
    e.player.a4 = settings.a4;
    await e.player.play([57, 61, 64], 450, 900);
  };

  return (
    <div className="screen setup">
      <header className="topbar">
        <h2>Setup</h2>
        <div className="spacer" />
        {settings.setupDone && (
          <button className="btn link" onClick={onDone}>
            ← Neck
          </button>
        )}
      </header>

      <section className="step">
        <h3>1. Microphone</h3>
        {!micOn ? (
          <div>
            <button className="btn primary" onClick={() => void startMic()}>
              Allow the microphone
            </button>
          </div>
        ) : (
          <label>
            Input{' '}
            <select
              value={settings.deviceId ?? ''}
              onChange={(e) => {
                onSettings({ deviceId: e.target.value || null });
                void startMic(e.target.value || undefined);
              }}
            >
              <option value="">Default</option>
              {inputs.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || `Microphone ${d.deviceId.slice(0, 6)}`}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && <div className="v-x">Could not open the microphone: {error}. The page must run on localhost or HTTPS.</div>}
      </section>

      <section className="step" aria-disabled={!micOn}>
        <h3>2. Level</h3>
        <p className="soft" style={{ margin: 0 }}>
          Stay quiet for 2 seconds, then play a few notes.
        </p>
        <div className="level" aria-label="Microphone level">
          <i style={{ width: `${toPct(db)}%` }} />
          {floor !== null && <span className="floor" style={{ left: `${toPct(floor)}%` }} />}
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <button className="btn" disabled={!micOn || quiet} onClick={measureQuiet}>
            {quiet ? 'Quiet please…' : 'Measure silence'}
          </button>
          {floor !== null && (
            <span className={loudEnough ? 'v-ok' : 'soft'}>
              {loudEnough ? '✓ Loud enough.' : 'Now play a few notes. Move closer if the bar stays short.'}
            </span>
          )}
        </div>
      </section>

      <section className="step">
        <h3>3. Tuning check</h3>
        <p className="soft" style={{ margin: 0 }}>
          Play 5 single notes, one at a time. App tuning: A4 = <span className="num">{settings.a4}</span> Hz.
        </p>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <button className="btn" disabled={!micOn} onClick={() => setTuning({ cents: [], midis: [] })}>
            {tuning ? 'Restart' : 'Start tuning check'}
          </button>
          {tuning && (
            <span className="num">
              {tuning.cents.length} / 5 {tuning.midis.length > 0 && <span className="soft">· {tuning.midis.map((m, i) => `${noteName(m, settings.lang)} ${tuning.cents[i]! > 0 ? '+' : ''}${tuning.cents[i]}¢`).join(', ')}</span>}
            </span>
          )}
          {settings.a4 !== 440 && (
            <button className="btn link" onClick={() => {
              onSettings({ a4: 440 });
              getEngine()?.mic.configure({ a4: 440 });
            }}>
              Reset to 440 Hz
            </button>
          )}
        </div>
        {tuningDone &&
          (Math.abs(off) > 15 ? (
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <span>
                Your instrument is <b className="num">{Math.abs(off)} cents {off > 0 ? 'sharp' : 'flat'}</b>.
              </span>
              <button className="btn primary" onClick={adjust}>
                Adjust the app to my instrument
              </button>
            </div>
          ) : (
            <span className="v-ok">✓ In tune (median {off > 0 ? '+' : ''}{off} cents).</span>
          ))}
      </section>

      <section className="step">
        <h3>4. Sound and instrument</h3>
        <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
          <div>
            <div className="soft small">The app plays</div>
            <Chips<Instrument> value={settings.sound} options={[['piano', 'Piano'], ['guitar', 'Guitar']]} onChange={(sound) => onSettings({ sound })} />
          </div>
          <div>
            <div className="soft small">You play today</div>
            <Chips<Instrument> value={settings.instrument} options={[['guitar', 'Guitar'], ['piano', 'Piano']]} onChange={(instrument) => onSettings({ instrument })} />
          </div>
          <div>
            <div className="soft small">Note names</div>
            <Chips value={settings.lang} options={[['en', 'English (B)'], ['de', 'German (H)']]} onChange={(lang) => onSettings({ lang })} />
          </div>
          <div>
            <div className="soft small">Theme</div>
            <Chips value={settings.theme} options={[['system', 'System'], ['dark', 'Ebony'], ['light', 'Maple']]} onChange={(theme) => onSettings({ theme })} />
          </div>
        </div>
        <label className="toggle">
          <input type="checkbox" checked={settings.hardMode} onChange={(e) => onSettings({ hardMode: e.target.checked })} />
          Hard mode: phrases don't show their first note
        </label>
        <div>
          <button className="btn" onClick={() => void playTest()}>
            Play a test sound
          </button>
        </div>
      </section>

      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <button className="btn primary" onClick={onDone}>
          {settings.setupDone ? 'Done' : 'Start playing'}
        </button>
        <span className="soft small">You can come back here any time from the neck.</span>
      </div>

      <p className="soft small">
        Sounds: piano and acoustic guitar samples from{' '}
        <a href="https://github.com/nbrosowsky/tonejs-instruments" target="_blank" rel="noreferrer">
          tonejs-instruments
        </a>{' '}
        by Nicholaus Brosowsky, CC-BY 3.0. Typeface: Bricolage Grotesque, SIL Open Font License.
      </p>
    </div>
  );
}
