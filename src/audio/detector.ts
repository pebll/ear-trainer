// Turns raw mic audio into "a note was struck" events. Pure: no DOM, no Web Audio.
import FFT from 'fft.js';
import { PitchDetector } from 'pitchy';

export const HOP = 512; // samples per push()
export const WIN = 4096; // pitch window, long enough for low E (82 Hz)
const OWIN = 2048; // onset window

export interface NoteEvent {
  midi: number; // nearest semitone, octave included
  cents: number; // how far off that semitone
  clarity: number; // 0..1
  onsetMs: number; // when it was struck, on the detector's own clock
}

const OPTIONS = {
  flux: 0.5, // how much new sound counts as a strike
  ratio: 2, // ...and how far above the recent median it must be
  gateDb: 10, // minimum level above the noise floor
  refractoryMs: 120, // ignore a second strike this soon
  postFrames: 9, // wait about 96 ms so the window holds the new note
  plain: 0.9, // above this clarity, trust the whole signal
  clarity: 0.5, // below this, report nothing
  a4: 440, // set from the tuning check
};
export type DetectorOptions = typeof OPTIONS;

const hann = (n: number) =>
  Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));

export class NoteDetector {
  private sr: number;
  private o: DetectorOptions;
  private buf = new Float32Array(WIN);
  private hannOnset = hann(OWIN);
  private hannPitch = hann(WIN);
  private fftOnset = new FFT(OWIN);
  private fftPitch = new FFT(2 * WIN); // zero-padded: linear autocorrelation
  private mpm = PitchDetector.forFloat32Array(WIN);
  private windowAc: Float64Array;
  private prevMag: Float64Array | null = null;
  private fluxes: number[] = [];
  private history: Float32Array[] = [];
  private frame = 0;
  private floor: number | null = null;
  private lastOnset = -Infinity;
  private pending: { frame: number; ms: number; before: Float64Array } | null = null;

  constructor(sampleRate: number, options: Partial<DetectorOptions> = {}) {
    this.sr = sampleRate;
    this.o = { ...OPTIONS, ...options };
    const ac = this.autocorrelate(this.power(new Float32Array(WIN).fill(1)));
    this.windowAc = ac.map((v) => v / ac[0]!);
  }

  /** Feed exactly HOP samples. Returns a note once, shortly after it was struck. */
  push(block: Float32Array): NoteEvent | null {
    this.buf.copyWithin(0, HOP);
    this.buf.set(block, WIN - HOP);
    const { flux, db } = this.onsetFlux();
    const ms = (this.frame++ * HOP * 1000) / this.sr;

    if (this.floor === null) this.floor = db;
    else this.floor = db < this.floor ? 0.3 * db + 0.7 * this.floor : this.floor + 0.01;
    const median = [...this.fluxes].sort((a, b) => a - b)[this.fluxes.length >> 1] ?? 1;
    this.fluxes.push(flux);
    if (this.fluxes.length > 12) this.fluxes.shift();
    this.history.push(this.buf.slice());
    if (this.history.length > 4) this.history.shift();

    const struck =
      this.frame > 12 &&
      !this.pending &&
      flux > this.o.flux &&
      flux > median * this.o.ratio &&
      db - this.floor > this.o.gateDb &&
      ms - this.lastOnset > this.o.refractoryMs;
    if (struck) {
      this.lastOnset = ms;
      // Remember what was already ringing just before the strike.
      this.pending = { frame: this.frame, ms, before: this.power(this.history[0]!) };
    }

    const p = this.pending;
    if (!p || this.frame - p.frame < this.o.postFrames) return null;
    this.pending = null;

    const [hz, clarity] = this.mpm.findPitch(this.buf, this.sr);
    let hit: { hz: number; clarity: number } | null = { hz, clarity };
    if (clarity < this.o.plain || hz < 70 || hz > 1400) {
      // Muddy signal: look only at the energy that is new since the strike.
      hit = this.pitchOf(this.power(this.buf).map((v, k) => Math.max(0, v - p.before[k]!)));
    }
    if (!hit) return null;
    const exact = 69 + 12 * Math.log2(hit.hz / this.o.a4);
    const midi = Math.round(exact);
    return { midi, cents: Math.round(100 * (exact - midi)), clarity: hit.clarity, onsetMs: p.ms };
  }

  private onsetFlux() {
    const x = new Array<number>(OWIN);
    for (let i = 0; i < OWIN; i++) x[i] = this.buf[WIN - OWIN + i]! * this.hannOnset[i]!;
    const c = this.fftOnset.createComplexArray();
    this.fftOnset.realTransform(c, x);
    const lo = 3;
    const hi = Math.floor((5000 / this.sr) * OWIN);
    const mag = new Float64Array(hi);
    let energy = 0;
    let up = 0;
    let total = 1e-9;
    for (let k = lo; k < hi; k++) {
      const v = Math.hypot(c[2 * k]!, c[2 * k + 1]!);
      mag[k] = v;
      energy += v * v;
      if (this.prevMag) {
        up += Math.max(0, v - this.prevMag[k]!);
        total += this.prevMag[k]!;
      }
    }
    this.prevMag = mag;
    return { flux: up / total, db: 10 * Math.log10(energy + 1e-12) };
  }

  private power(x: Float32Array): Float64Array {
    const a = new Array<number>(2 * WIN).fill(0);
    for (let i = 0; i < WIN; i++) a[i] = x[i]! * this.hannPitch[i]!;
    const c = this.fftPitch.createComplexArray();
    this.fftPitch.realTransform(c, a);
    const p = new Float64Array(WIN + 1);
    for (let k = 0; k <= WIN; k++) p[k] = c[2 * k]! ** 2 + c[2 * k + 1]! ** 2;
    return p;
  }

  private autocorrelate(p: Float64Array): Float64Array {
    const n = 2 * WIN;
    const c = this.fftPitch.createComplexArray().fill(0);
    const out = this.fftPitch.createComplexArray();
    for (let k = 0; k <= WIN; k++) {
      c[2 * k] = p[k]!;
      if (k && k < WIN) c[2 * (n - k)] = p[k]!;
    }
    this.fftPitch.inverseTransform(out, c);
    const r = new Float64Array(WIN);
    for (let i = 0; i < WIN; i++) r[i] = out[2 * i]!;
    return r;
  }

  private pitchOf(power: Float64Array) {
    const r = this.autocorrelate(power);
    const at = (i: number) => r[i]! / r[0]! / this.windowAc[i]!;
    const hi = Math.ceil(this.sr / 75);
    let i = Math.floor(this.sr / 1400);
    while (i < hi && at(i) > 0) i++; // skip the zero-lag lobe
    const peaks: number[] = [];
    for (; i < hi; i++) if (at(i) > 0 && at(i) >= at(i - 1) && at(i) > at(i + 1)) peaks.push(i);
    if (!peaks.length) return null;
    const best = Math.max(...peaks.map(at));
    if (best < this.o.clarity) return null;
    const k = peaks.find((j) => at(j) >= 0.88 * best)!;
    const [a, b, c] = [at(k - 1), at(k), at(k + 1)];
    return { hz: this.sr / (k + (0.5 * (a - c)) / (a - 2 * b + c)), clarity: b };
  }
}
