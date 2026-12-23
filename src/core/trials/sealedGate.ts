/**
 * Sealed Gate: the exit stays sealed until the hero has picked up both rune keys.
 *
 * Suryansh's D7: always 2 runes (challenges.json `runes`), placed as the maze starts, from the
 * maze's seed. Each sits on a plain floor tile ('.', so never on a vent, S or X), not on a spawn
 * slot, and at least `minRuneDistance` (12) BFS steps from S, from X and from the other rune.
 * Being 12 steps from S and X also keeps it out of the safe zone (3) and away from the exit (3).
 *
 * The detour band (Suryansh, after checkpoint 2): the shortest walk S → both runes (the better
 * order) → X must be between shortest + `minDetour` (20) and shortest + `maxDetour` (60) steps.
 * Without it the same challenge ran from no extra walking at all to a route three times as long.
 * There is no retry loop: runePairs() lists every pair that meets all the rules, and the seed picks
 * one of them. An empty list is a content error (the trial validator checks it never is).
 *
 * The clear is judged on that walk, and the time limit follows the same rule as every maze (the
 * fair minimum at the most hunters × 2.4, rounded up to 5 s) on that walk's par.
 *
 * A rune is picked up in onTick (Suryansh: option B), right after the hero moves, so in the
 * tick he reaches it, it always counts before the exit is checked.
 */
import { distanceAt, distancesFrom } from '../bfs';
import { findTiles, samePoint, type Point } from '../grid';
import { isOpenTile, ruleTimeLimitSec, type Maze } from '../maze';
import type { MazeSim, SimEvent } from '../mazeSim';
import { currentTile } from '../mover';
import { createRandom, pickOne } from '../random';
import { parFor } from '../scoring';
import type { TrialRules } from '../trial';
import { TICKS_PER_SECOND } from '../tuning';

export interface SealedGateParams {
  /** Always 2 (D7): the detour band is measured on a pair. */
  readonly runes: number;
  readonly minRuneDistance: number;
  /** The walk through both runes is at least this many steps longer than the maze's shortest path… */
  readonly minDetour: number;
  /** …and at most this many. */
  readonly maxDetour: number;
}

export interface Rune {
  readonly at: Point;
  taken: boolean;
}

/** Two rune tiles, and the shortest walk S → both (the better order) → X. */
export interface RunePair {
  readonly runes: readonly [Point, Point];
  readonly shortestPath: number;
}

export interface SealedGate extends TrialRules {
  /** Empty until the maze starts: onMazeStart places them. */
  readonly runes: Rune[];
}

/**
 * The runes get their own stream of the maze's seed ("RUNE" in ASCII), so placing them doesn't
 * use up the sim's own random numbers: the hunters wander exactly as they would without runes.
 */
const RUNE_STREAM = 0x52554e45;

export function createSealedGate(params: SealedGateParams): SealedGate {
  if (params.runes !== 2) throw new Error(`Sealed Gate places runes in pairs (D7), so 'runes' must be 2, not ${params.runes}`);
  const runes: Rune[] = [];
  return {
    runes,

    onMazeStart(sim: MazeSim): void {
      // About 125 BFS runs on the Antechamber: some 20 ms, once, as the maze is created.
      const pairs = runePairs(sim.maze, params);
      if (pairs.length === 0) throw new Error(`Sealed Gate: no rune pair in '${sim.maze.id}' meets the placement rules and the detour band`);
      const pair = pickRunePair(pairs, sim.seed);
      for (const at of pair.runes) runes.push({ at, taken: false });
      const par = parFor(pair.shortestPath);
      sim.scoring = { shortestPath: pair.shortestPath, par };
      sim.ticksLeft = ruleTimeLimitSec(par, sim.maze.baseEnemyCount) * TICKS_PER_SECOND;
    },

    onTick(sim: MazeSim, events: SimEvent[]): void {
      const here = currentTile(sim.hero);
      for (const rune of runes) {
        if (rune.taken || !samePoint(rune.at, here)) continue;
        rune.taken = true;
        const runesLeft = runes.filter((other) => !other.taken).length;
        events.push({ type: 'runeTaken', at: rune.at, runesLeft });
        if (runesLeft === 0) events.push({ type: 'gateUnsealed' });
      }
    },

    canExit: () => runes.every((rune) => rune.taken),
  };
}

/** Every tile a rune may go on, in reading order (so the pair list is always in the same order). */
export function runeCandidates(maze: Maze, minDistance: number): Point[] {
  const grid = maze.grid;
  return findTiles(grid, 'floor').filter(
    (tile) =>
      !maze.spawnSlots.some((slot) => samePoint(slot, tile)) &&
      distanceAt(grid, maze.distanceFromStart, tile) >= minDistance &&
      distanceAt(grid, maze.distanceFromExit, tile) >= minDistance,
  );
}

/**
 * Every pair of candidate tiles at least `minRuneDistance` apart whose walk through both lies in
 * the detour band, in a fixed order (the first rune's reading order, then the second's).
 * One BFS per candidate gives every distance between two candidates.
 */
export function runePairs(maze: Maze, params: Omit<SealedGateParams, 'runes'>): RunePair[] {
  const grid = maze.grid;
  const open = (point: Point): boolean => isOpenTile(grid, point);
  const candidates = runeCandidates(maze, params.minRuneDistance);
  const fromCandidate = candidates.map((tile) => distancesFrom(grid, [tile], open));
  const pairs: RunePair[] = [];
  candidates.forEach((a, i) => {
    for (let j = i + 1; j < candidates.length; j++) {
      const b = candidates[j] as Point;
      const between = distanceAt(grid, fromCandidate[i] as number[], b);
      if (between < params.minRuneDistance) continue;
      const shortestPath = walkThrough(maze, a, b, between);
      const detour = shortestPath - maze.shortestPath;
      if (detour >= params.minDetour && detour <= params.maxDetour) pairs.push({ runes: [a, b], shortestPath });
    }
  });
  return pairs;
}

/** The maze seed's pick from runePairs() (a list that is never empty: the trial validator checks it). */
export function pickRunePair(pairs: readonly RunePair[], seed: number): RunePair {
  return pickOne(createRandom(seed ^ RUNE_STREAM), pairs);
}

/** BFS steps of the shortest walk from S through both runes (the better order) to X. */
export function shortestThroughRunes(maze: Maze, runes: readonly [Point, Point]): number {
  const grid = maze.grid;
  const [a, b] = runes;
  const between = distanceAt(grid, distancesFrom(grid, [a], (point) => isOpenTile(grid, point)), b);
  return walkThrough(maze, a, b, between);
}

/** S → a → b → X or S → b → a → X, whichever is shorter; the middle leg is the same either way. */
function walkThrough(maze: Maze, a: Point, b: Point, between: number): number {
  const fromStart = (point: Point): number => distanceAt(maze.grid, maze.distanceFromStart, point);
  const toExit = (point: Point): number => distanceAt(maze.grid, maze.distanceFromExit, point);
  return between + Math.min(fromStart(a) + toExit(b), fromStart(b) + toExit(a));
}
