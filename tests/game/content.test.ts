import { describe, expect, it } from 'vitest';
import { distanceAt } from '../../src/core/bfs';
import { checkChallengeDef } from '../../src/core/challenge';
import { tileAt, type Point } from '../../src/core/grid';
import { layoutForHunters, minimumFairTimeSec, validateMaze, type MazeDef } from '../../src/core/maze';
import { measureShape, tierBandProblems } from '../../src/core/mazeShape';
import { createRandom } from '../../src/core/random';
import { planRunOrder, startRun } from '../../src/core/run';
import { MVP_CHALLENGES } from '../../src/core/runShape';
import { finalTrialProblems } from '../../src/core/trials/trialValidator';
import { MAX_CHASE_MS, TIME_LIMIT_SLACK } from '../../src/core/tuning';
import {
  allChallenges,
  allEnemyTypes,
  allEnvironments,
  allMazes,
  allOpenLayouts,
  caveFor,
  challengeById,
  mazeById,
  mazeLayoutById,
  mazePool,
  playedMaze,
} from '../../src/game/content';

// The real content: every maze, cave and enemy type in src/data/.
const mazeFiles = import.meta.glob<MazeDef>('../../src/data/mazes/*.json', { eager: true, import: 'default' });

describe.each(allMazes().map((maze) => [maze.name, maze] as const))('%s', (_name, maze) => {
  it('passes every validator rule', () => {
    const problems = validateMaze(maze, caveFor(maze).enemyType.movesOn);
    // The message lists the problems, so a failing maze says what to fix.
    expect(problems, `${maze.id}:\n  ${problems.join('\n  ')}`).toEqual([]);
  });

  it(`has the starting time limit: the fair minimum at the most hunters × ${TIME_LIMIT_SLACK}, rounded up to 5 s`, () => {
    const fair = minimumFairTimeSec(maze.par, 2 * maze.baseEnemyCount);
    expect(maze.timeLimitSec).toBe(Math.ceil((fair * TIME_LIMIT_SLACK) / 5) * 5);
  });

  it.runIf(maze.difficulty === 'final')('is winnable under Lava Rush and every challenge (trial validator)', () => {
    const problems = finalTrialProblems(maze, caveFor(maze).enemyType, challengeById);
    expect(problems, `${maze.id}:\n  ${problems.join('\n  ')}`).toEqual([]);
  });
});

describe("the Obsidian Forge's open layout (Suryansh, 2026-12-23: five cooled lava pits when the Wyrm sends more than 3 hunters)", () => {
  const base = mazeById('obsidian-forge');
  const open = mazeLayoutById('obsidian-forge', 'open');

  it('is the only open layout, and opens exactly the five pits', () => {
    expect(allOpenLayouts().map((maze) => maze.id)).toEqual(['obsidian-forge']);
    expect(open.layout).toBe('open');
    expect(base.layout).toBe('base');
    expect(open.openings).toEqual([
      { x: 5, y: 4 },
      { x: 16, y: 9 },
      { x: 20, y: 11 },
      { x: 25, y: 6 },
      { x: 26, y: 2 },
    ]);
    // Walls in the base layout, floor in the open one; every other tile the same.
    for (const point of open.openings) {
      expect(tileAt(base.grid, point), `(${point.x}, ${point.y})`).toBe('wall');
      expect(tileAt(open.grid, point), `(${point.x}, ${point.y})`).toBe('floor');
    }
    const changed = open.grid.tiles.filter((tile, index) => tile !== base.grid.tiles[index]);
    expect(changed).toHaveLength(5);
  });

  it('passes every validator rule but the loops and dead-ends band (it is meant to be easier)', () => {
    const problems = validateMaze(open, caveFor(open).enemyType.movesOn);
    expect(problems, `obsidian-forge (open):\n  ${problems.join('\n  ')}`).toEqual([]);
    // Held to the band, it would break it: that's why the band's shape rules are left out.
    expect(tierBandProblems({ ...open, layout: 'base' }, measureShape(open))).toEqual([
      'loop count is 8; the hard band is 2–4',
      '1 dead ends are 12+ long; the hard band needs 2',
    ]);
  });

  it("matches Claude chat's measurements: shortest 82 (par 99), loops 3 → 8, longest dead end 22 → 12, no vent on a route", () => {
    expect([base.shortestPath, base.par, open.shortestPath, open.par]).toEqual([82, 99, 82, 99]);
    const [baseShape, openShape] = [measureShape(base), measureShape(open)];
    expect([baseShape.loops, openShape.loops]).toEqual([3, 8]);
    expect([baseShape.deadEnds[0], openShape.deadEnds[0]]).toEqual([22, 12]);
    // Measured here too: 11 dead ends (13 in the base layout), the long 22 and one 12 gone.
    expect(baseShape.deadEnds).toEqual([22, 12, 6, 6, 4, 4, 4, 4, 2, 2, 2, 2, 2]);
    expect(openShape.deadEnds).toEqual([12, 6, 4, 4, 2, 2, 2, 2, 2, 2, 1]);
    const onARoute = (point: Point): boolean =>
      distanceAt(open.grid, open.distanceFromStart, point) + distanceAt(open.grid, open.distanceFromExit, point) === open.shortestPath;
    expect(open.vents.filter(onARoute)).toEqual([]);
  });

  it('keeps the 95 s time limit, which the 2.4 rule gives its own par too', () => {
    expect(open.timeLimitSec).toBe(95);
    const fair = minimumFairTimeSec(open.par, 2 * open.baseEnemyCount);
    expect(Math.ceil((fair * TIME_LIMIT_SLACK) / 5) * 5).toBe(95);
  });

  it('is played with 4–6 hunters; the base layout with 1–3 (as the Forge starts, from its active hunters)', () => {
    for (const hunters of [1, 2, 3]) expect(layoutForHunters(base, hunters)).toBe('base');
    for (const hunters of [4, 5, 6]) expect(layoutForHunters(base, hunters)).toBe('open');
    expect(playedMaze('obsidian-forge', 3)).toEqual({ maze: open, hunters: 6 });
    expect(playedMaze('obsidian-forge', 1).maze).toBe(open);
    expect(playedMaze('obsidian-forge', 0)).toEqual({ maze: base, hunters: 3 });
    // Every other maze has one layout, whatever the Wyrm sends.
    for (const maze of allMazes().filter((candidate) => candidate.id !== 'obsidian-forge')) {
      expect(playedMaze(maze.id, maze.baseEnemyCount).maze).toBe(maze);
    }
  });
});

