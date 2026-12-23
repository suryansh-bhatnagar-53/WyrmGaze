import { describe, expect, it } from 'vitest';
import mossyEntrance from '../../src/data/mazes/mossy-entrance.json';
import { pathBetween } from '../../src/core/bfs';
import { isOpenTile, loadMaze } from '../../src/core/maze';
import { createMazeSim, tick } from '../../src/core/mazeSim';
import { createRandom, nextInt } from '../../src/core/random';
import { MVP_CHALLENGES } from '../../src/core/runShape';
import {
  afterClear,
  currentMazeId,
  currentMazeSeed,
  huntersFor,
  judgeRun,
  mazeNumber,
  moodScore,
  nextMazeId,
  planRunOrder,
  recordClear,
  startRun,
  trialFor,
  verdictsSoFar,
  withChallenge,
  withTrial,
  type PoolMaze,
  type RunState,
} from '../../src/core/run';
import { devClearSteps, parFor, type Verdict } from '../../src/core/scoring';
import { CAVE_BAT, followRoute } from './testMazes';

/** A full pool, as Milestone 3 will have it: 3 easy, 3 medium, the Forge, the Antechamber. */
const POOL: PoolMaze[] = [
  { id: 'e1', difficulty: 'easy' },
  { id: 'e2', difficulty: 'easy' },
  { id: 'e3', difficulty: 'easy' },
  { id: 'm1', difficulty: 'medium' },
  { id: 'm2', difficulty: 'medium' },
  { id: 'm3', difficulty: 'medium' },
  { id: 'forge', difficulty: 'hard' },
  { id: 'antechamber', difficulty: 'final' },
];
const EASY = ['e1', 'e2', 'e3'];
const MEDIUM = ['m1', 'm2', 'm3'];

/** Milestone 2's stand-in order: Mossy Entrance (base 2) in all six slots. */
const MOSSY_ORDER = Array<string>(6).fill('mossy-entrance');
const MOSSY_SHORTEST = 50;
const MOSSY_BASE = 2;

/** The run the game would start for a seed (plan, then start, from one generator). */
function runForSeed(seed: number, pool: readonly PoolMaze[] = POOL): RunState {
  const random = createRandom(seed);
  const order = planRunOrder(pool, random);
  if (!order) throw new Error('the pool is too small');
  return startRun(seed, order, random);
}

function mossyRun(seed = 1): RunState {
  return startRun(seed, MOSSY_ORDER, createRandom(seed));
}

/** A clear of Mossy Entrance with this many steps. */
function mossyClear(steps: number) {
  return { mazeId: 'mossy-entrance', name: 'Mossy Entrance', shortestPath: MOSSY_SHORTEST, par: parFor(MOSSY_SHORTEST), steps };
}

const STEPS = devClearSteps(MOSSY_SHORTEST);
/** Mossy step counts that earn each verdict. */
const STEPS_FOR: Record<Verdict, number> = { 3: STEPS.perfect, 2: 52, 1: 56, 0: STEPS.atPar, '-1': STEPS.tooMany };

describe('planRunOrder', () => {
  it('two Easy, two Medium, then the Forge and the Antechamber', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const order = planRunOrder(POOL, createRandom(seed));
      if (!order) throw new Error('no order');
      expect(order).toHaveLength(6);
      expect(EASY).toContain(order[0]);
      expect(EASY).toContain(order[1]);
      expect(MEDIUM).toContain(order[2]);
      expect(MEDIUM).toContain(order[3]);
      expect(order.slice(4)).toEqual(['forge', 'antechamber']);
      expect(new Set(order).size).toBe(6); // no repeats
    }
  });

  it('is the same for the same seed', () => {
    expect(planRunOrder(POOL, createRandom(2024))).toEqual(planRunOrder(POOL, createRandom(2024)));
  });

  it('across seeds, every Easy and Medium maze shows up in each of its slots', () => {
    const slots: Array<Set<string>> = [new Set(), new Set(), new Set(), new Set()];
    for (let seed = 1; seed <= 200; seed++) {
      const order = planRunOrder(POOL, createRandom(seed)) ?? [];
      slots.forEach((slot, i) => slot.add(order[i] ?? ''));
    }
    expect([...(slots[0] ?? [])].sort()).toEqual(EASY);
    expect([...(slots[1] ?? [])].sort()).toEqual(EASY);
    expect([...(slots[2] ?? [])].sort()).toEqual(MEDIUM);
    expect([...(slots[3] ?? [])].sort()).toEqual(MEDIUM);
  });

  it('returns null when the pool cannot make a run', () => {
    const random = createRandom(1);
    expect(planRunOrder([{ id: 'mossy-entrance', difficulty: 'easy' }], random)).toBeNull();
    expect(planRunOrder(POOL.filter((maze) => maze.id !== 'e2' && maze.id !== 'e3'), random)).toBeNull();
    expect(planRunOrder(POOL.filter((maze) => maze.id !== 'antechamber'), random)).toBeNull();
    expect(planRunOrder([...POOL, { id: 'forge2', difficulty: 'hard' }], random)).toBeNull();
  });
});

