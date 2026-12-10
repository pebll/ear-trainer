// One AudioContext for the whole app, created on the first click (trap 7).
import { Mic } from './mic';
import { Player } from './player';

export const MUTE_TAIL_S = 0.25; // ignore the mic while the app plays, plus 250 ms

export interface Engine {
  ctx: AudioContext;
  mic: Mic;
  player: Player;
  /** Context time in ms: the clock for note events. */
  now(): number;
}

let engine: Engine | null = null;

export function getEngine(): Engine | null {
  return engine;
}

/** Call from a click or key handler. */
export function ensureEngine(): Engine {
  if (!engine) {
    const ctx = new AudioContext({ latencyHint: 'interactive' }); // trap 2: no sampleRate
    const mic = new Mic(ctx);
    const player = new Player(ctx);
    player.onPlay = (start, end) => mic.mute(start - 0.02, end + MUTE_TAIL_S);
    player.onStop = (at) => mic.cutMutes(at, MUTE_TAIL_S);
    engine = { ctx, mic, player, now: () => ctx.currentTime * 1000 };
  }
  if (engine.ctx.state === 'suspended') void engine.ctx.resume();
  return engine;
}