describe('the maze pool', () => {
  it('names every file after its maze id', () => {
    for (const [path, def] of Object.entries(mazeFiles)) expect(path).toMatch(new RegExp(`/${def.id}\\.json$`));
  });

  it('has 3 Easy and 3 Medium caves, the Forge (hard) and the Antechamber (final)', () => {
    const ids = (difficulty: string): string[] => mazePool().filter((m) => m.difficulty === difficulty).map((m) => m.id);
    expect(ids('easy')).toEqual(['bone-hollow', 'fungal-grotto', 'mossy-entrance']);
    expect(ids('medium')).toEqual(['crystal-veins', 'flooded-tunnels', 'kobold-mines']);
    expect(ids('hard')).toEqual(['obsidian-forge']);
    expect(ids('final')).toEqual(['wyrms-antechamber']);
  });

  it('gives every cave its own environment, and every environment its own enemy type', () => {
    const environmentIds = allMazes().map((maze) => maze.environmentId);
    expect(new Set(environmentIds).size).toBe(8);
    expect(environmentIds.sort()).toEqual(allEnvironments().map((e) => e.id).sort());
    const enemyIds = allEnvironments().map((e) => e.enemyTypeId);
    expect(new Set(enemyIds).size).toBe(8);
    expect(enemyIds.sort()).toEqual(allEnemyTypes().map((e) => e.id).sort());
  });
});

