import { describe, expect, it } from 'vitest';
import {
  distanceAt,
  distancesFrom,
  nearestWhere,
  nextStepToward,
  pathBetween,
  UNREACHABLE,
} from '../../src/core/bfs';
import { parseGrid, tileAt, type Grid, type Point } from '../../src/core/grid';

const notWall =
  (grid: Grid) =>
  (point: Point): boolean =>
    tileAt(grid, point) !== 'wall';

describe('distancesFrom', () => {
  it('counts steps in an open room (equal to the Manhattan distance)', () => {
    const grid = parseGrid(['.....', '.....', '.....']);
    const distances = distancesFrom(grid, [{ x: 0, y: 0 }], notWall(grid));
    expect(distanceAt(grid, distances, { x: 4, y: 2 })).toBe(6);
    expect(distanceAt(grid, distances, { x: 0, y: 0 })).toBe(0);
  });

  it('goes around walls instead of through them', () => {
    // Straight across is 2 steps, but the wall forces the long way round: 6.
    const grid = parseGrid([
      '.....',
      '.###.',
      '.....',
    ]);
    const distances = distancesFrom(grid, [{ x: 2, y: 0 }], notWall(grid));
    expect(distanceAt(grid, distances, { x: 2, y: 2 })).toBe(6);
  });

  it('marks walls and sealed-off tiles as unreachable', () => {
    const grid = parseGrid(['..#..']);
    const distances = distancesFrom(grid, [{ x: 0, y: 0 }], notWall(grid));
    expect(distanceAt(grid, distances, { x: 2, y: 0 })).toBe(UNREACHABLE);
    expect(distanceAt(grid, distances, { x: 4, y: 0 })).toBe(UNREACHABLE);
  });

  it('measures from the nearest of several sources', () => {
    const grid = parseGrid(['.........']);
    const distances = distancesFrom(
      grid,
      [
        { x: 0, y: 0 },
        { x: 8, y: 0 },
      ],
      notWall(grid),
    );
    expect(distances).toEqual([0, 1, 2, 3, 4, 3, 2, 1, 0]);
  });
});

describe('nextStepToward and pathBetween', () => {
  const grid = parseGrid([
    '...',
    '.#.',
    '...',
  ]);

  it('steps one tile closer, breaking ties in the order up, right, down, left', () => {
    // From the bottom-left corner both "up" and "right" are one step closer to
    // the top-right corner; "up" comes first, every time.
    const distances = distancesFrom(grid, [{ x: 2, y: 0 }], notWall(grid));
    expect(nextStepToward(grid, distances, { x: 0, y: 2 })).toEqual({ x: 0, y: 1 });
  });

  it('returns null at the source or when unreachable', () => {
    const distances = distancesFrom(grid, [{ x: 2, y: 0 }], notWall(grid));
    expect(nextStepToward(grid, distances, { x: 2, y: 0 })).toBeNull();
    expect(nextStepToward(grid, distances, { x: 1, y: 1 })).toBeNull();
  });

  it('builds a shortest route that ends at the target and skips the start', () => {
    const route = pathBetween(grid, { x: 0, y: 0 }, { x: 2, y: 2 }, notWall(grid));
    expect(route).toHaveLength(4);
    expect(route?.[route.length - 1]).toEqual({ x: 2, y: 2 });
    expect(route?.[0]).not.toEqual({ x: 0, y: 0 });
  });

  it('returns null when there is no route', () => {
    const sealed = parseGrid(['.#.']);
    expect(pathBetween(sealed, { x: 0, y: 0 }, { x: 2, y: 0 }, notWall(sealed))).toBeNull();
  });
});

describe('nearestWhere', () => {
  const grid = parseGrid([
    '...',
    '...',
    '...',
  ]);
  const anywhere = (): boolean => true;

  it('returns a source that already passes', () => {
    expect(nearestWhere(grid, [{ x: 1, y: 1 }], anywhere, anywhere)).toEqual({ x: 1, y: 1 });
  });

  it('finds the nearest passing tile, ties going up, right, down, left', () => {
    const notCentre = (point: Point): boolean => point.x !== 1 || point.y !== 1;
    expect(nearestWhere(grid, [{ x: 1, y: 1 }], anywhere, notCentre)).toEqual({ x: 1, y: 0 });
    const onlyBottomRow = (point: Point): boolean => point.y === 2;
    expect(nearestWhere(grid, [{ x: 1, y: 1 }], anywhere, onlyBottomRow)).toEqual({ x: 1, y: 2 });
  });

  it('only steps onto tiles it may enter, and returns null when nothing passes', () => {
    const onlyCorner = (point: Point): boolean => point.x === 2 && point.y === 2;
    const notRightColumn = (point: Point): boolean => point.x !== 2;
    expect(nearestWhere(grid, [{ x: 0, y: 0 }], notRightColumn, onlyCorner)).toBeNull();
  });
});
