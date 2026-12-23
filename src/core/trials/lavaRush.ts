/**
 * Lava Rush: the final trial when the Wyrm is bored, or when the coin shows the flame.
 * It plays the same either way (Decisions log, 2026-12-21).
 *
 * From the moment the maze appears (tick 0), the hero may move:
 *   0.3 s       every hunter burns away ('hunterBurned' events, so the game shows each burn)
 *   0–1 s       the burn and the beam over the exit (the beam is drawn by the game layer)
 *   1–16 s      the study time (Suryansh, after the Milestone 4 playtest): the lava clock stands
 *               still while the hero looks over the cave from the entry
 *   first step  (or the study's end, 16 s) starts the countdown, 5-4-3-2-1
 *   5 s later   the maze timer reaches 0 and every vent opens, as in any maze
 * Then the lava spreads one ring every LAVA_RUSH_SPREAD_MS, a little slower than the other
 * mazes' 400 ms, so the race can be won from the countdown's start (core/tuning.ts).
 *
 * The countdown is the maze's own timer, so the HUD and the timer's tick sound follow it with no
 * extra rules. While the hero studies, the timer stands at 5 s: step 2 of every tick takes a tick
 * off it and onTick puts it back. A step during the intro starts the countdown too: a step is a
 * step, and the beam is already showing the exit. The study is counted in ticks, so pausing the
 * maze (no ticks) pauses it.
 *
 * Nothing else changes: the exit never burns, and the hero burns on lava as anywhere else.
 */
import type { MazeSim, SimEvent } from '../mazeSim';
import type { TrialRules } from '../trial';
import {
  LAVA_RUSH_BURN_MS,
  LAVA_RUSH_COUNTDOWN_MS,
  LAVA_RUSH_INTRO_MS,
  LAVA_RUSH_SPREAD_MS,
  LAVA_RUSH_STUDY_MS,
  msToTicks,
} from '../tuning';

/** The tick (counted from 1, like sim.elapsedTicks) on which every hunter burns. */
export const LAVA_RUSH_BURN_TICK = msToTicks(LAVA_RUSH_BURN_MS);
/** The tick the study time starts on: the end of the burn and the beam. */
export const LAVA_RUSH_STUDY_TICK = msToTicks(LAVA_RUSH_INTRO_MS);
/** The tick the countdown starts on if the hero hasn't stepped by then: the study's end. */
export const LAVA_RUSH_STUDY_END_TICK = msToTicks(LAVA_RUSH_INTRO_MS + LAVA_RUSH_STUDY_MS);
/** The countdown: the vents open this many ticks after the tick it starts on. */
export const LAVA_RUSH_COUNTDOWN_TICKS = msToTicks(LAVA_RUSH_COUNTDOWN_MS);
export const LAVA_RUSH_SPREAD_TICKS = msToTicks(LAVA_RUSH_SPREAD_MS);

export interface LavaRush extends TrialRules {
  /** The tick of the hero's first step, or null until it takes one. */
  firstStepTick: number | null;
  /** The tick the countdown started on (the first step, or the study's end); null while studying. */
  countdownStartTick: number | null;
}

export function createLavaRush(): LavaRush {
  const rush: LavaRush = {
    firstStepTick: null,
    countdownStartTick: null,

    onMazeStart(sim: MazeSim): void {
      sim.ticksLeft = LAVA_RUSH_COUNTDOWN_TICKS;
      sim.lava.spreadTicks = LAVA_RUSH_SPREAD_TICKS;
      sim.lava.ticksToNextRing = LAVA_RUSH_SPREAD_TICKS;
    },

    onPlayerStep(sim: MazeSim): void {
      rush.firstStepTick ??= sim.elapsedTicks;
    },

    onTick(sim: MazeSim, events: SimEvent[]): void {
      if (sim.elapsedTicks === LAVA_RUSH_BURN_TICK) burnEveryHunter(sim, events);
      if (rush.countdownStartTick !== null) return;
      if (rush.firstStepTick !== null || sim.elapsedTicks >= LAVA_RUSH_STUDY_END_TICK) {
        rush.countdownStartTick = sim.elapsedTicks;
      }
      // Studying, or the countdown starting this tick: the timer stands at the countdown's full
      // length (step 2 took a tick off it), so the vents open exactly that long after this tick.
      sim.ticksLeft = LAVA_RUSH_COUNTDOWN_TICKS;
    },
  };
  return rush;
}

function burnEveryHunter(sim: MazeSim, events: SimEvent[]): void {
  for (const hunter of sim.hunters) {
    if (!hunter.alive) continue;
    hunter.alive = false;
    events.push({ type: 'hunterBurned', hunterId: hunter.id });
  }
}
