/**
 * Breadth-first search (BFS) on the maze grid.
 *
 * BFS spreads out from its starting tiles like a ripple: first every tile 1
 * step away, then every tile 2 steps away, and so on. Because it goes ring by
 * ring, the first time it reaches a tile is always by a shortest route. The
 * game uses it for the shortest path and par, hunter detection and chasing,
 * the shout radius, the safe zone and fleeing from lava.
 */
import { indexOf, isInside, neighbours, type Grid, type Point } from './grid';

/** Distance value for a tile the search cannot reach. */
export const UNREACHABLE = -1;

/** Decides whether a mover may stand on a point (walls, lava, safe zone...). */
export type CanEnter = (point: Point) => boolean;

/**
 * The distance, in steps, from the nearest source to every tile.
 * Returns one number per tile (index = y × width + x), UNREACHABLE where the
 * search can't get to. Sources always get distance 0.
 */
export function distancesFrom(grid: Grid, sources: readonly Point[], canEnter: CanEnter): number[] {
  const distances: number[] = new Array<number>(grid.width * grid.height).fill(UNREACHABLE);
  const queue: Point[] = [];

  for (const source of sources) {
    if (!isInside(grid, source)) continue;
    const index = indexOf(grid, source);
    if (distances[index] === UNREACHABLE) {
      distances[index] = 0;
      queue.push(source);
    }
  }

  // A plain array with a moving head is a queue: we never remove from the
  // front, we just read past it. Simple, and fast enough for 29×15 grids.
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    if (!current) break;
    const currentDistance = distances[indexOf(grid, current)] ?? UNREACHABLE;

    for (const next of neighbours(grid, current)) {
      const nextIndex = indexOf(grid, next);
      if (distances[nextIndex] !== UNREACHABLE || !canEnter(next)) continue;
      distances[nextIndex] = currentDistance + 1;
      queue.push(next);
    }
  }

  return distances;
}

/** Reads one tile's distance from a distance map. */
export function distanceAt(grid: Grid, distances: readonly number[], point: Point): number {
  if (!isInside(grid, point)) return UNREACHABLE;
  return distances[indexOf(grid, point)] ?? UNREACHABLE;
}

/**
 * The next step from `from` towards the sources of a distance map: the first
 * neighbour (in DIRECTIONS order) that is exactly one step closer.
 * Returns null when `from` is unreachable or already at a source.
 */
export function nextStepToward(grid: Grid, distances: readonly number[], from: Point): Point | null {
  const here = distanceAt(grid, distances, from);
  if (here === UNREACHABLE || here === 0) return null;

  for (const next of neighbours(grid, from)) {
    if (distanceAt(grid, distances, next) === here - 1) return next;
  }
  return null;
}

/**
 * The route from the source of a distance map out to `to`, not including the
 * source itself and ending with `to`. Built by walking back from `to` towards
 * the source, then reversing. Returns null when `to` is unreachable.
 */
export function routeTo(grid: Grid, distances: readonly number[], to: Point): Point[] | null {
  if (distanceAt(grid, distances, to) === UNREACHABLE) return null;

  const backwards: Point[] = [];
  let current: Point | null = to;
  while (current && distanceAt(grid, distances, current) > 0) {
    backwards.push(current);
    current = nextStepToward(grid, distances, current);
  }
  return backwards.reverse();
}

/**
 * The nearest tile that passes `isGoal`, searching by BFS from `sources` and
 * stepping only onto tiles that pass `canEnter`. Sources are checked first.
 * BFS takes tiles off its queue ring by ring, and within a ring in the fixed
 * neighbour order (up, right, down, left), so the first goal it takes off is
 * the nearest one, and a tie always goes the same way.
 * Returns null when no reachable tile passes.
 */
export function nearestWhere(
  grid: Grid,
  sources: readonly Point[],
  canEnter: CanEnter,
  isGoal: (point: Point) => boolean,
): Point | null {
  const seen = new Array<boolean>(grid.width * grid.height).fill(false);
  const queue: Point[] = [];
  for (const source of sources) {
    if (!isInside(grid, source) || seen[indexOf(grid, source)]) continue;
    seen[indexOf(grid, source)] = true;
    queue.push(source);
  }

  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    if (!current) break;
    if (isGoal(current)) return current;
    for (const next of neighbours(grid, current)) {
      const nextIndex = indexOf(grid, next);
      if (seen[nextIndex] || !canEnter(next)) continue;
      seen[nextIndex] = true;
      queue.push(next);
    }
  }
  return null;
}

/** The shortest route from `from` to `to` (excluding `from`), or null if there is none. */
export function pathBetween(grid: Grid, from: Point, to: Point, canEnter: CanEnter): Point[] | null {
  return routeTo(grid, distancesFrom(grid, [from], canEnter), to);
}