describe('startRun', () => {
  it('starts at maze 1 with no modifier and no trial', () => {
    const run = runForSeed(9);
    expect(mazeNumber(run)).toBe(1);
    expect(currentMazeId(run)).toBe(run.order[0]);
    expect(nextMazeId(run)).toBe(run.order[1]);
    expect(run.modifier).toBe(0);
    expect(run.trial).toBeNull();
    expect(run.results).toEqual([]);
  });

  it('gives each maze its own seed, never 0', () => {
    const run = runForSeed(9);
    expect(run.mazeSeeds).toHaveLength(6);
    for (const seed of run.mazeSeeds) {
      expect(seed).toBeGreaterThanOrEqual(1);
      expect(seed).toBeLessThanOrEqual(0xfffffffe);
    }
    expect(currentMazeSeed(run)).toBe(run.mazeSeeds[0]);
  });

  it('the run seed fixes the whole run: order, maze seeds and coin', () => {
    expect(runForSeed(2024)).toEqual(runForSeed(2024));
    expect(runForSeed(2024)).not.toEqual(runForSeed(2025));
  });

  it('the coin lands on both sides across seeds', () => {
    const sides = new Set<string>();
    for (let seed = 1; seed <= 50; seed++) sides.add(runForSeed(seed).coin);
    expect([...sides].sort()).toEqual(['challenge', 'lavaRush']);
  });

  it('refuses an order that is not six mazes', () => {
    expect(() => startRun(1, ['a', 'b'], createRandom(1))).toThrow(RangeError);
  });

  it('draws the challenge last, after the coin (so it changed nothing else a seed decides)', () => {
    const random = createRandom(7);
    const order = planRunOrder(POOL, random) ?? [];
    const run = startRun(7, order, random);
    // Replay the draws by hand: maze seeds, the coin, then one more draw for the challenge.
    const replay = createRandom(7);
    planRunOrder(POOL, replay);
    order.forEach(() => nextInt(replay, 0xfffffffe));
    nextInt(replay, 2);
    expect(run.challenge).toBe(MVP_CHALLENGES[nextInt(replay, MVP_CHALLENGES.length)]);
  });

  it('every MVP challenge comes up across seeds', () => {
    const challenges = new Set<string>();
    for (let seed = 1; seed <= 50; seed++) challenges.add(runForSeed(seed).challenge);
    expect([...challenges].sort()).toEqual([...MVP_CHALLENGES].sort());
  });
});

describe('huntersFor', () => {
  it('is base + modifier, kept between 1 and 2 × base', () => {
    expect(huntersFor(2, 0)).toBe(2);
    expect(huntersFor(2, 2)).toBe(4);
    expect(huntersFor(2, 5)).toBe(4);
    expect(huntersFor(2, -1)).toBe(1);
    expect(huntersFor(2, -9)).toBe(1);
    expect(huntersFor(4, 3)).toBe(7);
  });
});

