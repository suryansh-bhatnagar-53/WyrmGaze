/**
 * What Lava Rush shows at each moment: the beam over the exit, the vents' glow, the study readout
 * and the big countdown digit. Plain functions of the rules' clock (sim ticks, not real time), so
 * pausing the maze pauses them too, and the tests can check them without Phaser.
 * render/lavaRushView.ts and HudScene draw them.
 *
 * The beam (0 = off, 1 = full):
 *   0.3 s        rises with the burn, full by 0.6 s
 *   1 s          the study time starts: it settles to half over 0.5 s and stays through the study
 *                and the countdown, so a player who looked away can still find the exit
 *   vents open   fades out over 0.4 s
 *
 * The vents' glow (0 = off, 1 = full): faint while the hero studies (rising with the beam, so the
 * player can see where the lava will come from), swelling over the countdown, gone once the vents
 * open (the lava is there instead).
 */
import { secondsLeft, type MazeSim } from '../core/mazeSim';
import {
  LAVA_RUSH_BURN_TICK,
  LAVA_RUSH_COUNTDOWN_TICKS,
  LAVA_RUSH_STUDY_END_TICK,
  LAVA_RUSH_STUDY_TICK,
  type LavaRush,
} from '../core/trials/lavaRush';
import { TICKS_PER_SECOND, msToTicks } from '../core/tuning';

const BEAM_RISE_TICKS = msToTicks(300);
const BEAM_SETTLE_TICKS = msToTicks(500);
const BEAM_FADE_TICKS = msToTicks(400);
/** How bright the beam stays during the study time and the countdown. */
export const BEAM_COUNTDOWN_STRENGTH = 0.5;
/** The countdown's first number. */
export const COUNTDOWN_FROM = 5;
/** How bright the vents glow while the hero studies (full as the countdown ends). */
export const VENT_STUDY_GLOW = 0.3;

/** What the study readout and the countdown need from the rules. */
export type LavaRushClock = Pick<LavaRush, 'countdownStartTick'>;

/** The beam's strength, 0 to 1, at this tick. `lavaStartTick` is the sim's (null before the vents open). */
export function beamStrength(elapsedTicks: number, lavaStartTick: number | null, reduceFlashes = false): number {
  // Reduce flashes (D9): the beam never flares above the strength it settles at, so it still shows
  // the exit just as well.
  if (reduceFlashes) return Math.min(BEAM_COUNTDOWN_STRENGTH, beamStrength(elapsedTicks, lavaStartTick));
  if (lavaStartTick !== null) {
    return BEAM_COUNTDOWN_STRENGTH * Math.max(0, 1 - (elapsedTicks - lavaStartTick) / BEAM_FADE_TICKS);
  }
  if (elapsedTicks < LAVA_RUSH_BURN_TICK) return 0;
  if (elapsedTicks < LAVA_RUSH_BURN_TICK + BEAM_RISE_TICKS) return (elapsedTicks - LAVA_RUSH_BURN_TICK) / BEAM_RISE_TICKS;
  if (elapsedTicks < LAVA_RUSH_STUDY_TICK) return 1;
  const settled = Math.min(1, (elapsedTicks - LAVA_RUSH_STUDY_TICK) / BEAM_SETTLE_TICKS);
  return 1 - settled * (1 - BEAM_COUNTDOWN_STRENGTH);
}

/** True on the one tick the beam appears (the burn): the scene plays beam_reveal then. */
export function beamAppearsOn(elapsedTicks: number): boolean {
  return elapsedTicks === LAVA_RUSH_BURN_TICK;
}

/** The vents' glow, 0 to 1, at the sim's tick. */
export function ventGlow(rush: LavaRushClock, sim: MazeSim): number {
  if (sim.lava.started) return 0;
  const rise = Math.min(1, Math.max(0, (sim.elapsedTicks - LAVA_RUSH_BURN_TICK) / BEAM_RISE_TICKS));
  if (rush.countdownStartTick === null) return rise * VENT_STUDY_GLOW;
  const intoCountdown = Math.min(1, (sim.elapsedTicks - rush.countdownStartTick) / LAVA_RUSH_COUNTDOWN_TICKS);
  return rise * (VENT_STUDY_GLOW + (1 - VENT_STUDY_GLOW) * intoCountdown);
}

/**
 * The study time left in whole seconds, rounded up (15 … 1), or null once the countdown has
 * started. It is full (15) during the burn and the beam: the study time starts after them.
 */
export function studySecondsLeft(rush: LavaRushClock, elapsedTicks: number): number | null {
  if (rush.countdownStartTick !== null) return null;
  const ticksLeft = LAVA_RUSH_STUDY_END_TICK - Math.max(elapsedTicks, LAVA_RUSH_STUDY_TICK);
  return Math.ceil(Math.max(0, ticksLeft) / TICKS_PER_SECOND);
}

/** The HUD's line while the hero studies ("MOVE WHEN READY 0:15"), or null once the countdown has started. */
export function studyReadout(rush: LavaRushClock, elapsedTicks: number): string | null {
  const seconds = studySecondsLeft(rush, elapsedTicks);
  if (seconds === null) return null;
  return `MOVE WHEN READY ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * The big digit, 5 down to 1, or null outside the countdown (while the hero studies, and once the
 * vents open). It is the maze timer's own seconds, so it always agrees with the HUD and with the
 * timer's tick sound.
 */
export function countdownDigit(rush: LavaRushClock, sim: MazeSim): number | null {
  if (rush.countdownStartTick === null || sim.lava.started) return null;
  const shown = secondsLeft(sim);
  return shown <= COUNTDOWN_FROM ? shown : null;
}
