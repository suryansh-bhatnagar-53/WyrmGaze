/**
 * Starting a new run: pick the run seed, plan the six mazes, toss the coin.
 * The rules are in core/run.ts; this file only adds the parts core/ may not
 * touch (Math.random and the address bar).
 */
import { createRandom } from '../core/random';
import { currentMazeId, nextMazeId, planRunOrder, recordClear, startRun, type RunState } from '../core/run';
import { FORGE_MAZE_NUMBER, type ChallengeId } from '../core/runShape';
import { devClearSteps } from '../core/scoring';
import { mazeById, mazePool } from './content';

export function newRun(): RunState {
  const seed = chooseRunSeed();
  const random = createRandom(seed);
  const order = planRunOrder(mazePool(), random);
  // The content tests prove the real pool always makes a run; this only fires if a maze file goes missing.
  if (!order) throw new Error('the maze pool needs 2+ easy, 2+ medium, 1 hard and 1 final maze');
  return startRun(seed, order, random);
}

/**
 * The run seed. Math.random() is fine here: only core/ must be repeatable,
 * and the seed is its input. In dev builds `?seed=123` in the address bar
 * replays a run: the same mazes in the same order, the same coin, and hunters
 * that wander the same way until they first spot the hero (after that, the
 * hero's own moves change what they do).
 */
function chooseRunSeed(): number {
  if (import.meta.env.DEV) {
    const fromUrl = Number(new URLSearchParams(window.location.search).get('seed'));
    if (Number.isInteger(fromUrl) && fromUrl > 0) return fromUrl;
  }
  return Math.floor(Math.random() * 0xfffffffe) + 1;
}

/**
 * The dev shortcut to the final trial (CLAUDE.md, section 8): `?trial=` in the address bar.
 * `challenge` is null for Lava Rush.
 */
export interface DevTrial {
  readonly card: 'challenge' | 'lavaRush';
  readonly challenge: ChallengeId | null;
}

const DEV_TRIALS: Readonly<Record<string, DevTrial>> = {
  gaze: { card: 'challenge', challenge: 'the-gaze' },
  lights: { card: 'challenge', challenge: 'lights-out' },
  gate: { card: 'challenge', challenge: 'sealed-gate' },
  rush: { card: 'lavaRush', challenge: null },
};

/**
 * DEV only: `?trial=gaze | lights | gate | rush` makes New Game skip mazes 1–5
 * and go straight to that trial's card (then the ladder and the Antechamber).
 * Callers check import.meta.env.DEV first, so production builds drop this.
 */
export function devTrialFromUrl(): DevTrial | null {
  return DEV_TRIALS[new URLSearchParams(window.location.search).get('trial') ?? ''] ?? null;
}

/**
 * DEV only: a new run as if mazes 1–5 had each been cleared at par (verdict 0,
 * so the mood is 0 and the modifier stays 0), with the shortcut's challenge.
 * The end screens then show five "at par" rows.
 */
export function newRunAtFinalTrial(trial: DevTrial): RunState {
  let run = newRun();
  while (run.results.length < FORGE_MAZE_NUMBER) {
    const maze = mazeById(currentMazeId(run));
    const nextId = nextMazeId(run);
    const nextBase = nextId === null ? null : mazeById(nextId).baseEnemyCount;
    const steps = devClearSteps(maze.shortestPath).atPar;
    run = recordClear(run, { mazeId: maze.id, name: maze.name, shortestPath: maze.shortestPath, par: maze.par, steps }, nextBase).run;
  }
  return trial.challenge === null ? run : { ...run, challenge: trial.challenge };
}
