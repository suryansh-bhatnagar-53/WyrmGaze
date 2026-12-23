/**
 * A maze's shape, measured so that each difficulty really plays differently
 * (CLAUDE.md, "Maze tiers"), and the band each difficulty must fit.
 *
 * - **Loops** are extra ways round. Think of every open tile as a dot and every
 *   pair of neighbouring open tiles as a line between two dots. A maze with no
 *   loops at all (a tree) has exactly one line fewer than dots, and every extra
 *   line closes one loop. So loops = lines − dots + 1. (This needs every open
 *   tile to be reachable from S, which the validator checks too.)
 * - A **dead end** is a corridor that stops. Its length is the number of steps
 *   from its tip back to the junction it hangs off: a wrong turn into it wastes
 *   twice that.
 */
import { neighbours, pointAt, samePoint, tileAt, type Grid, type Point } from './grid';
import type { Difficulty, Maze } from './maze';

export interface MazeShape {
  readonly loops: number;
  /** The length of every dead end, longest first. */
  readonly deadEnds: readonly number[];
}

const isOpen = (grid: Grid, point: Point): boolean => tileAt(grid, point) !== 'wall';
const openNeighbours = (grid: Grid, point: Point): Point[] => neighbours(grid, point).filter((p) => isOpen(grid, p));

export function measureShape(maze: Maze): MazeShape {
  const { grid } = maze;
  let dots = 0;
  let lines = 0;
  const tips: Point[] = [];

  grid.tiles.forEach((tile, index) => {
    if (tile === 'wall') return;
    const point = pointAt(grid, index);
    dots += 1;
    // Count each line once, from its left or upper end.
    if (isOpen(grid, { x: point.x + 1, y: point.y })) lines += 1;
    if (isOpen(grid, { x: point.x, y: point.y + 1 })) lines += 1;
    // S and X may sit at the end of a corridor; that is where the maze starts and ends, not a dead end.
    if (tile !== 'start' && tile !== 'exit' && openNeighbours(grid, point).length === 1) tips.push(point);
  });

  const deadEnds = tips.map((tip) => deadEndLength(maze, tip)).sort((a, b) => b - a);
  return { loops: lines - dots + 1, deadEnds };
}

/** Walks from a dead end's tip until the corridor reaches a junction (or S or X). */
function deadEndLength(maze: Maze, tip: Point): number {
  const { grid } = maze;
  let previous: Point | null = null;
  let current = tip;
  for (let length = 0; length < grid.tiles.length; length++) {
    const onward = openNeighbours(grid, current).filter((p) => !(previous && samePoint(p, previous)));
    const next = onward[0];
    // A tile with two or more ways on is a junction; with none, the corridor was closed at both ends.
    if (onward.length !== 1 || !next) return length;
    previous = current;
    current = next;
    const reachedJunction = openNeighbours(grid, current).length >= 3;
    if (reachedJunction || samePoint(current, maze.start) || samePoint(current, maze.exit)) return length + 1;
  }
  return grid.tiles.length;
}

/** The band one difficulty must fit. `Infinity` means "no upper limit". */
export interface TierBand {
  /** Shortest path from S to X, [lowest, highest]. */
  readonly shortest: readonly [number, number];
  readonly loops: readonly [number, number];
  /** How many dead ends. */
  readonly deadEnds: readonly [number, number];
  /** No dead end may be longer than this. */
  readonly longestDeadEnd: number;
  /** At least `count` dead ends must be at least `length` long (count 0: no such rule). */
  readonly longDeadEnds: { readonly length: number; readonly count: number };
  readonly baseEnemyCount: number;
  readonly vents: number;
}

/**
 * Easy: short, lots of loops, short dead ends (a wrong turn costs at most 16 steps).
 * Medium: longer, fewer ways round, long dead ends (wrong turns cost 20+ steps).
 * Hard (the Forge): the longest maze, nearly a tree, with several long dead ends.
 * Final (the Antechamber): medium length but open, because the trial (a
 * challenge or Lava Rush) brings the difficulty, and an open maze keeps both fair.
 */
