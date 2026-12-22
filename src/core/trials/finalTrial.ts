/**
 * Which rules a maze is played under. Only maze 6, the final trial, has any:
 * Lava Rush or the challenge the Wyrm set. Mazes 1–5 get null and play as
 * they always did (tests/core/noTrial.test.ts).
 */
import { mazeNumber, type RunState } from '../run';
import { FINAL_TRIAL_MAZE_NUMBER } from '../runShape';
import type { TrialRules } from '../trial';
import { createLavaRush } from './lavaRush';

/** Is the maze about to be played the final trial, set up as Lava Rush? */
export function isLavaRush(run: RunState): boolean {
  return mazeNumber(run) === FINAL_TRIAL_MAZE_NUMBER && run.trial === 'lavaRush';
}

export function finalTrialRules(run: RunState): TrialRules | null {
  if (mazeNumber(run) !== FINAL_TRIAL_MAZE_NUMBER) return null;
  switch (run.trial) {
    case 'lavaRush':
      return createLavaRush();
    case 'challenge':
      // Milestone 4, steps 4–8: The Gaze, Lights Out and Sealed Gate plug in here.
      return null;
    case null:
      return null;
  }
}
