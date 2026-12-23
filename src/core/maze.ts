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
import { findTiles, neighbours, parseGrid, pointAt, tileAt, type Grid, type Point, type Terrain } from './grid';
import { measureShape, tierBandProblems } from './mazeShape';
import { ALL_VERDICTS, formatVerdict, parFor, walkableVerdicts } from './scoring';
import {
  EXIT_AVOID_RADIUS,
  FAIR_SECONDS_PER_ENEMY,
  FAIR_TIME_FACTOR,
  HERO_STEP_MS,
  MAZE_HEIGHT,
  MAZE_WIDTH,
  MIN_POOL_TILES,
  MIN_SHORTEST_PATH,
  MIN_SPAWN_DISTANCE,
  SAFE_ZONE_RADIUS,
  TIME_LIMIT_SLACK,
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
  /**
   * Optional (Suryansh, 2026-12-23; only the Obsidian Forge has it): wall tiles ('#', never on the
   * border) that become floor when the Wyrm sends more hunters than baseEnemyCount. The story: the
   * Wyrm cools its lava pits to let the extra hunters in, which opens paths for the hero too.
   */
  readonly extraHunterOpenings?: readonly { readonly x: number; readonly y: number }[];
}

/**
 * Which grid a maze is played in: 'base', as written, or 'open', with its extraHunterOpenings as
 * floor. Chosen when the maze starts, from its active hunters (layoutForHunters()), and fixed for
 * the whole maze.
 */
export type LayoutKind = 'base' | 'open';

/** A cave's look and sound, and which enemy type lives there (src/data/environments.json). */
export interface Environment {
  readonly id: string;
  readonly name: string;
  /** Placeholder colours: the maze is drawn with them if its art fails to load (or on Canvas, the floor tint). */
  readonly palette: { readonly wall: string; readonly floor: string; readonly accent: string };
  /** The cave's key in public/assets/audio/audio.json: its music, ambience and footstep surface. */
  readonly audioKey: string;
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
  /** The def's extraHunterOpenings (empty for most mazes), in both layouts. */
  readonly openings: readonly Point[];
  /** Which grid this is. Shortest path, par and the distance maps are always this grid's. */
  readonly layout: LayoutKind;
}

/** Looks up a content entry (an environment, an enemy type) by its id. Throws if it is missing. */
export function findById<T extends { readonly id: string }>(items: readonly T[], id: string, what: string): T {
  const item = items.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`No ${what} with id '${id}'`);
  return item;
}

/**
 * Every tile except a wall can be walked on by the hero (water too: wading
 * costs no extra time). Hunters have more rules: see canHunterWalk() in mazeSim.ts.
 */
export function isOpenTile(grid: Grid, point: Point): boolean {
  return tileAt(grid, point) !== 'wall';
}

/** Loads and checks a maze definition, as written (its base layout). Throws an Error naming the maze and the problem. */
export function loadMaze(def: MazeDef): Maze {
  return loadLayout(def, 'base');
}

/**
 * The layout played when the Wyrm sends extra hunters: the same maze with its extraHunterOpenings
 * as floor, its shortest path and par worked out on that grid (architecture rule 5). Null for a
 * maze without openings. The time limit stays the file's.
 */
export function loadOpenLayout(def: MazeDef): Maze | null {
  return (def.extraHunterOpenings?.length ?? 0) > 0 ? loadLayout(def, 'open') : null;
}

/**
 * The layout a maze is played in, chosen as it starts: 'open' when it has openings and the Wyrm
 * sends more hunters than its base count (the Forge with 4–6 hunters), else 'base'.
 */
export function layoutForHunters(maze: Pick<Maze, 'baseEnemyCount' | 'openings'>, activeHunters: number): LayoutKind {
  return maze.openings.length > 0 && activeHunters > maze.baseEnemyCount ? 'open' : 'base';
}

