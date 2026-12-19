import { describe, expect, it } from 'vitest';
import { distanceAt } from '../../src/core/bfs';
import { parseGrid } from '../../src/core/grid';
import { createLava, isLava, LAVA_SPREAD_TICKS, openVents, spreadOnce, updateLava } from '../../src/core/lava';

describe('lava', () => {
  it('does nothing until the vents open', () => {
    const grid = parseGrid(['V....']);
    const lava = createLava(grid);
    for (let i = 0; i < 100; i++) expect(updateLava(lava, grid)).toEqual([]);
    expect(isLava(lava, grid, { x: 0, y: 0 })).toBe(false);
  });

  it('opens every vent at once', () => {
    const grid = parseGrid(['V...V']);
    const lava = createLava(grid);
    expect(openVents(lava, grid, [{ x: 0, y: 0 }, { x: 4, y: 0 }])).toHaveLength(2);
    expect(isLava(lava, grid, { x: 0, y: 0 })).toBe(true);
    expect(isLava(lava, grid, { x: 4, y: 0 })).toBe(true);
    expect(isLava(lava, grid, { x: 2, y: 0 })).toBe(false);
  });

  it('spreads exactly one ring at a time: every tile touching lava, no further', () => {
    const grid = parseGrid([
      '.....',
      '..V..',
      '.....',
    ]);
    const lava = createLava(grid);
    openVents(lava, grid, [{ x: 2, y: 1 }]);
    const ring = spreadOnce(lava, grid);
    expect(ring).toHaveLength(4); // up, right, down, left of the vent
    expect(isLava(lava, grid, { x: 1, y: 0 })).toBe(false); // diagonal: next ring
    spreadOnce(lava, grid);
    expect(isLava(lava, grid, { x: 1, y: 0 })).toBe(true);
  });

  it('is stopped by walls', () => {
    const grid = parseGrid(['V.#..']);
    const lava = createLava(grid);
    openVents(lava, grid, [{ x: 0, y: 0 }]);
    for (let i = 0; i < 10; i++) spreadOnce(lava, grid);
    expect(isLava(lava, grid, { x: 1, y: 0 })).toBe(true);
    expect(isLava(lava, grid, { x: 3, y: 0 })).toBe(false);
  });

  it('never covers the exit, even when it surrounds it', () => {
    const grid = parseGrid([
      'V....',
      '..X..',
      '.....',
    ]);
    const lava = createLava(grid);
    openVents(lava, grid, [{ x: 0, y: 0 }]);
    for (let i = 0; i < 20; i++) spreadOnce(lava, grid);
    expect(isLava(lava, grid, { x: 2, y: 1 })).toBe(false);
    expect(isLava(lava, grid, { x: 4, y: 2 })).toBe(true); // everything else is covered
  });

  it(`spreads one ring every ${LAVA_SPREAD_TICKS} ticks (400 ms)`, () => {
    const grid = parseGrid(['V.........']);
    const lava = createLava(grid);
    openVents(lava, grid, [{ x: 0, y: 0 }]);
    for (let i = 1; i < LAVA_SPREAD_TICKS; i++) expect(updateLava(lava, grid)).toEqual([]);
    expect(updateLava(lava, grid)).toEqual([{ x: 1, y: 0 }]);
    for (let i = 1; i < LAVA_SPREAD_TICKS; i++) updateLava(lava, grid);
    expect(updateLava(lava, grid)).toEqual([{ x: 2, y: 0 }]);
  });

  it('keeps a BFS distance map from the lava for fleeing hunters', () => {
    const grid = parseGrid(['V.#.', '....']);
    const lava = createLava(grid);
    openVents(lava, grid, [{ x: 0, y: 0 }]);
    expect(distanceAt(grid, lava.distance, { x: 1, y: 0 })).toBe(1);
    expect(distanceAt(grid, lava.distance, { x: 3, y: 0 })).toBe(5); // around the wall
  });
});
