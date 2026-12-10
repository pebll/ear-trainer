// The one large string. Canvas 2D, independent of React's render cycle.
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

export interface StringHandle {
  /** The app plays: the string swings. */
  pluck(strength?: number, seconds?: number): void;
  /** Solved: the string rings out in the ring colour. */
  ring(): void;
  /** A wrong answer: a short dull shake. */
  thud(): void;
}

interface Props {
  /** Mic loudness, 0..1. Only loudness, never pitch. */
  level: () => number;
  listening: boolean;
  /** Resonance 0..5: the string glows more with each clean round. */
  glow: number;
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export const StringCanvas = forwardRef<StringHandle, Props>(function StringCanvas({ level, listening, glow }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef({
    amp: 0,
    decay: 1.2,
    t0: 0,
    ringUntil: 0,
    thudUntil: 0,
    tremble: 0,
    phases: [0, 1.3, 2.1, 0.4],
  });
  const props = useRef({ level, listening, glow });
  props.current = { level, listening, glow };

  useImperativeHandle(ref, () => ({
    pluck(strength = 1, seconds = 1.2) {
      const s = state.current;
      s.amp = 26 * strength;
      s.decay = seconds;
      s.t0 = performance.now();
    },
    ring() {
      const s = state.current;
      s.amp = 34;
      s.decay = 1.6;
      s.t0 = performance.now();
      s.ringUntil = performance.now() + 1800;
    },
    thud() {
      const s = state.current;
      s.amp = 9;
      s.decay = 0.25;
      s.t0 = performance.now();
      s.thudUntil = performance.now() + 400;
    },
  }));

  useEffect(() => {
    const c = canvas.current!;
    const ctx = c.getContext('2d')!;
    let raf = 0;
    let colors = { string: '#b9c0bf', ring: '#7fd1b9', off: '#ff7a66', fret: '#3a3f40' };
    let frame = 0;
    const readColors = () => {
      const cs = getComputedStyle(c);
      colors = {
        string: cs.getPropertyValue('--string').trim() || colors.string,
        ring: cs.getPropertyValue('--ring').trim() || colors.ring,
        off: cs.getPropertyValue('--off').trim() || colors.off,
        fret: cs.getPropertyValue('--fret').trim() || colors.fret,
      };
    };
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const r = c.getBoundingClientRect();
      c.width = Math.max(1, Math.round(r.width * dpr));
      c.height = Math.max(1, Math.round(r.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(c);
    resize();
    readColors();

    const draw = (now: number) => {
      if (frame++ % 30 === 0) readColors();
      const s = state.current;
      const p = props.current;
      const w = c.clientWidth;
      const h = c.clientHeight;
      const mid = h / 2;
      const reduce = reducedMotion();
      ctx.clearRect(0, 0, w, h);

      // Nut and bridge.
      ctx.fillStyle = colors.fret;
      ctx.fillRect(24, mid - 28, 6, 56);
      ctx.fillRect(w - 30, mid - 28, 6, 56);

      const t = (now - s.t0) / 1000;
      const swing = s.amp * Math.exp(-t / s.decay);
      const lvl = p.listening ? p.level() : 0;
      s.tremble = 0.7 * s.tremble + 0.3 * lvl;
      const ringing = now < s.ringUntil;
      const thud = now < s.thudUntil;

      const x0 = 30;
      const x1 = w - 30;
      const L = x1 - x0;
      ctx.lineCap = 'round';
      ctx.lineWidth = 3 + (ringing ? 1.5 : 0);
      ctx.strokeStyle = ringing ? colors.ring : thud ? colors.off : colors.string;
      ctx.shadowColor = colors.ring;
      ctx.shadowBlur = ringing ? 24 : p.glow * 5;

      if (reduce) {
        // Reduced motion: no swinging, a fade instead.
        const a = Math.min(1, 0.55 + swing / 30 + s.tremble * 0.5);
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.moveTo(x0, mid);
        ctx.lineTo(x1, mid);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else {
        const visHz = 5.5;
        const tt = now / 1000;
        ctx.beginPath();
        const steps = 120;
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const env = Math.sin(Math.PI * u);
          let y = swing * env * Math.sin(2 * Math.PI * visHz * t) + 0.25 * swing * Math.sin(2 * Math.PI * u) * Math.sin(2 * Math.PI * 2 * visHz * t + 0.6);
          // Tremble: loudness only, several small modes.
          if (s.tremble > 0.02) {
            const k = s.tremble * 7;
            y +=
              k *
              (Math.sin(Math.PI * u) * Math.sin(tt * 31 + s.phases[0]!) +
                0.6 * Math.sin(3 * Math.PI * u) * Math.sin(tt * 47 + s.phases[1]!) +
                0.4 * Math.sin(5 * Math.PI * u) * Math.sin(tt * 71 + s.phases[2]!));
          }
          const x = x0 + u * L;
          if (i === 0) ctx.moveTo(x, mid + y);
          else ctx.lineTo(x, mid + y);
        }
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={canvas} aria-hidden="true" />;
});
