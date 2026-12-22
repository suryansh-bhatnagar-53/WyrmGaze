/**
 * The ladder between mazes (LadderScene): ladder.json's numbers, and the scene's whole timeline as
 * one pure function of time. No Phaser, so it is unit-tested (tests/game/ladderTimeline.test.ts).
 *
 * The scene, in order (ASSETS.md, "Ladder transition"):
 * 1. **Climb** for at least MIN_CLIMB_MS, and on until the next maze's art is ready.
 * 2. **Approach:** the bottom piece is stacked under the strip a little more than a screen below
 *    the camera, and the hero climbs on until his feet are on its floor (96 cells, 3.6 s).
 * 3. **Hold** on the floor for HOLD_MS, then **fade** to black over FADE_MS, then the maze.
 * Enter or Space jumps to the fade, but only once the art is ready.
 *
 * Distances are in scene cells (the scene is 240 × 135 cells, drawn at 2×), counted down the shaft
 * from where the scene starts: `cameraTop` is the shaft row at the top of the screen.
 */

/** The shortest climb, even when the next maze is already loaded. */
export const MIN_CLIMB_MS = 1200;
/** On the floor before the fade ("about 0.5 s"). */
export const HOLD_MS = 500;
/** The fade to black into the maze (ASSETS.md: 0.4 s). */
export const FADE_MS = 400;

/**
 * Where the bottom piece may join the strip without a seam: every 96 cells of the strip. The strip
 * is 192 cells, but its torches (and so its baked light) repeat every 96, and its bricks (16) and
 * rungs (8) fit 96 too (tools/art/ladder.py), so the strip looks the same at row 96 as at row 0.
 * The tests check ladder.json's torches against this.
 */
export const STRIP_REPEAT_CELLS = 96;

// ---------------------------------------------------------------------------
// ladder.json

export interface CellPoint {
  readonly x: number;
  readonly y: number;
}

/** The part of ladder.json the game reads. */
export interface LadderSpec {
  /** Game pixels per scene cell (2). */
  readonly scale: number;
  readonly strip: { readonly w: number; readonly h: number };
  /** groundRow: the floor's row in the bottom piece, where the hero's feet land. */
  readonly bottom: { readonly w: number; readonly h: number; readonly groundRow: number };
  /** Wall torches: the top of each bracket, in the strip's rows or the bottom piece's. */
  readonly torchesInStrip: readonly CellPoint[];
  readonly torchesInBottom: readonly CellPoint[];
  /** A flame is drawn at its torch + (x, y), playing its 4 frames at `fps`. */
  readonly flameOffset: { readonly x: number; readonly y: number; readonly fps: number };
  /** The hero stands still on screen at (x, y); the shaft scrolls past him. */
  readonly hero: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
    readonly climbFrames: readonly string[];
    readonly landFrame: string;
    readonly frameSeconds: number;
  };
  /** One rung every `rungSpacing` cells, climbed in `secondsPerRung`. */
  readonly climb: { readonly rungSpacing: number; readonly secondsPerRung: number; readonly stepSoundOnFrames: readonly string[] };
  /** Two lines ("MAZE n/6", the cave's name) at these rows, fading in from the first time to the second (seconds). */
  readonly caption: { readonly y: readonly [number, number]; readonly fadeInSeconds: readonly [number, number] };
}

/** Checks the shape of ladder.json, so a broken pack fails with a clear message. */
export function readLadderSpec(json: unknown): LadderSpec {
  const root = record(json, 'ladder.json');
  const strip = record(root.strip, 'strip');
  const bottom = record(root.bottom, 'bottom');
  const flame = record(root.flameOffset, 'flameOffset');
  const hero = record(root.hero, 'hero');
  const climb = record(root.climb, 'climb');
  const caption = record(root.caption, 'caption');
  const climbFrames = strings(hero.climbFrames, 'hero.climbFrames');
  if (climbFrames.length === 0) throw new Error('ladder.json: "hero.climbFrames" is empty');
  return {
    scale: positive(root.scale, 'scale'),
    strip: { w: positive(strip.w, 'strip.w'), h: positive(strip.h, 'strip.h') },
    bottom: { w: positive(bottom.w, 'bottom.w'), h: positive(bottom.h, 'bottom.h'), groundRow: count(bottom.groundRow, 'bottom.groundRow') },
    torchesInStrip: points(root.torchesInStrip, 'torchesInStrip'),
    torchesInBottom: points(root.torchesInBottom, 'torchesInBottom'),
    flameOffset: { x: num(flame.x, 'flameOffset.x'), y: num(flame.y, 'flameOffset.y'), fps: positive(flame.fps, 'flameOffset.fps') },
    hero: {
      x: count(hero.x, 'hero.x'),
      y: count(hero.y, 'hero.y'),
      w: positive(hero.w, 'hero.w'),
      h: positive(hero.h, 'hero.h'),
      climbFrames,
      landFrame: text(hero.landFrame, 'hero.landFrame'),
      frameSeconds: positive(hero.frameSeconds, 'hero.frameSeconds'),
    },
    climb: {
      rungSpacing: positive(climb.rungSpacing, 'climb.rungSpacing'),
      secondsPerRung: positive(climb.secondsPerRung, 'climb.secondsPerRung'),
      stepSoundOnFrames: strings(climb.stepSoundOnFrames, 'climb.stepSoundOnFrames'),
    },
    caption: { y: pair(caption.y, 'caption.y'), fadeInSeconds: pair(caption.fadeInSeconds, 'caption.fadeInSeconds') },
  };
}

