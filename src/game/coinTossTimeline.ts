/**
 * The coin toss as plain data (no Phaser, unit-tested): which sound starts or stops when, where the
 * coin is and which face it shows, and where the Wyrm's eyes look.
 *
 * The order is ASSETS.md's: `heartbeat_loop` as the screen opens; `coin_flip` as the coin leaves;
 * `coin_spin_loop` while it spins; `coin_land` when it lands, then the heartbeat stops. The big
 * eyes follow the coin and never blink until it has landed.
 *
 * The coin flies up from below the screen, spins high up while swaying from side to side, and
 * drops onto its spot. Its frames are asset pack v1.6's `sprites/coin`: the faces `eye` and
 * `flame`, and `edge0` … `edge2` turning edge-on (no sigil), so a spin plays
 * eye, edge0, edge1, edge2, edge1, edge0, flame, … (ASSETS.md).
 */
import type { FinalTrialMode } from '../core/runShape';

/** The heartbeat alone first (one beat at 64 bpm), the eyes staring at the empty spot. */
export const STARE_MS = 1000;
/** One frame of the spin. A half turn is 6 frames: face, edge0, edge1, edge2, edge1, edge0. */
export const SPIN_FRAME_MS = 24;
/** 6 × 24 = 144 ms a half turn: a face catches the light about 7 times a second, like coin_spin_loop. */
export const HALF_TURN_MS = 6 * SPIN_FRAME_MS;
export const HALF_TURNS = 18;
export const RISE_MS = 400;
export const FALL_MS = 360;

export const FLIP_AT_MS = STARE_MS;
export const SPIN_FROM_MS = FLIP_AT_MS + RISE_MS;
export const LAND_AT_MS = FLIP_AT_MS + HALF_TURNS * HALF_TURN_MS;
/**
 * With Reduce flashes on (D9), the same spin in 7 slower half turns: a sigil every 370 ms, so at
 * most 3 a second (MAX_FACE_CHANGES_PER_SECOND in comfort.ts), and the coin still lands on time.
 */
export const REDUCED_HALF_TURNS = 7;
export const REDUCED_SPIN_FRAME_MS = (HALF_TURNS * HALF_TURN_MS) / (REDUCED_HALF_TURNS * 6);
export const FALL_FROM_MS = LAND_AT_MS - FALL_MS;
export const HEARTBEAT_STOP_MS = LAND_AT_MS + 300;
/** The stare is over: one blink, `half`, `shut`, `half` (ASSETS.md), 50 ms each. */
export const BLINK_AT_MS = HEARTBEAT_STOP_MS + 300;
const BLINK_FRAMES = ['half', 'shut', 'half'] as const;
const BLINK_FRAME_MS = 50;
export const BLINK_MS = BLINK_FRAMES.length * BLINK_FRAME_MS;

export type CoinCue = 'heartbeatStart' | 'flip' | 'spinStart' | 'land' | 'heartbeatStop';

/** In time order. The spin loop stops with 'land'. */
export const COIN_CUES: readonly { readonly atMs: number; readonly cue: CoinCue }[] = [
  { atMs: 0, cue: 'heartbeatStart' },
  { atMs: FLIP_AT_MS, cue: 'flip' },
  { atMs: SPIN_FROM_MS, cue: 'spinStart' },
  { atMs: LAND_AT_MS, cue: 'land' },
  { atMs: HEARTBEAT_STOP_MS, cue: 'heartbeatStop' },
];

/** The cues due after `fromMs` up to and including `toMs` (the scene asks once a frame). */
export function cuesBetween(fromMs: number, toMs: number): CoinCue[] {
  return COIN_CUES.filter((entry) => entry.atMs > fromMs && entry.atMs <= toMs).map((entry) => entry.cue);
}

export type CoinSide = 'eye' | 'flame';
export type CoinFrame = CoinSide | 'edge0' | 'edge1' | 'edge2';

/** Eye sigil: a challenge. Flame sigil: Lava Rush. */
export function sideFor(result: FinalTrialMode): CoinSide {
  return result === 'challenge' ? 'eye' : 'flame';
}

