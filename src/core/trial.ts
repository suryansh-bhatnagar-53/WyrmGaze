/**
 * The final trial plugs its rules into one maze through a few hooks
 * (architecture rule 6), so mazeSim.ts never needs to know which trial is
 * running. Every hook is optional. Mazes 1–5 have no trial and pass none, and
 * play exactly as they did before the hooks existed (tests/core/noTrial.test.ts).
 *
 * Where each hook runs (Decisions log, 2026-12-22, approved by Suryansh):
 *
 *   onMazeStart     once, as the maze is created (it may set the timer or the lava's speed)
 *   1. the hero moves                -> onPlayerStep, when a step started this tick
 *   2. the timer counts down         -> onTick
 *   3. the lava spreads
 *   4. the hunters decide and move   -> onEnemyDecide, before each living hunter
 *   5. collisions: lava, then the exit (only if canExit says yes), then hunters
 *
 * A hook may change the sim and add events; the game layer draws and plays
 * whatever events come out, as it does for the rules' own.
 */
import type { Hunter } from './enemy';
import type { MazeSim, SimEvent } from './mazeSim';

export interface TrialRules {
  readonly onMazeStart?: (sim: MazeSim) => void;
  readonly onPlayerStep?: (sim: MazeSim, events: SimEvent[]) => void;
  readonly onTick?: (sim: MazeSim, events: SimEvent[]) => void;
  readonly onEnemyDecide?: (sim: MazeSim, hunter: Hunter) => void;
  /** May the hero leave by the exit now? Asked only while he stands on it. No hook = yes. */
  readonly canExit?: (sim: MazeSim) => boolean;
}