function loadLayout(def: MazeDef, layout: LayoutKind): Maze {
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
  const openings = checkOpenings(def, grid, fail);
  if (layout === 'open') {
    const rows = def.grid.map((row, y) => [...row].map((char, x) => (openings.some((p) => p.x === x && p.y === y) ? '.' : char)).join(''));
    grid = parseGrid(rows);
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
  // '.' for land hunters, '~' for water and amphibious ones: validateMaze() checks which fits the cave.
  for (const slot of def.spawnSlots) {
    const tile = tileAt(grid, slot);
    if (tile !== 'floor' && tile !== 'water') {
      fail(`spawn slot '${slot.id}' at (${slot.x}, ${slot.y}) is not on a floor or water tile`);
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
    openings,
    layout,
  };
}

/** extraHunterOpenings, checked: whole numbers, inside the grid but not on its border, each a '#' once. */
function checkOpenings(def: MazeDef, grid: Grid, fail: (problem: string) => never): Point[] {
  const openings: Point[] = [];
  for (const { x, y } of def.extraHunterOpenings ?? []) {
    const at = `extra-hunter opening (${x}, ${y})`;
    if (!Number.isInteger(x) || !Number.isInteger(y)) fail(`${at} must be whole numbers`);
    if (x <= 0 || y <= 0 || x >= grid.width - 1 || y >= grid.height - 1) fail(`${at} must be inside the border`);
    if (tileAt(grid, { x, y }) !== 'wall') fail(`${at} must be a wall tile ('#')`);
    if (openings.some((point) => point.x === x && point.y === y)) fail(`${at} is listed twice`);
    openings.push({ x, y });
  }
  return openings;
}

/** The smallest fair time limit for a given number of hunters (CLAUDE.md, fairness rule). */
export function minimumFairTimeSec(par: number, enemyCount: number): number {
  return (FAIR_TIME_FACTOR * par * HERO_STEP_MS) / 1000 + FAIR_SECONDS_PER_ENEMY * enemyCount;
}

/**
 * How every maze's time limit was chosen: the fair minimum at the most hunters the Wyrm can send
 * (2 × base) × TIME_LIMIT_SLACK, rounded up to the next 5 s. The maze files hold the result
 * (content.test.ts checks it); Sealed Gate uses it on the par through its runes.
 */
export function ruleTimeLimitSec(par: number, baseEnemyCount: number): number {
  return Math.ceil((minimumFairTimeSec(par, 2 * baseEnemyCount) * TIME_LIMIT_SLACK) / 5) * 5;
}

/**
 * Every shortest route from S to X, each from S to X inclusive, in neighbour order (up, right,
 * down, left at each fork). A tile is on one exactly when (steps from S) + (steps to X) = shortest,
 * so each step goes one tile further from S and stays on such a tile. Stops at `limit` routes: an
 * open maze can have very many (the Antechamber has 2), and the trial validator reports it.
 */
export function shortestRoutes(maze: Maze, limit = 1000): Point[][] {
  const { grid } = maze;
  const fromStart = (point: Point): number => distanceAt(grid, maze.distanceFromStart, point);
  const onARoute = (point: Point): boolean =>
    isOpenTile(grid, point) && fromStart(point) + distanceAt(grid, maze.distanceFromExit, point) === maze.shortestPath;
  const routes: Point[][] = [];
  const extend = (route: Point[]): void => {
    const last = route[route.length - 1] ?? maze.start;
    if (fromStart(last) === maze.shortestPath) {
      routes.push(route);
      return;
    }
    for (const next of neighbours(grid, last)) {
      if (routes.length >= limit) return;
      if (onARoute(next) && fromStart(next) === fromStart(last) + 1) extend([...route, next]);
    }
  };
  extend([maze.start]);
  return routes;
}

/** "(3, 7)": how the validator names a tile. */
function at(point: Point): string {
  return `(${point.x}, ${point.y})`;
}

/**
 * The design rules every shipped maze must meet (CLAUDE.md, "Validator").
 * `movesOn` is where the cave's hunters move ('land', 'water' or 'amphibious'). Returns the
 * problems found; an empty list means the maze passes. The tests run it on
 * every maze file, and break small mazes on purpose to prove each rule fires.
 * (The Antechamber's challenge and Lava Rush checks come in Milestone 4.)
 */
export function validateMaze(maze: Maze, movesOn: Terrain): string[] {
  const { grid } = maze;
  const fromStart = (point: Point): number => distanceAt(grid, maze.distanceFromStart, point);
  const fromExit = (point: Point): number => distanceAt(grid, maze.distanceFromExit, point);
  const problems: string[] = [];

  // The size, and no sealed-off pockets (loadMaze already checked that X can be reached).
  if (grid.width !== MAZE_WIDTH || grid.height !== MAZE_HEIGHT) {
    problems.push(`it is ${grid.width} × ${grid.height} tiles; every maze must be ${MAZE_WIDTH} × ${MAZE_HEIGHT}`);
  }
  const sealed = grid.tiles.findIndex((tile, index) => tile !== 'wall' && maze.distanceFromStart[index] === UNREACHABLE);
  if (sealed >= 0) problems.push(`the open tile at ${at(pointAt(grid, sealed))} can't be reached from S`);

  // Long enough, and every verdict can really be walked (grid parity, see scoring.ts).
  if (maze.shortestPath < MIN_SHORTEST_PATH) {
    problems.push(`shortest path is ${maze.shortestPath}; it must be at least ${MIN_SHORTEST_PATH}`);
  }
  const walkable = walkableVerdicts(maze.shortestPath);
  const unwalkable = ALL_VERDICTS.filter((verdict) => !walkable.includes(verdict));
  if (unwalkable.length > 0) {
    problems.push(`verdict ${unwalkable.map(formatVerdict).join(', ')} can never be walked (grid parity)`);
  }

  // The timer is fair even with the most hunters the Wyrm can send.
  const maxEnemies = 2 * maze.baseEnemyCount;
  const fairTime = minimumFairTimeSec(maze.par, maxEnemies);
  if (maze.timeLimitSec < fairTime) {
    problems.push(`time limit ${maze.timeLimitSec} s is under the fair minimum ${fairTime.toFixed(1)} s`);
  }

  problems.push(...spawnSlotProblems(maze, movesOn, fromStart, fromExit));

  // Lava vents: at least one, never in the safe zone, and never on a shortest
  // route, so the lava leaves a player who still has a way out a last chance.
  // A tile is on some shortest route exactly when (steps from S) + (steps to X) = shortest.
  if (maze.vents.length === 0) problems.push('it has no lava vent');
  for (const vent of maze.vents) {
    if (fromStart(vent) <= SAFE_ZONE_RADIUS) problems.push(`the vent at ${at(vent)} is inside the safe zone`);
    if (fromStart(vent) + fromExit(vent) === maze.shortestPath) {
      problems.push(`the vent at ${at(vent)} is on a shortest route; move it next to the route`);
    }
  }

  problems.push(...waterProblems(maze, movesOn, fromStart, fromExit));
  problems.push(...tierBandProblems(maze, measureShape(maze)));
  return problems;
}

/**
 * Spawn slots: unique ids, one slot per tile, on the right kind of tile for
 * the cave's hunters, far enough from S (which also keeps them out of the
 * safe zone) and not right next to X.
 */
function spawnSlotProblems(
  maze: Maze,
  movesOn: Terrain,
  fromStart: (point: Point) => number,
  fromExit: (point: Point) => number,
): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  const places = new Set<string>();
  // Water and amphibious hunters (the Cave Eel) start in the water; land hunters on floor.
  const wanted = movesOn === 'land' ? 'floor' : 'water';

  for (const slot of maze.spawnSlots) {
    if (ids.has(slot.id)) problems.push(`spawn slot id '${slot.id}' is used twice`);
    ids.add(slot.id);
    if (places.has(at(slot))) problems.push(`spawn slot '${slot.id}' shares the tile ${at(slot)} with another slot`);
    places.add(at(slot));

    const tile = tileAt(maze.grid, slot);
    if (tile !== wanted) problems.push(`spawn slot '${slot.id}' is on ${tile}; ${movesOn} hunters need ${wanted}`);

    const distance = fromStart(slot);
    if (distance === UNREACHABLE || distance < MIN_SPAWN_DISTANCE) {
      problems.push(`spawn slot '${slot.id}' is ${distance} steps from S; it must be at least ${MIN_SPAWN_DISTANCE}`);
    }
    if (distance !== UNREACHABLE && distance <= SAFE_ZONE_RADIUS) {
      problems.push(`spawn slot '${slot.id}' is inside the safe zone`);
    }
    const toExit = fromExit(slot);
    if (toExit !== UNREACHABLE && toExit <= EXIT_AVOID_RADIUS) {
      problems.push(`spawn slot '${slot.id}' is ${toExit} steps from X; it must be more than ${EXIT_AVOID_RADIUS}`);
    }
  }
  return problems;
}

/**
 * Water ('~'): only in caves whose hunters live in it (water or amphibious
 * hunters). There, the start and the exit stay dry, every eel has a pool big
 * enough to wander in, and every route to X crosses water, so nobody can skip
 * the eels.
 */
function waterProblems(
  maze: Maze,
  movesOn: Terrain,
  fromStart: (point: Point) => number,
  fromExit: (point: Point) => number,
): string[] {
  const { grid } = maze;
  const water = findTiles(grid, 'water');
  const firstWater = water[0];
  if (movesOn === 'land') {
    return firstWater ? [`it has water at ${at(firstWater)}, but it has land hunters`] : [];
  }

  const problems: string[] = [];
  if (!firstWater) problems.push(`it has no water, but it has ${movesOn} hunters`);
  const nearStart = water.find((tile) => fromStart(tile) <= SAFE_ZONE_RADIUS);
  if (nearStart) problems.push(`the water at ${at(nearStart)} is inside the safe zone`);
  const nearExit = water.find((tile) => fromExit(tile) <= EXIT_AVOID_RADIUS);
  if (nearExit) problems.push(`the water at ${at(nearExit)} is within ${EXIT_AVOID_RADIUS} steps of X`);

  const isWater = (point: Point): boolean => tileAt(grid, point) === 'water';
  for (const slot of maze.spawnSlots) {
    if (!isWater(slot)) continue;
    const pool = distancesFrom(grid, [slot], isWater).filter((distance) => distance !== UNREACHABLE).length;
    if (pool < MIN_POOL_TILES) {
      problems.push(`spawn slot '${slot.id}' is in a pool of ${pool} water tiles; it needs at least ${MIN_POOL_TILES}`);
    }
  }

  const isDry = (point: Point): boolean => tileAt(grid, point) !== 'wall' && !isWater(point);
  if (distanceAt(grid, distancesFrom(grid, [maze.start], isDry), maze.exit) !== UNREACHABLE) {
    problems.push('X can be reached without crossing water; every route must cross it');
  }
  return problems;
}