export const TIER_BANDS: Readonly<Record<Difficulty, TierBand>> = {
  easy: {
    shortest: [40, 55],
    loops: [8, Infinity],
    deadEnds: [0, 6],
    longestDeadEnd: 8,
    longDeadEnds: { length: 0, count: 0 },
    baseEnemyCount: 2,
    vents: 2,
  },
  medium: {
    shortest: [56, 70],
    loops: [4, 7],
    deadEnds: [8, 12],
    longestDeadEnd: Infinity,
    longDeadEnds: { length: 10, count: 1 },
    baseEnemyCount: 3,
    vents: 3,
  },
  hard: {
    shortest: [72, 90],
    loops: [2, 4],
    deadEnds: [10, Infinity],
    longestDeadEnd: Infinity,
    longDeadEnds: { length: 12, count: 2 },
    baseEnemyCount: 3,
    vents: 4,
  },
  final: {
    shortest: [54, 66],
    loops: [8, Infinity],
    deadEnds: [0, 6],
    longestDeadEnd: Infinity,
    longDeadEnds: { length: 0, count: 0 },
    baseEnemyCount: 3,
    vents: 4,
  },
};

/** "40–55", or "8+" when there is no upper limit. */
function describeRange([low, high]: readonly [number, number]): string {
  return high === Infinity ? `${low}+` : `${low}–${high}`;
}

/**
 * What doesn't fit the maze's tier band (an empty list means it fits). A maze's open layout (the
 * extra-hunter openings as floor) is meant to be easier, so its loops and dead ends aren't held to
 * the band (Suryansh, 2026-12-23); its shortest path, base hunters and vents still are.
 */
export function tierBandProblems(maze: Maze, shape: MazeShape): string[] {
  const band = TIER_BANDS[maze.difficulty];
  const problems: string[] = [];
  const check = (what: string, value: number, range: readonly [number, number]): void => {
    if (value < range[0] || value > range[1]) {
      problems.push(`${what} is ${value}; the ${maze.difficulty} band is ${describeRange(range)}`);
    }
  };

  check('shortest path', maze.shortestPath, band.shortest);
  if (maze.layout === 'base') problems.push(...shapeProblems(maze, shape, band));
  if (maze.baseEnemyCount !== band.baseEnemyCount) {
    problems.push(`base hunters is ${maze.baseEnemyCount}; the ${maze.difficulty} band is ${band.baseEnemyCount}`);
  }
  if (maze.vents.length !== band.vents) {
    problems.push(`it has ${maze.vents.length} vents; the ${maze.difficulty} band is ${band.vents}`);
  }
  return problems;
}

/** The band's loops and dead ends. */
function shapeProblems(maze: Maze, shape: MazeShape, band: TierBand): string[] {
  const problems: string[] = [];
  const check = (what: string, value: number, range: readonly [number, number]): void => {
    if (value < range[0] || value > range[1]) {
      problems.push(`${what} is ${value}; the ${maze.difficulty} band is ${describeRange(range)}`);
    }
  };
  check('loop count', shape.loops, band.loops);
  check('dead-end count', shape.deadEnds.length, band.deadEnds);
  const longest = shape.deadEnds[0] ?? 0;
  if (longest > band.longestDeadEnd) {
    problems.push(`the longest dead end is ${longest}; the ${maze.difficulty} band allows ${band.longestDeadEnd}`);
  }
  const { length, count } = band.longDeadEnds;
  const longOnes = shape.deadEnds.filter((deadEnd) => deadEnd >= length).length;
  if (longOnes < count) {
    problems.push(`${longOnes} dead ends are ${length}+ long; the ${maze.difficulty} band needs ${count}`);
  }
  return problems;
}
