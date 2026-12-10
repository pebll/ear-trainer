// M0: does it hear me? Lists every detected note and records 10 s of mic audio as WAV.
import { useEffect, useRef, useState } from 'react';
import { noteName } from '../core/music';
import { ensureEngine, getEngine } from '../audio/engine';
import { listInputs, type MicNote } from '../audio/mic';
import { encodeWav } from '../audio/wav';
import { loadSettings } from '../store/db';

interface Row extends MicNote {
  ignored: boolean;
}

export function Debug() {
  const [on, setOn] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [device, setDevice] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(0);
  const [level, setLevel] = useState(0);
  const [info, setInfo] = useState('');
  const recRef = useRef<Float32Array[] | null>(null);

  const start = async (deviceId?: string) => {
    setError(null);
    try {
      const e = ensureEngine();
      const s = await loadSettings();
      e.mic.configure({ a4: s.a4 });
      await e.mic.start(deviceId || undefined);
      setOn(true);
      setInputs(await listInputs());
      setInfo(`${e.mic.deviceLabel} · ${e.ctx.sampleRate} Hz · A4 = ${s.a4} Hz`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    if (!on) return;
    const e = getEngine()!;
    const add = (ignored: boolean) => (n: MicNote) => setRows((r) => [{ ...n, ignored }, ...r].slice(0, 300));
    const a = e.mic.onNote(add(false));
    const b = e.mic.onIgnored(add(true));
    const c = e.mic.onBlock((block) => {
      if (recRef.current) recRef.current.push(block.slice());
    });
    let raf = 0;
    const loop = () => {
      setLevel(e.mic.level);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      a();
      b();
      c();
      cancelAnimationFrame(raf);
    };
  }, [on]);

  const record = () => {
    const e = getEngine()!;
    recRef.current = [];
    const t0 = Date.now();
    const id = setInterval(() => {
      const left = 10 - Math.floor((Date.now() - t0) / 1000);
      setRecording(Math.max(0, left));
      if (Date.now() - t0 >= 10000) {
        clearInterval(id);
        const parts = recRef.current ?? [];
        recRef.current = null;
        setRecording(0);
        const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
        let o = 0;
        for (const p of parts) {
          all.set(p, o);
          o += p.length;
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(encodeWav(all, e.ctx.sampleRate));
        a.download = `nachklang-${new Date().toISOString().replace(/[:.]/g, '-')}.wav`;
        a.click();
      }
    }, 200);
    setRecording(10);
  };

  const playTest = () => {
    const e = ensureEngine();
    void e.player.play([48, 52], 700, 900);
  };

  // Count double hits: two events in a row, same note, at most 2 s apart.
  const chrono = rows.filter((r) => !r.ignored).slice().reverse();
  const pairs: string[] = [];
  for (let i = 1; i < chrono.length; i++) {
    const a = chrono[i - 1]!;
    const b = chrono[i]!;
    if (a.midi === b.midi && b.timeMs - a.timeMs <= 2000) {
      pairs.push(noteName(a.midi));
      i++;
    }
  }

  return (
    <div className="screen debug">
      <header className="topbar">
        <h2>Debug: does it hear me?</h2>
        <div className="spacer" />
        <a href="/">← App</a>
      </header>
      {!on ? (
        <div>
          <button className="btn primary" onClick={() => void start()}>
            Start microphone
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            value={device}
            onChange={(e) => {
              setDevice(e.target.value);
              void start(e.target.value);
            }}
          >
            <option value="">Default input</option>
            {inputs.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || d.deviceId.slice(0, 8)}
              </option>
            ))}
          </select>
          <button className="btn" onClick={record} disabled={recording > 0}>
            {recording ? `Recording… ${recording}s` : 'Record 10 s as WAV'}
          </button>
          <button className="btn" onClick={playTest}>
            Play C3 E3 (mic ignored meanwhile)
          </button>
          <button className="btn" onClick={() => setRows([])}>
            Clear
          </button>
          <div className="level" style={{ width: 200 }}>
            <i style={{ width: `${level * 100}%` }} />
          </div>
          <span className="soft small">{info}</span>
        </div>
      )}
      {error && <p className="v-x">{error}</p>}
      <p>
        Double hits recognised: <b className="num">{pairs.length}</b>
        {pairs.length > 0 && <span className="soft"> · {pairs.slice(-20).join(' ')}</span>}
      </p>
      <p className="soft small">
        Test for M0: play 20 double hits between C3 and B3 (each note twice, at most 2 s apart), and hold one note for a few seconds: it must appear once.
      </p>
      <table>
        <thead>
          <tr>
            <th>Time (s)</th>
            <th>Note</th>
            <th>MIDI</th>
            <th>Cents</th>
            <th>Clarity</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={rows.length - i} style={{ opacity: r.ignored ? 0.45 : 1 }}>
              <td>{(r.timeMs / 1000).toFixed(2)}</td>
              <td>
                <b>{noteName(r.midi)}</b>
              </td>
              <td>{r.midi}</td>
              <td>{r.cents > 0 ? `+${r.cents}` : r.cents}</td>
              <td>{r.clarity.toFixed(2)}</td>
              <td className="small soft">{r.ignored ? 'ignored (app playing)' : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