describe('recordClear: the verdict moves a clamped modifier', () => {
  /** Clears Mossy mazes with these verdicts; returns the hunters each next maze gets and the changes shown. */
  function playMossy(verdicts: Verdict[]) {
    let run = mossyRun();
    const hunters: number[] = [];
    const changes: number[] = [];
    for (const verdict of verdicts) {
      const outcome = recordClear(run, mossyClear(STEPS_FOR[verdict]), MOSSY_BASE);
      expect(outcome.verdict).toBe(verdict);
      run = outcome.run;
      hunters.push(huntersFor(MOSSY_BASE, run.modifier));
      changes.push(outcome.modifierChange);
    }
    return { run, hunters, changes };
  }

  it('Mossy, +3, +3, −1: 4, 4, 3 hunters (the cap keeps no extra +3s in the bank)', () => {
    const { run, hunters, changes } = playMossy([3, 3, -1]);
    expect(hunters).toEqual([4, 4, 3]);
    expect(changes).toEqual([2, 0, -1]);
    expect(run.modifier).toBe(1);
    // A plain running sum (+3 +3 −1 = +5) would still give 4 hunters: the struggle wouldn't show.
    expect(moodScore(run)).toBe(5); // the mood adds up the raw verdicts
  });

  it('the floor works the same way: −1, −1, +1 on Mossy gives 1, 1, 2 hunters', () => {
    const { hunters, changes } = playMossy([-1, -1, 1]);
    expect(hunters).toEqual([1, 1, 2]);
    expect(changes).toEqual([-1, 0, 1]);
  });

  it('clamps to the next maze\'s base, not the one just cleared', () => {
    let run = mossyRun();
    run = recordClear(run, mossyClear(STEPS.perfect), 4).run; // next maze has base 4: room for +3
    expect(run.modifier).toBe(3);
    const outcome = recordClear(run, mossyClear(STEPS.atPar), 2); // the one after has base 2: the cap is +2
    expect(outcome.run.modifier).toBe(2);
    expect(outcome.modifierChange).toBe(-1);
  });

  it('records the result for the end screen, with the layout played (base unless told)', () => {
    const { run } = playMossy([2]);
    expect(run.results).toEqual([{ ...mossyClear(52), layout: 'base', verdict: 2 }]);
    expect(mazeNumber(run)).toBe(2);
    const open = recordClear(mossyRun(), { ...mossyClear(52), layout: 'open' }, MOSSY_BASE).run;
    expect(open.results[0]?.layout).toBe('open');
  });

  it('the final trial gets no verdict and leaves the modifier alone', () => {
    let run = mossyRun();
    for (let i = 0; i < 5; i++) run = recordClear(run, mossyClear(STEPS.perfect), MOSSY_BASE).run;
    const outcome = recordClear(run, mossyClear(STEPS.tooMany), null);
    expect(outcome.verdict).toBeNull();
    expect(outcome.modifierChange).toBe(0);
    expect(outcome.run.results[5]?.verdict).toBeNull();
    expect(moodScore(outcome.run)).toBe(15);
    expect(() => recordClear(outcome.run, mossyClear(50), null)).toThrow(RangeError);
  });
});

describe('afterClear', () => {
  it('Verdict after mazes 1–4, Judgement after the Forge, Chapter 1 complete after maze 6', () => {
    let run = mossyRun();
    const next: string[] = [];
    for (let i = 0; i < 6; i++) {
      run = recordClear(run, mossyClear(STEPS.atPar), i < 5 ? MOSSY_BASE : null).run;
      next.push(afterClear(run));
    }
    expect(next).toEqual(['verdict', 'verdict', 'verdict', 'verdict', 'judgement', 'chapterComplete']);
  });
});