// Where the coin goes, in screen pixels: from below the screen up to its high point, then down to
// its spot. (The eyes are above, 52–84 px down; at its highest the coin stays clear of them.)
export const COIN_START_Y = 300;
export const COIN_HIGH_Y = 114;
export const COIN_REST_Y = 164;
/** How far it sways to each side while it spins. */
export const COIN_SWAY_PX = 72;

export interface CoinPose {
  readonly visible: boolean;
  /** Pixels from the middle of the screen. */
  readonly x: number;
  readonly y: number;
  /** sprites/coin's frame: a face, or the coin turning edge-on. */
  readonly frame: CoinFrame;
  readonly landed: boolean;
}

/** One half turn, counted back from a face: k = 0 is the face, then 1–5 frames before it. */
const TURN = ['face', 'edge0', 'edge1', 'edge2', 'edge1', 'edge0'] as const;

/** Where the coin is at `ms` and which frame it shows; `reduceFlashes` slows the spin (D9). */
export function coinPose(ms: number, result: FinalTrialMode, reduceFlashes = false): CoinPose {
  const landedSide = sideFor(result);
  if (ms < FLIP_AT_MS) return { visible: false, x: 0, y: COIN_START_Y, frame: landedSide, landed: false };
  if (ms >= LAND_AT_MS) return { visible: true, x: 0, y: COIN_REST_Y, frame: landedSide, landed: true };

  // The spin, counted back from the landing so it always ends on the result: k frames before it.
  // Each half turn of 6 frames ends on a face, the result and the other sigil in turn.
  const frameMs = reduceFlashes ? REDUCED_SPIN_FRAME_MS : SPIN_FRAME_MS;
  const k = Math.ceil((LAND_AT_MS - ms) / frameMs);
  const face = Math.floor(k / 6) % 2 === 0 ? landedSide : otherSide(landedSide);
  const turn = TURN[k % 6] ?? 'face';
  return { visible: true, x: coinX(ms), y: coinY(ms), frame: turn === 'face' ? face : turn, landed: false };
}

/** Which way the eyes look, −2 … +2: towards the coin's side of the screen. */
export function eyesLook(ms: number, result: FinalTrialMode): number {
  const { x } = coinPose(ms, result);
  // `|| 0` turns Math.round's −0 (for a coin just left of the middle) into 0.
  return Math.max(-2, Math.min(2, Math.round((2 * x) / COIN_SWAY_PX))) || 0;
}

/**
 * The eyes atlas frame of the one blink after the landing (`half`, `shut`, `half`), or null when
 * the eyes are open: until then they stare.
 */
export function eyesBlinkFrame(ms: number): 'half' | 'shut' | null {
  if (ms < BLINK_AT_MS) return null;
  return BLINK_FRAMES[Math.floor((ms - BLINK_AT_MS) / BLINK_FRAME_MS)] ?? null;
}

function otherSide(side: CoinSide): CoinSide {
  return side === 'eye' ? 'flame' : 'eye';
}

/** 1.5 sways while it spins (right, left, right), still on the way up and down. */
function coinX(ms: number): number {
  if (ms < SPIN_FROM_MS || ms >= FALL_FROM_MS) return 0;
  const along = (ms - SPIN_FROM_MS) / (FALL_FROM_MS - SPIN_FROM_MS);
  return Math.round(COIN_SWAY_PX * Math.sin(along * 3 * Math.PI));
}

function coinY(ms: number): number {
  if (ms < SPIN_FROM_MS) {
    const along = (ms - FLIP_AT_MS) / RISE_MS;
    return Math.round(COIN_START_Y + (COIN_HIGH_Y - COIN_START_Y) * (1 - (1 - along) ** 2)); // slowing as it rises
  }
  if (ms < FALL_FROM_MS) {
    const along = (ms - SPIN_FROM_MS) / (FALL_FROM_MS - SPIN_FROM_MS);
    return Math.round(COIN_HIGH_Y + 3 * Math.sin(along * 6 * Math.PI)); // a slight bob
  }
  const along = (ms - FALL_FROM_MS) / FALL_MS;
  return Math.round(COIN_HIGH_Y + (COIN_REST_Y - COIN_HIGH_Y) * along ** 2); // faster as it drops
}