// ---------------------------------------------------------------------------
// The timeline

/** The numbers the timeline runs on, worked out once from ladder.json. */
export interface LadderTiming {
  /** One cell of climbing takes this long: a rung (8 cells) every 0.3 s is 37.5 ms. */
  readonly msPerCell: number;
  /**
   * cameraTop when the scene starts. Picked so that if the art is ready at once, the approach can
   * start right at MIN_CLIMB_MS: the bottom piece then lands on a join (STRIP_REPEAT_CELLS).
   */
  readonly startCameraTop: number;
  /** The bottom piece is stacked this far below the camera: a screen and one cell (136). */
  readonly placeBelow: number;
  /** When landed, the bottom piece starts this far below the camera: the hero's feet minus groundRow (40). */
  readonly landedAbove: number;
  /** The approach: the camera's last placeBelow − landedAbove cells (96), 3.6 s. */
  readonly approachMs: number;
  /** The approach can start every slotMs after MIN_CLIMB_MS: the time to climb past one join (3.6 s). */
  readonly slotMs: number;
  readonly climbFrames: readonly string[];
  readonly landFrame: string;
  /** One hero frame every 0.15 s: a full climb cycle (4 frames) is two rungs. */
  readonly frameMs: number;
}

/** `screenCells`: the screen's height in scene cells (270 px ÷ 2 = 135). */
export function ladderTiming(spec: LadderSpec, screenCells: number): LadderTiming {
  const msPerCell = (spec.climb.secondsPerRung * 1000) / spec.climb.rungSpacing;
  const placeBelow = screenCells + 1;
  const landedAbove = spec.hero.y + spec.hero.h - spec.bottom.groundRow;
  const minClimbCells = MIN_CLIMB_MS / msPerCell;
  return {
    msPerCell,
    startCameraTop: positiveModulo(-(minClimbCells + placeBelow), STRIP_REPEAT_CELLS),
    placeBelow,
    landedAbove,
    approachMs: (placeBelow - landedAbove) * msPerCell,
    slotMs: STRIP_REPEAT_CELLS * msPerCell,
    climbFrames: spec.hero.climbFrames,
    landFrame: spec.hero.landFrame,
    frameMs: spec.hero.frameSeconds * 1000,
  };
}

/** When the scene lands and ends, once the art is ready (and maybe skipped). Times in ms from the start. */
export interface LandingPlan {
  readonly approachStartMs: number;
  readonly landMs: number;
  readonly fadeStartMs: number;
  readonly endMs: number;
  /** Where the bottom piece starts, in cells down the shaft (always on a join). */
  readonly bottomTop: number;
}

/**
 * `readyAtMs`: when the next maze's art was ready (or had failed for good). `skippedAtMs`: when
 * Enter or Space was pressed, or null; a press before the art was ready doesn't count.
 *
 * The approach starts at the first slot (MIN_CLIMB_MS, then every slotMs) at or after both the
 * minimum climb and the art. The slots exist because the bottom piece must join the strip on a
 * join row *and* be out of sight when it is placed; a join comes past every slotMs.
 */
export function landingPlan(timing: LadderTiming, readyAtMs: number, skippedAtMs: number | null): LandingPlan {
  const firstChanceMs = Math.max(MIN_CLIMB_MS, readyAtMs);
  const slot = Math.ceil((firstChanceMs - MIN_CLIMB_MS) / timing.slotMs);
  const approachStartMs = MIN_CLIMB_MS + slot * timing.slotMs;
  const landMs = approachStartMs + timing.approachMs;
  const plannedFadeMs = landMs + HOLD_MS;
  const skipped = skippedAtMs !== null && skippedAtMs >= readyAtMs ? skippedAtMs : null;
  const fadeStartMs = skipped === null ? plannedFadeMs : Math.min(skipped, plannedFadeMs);
  return {
    approachStartMs,
    landMs,
    fadeStartMs,
    endMs: fadeStartMs + FADE_MS,
    bottomTop: climbedTo(timing, approachStartMs) + timing.placeBelow,
  };
}

