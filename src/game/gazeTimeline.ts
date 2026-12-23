/**
 * The Gaze on screen, from the rules' own state (core/trials/theGaze.ts): how strong the red edge
 * around the maze is, which frame the HUD's eyes show, and how far each hatchling has bowed. Pure
 * functions, no Phaser, so they are unit-tested (tests/game/gazeTimeline.test.ts);
 * render/gazeView.ts, render/actorView.ts and HudScene only draw them.
 *
 * Suryansh's D4: the red edge is a soft pulse, never a flash. It fades in as the eyes open, out
 * as they shut, and swells once more when the hero is seen.
 */
import { msToTicks } from '../core/tuning';
import { GAZE_RISE_TICKS, type GazePhase, type TheGaze } from '../core/trials/theGaze';

/** The edge while the eyes are open: faint, so the maze stays easy to read. */
export const OPEN_EDGE_ALPHA = 0.28;
/** Seen: the edge swells by this much more, then settles back. */
export const SPOTTED_EDGE_ALPHA = 0.32;
const EDGE_IN_TICKS = msToTicks(150);
const EDGE_OUT_TICKS = msToTicks(200);
const PULSE_RISE_TICKS = msToTicks(250);
const PULSE_FALL_TICKS = msToTicks(750);

/** What the edge needs from the rules. */
export type GazeState = Pick<TheGaze, 'phase' | 'phaseStartTick' | 'spottedTick'>;

/**
 * The red edge's strength at this tick, 0 (none) to OPEN_EDGE_ALPHA + SPOTTED_EDGE_ALPHA. With Reduce
 * flashes on (D9) it never swells: the hero being seen is still heard (`gaze_spotted`), and the edge
 * stays at OPEN_EDGE_ALPHA at most.
 */
export function gazeEdgeAlpha(gaze: GazeState, elapsedTicks: number, reduceFlashes = false): number {
  const intoPhase = elapsedTicks - gaze.phaseStartTick;
  let open = 0;
  if (gaze.phase === 'open') open = Math.min(1, intoPhase / EDGE_IN_TICKS);
  // A shut that started after tick 0 always follows an opening (the cycle is fixed).
  else if (gaze.phase === 'shut' && gaze.phaseStartTick > 0) open = Math.max(0, 1 - intoPhase / EDGE_OUT_TICKS);
  const sinceSeen = gaze.spottedTick === null || reduceFlashes ? null : elapsedTicks - gaze.spottedTick;
  return open * OPEN_EDGE_ALPHA + spottedPulse(sinceSeen) * SPOTTED_EDGE_ALPHA;
}

/** 0 → 1 over 0.25 s after being seen, then back to 0 over 0.75 s, eased at both ends. */
export function spottedPulse(ticksSinceSeen: number | null): number {
  if (ticksSinceSeen === null || ticksSinceSeen < 0) return 0;
  if (ticksSinceSeen < PULSE_RISE_TICKS) return smoothstep(ticksSinceSeen / PULSE_RISE_TICKS);
  const falling = (ticksSinceSeen - PULSE_RISE_TICKS) / PULSE_FALL_TICKS;
  return falling >= 1 ? 0 : smoothstep(1 - falling);
}

/**
 * The length of `gaze_warning` (ASSETS.md: exactly 1.0 s). It starts in the tick the warning
 * starts and cuts off sharp as the eyes open, so the warning must last exactly this long (tested).
 */
export const GAZE_WARNING_SOUND_MS = 1000;

/**
 * The eyes' frame in The Gaze (the eyes atlas, pack v1.6): `shut`, `half` for the warning, and
 * `wide-2` … `wide+2` when open; `look` is the usual frame's look index ('-2' … '+2', towards the
 * hero).
 */
export function gazeEyeFrame(phase: GazePhase, look: string): string {
  if (phase === 'shut') return 'shut';
  if (phase === 'warning') return 'half';
  return `wide${look}`;
}

/** A hatchling's bow: sprites/hatchling's frames (pack v1.7), `bow0` (the head going down) and `bow1` (bowed). */
export type BowFrame = 'bow0' | 'bow1';

/** Bowing: `bow0` this long from the tick a hatchling comes to rest, then `bow1` (ASSETS.md: about 0.1 s). */
export const BOW_DOWN_MS = 100;
const BOW_DOWN_TICKS = msToTicks(BOW_DOWN_MS);

/**
 * The bow frame of one hatchling at this tick, or null for its usual sprite: the eyes are shut or
 * warning, it is still finishing its step, or it is up again. Rising (the hero moved, or the eyes
 * shut) shows `bow0` for the rules' GAZE_RISE_TICKS (0.08 s), the ticks it is held standing up, so
 * it never slides along in a bowing frame.
 */
export function bowFrame(gaze: Pick<TheGaze, 'bowedAt' | 'roseAt'>, hunterId: string, elapsedTicks: number): BowFrame | null {
  const bowedAt = gaze.bowedAt.get(hunterId);
  if (bowedAt !== undefined) return elapsedTicks - bowedAt < BOW_DOWN_TICKS ? 'bow0' : 'bow1';
  const roseAt = gaze.roseAt.get(hunterId);
  return roseAt !== undefined && elapsedTicks - roseAt < GAZE_RISE_TICKS ? 'bow0' : null;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}
