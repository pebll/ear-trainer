import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FretId } from '../core/frets';
import { DEFAULT_SETTINGS, type Settings } from '../core/settings';
import type { Round } from '../core/types';
import { askPersistence, loadRounds, loadSettings, saveRound, saveSettings } from '../store/db';
import { ensureEngine } from '../audio/engine';
import { Neck } from './Neck';
import { Practice } from './Practice';
import { SetDone } from './SetDone';
import { Ear } from './Ear';
import { Setup } from './Setup';
import { Capo } from './Capo';

export type Screen =
  | { name: 'neck' }
  | { name: 'practice'; fret: FretId; gig: boolean; key: number }
  | { name: 'done'; setId: string; fret: FretId; gig: boolean }
  | { name: 'ear' }
  | { name: 'setup' }
  | { name: 'capo' };

export function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [screen, setScreen] = useState<Screen>({ name: 'neck' });
  const [tipFor, setTipFor] = useState<{ fret: FretId; gig: boolean } | null>(null);

  useEffect(() => {
    void Promise.all([loadSettings(), loadRounds()]).then(([s, r]) => {
      setSettings(s);
      setRounds(r);
      if (!s.setupDone) setScreen({ name: 'setup' });
    });
  }, []);

  useEffect(() => {
    if (!settings) return;
    const root = document.documentElement;
    if (settings.theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = settings.theme;
  }, [settings?.theme]);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...(s ?? DEFAULT_SETTINGS), ...patch };
      void saveSettings(next);
      return next;
    });
  }, []);

  const addRound = useCallback((r: Round) => {
    setRounds((rs) => [...rs, r]);
    void saveRound(r);
  }, []);

  const reload = useCallback(async () => {
    const [s, r] = await Promise.all([loadSettings(), loadRounds()]);
    setSettings(s);
    setRounds(r);
  }, []);

  /** Must run inside a click or key handler: audio starts only after one (trap 7). */
  const startSet = useCallback(
    (fret: FretId, gig: boolean, tipSeen = false) => {
      const needsTip = fret === 'capo' ? settings?.capo.random || settings?.capo.kind !== 'note' : fret >= 4;
      if (needsTip && !tipSeen && settings && !settings.dampingTipShown) {
        setTipFor({ fret, gig });
        return;
      }
      const e = ensureEngine();
      void askPersistence();
      if (settings) {
        e.player.instrument = settings.sound;
        e.player.a4 = settings.a4;
        e.mic.configure({ a4: settings.a4 });
      }
      setScreen({ name: 'practice', fret, gig, key: Date.now() });
    },
    [settings],
  );

  const toNeck = useCallback(() => setScreen({ name: 'neck' }), []);

  const content = useMemo(() => {
    if (!settings) return null;
    switch (screen.name) {
      case 'neck':
        return (
          <Neck
            rounds={rounds}
            settings={settings}
            onPlay={startSet}
            onCapo={() => setScreen({ name: 'capo' })}
            onEar={() => setScreen({ name: 'ear' })}
            onSetup={() => setScreen({ name: 'setup' })}
          />
        );
      case 'practice':
        return (
          <Practice
            key={screen.key}
            fret={screen.fret}
            gig={screen.gig}
            settings={settings}
            rounds={rounds}
            onRound={addRound}
            onSettings={updateSettings}
            onDone={(setId) => setScreen({ name: 'done', setId, fret: screen.fret, gig: screen.gig })}
            onExit={toNeck}
          />
        );
      case 'done':
        return (
          <SetDone
            setId={screen.setId}
            rounds={rounds}
            settings={settings}
            onAgain={() => startSet(screen.fret, screen.gig)}
            onNext={screen.fret === 'capo' || screen.fret >= 12 ? null : () => startSet((screen.fret as number) + 1, false)}
            onNeck={toNeck}
          />
        );
      case 'ear':
        return <Ear rounds={rounds} settings={settings} onBack={toNeck} onSettings={updateSettings} onImported={reload} />;
      case 'setup':
        return (
          <Setup
            settings={settings}
            onSettings={updateSettings}
            onDone={() => {
              updateSettings({ setupDone: true });
              toNeck();
            }}
          />
        );
      case 'capo':
        return (
          <Capo
            settings={settings}
            onSettings={updateSettings}
            onPlay={() => startSet('capo', false)}
            onBack={toNeck}
          />
        );
    }
  }, [screen, settings, rounds, startSet, addRound, updateSettings, toNeck, reload]);

  return (
    <>
      {content}
      {tipFor && (
        <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="tip-title">
          <div className="dialog">
            <h2 id="tip-title">One tip before intervals</h2>
            <p style={{ margin: 0 }}>
              <b>Let each note stop before you play the next one.</b> Ringing strings make notes harder to hear apart. On piano, release
              the key and don't use the pedal.
            </p>
            <button
              className="btn primary"
              autoFocus
              onClick={() => {
                const t = tipFor;
                setTipFor(null);
                updateSettings({ dampingTipShown: true });
                startSet(t.fret, t.gig, true);
              }}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
