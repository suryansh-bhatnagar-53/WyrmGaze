/**
 * The Gaze: red light, green light with the Wyrm's eyes.
 *
 * Suryansh's D5: a fixed cycle (challenges.json): shut for 7 s, then a 1 s warning, then the eyes
 * are open for 2 s, and again every 10 s (warnings at 7 s, 17 s, 27 s …).
 *
 * "Moving" means starting a step. onPlayerStep runs as the hero moves (step 1 of the tick), before
 * onTick updates the eyes (step 2), so a step already under way when the eyes open is safe, and a
 * step started in the tick they open is too. A step started while they are open is seen: every
 * hunter a shout could recruit joins the chase, wherever it is (enemy.ts recruitAll()), once per
 * opening.
 */
import { recruitAll } from '../enemy';
import type { MazeSim, SimEvent } from '../mazeSim';
import { currentTile } from '../mover';
import type { TrialRules } from '../trial';
import { msToTicks } from '../tuning';

export type GazePhase = 'shut' | 'warning' | 'open';

export interface GazeTiming {
  readonly firstWarningTicks: number;
  readonly warningTicks: number;
  readonly openTicks: number;
  readonly cycleTicks: number;
}

export interface GazeParams {
  readonly firstWarningMs: number;
  readonly warningMs: number;
  readonly openMs: number;
  readonly cycleMs: number;
}

export interface TheGaze extends TrialRules {
  readonly timing: GazeTiming;
  phase: GazePhase;
  /** The tick the current phase began (0 for the first). */
  phaseStartTick: number;
  /** Seen during the current opening (it can only happen once per opening). */
  spottedThisOpening: boolean;
  /** The tick the hero was last seen, or null. */
  spottedTick: number | null;
}

/** Turns challenges.json's milliseconds into ticks, and refuses a cycle the phases don't fit in. */
export function gazeTiming(params: GazeParams): GazeTiming {
  const timing = {
    firstWarningTicks: msToTicks(params.firstWarningMs),
    warningTicks: msToTicks(params.warningMs),
    openTicks: msToTicks(params.openMs),
    cycleTicks: msToTicks(params.cycleMs),
  };
  if (timing.warningTicks + timing.openTicks >= timing.cycleTicks) {
    throw new Error('The Gaze: the warning and the opening must be shorter than the cycle');
  }
  return timing;
}

/** Where the eyes are at this tick: shut, then (from firstWarning) warning, open, shut, every cycle. */
export function gazePhaseAt(elapsedTicks: number, timing: GazeTiming): GazePhase {
  if (elapsedTicks < timing.firstWarningTicks) return 'shut';
  const intoCycle = (elapsedTicks - timing.firstWarningTicks) % timing.cycleTicks;
  if (intoCycle < timing.warningTicks) return 'warning';
  if (intoCycle < timing.warningTicks + timing.openTicks) return 'open';
  return 'shut';
}

const PHASE_EVENTS: Record<GazePhase, SimEvent> = {
  shut: { type: 'gazeShut' },
  warning: { type: 'gazeWarning' },
  open: { type: 'gazeOpen' },
};

export function createTheGaze(timing: GazeTiming): TheGaze {
  const gaze: TheGaze = {
    timing,
    phase: 'shut',
    phaseStartTick: 0,
    spottedThisOpening: false,
    spottedTick: null,

    onPlayerStep(sim: MazeSim, events: SimEvent[]): void {
      if (gaze.phase !== 'open' || gaze.spottedThisOpening) return;
      gaze.spottedThisOpening = true;
      gaze.spottedTick = sim.elapsedTicks;
      events.push({ type: 'gazeSpotted', recruited: recruitAll(sim.hunters, currentTile(sim.hero)) });
    },

    onTick(sim: MazeSim, events: SimEvent[]): void {
      const next = gazePhaseAt(sim.elapsedTicks, timing);
      if (next === gaze.phase) return;
      gaze.phase = next;
      gaze.phaseStartTick = sim.elapsedTicks;
      if (next === 'open') gaze.spottedThisOpening = false;
      events.push(PHASE_EVENTS[next]);
    },
  };
  return gaze;
}
