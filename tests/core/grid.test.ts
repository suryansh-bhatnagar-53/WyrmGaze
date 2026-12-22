import { describe, expect, it } from 'vitest';
import {
  canStandOn,
  findTiles,
  neighbours,
  opposite,
  parseGrid,
  stepFrom,
  tileAt,
  type Terrain,
  type Tile,
} from '../../src/core/grid';

describe('parseGrid', () => {
  it('reads every tile character and the size', () => {
    const grid = parseGrid(['#S.', 'XV~']);
    expect(grid.width).toBe(3);
    expect(grid.height).toBe(2);
    expect(grid.tiles).toEqual(['wall', 'start', 'floor', 'exit', 'vent', 'water']);
  });

  it('rejects rows of different lengths', () => {
    expect(() => parseGrid(['###', '##'])).toThrow(/row 1 has 2 characters/);
  });

  it('rejects unknown characters', () => {
    expect(() => parseGrid(['#?#'])).toThrow(/Unknown grid character '\?' at \(1, 0\)/);
  });

  it('rejects an empty grid', () => {
    expect(() => parseGrid([])).toThrow(/empty/);
  });
});

describe('grid helpers', () => {
  const grid = parseGrid(['###', '#S.', '###']);

  it('treats anything outside the grid as wall', () => {
    expect(tileAt(grid, { x: -1, y: 0 })).toBe('wall');
    expect(tileAt(grid, { x: 3, y: 1 })).toBe('wall');
    expect(tileAt(grid, { x: 1, y: 1 })).toBe('start');
  });

  it('lists neighbours in the fixed order up, right, down, left', () => {
    expect(neighbours(grid, { x: 1, y: 1 })).toEqual([
      { x: 1, y: 0 },
      { x: 2, y: 1 },
      { x: 1, y: 2 },
      { x: 0, y: 1 },
    ]);
  });

  it('leaves out neighbours outside the grid', () => {
    expect(neighbours(grid, { x: 0, y: 0 })).toEqual([
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ]);
  });

  it('steps and reverses directions', () => {
    expect(stepFrom({ x: 5, y: 5 }, 'up')).toEqual({ x: 5, y: 4 });
    expect(stepFrom({ x: 5, y: 5 }, 'left')).toEqual({ x: 4, y: 5 });
    expect(opposite('up')).toBe('down');
    expect(opposite('right')).toBe('left');
  });

  it('finds tiles in reading order', () => {
    expect(findTiles(parseGrid(['V.V', '.V.']), 'vent')).toEqual([
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 1, y: 1 },
    ]);
  });

  it('says which tiles each kind of hunter may stand on', () => {
    const tiles = ['wall', 'floor', 'start', 'exit', 'vent', 'water'] as const;
    const standable = (terrain: Terrain): Tile[] => tiles.filter((tile) => canStandOn(tile, terrain));
    expect(standable('land')).toEqual(['floor', 'start', 'exit', 'vent', 'water']);
    expect(standable('water')).toEqual(['water']);
    expect(standable('amphibious')).toEqual(['floor', 'start', 'exit', 'vent', 'water']);
  });
});
