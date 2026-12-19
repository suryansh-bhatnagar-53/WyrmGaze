/**
 * Smooth movement from one tile to the next, shared by the hero and the hunters.
 *
 * The rules only ever stand on whole tiles, but a step takes several ticks.
 * A mover keeps the tile it is leaving (`from`), the tile it is entering
 * (`to`) and how far along it is (`progress`, 0 to 1). The game layer draws
 * it between the two; the rules use currentTile() and drawnPosition().
 */
import { samePoint, type Point } from './grid';

export interface Mover {
  from: Point;
  to: Point;
  /** 0 = standing on `from`, 1 = arrived on `to`. */
  progress: number;
}

export function createMover(at: Point): Mover {
  return { from: at, to: at, progress: 0 };
}

export function isMoving(mover: Mover): boolean {
  return !samePoint(mover.from, mover.to);
}

/**
 * The tile a mover counts as standing on: the one it is leaving until it is
 * more than halfway across, then the one it is entering. Lava, the exit and
 * the safe zone all use this.
 */
export function currentTile(mover: Mover): Point {
  return mover.progress < 0.5 ? mover.from : mover.to;
}

/** Where the mover is drawn, in tiles (fractions between two tiles). */
export function drawnPosition(mover: Mover): Point {
  return {
    x: mover.from.x + (mover.to.x - mover.from.x) * mover.progress,
    y: mover.from.y + (mover.to.y - mover.from.y) * mover.progress,
  };
}

/** Manhattan distance between two drawn positions, in tiles. */
export function distanceBetween(a: Mover, b: Mover): number {
  const pa = drawnPosition(a);
  const pb = drawnPosition(b);
  return Math.abs(pa.x - pb.x) + Math.abs(pa.y - pb.y);
}

/**
 * Moves along the current step by `tilesPerTick`. Returns true on the tick the
 * mover arrives. Any progress past 1 is kept as a head start on the next step,
 * so a held key walks at exactly one tile per step time on average.
 */
export function advance(mover: Mover, tilesPerTick: number): boolean {
  if (!isMoving(mover)) return false;
  mover.progress += tilesPerTick;
  if (mover.progress < 1) return false;
  mover.progress -= 1;
  mover.from = mover.to;
  return true;
}

/** Starts a step onto a neighbouring tile (keeping any head start). */
export function startStep(mover: Mover, to: Point): void {
  mover.to = to;
}

/** Stands still on `from`, dropping any head start. */
export function standStill(mover: Mover): void {
  mover.to = mover.from;
  mover.progress = 0;
}

/** Puts a mover straight onto a tile (used for respawning). */
export function placeAt(mover: Mover, at: Point): void {
  mover.from = at;
  mover.to = at;
  mover.progress = 0;
}