describe('a run from the real pool', () => {
  const runs = Array.from({ length: 300 }, (_, i) => planRunOrder(mazePool(), createRandom(i + 1)));

  it('always plans Easy, Easy, Medium, Medium, the Forge, the Antechamber, with no cave twice', () => {
    for (const order of runs) {
      expect(order).not.toBeNull();
      if (!order) continue;
      expect(order.map((id) => mazeById(id).difficulty)).toEqual(['easy', 'easy', 'medium', 'medium', 'hard', 'final']);
      expect(new Set(order).size).toBe(6);
    }
  });

  it('uses every cave in some run', () => {
    const seen = new Set(runs.flatMap((order) => order ?? []));
    expect([...seen].sort()).toEqual(allMazes().map((maze) => maze.id));
  });

  it('keeps every seed as it was before Milestone 4 drew a challenge (?seed= hand tests still replay)', () => {
    // Recorded with the Milestone 3 code: order, maze seeds and coin for three seeds.
    const before = [
      { seed: 2, order: ['fungal-grotto', 'bone-hollow', 'kobold-mines', 'flooded-tunnels'], mazeSeeds: [3759333106, 2709408572, 2144054433, 1534354113, 3356898788, 489762524], coin: 'lavaRush' },
      { seed: 4, order: ['fungal-grotto', 'bone-hollow', 'flooded-tunnels', 'kobold-mines'], mazeSeeds: [1005010505, 2183977358, 332393912, 4182705099, 2671630626, 2967029764], coin: 'lavaRush' },
      { seed: 2024, order: ['bone-hollow', 'fungal-grotto', 'crystal-veins', 'kobold-mines'], mazeSeeds: [2228833735, 2858743617, 1547667217, 681987076, 1976513794, 3015992855], coin: 'lavaRush' },
    ];
    for (const old of before) {
      const random = createRandom(old.seed);
      const run = startRun(old.seed, planRunOrder(mazePool(), random) ?? [], random);
      expect(run.order, `seed ${old.seed}`).toEqual([...old.order, 'obsidian-forge', 'wyrms-antechamber']);
      expect(run.mazeSeeds, `seed ${old.seed}`).toEqual(old.mazeSeeds);
      expect(run.coin, `seed ${old.seed}`).toBe(old.coin);
    }
  });
});

describe('challenges', () => {
  it('has exactly the Chapter 1 challenges, each in the MVP, with its name and description', () => {
    expect(allChallenges().map((c) => c.id)).toEqual([...MVP_CHALLENGES]);
    for (const challenge of allChallenges()) {
      expect(challenge.inMvp).toBe(true);
      expect(challenge.name.length).toBeGreaterThan(0);
      expect(challenge.description.length).toBeGreaterThan(0);
    }
  });

  it('keeps the numbers Suryansh decided (Decisions log, 2026-12-22)', () => {
    expect(challengeById('the-gaze').params).toEqual({ firstWarningMs: 7000, warningMs: 1000, openMs: 2000, cycleMs: 10000 });
    expect(challengeById('lights-out').params).toMatchObject({ ambient: 0.03, exitGlowTiles: 2 });
    // The detour band: Suryansh, 2026-12-23.
    expect(challengeById('sealed-gate').params).toEqual({ runes: 2, minRuneDistance: 12, minDetour: 20, maxDetour: 60 });
  });

  it('refuses a broken entry with a clear message', () => {
    expect(() => checkChallengeDef({ id: 'the-stare', name: 'x', description: 'x', params: {}, inMvp: true })).toThrow(/unknown id/);
    expect(() => checkChallengeDef({ id: 'the-gaze', name: 'x', description: 'x', params: { openMs: '2' }, inMvp: true })).toThrow(/must be a number/);
  });
});

describe('enemy types', () => {
  it.each(allEnemyTypes())('$name can always be outrun, and its numbers make sense', (enemy) => {
    expect(enemy.chaseCapPct).toBeLessThan(100);
    expect(enemy.chaseCapPct).toBeGreaterThanOrEqual(enemy.chaseStartPct);
    expect(enemy.chaseRampPerSec).toBeGreaterThan(0);
    // The ramp reaches the cap within one chase (before stamina runs out).
    expect(enemy.chaseStartPct + (enemy.chaseRampPerSec * MAX_CHASE_MS) / 1000).toBeGreaterThanOrEqual(enemy.chaseCapPct);
    expect(enemy.detectRadius).toBeGreaterThan(0);
    expect(enemy.shoutRadius).toBeGreaterThanOrEqual(enemy.detectRadius);
    expect(enemy.ability).toBeNull(); // abilities: decided after Milestone 4
  });

  it('only the Cave Eel leaves dry land, and it is amphibious', () => {
    const notLand = allEnemyTypes().filter((e) => e.movesOn !== 'land');
    expect(notLand.map((e) => [e.id, e.movesOn])).toEqual([['cave-eel', 'amphibious']]);
  });

  it('keeps the Cave Bat as tuned in Milestone 1 (75% → 85% at +2%/s)', () => {
    const bat = allEnemyTypes().find((e) => e.id === 'cave-bat');
    expect(bat).toMatchObject({ wanderStepMs: 280, chaseStartPct: 75, chaseCapPct: 85, chaseRampPerSec: 2, detectRadius: 5, shoutRadius: 8 });
  });
});

describe('environments', () => {
  it.each(allEnvironments())('$name has placeholder colours written as #rrggbb', (environment) => {
    for (const color of Object.values(environment.palette)) expect(color).toMatch(/^#[0-9a-f]{6}$/);
  });
});
