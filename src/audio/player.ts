// Plays the samples. Piano and acoustic guitar from tonejs-instruments (CC-BY 3.0).
import type { Instrument } from '../core/types';

const NAMES = ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B'];
const fileName = (midi: number) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}.mp3`;

/** The guitar set has no D♯5 and E5: pitch-shift D5 for those two. */
export function sampleFor(instrument: Instrument, midi: number): { midi: number; shift: number } {
  if (instrument === 'guitar' && midi > 74) return { midi: 74, shift: midi - 74 };
  return { midi, shift: 0 };
}

export class PlaybackCancelled extends Error {
  constructor() {
    super('Playback cancelled');
  }
}

export interface Playback {
  /** Context times, seconds. */
  start: number;
  end: number;
  /** Resolves when the sound is over. */
  done: Promise<void>;
}

export class Player {
  readonly ctx: AudioContext;
  instrument: Instrument = 'piano';
  /** From the tuning check: detunes the app's sound to match the instrument. */
  a4 = 440;
  private cache = new Map<string, Promise<AudioBuffer>>();
  private active: { src: AudioBufferSourceNode; gain: GainNode }[] = [];
  private out: GainNode;
  onPlay: ((start: number, end: number) => void) | null = null;
  onStop: ((at: number) => void) | null = null;
  private generation = 0;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0.9;
    this.out.connect(ctx.destination);
  }

  private load(instrument: Instrument, midi: number): Promise<AudioBuffer> {
    const key = `${instrument}/${midi}`;
    let p = this.cache.get(key);
    if (!p) {
      p = fetch(`${import.meta.env.BASE_URL}samples/${instrument}/${fileName(midi)}`)
        .then((r) => {
          if (!r.ok) throw new Error(`Sample ${key} missing`);
          return r.arrayBuffer();
        })
        .then((b) => this.ctx.decodeAudioData(b));
      p.catch(() => this.cache.delete(key));
      this.cache.set(key, p);
    }
    return p;
  }

  /** Loads samples ahead of time. */
  async preload(midis: number[], instrument = this.instrument) {
    await Promise.all(midis.map((m) => this.load(instrument, sampleFor(instrument, m).midi)));
  }

  stop() {
    this.generation++;
    const t = this.ctx.currentTime;
    if (this.active.length) this.onStop?.(t);
    for (const { src, gain } of this.active) {
      gain.gain.cancelScheduledValues(t);
      gain.gain.setTargetAtTime(0, t, 0.02);
      src.stop(t + 0.1);
    }
    this.active = [];
  }

  /**
   * Plays notes one after another, each `noteMs` long; the last one rings for `lastMs`.
   */
  async play(notes: number[], noteMs: number, lastMs = Math.max(noteMs, 1200)): Promise<Playback> {
    this.stop();
    const gen = this.generation;
    const inst = this.instrument;
    const buffers = await Promise.all(notes.map((m) => this.load(inst, sampleFor(inst, m).midi)));
    if (gen !== this.generation) throw new PlaybackCancelled();
    const start = this.ctx.currentTime + 0.06;
    let t = start;
    notes.forEach((m, i) => {
      const dur = (i === notes.length - 1 ? lastMs : noteMs) / 1000;
      const src = this.ctx.createBufferSource();
      src.buffer = buffers[i]!;
      src.playbackRate.value = 2 ** (sampleFor(inst, m).shift / 12) * (this.a4 / 440);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(1, t);
      gain.gain.setValueAtTime(1, t + dur - 0.08);
      gain.gain.linearRampToValueAtTime(0, t + dur);
      src.connect(gain).connect(this.out);
      src.start(t);
      src.stop(t + dur + 0.02);
      this.active.push({ src, gain });
      t += dur;
    });
    const end = t;
    this.onPlay?.(start, end);
    const done = new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, (end - this.ctx.currentTime) * 1000)));
    return { start, end, done };
  }
}
