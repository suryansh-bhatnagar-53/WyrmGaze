/**
 * Lava: when the maze timer reaches 0, every vent (V) opens, then the lava
 * spreads one ring at a time by flood fill. Each ring, every tile touching
 * lava catches, so the front moves one tile along every corridor at once.
 *
 * Two rules from the decisions log:
 * - Walls stop lava, and so does the exit: the exit tile never becomes lava,
 *   so a race to the exit can always be won.
 * - Nothing ever stands on lava: anything on a tile that catches burns
 *   (checked in mazeSim.ts).
 */
import { distancesFrom, UNREACHABLE } from './bfs';
import { indexOf, neighbours, pointAt, tileAt, type Grid, type Point } from './grid';
import { LAVA_SPREAD_MS, msToTicks } from './tuning';

/** 400 ms = exactly 24 ticks. Whole ticks, so the rhythm never drifts. */
export const LAVA_SPREAD_TICKS = msToTicks(LAVA_SPREAD_MS);

export interface Lava {
  started: boolean;
  /** One flag per tile (index = y × width + x). */
  tiles: boolean[];
  /** Ticks between rings: LAVA_SPREAD_TICKS, unless a final trial sets its own (Lava Rush). */
  spreadTicks: number;
  /** Counts down to the next ring. */
  ticksToNextRing: number;
  /**
   * BFS steps from the nearest lava to every tile lava could still reach.
   * Hunters use it to flee. UNREACHABLE everywhere before the lava starts.
   */
  distance: number[];
}

export function createLava(grid: Grid, spreadTicks: number = LAVA_SPREAD_TICKS): Lava {
  const size = grid.width * grid.height;
  return {
    started: false,
    tiles: new Array<boolean>(size).fill(false),
    spreadTicks,
    ticksToNextRing: spreadTicks,
    distance: new Array<number>(size).fill(UNREACHABLE),
  };
}

/** Lava can flow onto every tile except walls and the exit. */
export function canLavaEnter(grid: Grid, point: Point): boolean {
  const tile = tileAt(grid, point);
  return tile !== 'wall' && tile !== 'exit';
}

export function isLava(lava: Lava, grid: Grid, point: Point): boolean {
  return lava.tiles[indexOf(grid, point)] ?? false;
}

/** Opens every vent. Returns the tiles that just became lava. */
export function openVents(lava: Lava, grid: Grid, vents: readonly Point[]): Point[] {
  lava.started = true;
  lava.ticksToNextRing = lava.spreadTicks;
  const lit = vents.filter((vent) => canLavaEnter(grid, vent));
  for (const vent of lit) lava.tiles[indexOf(grid, vent)] = true;
  updateDistance(lava, grid);
  return lit;
}

/** Spreads one ring: every tile next to lava that lava can enter catches. */
export function spreadOnce(lava: Lava, grid: Grid): Point[] {
  // Collect the whole ring first, then light it, so a ring is only one tile deep.
  // A Set holds each tile index once even if it touches lava on two sides.
  const catching = new Set<number>();
  lava.tiles.forEach((isLit, index) => {
    if (!isLit) return;
    for (const next of neighbours(grid, pointAt(grid, index))) {
      const nextIndex = indexOf(grid, next);
      if (!lava.tiles[nextIndex] && canLavaEnter(grid, next)) catching.add(nextIndex);
    }
  });
  for (const index of catching) lava.tiles[index] = true;
  if (catching.size > 0) updateDistance(lava, grid);
  return [...catching].map((index) => pointAt(grid, index));
}

/** Call once per tick. Returns the tiles that caught this tick (usually none). */
export function updateLava(lava: Lava, grid: Grid): Point[] {
  if (!lava.started) return [];
  lava.ticksToNextRing -= 1;
  if (lava.ticksToNextRing > 0) return [];
  lava.ticksToNextRing = lava.spreadTicks;
  return spreadOnce(lava, grid);
}

function updateDistance(lava: Lava, grid: Grid): void {
  const sources = lava.tiles.flatMap((isLit, index) => (isLit ? [pointAt(grid, index)] : []));
  lava.distance = distancesFrom(grid, sources, (point) => canLavaEnter(grid, point));
}
