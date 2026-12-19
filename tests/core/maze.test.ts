import { describe, expect, it } from 'vitest';
import enemies from '../../src/data/enemies.json';
import environments from '../../src/data/environments.json';
import mossyEntrance from '../../src/data/mazes/mossy-entrance.json';
import { loadMaze, minimumFairTimeSec, validateMaze, type MazeDef } from '../../src/core/maze';
import { parFor } from '../../src/core/scoring';
import { MIN_SHORTEST_PATH } from '../../src/core/tuning';

// Every maze file, found automatically, so mazes added in Milestone 3 are checked too.
const mazeFiles = import.meta.glob<MazeDef>('../../src/data/mazes/*.json', { eager: true, import: 'default' });

/** A valid small maze to break in different ways. */
function sampleDef(changes: Partial<MazeDef> = {}): MazeDef {
  return {
    id: 'sample',
    name: 'Sample',
    difficulty: 'easy',
    environmentId: 'mossy-entrance',
    timeLimitSec: 30,
    baseEnemyCount: 1,
    grid: ['#######', '#S...X#', '#######'],
    spawnSlots: [
      { id: 'a', x: 3, y: 1 },
      { id: 'b', x: 4, y: 1 },
    ],
    ...changes,
  };
}

describe('parFor', () => {
  it('adds 20% of the shortest path, rounded up', () => {
    expect(parFor(20)).toBe(24);
    expect(parFor(21)).toBe(26); // 0.2 × 21 = 4.2 -> 5
    expect(parFor(50)).toBe(60);
  });

  it('matches the written rule, shortest + ceil(0.2 × shortest), for every maze length up to 435', () => {
    // 435 = 29 × 15, the most tiles a maze can have.
    for (let shortest = 1; shortest <= 435; shortest++) {
      expect(parFor(shortest)).toBe(shortest + Math.ceil(0.2 * shortest));
    }
  });
});

describe('loadMaze', () => {
  it('finds S, X and the vents, and computes the shortest path and par with BFS', () => {
    const maze = loadMaze(
      sampleDef({
        grid: ['#######', '#S.V.X#', '#######'],
        spawnSlots: [
          { id: 'a', x: 2, y: 1 },
          { id: 'b', x: 4, y: 1 },
        ],
      }),
    );
    expect(maze.start).toEqual({ x: 1, y: 1 });
    expect(maze.exit).toEqual({ x: 5, y: 1 });
    expect(maze.vents).toEqual([{ x: 3, y: 1 }]);
    expect(maze.shortestPath).toBe(4); // vents count as floor
    expect(maze.par).toBe(5);
  });

  it.each([
    ['an unknown difficulty', { difficulty: 'nightmare' }, /unknown difficulty/],
    ['no S', { grid: ['#######', '#....X#', '#######'] }, /exactly one S, found 0/],
    ['two S', { grid: ['#######', '#S.S.X#', '#######'] }, /exactly one S, found 2/],
    ['no X', { grid: ['#######', '#S....#', '#######'] }, /exactly one X, found 0/],
    ['an unreachable X', { grid: ['#######', '#S.#.X#', '#######'] }, /cannot be reached/],
    ['uneven rows', { grid: ['#######', '#S...X#', '######'] }, /row 2 has 6 characters/],
    ['an unknown character', { grid: ['#######', '#S.?.X#', '#######'] }, /Unknown grid character/],
    ['the wrong number of spawn slots', { spawnSlots: [{ id: 'a', x: 3, y: 1 }] }, /needs 2 spawn slots/],
    [
      'a spawn slot in a wall',
      {
        spawnSlots: [
          { id: 'a', x: 3, y: 1 },
          { id: 'b', x: 3, y: 0 },
        ],
      },
      /spawn slot 'b' .* not on a floor tile/,
    ],
    ['no time', { timeLimitSec: 0 }, /timeLimitSec/],
    ['no enemies', { baseEnemyCount: 0 }, /baseEnemyCount/],
  ])('rejects a maze with %s', (_label, changes: Partial<MazeDef>, message) => {
    expect(() => loadMaze(sampleDef(changes))).toThrow(message);
  });

  it('names the maze in its error messages', () => {
    expect(() => loadMaze(sampleDef({ id: 'broken-cave', difficulty: '?' }))).toThrow(/Maze 'broken-cave'/);
  });
});

describe('validateMaze', () => {
  it(`flags a shortest path under ${MIN_SHORTEST_PATH}`, () => {
    expect(validateMaze(loadMaze(sampleDef()))).toContainEqual(expect.stringMatching(/shortest path is 4/));
  });

  it('flags spawn slots too close to the start', () => {
    expect(validateMaze(loadMaze(sampleDef()))).toContainEqual(expect.stringMatching(/spawn slot 'a' is 2 steps/));
  });

  it('flags an unfair time limit', () => {
    expect(validateMaze(loadMaze(sampleDef({ timeLimitSec: 1 })))).toContainEqual(
      expect.stringMatching(/under the fair minimum/),
    );
  });

  it('computes the fair minimum time: 1.5 × par × step time + 3 s per enemy', () => {
    // par 60, 4 hunters: 1.5 × 60 × 0.14 s + 3 × 4 s = 12.6 + 12 = 24.6 s
    expect(minimumFairTimeSec(60, 4)).toBeCloseTo(24.6);
  });
});

describe.each(Object.entries(mazeFiles))('maze file %s', (_path, def) => {
  const maze = loadMaze(def);

  it('passes every validator rule (reachable, long enough, fair at max hunters, spawns far enough)', () => {
    expect(validateMaze(maze)).toEqual([]);
  });

  it('uses an environment that exists, whose enemy type exists', () => {
    const environment = environments.find((e) => e.id === maze.environmentId);
    expect(environment).toBeDefined();
    expect(enemies.find((e) => e.id === environment?.enemyTypeId)).toBeDefined();
  });
});

describe('Mossy Entrance', () => {
  const maze = loadMaze(mossyEntrance);

  it('matches its design targets', () => {
    expect(maze.grid.width).toBe(29);
    expect(maze.grid.height).toBe(15);
    expect(maze.baseEnemyCount).toBe(2);
    expect(maze.spawnSlots).toHaveLength(4);
    // About 45-60 steps: long enough for a chase, short enough for an opening maze.
    expect(maze.shortestPath).toBeGreaterThanOrEqual(45);
    expect(maze.shortestPath).toBeLessThanOrEqual(60);
    expect(maze.vents.length).toBeGreaterThan(0);
  });

  it('is fair even with the most hunters it can have (4)', () => {
    expect(maze.timeLimitSec).toBeGreaterThanOrEqual(minimumFairTimeSec(maze.par, 4));
  });
});

describe('enemy types', () => {
  it.each(enemies)('$name can always be outrun, and its radii make sense', (enemy) => {
    expect(enemy.chaseCapPct).toBeLessThan(100);
    expect(enemy.chaseCapPct).toBeGreaterThanOrEqual(enemy.chaseStartPct);
    expect(enemy.chaseRampPerSec).toBeGreaterThan(0);
    expect(enemy.detectRadius).toBeGreaterThan(0);
    expect(enemy.shoutRadius).toBeGreaterThanOrEqual(enemy.detectRadius);
  });
});
