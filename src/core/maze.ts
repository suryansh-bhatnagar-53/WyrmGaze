/**
 * Loading a maze from its JSON definition (CLAUDE.md, "Data formats").
 *
 * loadMaze() checks the format and works out everything the rules need that
 * should never be typed by hand: where S, X and the vents are, the shortest
 * path, par and the BFS distance maps for the safe zone and the exit zone
 * (architecture rule 5). validateMaze() then checks the design rules every
 * shipped maze must meet; the tests run it on every maze file.
 */
import { distanceAt, distancesFrom, UNREACHABLE } from './bfs';
import { findTiles, parseGrid, tileAt, type Grid, type Point } from './grid';
import { parFor } from './scoring';
import {
  FAIR_SECONDS_PER_ENEMY,
  FAIR_TIME_FACTOR,
  HERO_STEP_MS,
  MIN_SHORTEST_PATH,
  MIN_SPAWN_DISTANCE,
} from './tuning';

export const DIFFICULTIES = ['easy', 'medium', 'hard', 'final'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export interface SpawnSlot {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

/**
 * A maze as written in src/data/mazes/<id>.json. `difficulty` is a plain
 * string here because that is what a JSON import gives us; loadMaze() checks it.
 */
export interface MazeDef {
  readonly id: string;
  readonly name: string;
  readonly difficulty: string;
  readonly environmentId: string;
  readonly timeLimitSec: number;
  readonly baseEnemyCount: number;
  readonly grid: readonly string[];
  readonly spawnSlots: readonly SpawnSlot[];
}

/** A cave's look and sound, and which enemy type lives there (src/data/environments.json). */
export interface Environment {
  readonly id: string;
  readonly name: string;
  readonly palette: { readonly wall: string; readonly floor: string; readonly accent: string };
  readonly musicKey: string;
  readonly ambienceKey: string;
  readonly enemyTypeId: string;
}

/** A loaded maze: the definition plus everything computed from it. */
export interface Maze {
  readonly id: string;
  readonly name: string;
  readonly difficulty: Difficulty;
  readonly environmentId: string;
  readonly timeLimitSec: number;
  readonly baseEnemyCount: number;
  readonly grid: Grid;
  readonly start: Point;
  readonly exit: Point;
  readonly vents: readonly Point[];
  readonly spawnSlots: readonly SpawnSlot[];
  /** BFS steps from S to X. Walls block; vents count as floor; enemies are ignored. */
  readonly shortestPath: number;
  readonly par: number;
  /** BFS steps from S to every tile (UNREACHABLE for walls). Gives the safe zone. */
  readonly distanceFromStart: readonly number[];
  /** BFS steps from X to every tile. Wandering hunters avoid tiles close to the exit. */
  readonly distanceFromExit: readonly number[];
}

/** Looks up a content entry (an environment, an enemy type) by its id. Throws if it is missing. */
export function findById<T extends { readonly id: string }>(items: readonly T[], id: string, what: string): T {
  const item = items.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`No ${what} with id '${id}'`);
  return item;
}

/** Every tile except a wall can be walked on. (Water has no rule yet: Milestone 3.) */
export function isOpenTile(grid: Grid, point: Point): boolean {
  return tileAt(grid, point) !== 'wall';
}

/** Loads and checks a maze definition. Throws an Error naming the maze and the problem. */
export function loadMaze(def: MazeDef): Maze {
  // The explicit `=> never` type lets TypeScript know code after fail() never runs.
  const fail: (problem: string) => never = (problem) => {
    throw new Error(`Maze '${def.id}': ${problem}`);
  };

  const difficulty = DIFFICULTIES.find((d) => d === def.difficulty);
  if (!difficulty) fail(`unknown difficulty '${def.difficulty}'`);
  if (!(def.timeLimitSec > 0)) fail('timeLimitSec must be more than 0');
  if (!Number.isInteger(def.baseEnemyCount) || def.baseEnemyCount < 1) {
    fail('baseEnemyCount must be a whole number, at least 1');
  }

  let grid: Grid;
  try {
    grid = parseGrid(def.grid);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }

  const starts = findTiles(grid, 'start');
  const exits = findTiles(grid, 'exit');
  const start = starts[0];
  const exit = exits[0];
  if (starts.length !== 1 || !start) fail(`needs exactly one S, found ${starts.length}`);
  if (exits.length !== 1 || !exit) fail(`needs exactly one X, found ${exits.length}`);

  const open = (point: Point): boolean => isOpenTile(grid, point);
  const distanceFromStart = distancesFrom(grid, [start], open);
  const distanceFromExit = distancesFrom(grid, [exit], open);
  const shortestPath = distanceAt(grid, distanceFromStart, exit);
  if (shortestPath === UNREACHABLE) fail('the exit X cannot be reached from the start S');

  // The Wyrm's modifier can double the hunters, so there is one slot per possible hunter.
  if (def.spawnSlots.length !== 2 * def.baseEnemyCount) {
    fail(`needs ${2 * def.baseEnemyCount} spawn slots (2 × baseEnemyCount), found ${def.spawnSlots.length}`);
  }
  for (const slot of def.spawnSlots) {
    if (tileAt(grid, slot) !== 'floor') {
      fail(`spawn slot '${slot.id}' at (${slot.x}, ${slot.y}) is not on a floor tile`);
    }
  }

  return {
    id: def.id,
    name: def.name,
    difficulty,
    environmentId: def.environmentId,
    timeLimitSec: def.timeLimitSec,
    baseEnemyCount: def.baseEnemyCount,
    grid,
    start,
    exit,
    vents: findTiles(grid, 'vent'),
    spawnSlots: def.spawnSlots,
    shortestPath,
    par: parFor(shortestPath),
    distanceFromStart,
    distanceFromExit,
  };
}

/** The smallest fair time limit for a given number of hunters (CLAUDE.md, fairness rule). */
export function minimumFairTimeSec(par: number, enemyCount: number): number {
  return (FAIR_TIME_FACTOR * par * HERO_STEP_MS) / 1000 + FAIR_SECONDS_PER_ENEMY * enemyCount;
}

/**
 * The design rules every shipped maze must meet. Returns the problems found
 * (an empty list means the maze passes). Milestone 3 adds the challenge checks.
 */
export function validateMaze(maze: Maze): string[] {
  const problems: string[] = [];

  if (maze.shortestPath < MIN_SHORTEST_PATH) {
    problems.push(`shortest path is ${maze.shortestPath}; it must be at least ${MIN_SHORTEST_PATH}`);
  }

  const maxEnemies = 2 * maze.baseEnemyCount;
  const fairTime = minimumFairTimeSec(maze.par, maxEnemies);
  if (maze.timeLimitSec < fairTime) {
    problems.push(`time limit ${maze.timeLimitSec} s is under the fair minimum ${fairTime.toFixed(1)} s`);
  }

  for (const slot of maze.spawnSlots) {
    const distance = distanceAt(maze.grid, maze.distanceFromStart, slot);
    if (distance === UNREACHABLE || distance < MIN_SPAWN_DISTANCE) {
      problems.push(`spawn slot '${slot.id}' is ${distance} steps from S; it must be at least ${MIN_SPAWN_DISTANCE}`);
    }
  }

  return problems;
}
