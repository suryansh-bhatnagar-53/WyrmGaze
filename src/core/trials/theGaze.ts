/**
 * The Gaze: red light, green light with the Wyrm's eyes, and the hatchlings' reverence.
 *
 * Suryansh's D5: a fixed cycle (challenges.json): shut for 7 s, then a 1 s warning, then the eyes
 * are open for 2 s, and again every 10 s (warnings at 7 s, 17 s, 27 s …).
 *
 * Reverence (Suryansh, after the Milestone 4 playtest): the hatchlings worship the Wyrm, their
 * living ancestor. While the eyes are shut or warning they behave as always. While they are open,
 * every hatchling finishes the step it is on, then bows where it stands, even mid-chase: held still
 * (enemy.ts `held`), its clocks stopped, blind to the hero and deaf to shouts. When the eyes shut
 * it stands up (held a moment longer, GAZE_RISE_MS) and carries on exactly as it was.
 *
 * "Moving" means starting a step. onPlayerStep runs as the hero moves (step 1 of the tick), before
 * onTick updates the eyes (step 2), so a step already under way when the eyes open is safe, and a
 * step started in the tick they open is too. A step started while they are open is disrespect:
 * every hatchling not cooling down after a catch rises (standing up takes GAZE_RISE_MS) and chases
 * (enemy.ts riseAndChase()), and stays up until the eyes shut. Once per opening.
 */
import { riseAndChase, type Hunter } from '../enemy';
import type { MazeSim, SimEvent } from '../mazeSim';
import { currentTile, isMoving } from '../mover';
import type { TrialRules } from '../trial';
import { GAZE_RISE_MS, msToTicks } from '../tuning';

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
  /** The hatchlings that rose in this opening (the hero moved): they chase until the eyes shut. */
  readonly risen: Set<string>;
  /** The tick each hatchling came to rest bowed in this opening, by id (the game shows the bow from it). */
  readonly bowedAt: Map<string, number>;
  /**
   * The tick each hatchling last stood up from a bow, by id: it rose (the hero moved) or the eyes
   * shut. For GAZE_RISE_TICKS from then it is still held (standing up), and the game shows `bow0`.
   */
  readonly roseAt: Map<string, number>;
}

/** How long a bowed hatchling takes to stand up: held still for these ticks before it moves again. */
export const GAZE_RISE_TICKS = msToTicks(GAZE_RISE_MS);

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
  /** Bowing now: the eyes are open and it hasn't risen in this opening. */
  const bows = (hunter: Hunter): boolean => gaze.phase === 'open' && hunter.alive && !gaze.risen.has(hunter.id);
  /** Still standing up from a bow: GAZE_RISE_TICKS from the tick it stood up (that tick included). */
  const rising = (hunter: Hunter, elapsedTicks: number): boolean => {
    const roseAt = gaze.roseAt.get(hunter.id);
    return hunter.alive && roseAt !== undefined && elapsedTicks - roseAt < GAZE_RISE_TICKS;
  };
  /** A bowed hatchling stands up (one still finishing its step never bowed, so it has nothing to rise from). */
  const standUp = (id: string, tick: number): void => {
    if (gaze.bowedAt.delete(id)) gaze.roseAt.set(id, tick);
  };

  const gaze: TheGaze = {
    timing,
    phase: 'shut',
    phaseStartTick: 0,
    spottedThisOpening: false,
    spottedTick: null,
    risen: new Set(),
    bowedAt: new Map(),
    roseAt: new Map(),

    onPlayerStep(sim: MazeSim, events: SimEvent[]): void {
      if (gaze.phase !== 'open' || gaze.spottedThisOpening) return;
      gaze.spottedThisOpening = true;
      gaze.spottedTick = sim.elapsedTicks;
      const risen = riseAndChase(sim.hunters, currentTile(sim.hero));
      for (const id of risen) {
        gaze.risen.add(id);
        standUp(id, sim.elapsedTicks);
      }
      events.push({ type: 'gazeSpotted', recruited: risen });
    },

    onTick(sim: MazeSim, events: SimEvent[]): void {
      const next = gazePhaseAt(sim.elapsedTicks, timing);
      if (next !== gaze.phase) {
        gaze.phase = next;
        gaze.phaseStartTick = sim.elapsedTicks;
        // A new opening: nobody has risen or bowed in it yet. Out of one: they all stand up.
        for (const id of [...gaze.bowedAt.keys()]) standUp(id, sim.elapsedTicks);
        gaze.risen.clear();
        if (next === 'open') gaze.spottedThisOpening = false;
        events.push(PHASE_EVENTS[next]);
      }
      // Who has come to rest bowed since the last tick (a hatchling arriving at the end of its
      // step in step 4 is seen here a tick later, 1/60 s: too short to matter).
      const bowedNow = sim.hunters.filter((hunter) => bows(hunter) && !isMoving(hunter) && !gaze.bowedAt.has(hunter.id));
      for (const hunter of bowedNow) gaze.bowedAt.set(hunter.id, sim.elapsedTicks);
      if (bowedNow.length > 0) events.push({ type: 'huntersBowed', hunterIds: bowedNow.map((hunter) => hunter.id) });
    },

    // Before each hatchling decides (step 4): held while it bows (the eyes open, unless it has
    // risen), and for the few ticks it takes to stand up again.
    onEnemyDecide(sim: MazeSim, hunter: Hunter): void {
      hunter.held = bows(hunter) || rising(hunter, sim.elapsedTicks);
    },
  };
  return gaze;
}
