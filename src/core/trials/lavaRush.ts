/**
 * Lava Rush: the final trial when the Wyrm is bored, or when the coin shows the flame.
 * It plays the same either way (Decisions log, 2026-12-21).
 *
 * From the moment the maze appears (tick 0), the hero may move:
 *   0.3 s   every hunter burns away ('hunterBurned' events, so the game shows each burn)
 *   0–1 s   the burn and the beam over the exit (the beam is drawn by the game layer)
 *   1–6 s   the countdown, 5-4-3-2-1: it is the maze's own timer, set to 6 s, so the HUD
 *           and the timer's tick sound follow it with no extra rules
 *   6 s     the timer reaches 0 and every vent opens, as in any maze
 * Then the lava spreads one ring every LAVA_RUSH_SPREAD_MS, a little slower than the other
 * mazes' 400 ms, so the race can be won from the countdown's start (core/tuning.ts).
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
  msToTicks,
} from '../tuning';

/** The tick (counted from 1, like sim.elapsedTicks) on which every hunter burns. */
export const LAVA_RUSH_BURN_TICK = msToTicks(LAVA_RUSH_BURN_MS);
/** The tick the countdown starts on: the end of the burn and the beam. */
export const LAVA_RUSH_COUNTDOWN_TICK = msToTicks(LAVA_RUSH_INTRO_MS);
/** The maze timer at the start: the intro and the countdown, so it reaches 0 as the countdown ends. */
export const LAVA_RUSH_TIMER_TICKS = msToTicks(LAVA_RUSH_INTRO_MS + LAVA_RUSH_COUNTDOWN_MS);
export const LAVA_RUSH_SPREAD_TICKS = msToTicks(LAVA_RUSH_SPREAD_MS);

export function createLavaRush(): TrialRules {
  return {
    onMazeStart(sim: MazeSim): void {
      sim.ticksLeft = LAVA_RUSH_TIMER_TICKS;
      sim.lava.spreadTicks = LAVA_RUSH_SPREAD_TICKS;
      sim.lava.ticksToNextRing = LAVA_RUSH_SPREAD_TICKS;
    },
    onTick(sim: MazeSim, events: SimEvent[]): void {
      if (sim.elapsedTicks === LAVA_RUSH_BURN_TICK) burnEveryHunter(sim, events);
    },
  };
}

function burnEveryHunter(sim: MazeSim, events: SimEvent[]): void {
  for (const hunter of sim.hunters) {
    if (!hunter.alive) continue;
    hunter.alive = false;
    events.push({ type: 'hunterBurned', hunterId: hunter.id });
  }
}
