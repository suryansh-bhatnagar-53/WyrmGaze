import { describe, expect, it } from 'vitest';
import { checkChallengeDef } from '../../src/core/challenge';
import { minimumFairTimeSec, validateMaze, type MazeDef } from '../../src/core/maze';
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
  caveFor,
  challengeById,
  mazeById,
  mazePool,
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