describe('whole runs on paper', () => {
  // Bases for mazes 1–6 like a real run: two Easy (2), two Medium (3), the Forge and the Antechamber (4).
  const BASES = [2, 2, 3, 3, 4, 4];

  /** Plays mazes 1–5 with these verdicts (Mossy step counts, made-up bases). */
  function paperRun(verdicts: Verdict[], seed = 1) {
    let run = mossyRun(seed);
    const hunters = [huntersFor(BASES[0] ?? 0, run.modifier)];
    verdicts.forEach((verdict, i) => {
      const nextBase = BASES[i + 1] ?? 0;
      run = recordClear(run, mossyClear(STEPS_FOR[verdict]), nextBase).run;
      hunters.push(huntersFor(nextBase, run.modifier));
    });
    return { run, hunters };
  }

  it('the best player: five +3, mood 15, impressed, a challenge', () => {
    const { run, hunters } = paperRun([3, 3, 3, 3, 3]);
    expect(hunters).toEqual([2, 4, 6, 6, 8, 8]);
    expect(moodScore(run)).toBe(15);
    expect(judgeRun(run)).toBe('impressed');
    expect(trialFor(run)).toBe('challenge');
  });

  it('a struggling player: five −1, mood −5, bored, Lava Rush', () => {
    const { run, hunters } = paperRun([-1, -1, -1, -1, -1]);
    expect(hunters).toEqual([2, 1, 1, 1, 1, 1]);
    expect(moodScore(run)).toBe(-5);
    expect(judgeRun(run)).toBe('bored');
    expect(trialFor(run)).toBe('lavaRush');
  });

  it('a mixed run: +3 +3 0 −1 +2, mood 7, the coin decides', () => {
    const { run, hunters } = paperRun([3, 3, 0, -1, 2]);
    expect(hunters).toEqual([2, 4, 6, 6, 6, 8]);
    expect(verdictsSoFar(run)).toEqual([3, 3, 0, -1, 2]);
    expect(moodScore(run)).toBe(7);
    expect(judgeRun(run)).toBe('coinToss');
    expect(trialFor(run)).toBe(run.coin);
  });

  it('just impressed (+8) and just bored (−3)', () => {
    expect(judgeRun(paperRun([3, 3, 2, 0, 0]).run)).toBe('impressed');
    expect(judgeRun(paperRun([-1, -1, -1, 0, 0]).run)).toBe('bored');
    expect(judgeRun(paperRun([-1, -1, 0, 0, 0]).run)).toBe('coinToss');
  });

  it('the coin toss follows the run\'s coin, so both trials happen across seeds', () => {
    const trials = new Set<string>();
    for (let seed = 1; seed <= 50; seed++) trials.add(trialFor(paperRun([1, 1, 1, 1, 1], seed).run));
    expect([...trials].sort()).toEqual(['challenge', 'lavaRush']);
  });

  it('withTrial sets the final trial without touching the rest', () => {
    const { run } = paperRun([3, 3, 3, 3, 3]);
    const withChallenge = withTrial(run, 'challenge');
    expect(withChallenge.trial).toBe('challenge');
    expect({ ...withChallenge, trial: null }).toEqual(run);
  });

  it('withChallenge swaps the challenge (the card\'s dev keys) without touching the rest', () => {
    const { run } = paperRun([3, 3, 3, 3, 3]);
    for (const challenge of MVP_CHALLENGES) {
      const swapped = withChallenge(run, challenge);
      expect(swapped.challenge).toBe(challenge);
      expect({ ...swapped, challenge: run.challenge }).toEqual(run);
    }
  });
});

describe('a whole run, played by the simulation', () => {
  it('with no hunters, walking the shortest path five times impresses the Wyrm', () => {
    const maze = loadMaze(mossyEntrance);
    const path = pathBetween(maze.grid, maze.start, maze.exit, (point) => isOpenTile(maze.grid, point));
    if (!path) throw new Error('no path');
    const route = [maze.start, ...path];

    let run = mossyRun(2024);
    const screens: string[] = [];
    while (mazeNumber(run) <= 6 && screens.at(-1) !== 'chapterComplete') {
      // No hunters, so nothing can stop the autopilot; the real game uses huntersFor().
      const sim = createMazeSim(maze, CAVE_BAT, currentMazeSeed(run), 0);
      for (let i = 0; i < 5000 && sim.status === 'playing'; i++) tick(sim, followRoute(route, sim.hero.to));
      expect(sim.status).toBe('cleared');

      const nextBase = nextMazeId(run) === null ? null : maze.baseEnemyCount;
      const cleared = { mazeId: maze.id, name: maze.name, shortestPath: maze.shortestPath, par: maze.par, steps: sim.hero.steps };
      run = recordClear(run, cleared, nextBase).run;
      screens.push(afterClear(run));
      if (afterClear(run) === 'judgement') {
        expect(judgeRun(run)).toBe('impressed');
        run = withTrial(run, trialFor(run));
      }
    }

    expect(screens).toEqual(['verdict', 'verdict', 'verdict', 'verdict', 'judgement', 'chapterComplete']);
    expect(run.results.map((result) => result.verdict)).toEqual([3, 3, 3, 3, 3, null]);
    expect(run.results.every((result) => result.steps === maze.shortestPath)).toBe(true);
    expect(run.trial).toBe('challenge');
  });
});