export type LadderPhase = 'climb' | 'approach' | 'hold' | 'fade' | 'done';

/** Everything the scene draws and decides at one moment. */
export interface LadderMoment {
  readonly phase: LadderPhase;
  /** The shaft row at the top of the screen (round it to draw). */
  readonly cameraTop: number;
  /** Where the bottom piece starts (cells down the shaft), or null before the approach. */
  readonly bottomTop: number | null;
  /** True once the hero stands on the floor. */
  readonly landed: boolean;
  readonly heroFrame: string;
  /** 0 = clear, 1 = black. */
  readonly fade: number;
  /** Enter or Space may skip to the fade now: the art is ready, and the fade hasn't started. */
  readonly canSkip: boolean;
}

/**
 * The scene at `tMs` (ms since it started). `readyAtMs` is null while the art is still on its way;
 * `skippedAtMs` is null unless Enter or Space was pressed while `canSkip` was true.
 */
export function ladderMoment(timing: LadderTiming, tMs: number, readyAtMs: number | null, skippedAtMs: number | null): LadderMoment {
  if (readyAtMs === null || readyAtMs > tMs) {
    return { phase: 'climb', cameraTop: climbedTo(timing, tMs), bottomTop: null, landed: false, heroFrame: climbFrame(timing, tMs), fade: 0, canSkip: false };
  }
  const plan = landingPlan(timing, readyAtMs, skippedAtMs !== null && skippedAtMs <= tMs ? skippedAtMs : null);
  const landed = tMs >= plan.landMs;
  const phase: LadderPhase =
    tMs >= plan.endMs ? 'done' : tMs >= plan.fadeStartMs ? 'fade' : landed ? 'hold' : tMs >= plan.approachStartMs ? 'approach' : 'climb';
  return {
    phase,
    // A skip can fade out mid-climb: the hero climbs on under the fade, and never past the floor.
    cameraTop: climbedTo(timing, Math.min(tMs, plan.landMs)),
    bottomTop: tMs >= plan.approachStartMs ? plan.bottomTop : null,
    landed,
    heroFrame: landed ? timing.landFrame : climbFrame(timing, tMs),
    fade: Math.min(Math.max((tMs - plan.fadeStartMs) / FADE_MS, 0), 1),
    canSkip: phase === 'climb' || phase === 'approach' || phase === 'hold',
  };
}

/** cameraTop after climbing for `ms`. */
function climbedTo(timing: LadderTiming, ms: number): number {
  return timing.startCameraTop + ms / timing.msPerCell;
}

function climbFrame(timing: LadderTiming, ms: number): string {
  const frames = timing.climbFrames;
  return frames[Math.floor(ms / timing.frameMs) % frames.length] ?? timing.landFrame;
}

/** Like `%`, but never negative: positiveModulo(-168, 96) is 24. */
function positiveModulo(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}

// ---------------------------------------------------------------------------
// Helpers for readLadderSpec()

function record(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(`ladder.json: "${what}" must be an object`);
  return value as Record<string, unknown>;
}

function num(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`ladder.json: "${what}" must be a number`);
  return value;
}

function positive(value: unknown, what: string): number {
  const n = num(value, what);
  if (n <= 0) throw new Error(`ladder.json: "${what}" must be more than 0`);
  return n;
}

function count(value: unknown, what: string): number {
  const n = num(value, what);
  if (n < 0) throw new Error(`ladder.json: "${what}" must not be negative`);
  return n;
}

function text(value: unknown, what: string): string {
  if (typeof value !== 'string') throw new Error(`ladder.json: "${what}" must be a string`);
  return value;
}

function strings(value: unknown, what: string): string[] {
  if (!Array.isArray(value)) throw new Error(`ladder.json: "${what}" must be a list`);
  return value.map((item, i) => text(item, `${what}[${i}]`));
}

function pair(value: unknown, what: string): [number, number] {
  if (!Array.isArray(value) || value.length !== 2) throw new Error(`ladder.json: "${what}" must be a list of two numbers`);
  return [num(value[0], `${what}[0]`), num(value[1], `${what}[1]`)];
}

function points(value: unknown, what: string): CellPoint[] {
  if (!Array.isArray(value)) throw new Error(`ladder.json: "${what}" must be a list`);
  return value.map((item, i) => {
    const point = record(item, `${what}[${i}]`);
    return { x: num(point.x, `${what}[${i}].x`), y: num(point.y, `${what}[${i}].y`) };
  });
}
