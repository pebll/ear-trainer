// Microphone -> blocks of 512 samples -> detector.
import { HOP, NoteDetector, type DetectorOptions, type NoteEvent } from './detector';
const workletUrl = `${import.meta.env.BASE_URL}mic-worklet.js`;

export interface MicNote extends NoteEvent {
  /** When it was struck, in AudioContext time (ms). */
  timeMs: number;
}

export interface MicOptions {
  deviceId?: string;
  detector?: Partial<DetectorOptions>;
}

const loadedContexts = new WeakSet<BaseAudioContext>();

export class Mic {
  readonly ctx: AudioContext;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private node: AudioWorkletNode | null = null;
  private sink: GainNode | null = null;
  private detector: NoteDetector;
  private detectorOptions: Partial<DetectorOptions>;
  private base: number | null = null; // context time of the detector's first sample
  private mutes: { from: number; to: number }[] = [];
  private listeners = new Set<(n: MicNote) => void>();
  private ignoredListeners = new Set<(n: MicNote) => void>();
  private blockListeners = new Set<(b: Float32Array, time: number) => void>();
  /** Smoothed loudness, 0..1. Reveals nothing about pitch. */
  level = 0;
  /** Loudness in dBFS of the last block. */
  db = -100;
  deviceLabel = '';

  constructor(ctx: AudioContext, opts: MicOptions = {}) {
    this.ctx = ctx;
    this.detectorOptions = opts.detector ?? {};
    // Trap 2: never set a sample rate; read it from the context.
    this.detector = new NoteDetector(ctx.sampleRate, this.detectorOptions);
  }

  get running() {
    return !!this.stream;
  }

  async start(deviceId?: string): Promise<void> {
    this.stop();
    // Trap 1: voice processing off, or a ringing string is removed as noise.
    const audio: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
    };
    if (deviceId) audio.deviceId = { exact: deviceId };
    this.stream = await navigator.mediaDevices.getUserMedia({ audio });
    this.deviceLabel = this.stream.getAudioTracks()[0]?.label ?? '';
    if (!loadedContexts.has(this.ctx)) {
      await this.ctx.audioWorklet.addModule(workletUrl);
      loadedContexts.add(this.ctx);
    }
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(this.ctx, 'nachklang-collector', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
    // Keep the node pulled by the graph without making a sound.
    this.sink = this.ctx.createGain();
    this.sink.gain.value = 0;
    this.source.connect(this.node).connect(this.sink).connect(this.ctx.destination);
    this.base = null;
    this.detector = new NoteDetector(this.ctx.sampleRate, this.detectorOptions);
    this.node.port.onmessage = (e: MessageEvent<{ samples: Float32Array; time: number }>) => this.onBlock(e.data.samples, e.data.time);
  }

  stop() {
    this.node?.port.close();
    this.node?.disconnect();
    this.source?.disconnect();
    this.sink?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = this.source = this.node = this.sink = null;
    this.level = 0;
  }

  /** Change detector options (e.g. a4 from the tuning check). Restarts the detector. */
  configure(options: Partial<DetectorOptions>) {
    this.detectorOptions = { ...this.detectorOptions, ...options };
    this.detector = new NoteDetector(this.ctx.sampleRate, this.detectorOptions);
    this.base = null;
  }

  /** Ignore notes struck between these context times (seconds). */
  mute(from: number, to: number) {
    const now = this.ctx.currentTime;
    this.mutes = this.mutes.filter((m) => m.to > now - 5);
    this.mutes.push({ from, to });
  }

  /** Playback stopped early: end every mute window shortly after `at`. */
  cutMutes(at: number, tail: number) {
    this.mutes = this.mutes.map((m) => (m.to > at + tail ? { from: m.from, to: Math.max(m.from, at + tail) } : m));
  }

  isMuted(timeSec: number) {
    return this.mutes.some((m) => timeSec >= m.from && timeSec <= m.to);
  }

  onNote(cb: (n: MicNote) => void) {
    this.listeners.add(cb);
    return () => void this.listeners.delete(cb);
  }

  /** Notes dropped because the app was playing (for /debug). */
  onIgnored(cb: (n: MicNote) => void) {
    this.ignoredListeners.add(cb);
    return () => void this.ignoredListeners.delete(cb);
  }

  onBlock(cb: (b: Float32Array, time: number) => void): () => void;
  onBlock(samples: Float32Array, time: number): void;
  onBlock(a: Float32Array | ((b: Float32Array, time: number) => void), time?: number): (() => void) | void {
    if (typeof a === 'function') {
      this.blockListeners.add(a);
      return () => void this.blockListeners.delete(a);
    }
    const samples = a;
    if (samples.length !== HOP) return;
    if (this.base === null) this.base = time!;
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += samples[i]! * samples[i]!;
    const rms = Math.sqrt(sum / samples.length);
    this.db = 20 * Math.log10(rms + 1e-9);
    const target = Math.min(1, Math.max(0, (this.db + 60) / 50));
    this.level = target > this.level ? 0.6 * target + 0.4 * this.level : 0.85 * this.level + 0.15 * target;
    for (const cb of this.blockListeners) cb(samples, time!);

    const e = this.detector.push(samples);
    if (!e) return;
    const timeSec = this.base + e.onsetMs / 1000;
    const note: MicNote = { ...e, timeMs: timeSec * 1000 };
    if (this.isMuted(timeSec)) {
      for (const cb of this.ignoredListeners) cb(note);
      return;
    }
    for (const cb of this.listeners) cb(note);
  }
}

export async function listInputs(): Promise<MediaDeviceInfo[]> {
  const all = await navigator.mediaDevices.enumerateDevices();
  return all.filter((d) => d.kind === 'audioinput');
}
