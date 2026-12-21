import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, loadMaze, type Maze, type MazeDef } from '../../src/core/maze';
import { measureShape, TIER_BANDS, tierBandProblems } from '../../src/core/mazeShape';
import { MIN_SHORTEST_PATH } from '../../src/core/tuning';

/** A small test maze, with its two spawn slots on the first floor tiles of row 1. */
function mazeFrom(grid: string[], changes: Partial<MazeDef> = {}): Maze {
  const firstFloor = grid[1]?.indexOf('.') ?? -1;
  return loadMaze({
    id: 'shape',
    name: 'Shape',
    difficulty: 'easy',
    environmentId: 'test',
    timeLimitSec: 60,
    baseEnemyCount: 1,
    grid,
    spawnSlots: [
      { id: 'a', x: firstFloor, y: 1 },
      { id: 'b', x: firstFloor + 1, y: 1 },
    ],
    ...changes,
  });
}

describe('measureShape', () => {
  it('a plain corridor has no loops and no dead ends (S and X at its ends are not dead ends)', () => {
    expect(measureShape(mazeFrom(['#######', '#S...X#', '#######']))).toEqual({ loops: 0, deadEnds: [] });
  });

  it('counts a loop: 12 open tiles joined by 12 lines make one way round', () => {
    const ring = ['#######', '#S...X#', '#.###.#', '#.....#', '#######'];
    expect(measureShape(mazeFrom(ring))).toEqual({ loops: 1, deadEnds: [] });
  });

  it('measures each dead end from its tip back to its junction, longest first', () => {
    // A branch of 2 below (3,1) and a branch of 1 below (5,1).
    const branches = ['#########', '#S.....X#', '###.#.###', '###.#####', '#########'];
    expect(measureShape(mazeFrom(branches))).toEqual({ loops: 0, deadEnds: [2, 1] });
  });

  it('counts vents and water as open tiles', () => {
    const wet = ['#########', '#S.....X#', '###~#V###', '#########'];
    expect(measureShape(mazeFrom(wet))).toEqual({ loops: 0, deadEnds: [1, 1] });
  });
});

describe('tier bands', () => {
  it('have a band for every difficulty, every one long enough for every verdict', () => {
    for (const difficulty of DIFFICULTIES) {
      expect(TIER_BANDS[difficulty].shortest[0]).toBeGreaterThanOrEqual(MIN_SHORTEST_PATH);
    }
  });

  it('match the plan: Easy 2 hunters, the rest 3 (the Forge too, so Chapter 1 stays easy)', () => {
    expect(TIER_BANDS.easy.baseEnemyCount).toBe(2);
    expect(TIER_BANDS.medium.baseEnemyCount).toBe(3);
    expect(TIER_BANDS.hard.baseEnemyCount).toBe(3);
    expect(TIER_BANDS.final.baseEnemyCount).toBe(3);
  });

  it('flag every way a maze can miss its band', () => {
    const maze = mazeFrom(['#########', '#S.....X#', '###.#.###', '###.#####', '#########'], { difficulty: 'medium' });
    const problems = tierBandProblems(maze, measureShape(maze));
    expect(problems).toEqual([
      'shortest path is 6; the medium band is 56–70',
      'loop count is 0; the medium band is 4–7',
      'dead-end count is 2; the medium band is 8–12',
      '0 dead ends are 10+ long; the medium band needs 1',
      'base hunters is 1; the medium band is 3',
      'it has 0 vents; the medium band is 3',
    ]);
  });

  it("flags an Easy maze whose longest dead end is over 8, and writes open-ended bands as 'n+'", () => {
    const longArm = ['#'.repeat(13), '#S.........X#', '##.##########', '##.##########', '##.##########', '##.##########',
      '##.##########', '##.##########', '##.##########', '##.##########', '##.##########', '#'.repeat(13)];
    const maze = mazeFrom(longArm);
    const problems = tierBandProblems(maze, measureShape(maze));
    expect(problems).toContain('the longest dead end is 9; the easy band allows 8');
    expect(problems).toContain('loop count is 0; the easy band is 8+');
  });
});
