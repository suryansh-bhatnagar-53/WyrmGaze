import { describe, expect, it } from 'vitest';
import type { Terrain } from '../../src/core/grid';
import { layoutForHunters, loadMaze, loadOpenLayout, minimumFairTimeSec, validateMaze, type MazeDef } from '../../src/core/maze';
import { parFor } from '../../src/core/scoring';
import { MIN_SHORTEST_PATH } from '../../src/core/tuning';

// The real maze files are checked in tests/game/content.test.ts. This file
// tests the loader and the validator itself: every rule is broken on purpose
// in a small maze to prove it fires, and left alone in another to prove it
// stays quiet.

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

/** The validator's problems for a sample maze (land hunters unless told otherwise). */
function problemsFor(changes: Partial<MazeDef>, movesOn: Terrain = 'land'): string[] {
  return validateMaze(loadMaze(sampleDef(changes)), movesOn);
}

/** Copies the rows with some tiles changed: [x, y, character]. */
function withTiles(rows: readonly string[], changes: ReadonlyArray<readonly [number, number, string]>): string[] {
  const out = [...rows];
  for (const [x, y, char] of changes) {
    const row = out[y] ?? '';
    out[y] = row.slice(0, x) + char + row.slice(x + 1);
  }
  return out;
}

/** A 29 × 15 open room: walls round the edge, S at (1, 1), X at (27, 13). */
const ROOM = withTiles(
  Array.from({ length: 15 }, (_, y) => (y === 0 || y === 14 ? '#'.repeat(29) : `#${'.'.repeat(27)}#`)),
  [
    [1, 1, 'S'],
    [27, 13, 'X'],
  ],
);
const ROOM_SLOTS = [
  { id: 'a', x: 20, y: 7 },
  { id: 'b', x: 14, y: 10 },
];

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

  it('counts water as floor for the shortest path, and accepts a spawn slot on water', () => {
    const maze = loadMaze(sampleDef({ grid: ['#######', '#S.~.X#', '#######'], spawnSlots: [{ id: 'a', x: 3, y: 1 }, { id: 'b', x: 4, y: 1 }] }));
    expect(maze.shortestPath).toBe(4);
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
      /spawn slot 'b' .* not on a floor or water tile/,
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

describe('extra-hunter openings (the open layout)', () => {
  // A detour round a wall: S → X takes 6 steps; opening the wall at (3, 1) makes it 4.
  const DETOUR = ['#######', '#S.#.X#', '#.....#', '#######'];
  const DETOUR_SLOTS = [
    { id: 'a', x: 2, y: 2 },
    { id: 'b', x: 4, y: 2 },
  ];
  const detour = (openings: MazeDef['extraHunterOpenings']): MazeDef =>
    sampleDef({ grid: DETOUR, spawnSlots: DETOUR_SLOTS, extraHunterOpenings: openings });

  it('works out shortest path and par on the grid actually played', () => {
    const def = detour([{ x: 3, y: 1 }]);
    const base = loadMaze(def);
    const open = loadOpenLayout(def);
    expect([base.layout, base.shortestPath, base.par]).toEqual(['base', 6, 8]);
    expect([open?.layout, open?.shortestPath, open?.par]).toEqual(['open', 4, 5]);
    expect(base.openings).toEqual([{ x: 3, y: 1 }]);
    expect(open?.openings).toEqual([{ x: 3, y: 1 }]);
    // Only the opening changes; the time limit stays the file's.
    expect(open?.grid.tiles.filter((tile, i) => tile !== base.grid.tiles[i])).toEqual(['floor']);
    expect(open?.timeLimitSec).toBe(base.timeLimitSec);
  });

  it('has no open layout for a maze without openings, which is always played as written', () => {
    expect(loadOpenLayout(sampleDef())).toBeNull();
    expect(loadOpenLayout(detour([]))).toBeNull();
    expect(loadMaze(sampleDef()).openings).toEqual([]);
    expect(layoutForHunters(loadMaze(sampleDef()), 99)).toBe('base');
  });

  it('opens only with more hunters than the base count', () => {
    const maze = loadMaze(detour([{ x: 3, y: 1 }]));
    expect(maze.baseEnemyCount).toBe(1);
    expect(layoutForHunters(maze, 1)).toBe('base');
    expect(layoutForHunters(maze, 2)).toBe('open');
  });

  it.each([
    ['a floor tile', [{ x: 2, y: 1 }], /opening \(2, 1\) must be a wall tile/],
    ['a border tile', [{ x: 0, y: 1 }], /opening \(0, 1\) must be inside the border/],
    ['a tile outside the grid', [{ x: 9, y: 9 }], /opening \(9, 9\) must be inside the border/],
    ['the same tile twice', [{ x: 3, y: 1 }, { x: 3, y: 1 }], /opening \(3, 1\) is listed twice/],
    ['half a tile', [{ x: 2.5, y: 1 }], /opening \(2.5, 1\) must be whole numbers/],
  ])('rejects an opening on %s', (_label, openings, message) => {
    expect(() => loadMaze(detour(openings))).toThrow(message);
  });
});

describe('validateMaze: size and reachability', () => {
  it('wants every maze to be 29 × 15', () => {
    expect(problemsFor({})).toContainEqual(expect.stringMatching(/7 × 3 tiles; every maze must be 29 × 15/));
    expect(problemsFor({ grid: ROOM, spawnSlots: ROOM_SLOTS })).not.toContainEqual(expect.stringMatching(/29 × 15/));
  });

  it('flags an open tile that S can never reach (a sealed-off pocket)', () => {
    const pocket = withTiles(ROOM, [
      [4, 5, '#'],
      [6, 5, '#'],
      [5, 4, '#'],
      [5, 6, '#'],
    ]);
    expect(problemsFor({ grid: pocket, spawnSlots: ROOM_SLOTS })).toContainEqual(
      expect.stringMatching(/open tile at \(5, 5\) can't be reached from S/),
    );
    expect(problemsFor({ grid: ROOM, spawnSlots: ROOM_SLOTS })).not.toContainEqual(expect.stringMatching(/can't be reached/));
  });
});

describe('validateMaze: shortest path, verdicts and the timer', () => {
  it(`flags a shortest path under ${MIN_SHORTEST_PATH}`, () => {
    expect(problemsFor({})).toContainEqual(expect.stringMatching(/shortest path is 4/));
  });

  it('flags a verdict that grid parity makes impossible to walk', () => {
    // Shortest 20: +1 would need exactly 23 steps, an odd count (see scoring.ts).
    const twenty = ['#'.repeat(23), `#S${'.'.repeat(19)}X#`, '#'.repeat(23)];
    expect(problemsFor({ grid: twenty })).toContainEqual(expect.stringMatching(/verdict \+1 can never be walked/));
    const twentyOne = ['#'.repeat(24), `#S${'.'.repeat(20)}X#`, '#'.repeat(24)];
    expect(problemsFor({ grid: twentyOne })).not.toContainEqual(expect.stringMatching(/can never be walked/));
  });

  it('flags an unfair time limit', () => {
    expect(problemsFor({ timeLimitSec: 1 })).toContainEqual(expect.stringMatching(/under the fair minimum/));
    expect(problemsFor({ timeLimitSec: 30 })).not.toContainEqual(expect.stringMatching(/fair minimum/));
  });

  it('computes the fair minimum time: 1.5 × par × step time + 3 s per enemy', () => {
    // par 60, 4 hunters: 1.5 × 60 × 0.14 s + 3 × 4 s = 12.6 + 12 = 24.6 s
    expect(minimumFairTimeSec(60, 4)).toBeCloseTo(24.6);
  });
});

describe('validateMaze: spawn slots', () => {
  it('flags slots too close to the start, and slots inside the safe zone', () => {
    const problems = problemsFor({});
    expect(problems).toContainEqual(expect.stringMatching(/spawn slot 'a' is 2 steps from S/));
    expect(problems).toContainEqual(expect.stringMatching(/spawn slot 'a' is inside the safe zone/));
    const roomProblems = problemsFor({ grid: ROOM, spawnSlots: ROOM_SLOTS });
    expect(roomProblems).not.toContainEqual(expect.stringMatching(/steps from S|safe zone/));
  });

  it('flags a slot right next to the exit', () => {
    expect(problemsFor({})).toContainEqual(expect.stringMatching(/spawn slot 'b' is 1 steps from X/));
    expect(problemsFor({ grid: ROOM, spawnSlots: ROOM_SLOTS })).not.toContainEqual(expect.stringMatching(/from X/));
  });

  it('flags two slots with the same id, or on the same tile', () => {
    const sameId = problemsFor({ spawnSlots: [{ id: 'a', x: 3, y: 1 }, { id: 'a', x: 4, y: 1 }] });
    expect(sameId).toContainEqual(expect.stringMatching(/spawn slot id 'a' is used twice/));
    const sameTile = problemsFor({ spawnSlots: [{ id: 'a', x: 3, y: 1 }, { id: 'b', x: 3, y: 1 }] });
    expect(sameTile).toContainEqual(expect.stringMatching(/spawn slot 'b' shares the tile \(3, 1\)/));
  });

  it('wants land hunters on floor, and water and amphibious hunters on water', () => {
    const grid = ['#########', '#S..~..X#', '#########'];
    const slots = [{ id: 'a', x: 4, y: 1 }, { id: 'b', x: 5, y: 1 }];
    const land = problemsFor({ grid, spawnSlots: slots }, 'land');
    expect(land).toContainEqual(expect.stringMatching(/spawn slot 'a' is on water; land hunters need floor/));
    expect(land).not.toContainEqual(expect.stringMatching(/spawn slot 'b' is on/));

    for (const movesOn of ['water', 'amphibious'] as const) {
      const wet = problemsFor({ grid, spawnSlots: slots }, movesOn);
      expect(wet).toContainEqual(expect.stringContaining(`spawn slot 'b' is on floor; ${movesOn} hunters need water`));
      expect(wet).not.toContainEqual(expect.stringMatching(/spawn slot 'a' is on/));
    }
  });
});

describe('validateMaze: lava vents', () => {
  it('wants at least one vent, outside the safe zone', () => {
    expect(problemsFor({})).toContainEqual(expect.stringMatching(/has no lava vent/));
    const nearStart = withTiles(ROOM, [[2, 1, 'V']]);
    expect(problemsFor({ grid: nearStart, spawnSlots: ROOM_SLOTS })).toContainEqual(
      expect.stringMatching(/vent at \(2, 1\) is inside the safe zone/),
    );
  });

  it('flags a vent on a shortest route, but not one next to it or on a longer route', () => {
    // Shortest route: along the top (6 steps). The bottom way round is 10.
    const rows = ['#########', '#S.....X#', '#.#####.#', '#.......#', '#########'];
    const spawnSlots = [
      { id: 'a', x: 2, y: 1 },
      { id: 'b', x: 3, y: 1 },
    ];
    const onRoute = withTiles(rows, [[4, 1, 'V']]);
    expect(problemsFor({ grid: onRoute, spawnSlots })).toContainEqual(
      expect.stringMatching(/vent at \(4, 1\) is on a shortest route/),
    );

    const longerRoute = withTiles(rows, [[4, 3, 'V']]);
    expect(problemsFor({ grid: longerRoute, spawnSlots })).not.toContainEqual(expect.stringMatching(/shortest route/));

    // Next to the route: a one-tile side pocket below it.
    const besideRoute = ['#########', '#S.....X#', '####V####', '#########'];
    expect(problemsFor({ grid: besideRoute, spawnSlots })).not.toContainEqual(expect.stringMatching(/shortest route/));
  });
});

describe('validateMaze: water', () => {
  it('keeps water out of caves whose hunters move on land', () => {
    const river = ['#################', '#S.....~~~~~...X#', '#......~~~~~....#', '#################'];
    expect(problemsFor({ grid: river, spawnSlots: [{ id: 'a', x: 13, y: 2 }, { id: 'b', x: 12, y: 2 }] })).toContainEqual(
      expect.stringMatching(/has water at \(7, 1\), but it has land hunters/),
    );
  });
});

// The same water rules for both kinds of eel: water only, and amphibious (the
// real Cave Eel, which lives in and around the river).
describe.each(['amphibious', 'water'] as const)('validateMaze: water, with %s hunters', (movesOn) => {
  // A river across the middle (x 7–11, two tiles deep): 10 water tiles, every
  // route crosses it, and it stays more than 3 steps from S and from X.
  const RIVER = ['#################', '#S.....~~~~~...X#', '#......~~~~~....#', '#################'];
  const EELS = [
    { id: 'a', x: 9, y: 1 },
    { id: 'b', x: 10, y: 2 },
  ];
  const waterProblems = (problems: string[]): string[] => problems.filter((p) => /water|pool|cross/.test(p));

  it('passes a river that follows every rule', () => {
    expect(waterProblems(problemsFor({ grid: RIVER, spawnSlots: EELS }, movesOn))).toEqual([]);
  });

  it('wants water in the cave', () => {
    expect(problemsFor({}, movesOn)).toContainEqual(expect.stringContaining(`has no water, but it has ${movesOn} hunters`));
  });

  it('keeps the safe zone and the exit dry', () => {
    const wetStart = withTiles(RIVER, [[3, 1, '~']]);
    expect(problemsFor({ grid: wetStart, spawnSlots: EELS }, movesOn)).toContainEqual(
      expect.stringMatching(/water at \(3, 1\) is inside the safe zone/),
    );
    const wetExit = withTiles(RIVER, [[13, 1, '~']]);
    expect(problemsFor({ grid: wetExit, spawnSlots: EELS }, movesOn)).toContainEqual(
      expect.stringMatching(/water at \(13, 1\) is within 3 steps of X/),
    );
  });

  it('wants every eel in a pool of at least 10 tiles', () => {
    const puddle = withTiles(RIVER, [[5, 2, '~']]);
    const slots = [{ id: 'a', x: 9, y: 1 }, { id: 'b', x: 5, y: 2 }];
    expect(problemsFor({ grid: puddle, spawnSlots: slots }, movesOn)).toContainEqual(
      expect.stringMatching(/spawn slot 'b' is in a pool of 1 water tiles; it needs at least 10/),
    );
  });

  it('flags a dry way round: every route must cross the water', () => {
    const dryWay = ['#################', '#S.....~~~~~...X#', '#......~~~~~....#', '#...............#', '#################'];
    expect(problemsFor({ grid: dryWay, spawnSlots: EELS }, movesOn)).toContainEqual(
      expect.stringMatching(/X can be reached without crossing water/),
    );
  });
});
