/**
 * The Gaze on screen, from the rules' own state (core/trials/theGaze.ts): how strong the red edge
 * around the maze is, and which frame the HUD's eyes show. Pure functions, no Phaser, so they are
 * unit-tested (tests/game/gazeTimeline.test.ts); render/gazeView.ts and HudScene only draw them.
 *
 * Suryansh's D4: the red edge is a soft pulse, never a flash. It fades in as the eyes open, out
 * as they shut, and swells once more when the hero is seen.
 */
import { msToTicks } from '../core/tuning';
import type { GazePhase, TheGaze } from '../core/trials/theGaze';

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

/** The red edge's strength at this tick, 0 (none) to OPEN_EDGE_ALPHA + SPOTTED_EDGE_ALPHA. */
export function gazeEdgeAlpha(gaze: GazeState, elapsedTicks: number): number {
  const intoPhase = elapsedTicks - gaze.phaseStartTick;
  let open = 0;
  if (gaze.phase === 'open') open = Math.min(1, intoPhase / EDGE_IN_TICKS);
  // A shut that started after tick 0 always follows an opening (the cycle is fixed).
  else if (gaze.phase === 'shut' && gaze.phaseStartTick > 0) open = Math.max(0, 1 - intoPhase / EDGE_OUT_TICKS);
  const sinceSeen = gaze.spottedTick === null ? null : elapsedTicks - gaze.spottedTick;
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

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}
