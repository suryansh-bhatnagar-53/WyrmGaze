/**
 * Sealed Gate: the exit stays sealed until the hero has picked up every rune key.
 *
 * Suryansh's D7: always 2 runes (challenges.json `runes`), placed as the maze starts, from the
 * maze's seed. Each sits on a plain floor tile ('.', so never on a vent, S or X), not on a spawn
 * slot, and at least `minRuneDistance` (12) BFS steps from S, from X and from every other rune.
 * Being 12 steps from S and X also keeps it out of the safe zone (3) and away from the exit (3).
 *
 * The clear is judged on the shortest walk S → the runes (in the better order) → X, and the time
 * limit follows the same rule as every maze (the fair minimum at the most hunters × 2.4, rounded
 * up to 5 s) on that walk's par.
 *
 * A rune is picked up in onTick (Suryansh: option B), right after the hero moves, so in the
 * tick he reaches it, it always counts before the exit is checked.
 */
import { distanceAt, distancesFrom } from '../bfs';
import { findTiles, samePoint, type Point } from '../grid';
import { isOpenTile, ruleTimeLimitSec, type Maze } from '../maze';
import type { MazeSim, SimEvent } from '../mazeSim';
import { currentTile } from '../mover';
import { createRandom, pickOne, type Random } from '../random';
import { parFor } from '../scoring';
import type { TrialRules } from '../trial';
import { TICKS_PER_SECOND } from '../tuning';

export interface SealedGateParams {
  readonly runes: number;
  readonly minRuneDistance: number;
}

export interface Rune {
  readonly at: Point;
  taken: boolean;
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
  const runes: Rune[] = [];
  return {
    runes,

    onMazeStart(sim: MazeSim): void {
      const random = createRandom(sim.seed ^ RUNE_STREAM);
      for (const at of placeRunes(sim.maze, random, params.runes, params.minRuneDistance)) runes.push({ at, taken: false });
      const shortestPath = shortestThroughRunes(sim.maze, runes.map((rune) => rune.at));
      const par = parFor(shortestPath);
      sim.scoring = { shortestPath, par };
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

/** Every tile a rune may go on, in reading order (so a seeded pick is repeatable). */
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
 * Picks `count` runes from the candidates, one after another, each at least `minDistance` BFS
 * steps from the ones already placed. Throws if there is no room (the tests check the
 * Antechamber always has room for 2: every candidate has a partner far enough away).
 */
export function placeRunes(maze: Maze, random: Random, count: number, minDistance: number): Point[] {
  const grid = maze.grid;
  const open = (point: Point): boolean => isOpenTile(grid, point);
  const candidates = runeCandidates(maze, minDistance);
  const placed: Point[] = [];
  const distanceMaps: number[][] = [];
  for (let i = 0; i < count; i++) {
    const farEnough = candidates.filter((tile) => distanceMaps.every((map) => distanceAt(grid, map, tile) >= minDistance));
    if (farEnough.length === 0) throw new Error(`Sealed Gate: no room for rune ${i + 1} in '${maze.id}'`);
    const rune = pickOne(random, farEnough);
    placed.push(rune);
    distanceMaps.push(distancesFrom(grid, [rune], open));
  }
  return placed;
}

/** BFS steps of the shortest walk from S through every rune (best order) to X. */
export function shortestThroughRunes(maze: Maze, runes: readonly Point[]): number {
  const grid = maze.grid;
  const open = (point: Point): boolean => isOpenTile(grid, point);
  const fromRune = runes.map((rune) => distancesFrom(grid, [rune], open));
  let best = Infinity;
  for (const order of orderings(runes.length)) {
    let length = 0;
    let previous: readonly number[] = maze.distanceFromStart;
    for (const index of order) {
      length += distanceAt(grid, previous, runes[index] as Point);
      previous = fromRune[index] as number[];
    }
    length += distanceAt(grid, previous, maze.exit);
    best = Math.min(best, length);
  }
  return best;
}

/** Every order of 0 … count−1 (2 runes: [0, 1] and [1, 0]). */
function orderings(count: number): number[][] {
  if (count === 0) return [[]];
  return orderings(count - 1).flatMap((order) =>
    Array.from({ length: count }, (_, at) => [...order.slice(0, at), count - 1, ...order.slice(at)]),
  );
}
