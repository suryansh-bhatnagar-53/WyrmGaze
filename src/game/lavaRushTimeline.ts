/**
 * What Lava Rush shows at each moment: the beam over the exit and the big countdown digit.
 * Plain functions of the rules' clock (sim ticks, not real time), so pausing the maze pauses
 * them too, and the tests can check them without Phaser. render/lavaRushView.ts draws them.
 *
 * The beam (0 = off, 1 = full):
 *   0.3 s        rises with the burn, full by 0.6 s
 *   1 s          the countdown starts: it settles to half over 0.5 s and stays, so a
 *                player who looked away can still find the exit
 *   vents open   fades out over 0.4 s
 */
import { secondsLeft, type MazeSim } from '../core/mazeSim';
import { LAVA_RUSH_BURN_TICK, LAVA_RUSH_COUNTDOWN_TICK } from '../core/trials/lavaRush';
import { msToTicks } from '../core/tuning';

const BEAM_RISE_TICKS = msToTicks(300);
const BEAM_SETTLE_TICKS = msToTicks(500);
const BEAM_FADE_TICKS = msToTicks(400);
/** How bright the beam stays during the countdown. */
export const BEAM_COUNTDOWN_STRENGTH = 0.5;
/** The countdown's first number. */
export const COUNTDOWN_FROM = 5;

/** The beam's strength, 0 to 1, at this tick. `lavaStartTick` is the sim's (null before the vents open). */
export function beamStrength(elapsedTicks: number, lavaStartTick: number | null): number {
  if (lavaStartTick !== null) {
    return BEAM_COUNTDOWN_STRENGTH * Math.max(0, 1 - (elapsedTicks - lavaStartTick) / BEAM_FADE_TICKS);
  }
  if (elapsedTicks < LAVA_RUSH_BURN_TICK) return 0;
  if (elapsedTicks < LAVA_RUSH_BURN_TICK + BEAM_RISE_TICKS) return (elapsedTicks - LAVA_RUSH_BURN_TICK) / BEAM_RISE_TICKS;
  if (elapsedTicks < LAVA_RUSH_COUNTDOWN_TICK) return 1;
  const settled = Math.min(1, (elapsedTicks - LAVA_RUSH_COUNTDOWN_TICK) / BEAM_SETTLE_TICKS);
  return 1 - settled * (1 - BEAM_COUNTDOWN_STRENGTH);
}

/** True on the one tick the beam appears (the burn): the scene plays beam_reveal then. */
export function beamAppearsOn(elapsedTicks: number): boolean {
  return elapsedTicks === LAVA_RUSH_BURN_TICK;
}

/**
 * The big digit, 5 down to 1, or null outside the countdown. It is the maze timer's own
 * seconds, so it always agrees with the HUD and with the timer's tick sound.
 */
export function countdownDigit(sim: MazeSim): number | null {
  if (sim.lava.started) return null;
  const shown = secondsLeft(sim);
  return shown <= COUNTDOWN_FROM ? shown : null;
}
