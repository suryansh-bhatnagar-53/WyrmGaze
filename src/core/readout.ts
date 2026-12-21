/**
 * The dev readout's text, for the playtest notes. Pure functions of the maze
 * state: the game layer only shows the result, and only in dev builds.
 *
 *   in the maze:  seed 2024  shortest 50  par 60  lava at 01:00 · closest 4 tiles
 *   end screen:   CAUGHT  hearts 0  time left 00:00  steps 83  seed 2024  shortest 50  par 60  lava at 01:00 · closest 4 tiles
 *
 * The end-screen line starts with the result and the run numbers, so one line
 * holds a whole attempt.
 */
import { secondsLeft, type MazeSim, type SimStatus } from './mazeSim';
import type { FinalTrialMode } from './runShape';
import { TICKS_PER_SECOND } from './tuning';

/** How an attempt ended. */
export type AttemptResult = Exclude<SimStatus, 'playing'>;

/** Whole seconds as mm:ss, e.g. 75 → "01:15". */
export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(whole / 60)).padStart(2, '0');
  const ss = String(whole % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

/**
 * The line shown in the maze: seed, shortest path, par, then when the vents
 * opened (time into the maze) and the closest the lava has come to the hero
 * in BFS steps. "--" until each has happened.
 */
export function mazeReadout(sim: MazeSim, finalTrial?: FinalTrialMode): string {
  const lavaAt = sim.lavaStartTick === null ? '--:--' : formatClock(sim.lavaStartTick / TICKS_PER_SECOND);
  const lava = `lava at ${lavaAt} · closest ${sim.closestLava ?? '--'} tiles`;
  const trial = finalTrial ? `  trial: ${finalTrial === 'challenge' ? 'challenge' : 'Lava Rush'}` : '';
  return `seed ${sim.seed}  shortest ${sim.maze.shortestPath}  par ${sim.maze.par}  ${lava}${trial}`;
}

/**
 * The line shown on the end screen: the result, hearts left, time left (as the
 * HUD shows it) and steps, then the maze line. The result is passed in rather
 * than read from sim.status, because dev keys 1–3 end a maze without the rules.
 */
export function attemptReadout(result: AttemptResult, sim: MazeSim, finalTrial?: FinalTrialMode): string {
  const run = `${result.toUpperCase()}  hearts ${sim.hero.hearts}  time left ${formatClock(secondsLeft(sim))}  steps ${sim.hero.steps}`;
  return `${run}  ${mazeReadout(sim, finalTrial)}`;
}
