/**
 * Lava Rush on the real Wyrm's Antechamber: the burn, the countdown, the ring time, and the
 * tuning Suryansh asked for (D6): a hero who starts walking when the countdown starts, along a
 * shortest route, has about 10% of the walk to spare.
 */
import { describe, expect, it } from 'vitest';
import challenges from '../../src/data/challenges.json';
import wyrmsAntechamber from '../../src/data/mazes/wyrms-antechamber.json';
import { distanceAt, distancesFrom } from '../../src/core/bfs';
import { checkChallengeDef, type ChallengeDef } from '../../src/core/challenge';
import { MVP_CHALLENGES, type ChallengeId } from '../../src/core/runShape';
import { neighbours, type Point } from '../../src/core/grid';
import { isOpenTile, loadMaze, type Maze } from '../../src/core/maze';
import { createMazeSim, secondsLeft, tick, type MazeSim, type SimEvent } from '../../src/core/mazeSim';
import type { MoveInput } from '../../src/core/player';
import { createRandom } from '../../src/core/random';
import { startRun, type MazeResult, type RunState } from '../../src/core/run';
import { finalTrial } from '../../src/core/trials/finalTrial';
import {
  createLavaRush,
  LAVA_RUSH_BURN_TICK,
  LAVA_RUSH_COUNTDOWN_TICK,
  LAVA_RUSH_SPREAD_TICKS,
  LAVA_RUSH_TIMER_TICKS,
} from '../../src/core/trials/lavaRush';
import { LAVA_SPREAD_TICKS } from '../../src/core/lava';
import { DRAKE_HATCHLING, followRoute } from './testMazes';

const ANTECHAMBER = loadMaze(wyrmsAntechamber);
const CHALLENGES = (challenges as unknown[]).map(checkChallengeDef);
const NO_INPUT: MoveInput = { pressed: [], held: [] };

function lavaRushSim(hunters = 6, seed = 1): MazeSim {
  return createMazeSim(ANTECHAMBER, DRAKE_HATCHLING, seed, hunters, createLavaRush());
}

/** Every shortest route from S to X: each step goes one tile further from S and stays on a shortest route. */
function shortestRoutes(maze: Maze): Point[][] {
  const grid = maze.grid;
  const toExit = distancesFrom(grid, [maze.exit], (point) => isOpenTile(grid, point));
  const fromStart = (point: Point): number => distanceAt(grid, maze.distanceFromStart, point);
  const onARoute = (point: Point): boolean => fromStart(point) + distanceAt(grid, toExit, point) === maze.shortestPath;
  const routes: Point[][] = [];
  const extend = (route: Point[]): void => {
    const last = route[route.length - 1] as Point;
    if (fromStart(last) === maze.shortestPath) {
      routes.push(route);
      return;
    }
    for (const next of neighbours(grid, last)) {
      if (isOpenTile(grid, next) && onARoute(next) && fromStart(next) === fromStart(last) + 1) extend([...route, next]);
    }
  };
  extend([maze.start]);
  return routes;
}

const ROUTES = shortestRoutes(ANTECHAMBER);

/**
 * The hero stands still for `waitTicks`, then walks `route`: the first key is a press, as a
 * player's would be (a key only held waits out the 180 ms hold delay first), then held keys turn
 * him at each corner. Returns how the maze ended and on which tick.
 */
function walkAfter(waitTicks: number, route: readonly Point[]): { status: string; ticks: number } {
  const sim = lavaRushSim();
  while (sim.status === 'playing' && sim.elapsedTicks < 60 * 60) {
    if (sim.elapsedTicks < waitTicks) {
      tick(sim, NO_INPUT);
      continue;
    }
    const input = followRoute(route, sim.hero.to);
    tick(sim, sim.elapsedTicks === waitTicks ? { pressed: input.held, held: input.held } : input);
  }
  return { status: sim.status, ticks: sim.elapsedTicks - waitTicks };
}

/** Clears if any shortest route clears. */
function clearsAfter(waitTicks: number): boolean {
  return ROUTES.some((route) => walkAfter(waitTicks, route).status === 'cleared');
}

describe('Lava Rush', () => {
  it('the Antechamber has the two shortest routes the tuning was measured on', () => {
    expect(ANTECHAMBER.shortestPath).toBe(58);
    expect(ROUTES).toHaveLength(2);
  });

  it('burns every hunter at 0.3 s, and not before', () => {
    const sim = lavaRushSim(6);
    for (let i = 1; i < LAVA_RUSH_BURN_TICK; i++) {
      const events = tick(sim, NO_INPUT);
      expect(events.filter((event) => event.type === 'hunterBurned')).toHaveLength(0);
    }
    expect(sim.hunters.filter((hunter) => hunter.alive)).toHaveLength(6);

    const events = tick(sim, NO_INPUT);
    expect(sim.elapsedTicks).toBe(LAVA_RUSH_BURN_TICK);
    expect(LAVA_RUSH_BURN_TICK).toBe(18);
    expect(events.filter((event) => event.type === 'hunterBurned').map((event) => event.type)).toHaveLength(6);
    expect(sim.hunters.every((hunter) => !hunter.alive)).toBe(true);
  });

  it('counts down 5-4-3-2-1 from 1 s, then opens the vents at 6 s and spreads a ring every 500 ms', () => {
    const sim = lavaRushSim();
    expect(secondsLeft(sim)).toBe(6);
    const shownAt = new Map<number, number>();
    const lavaEvents: { tick: number; event: SimEvent }[] = [];
    while (sim.elapsedTicks < LAVA_RUSH_TIMER_TICKS + 2 * LAVA_RUSH_SPREAD_TICKS) {
      for (const event of tick(sim, NO_INPUT)) {
        if (event.type === 'lavaStarted' || event.type === 'lavaSpread') lavaEvents.push({ tick: sim.elapsedTicks, event });
      }
      const shown = secondsLeft(sim);
      if (!shownAt.has(shown)) shownAt.set(shown, sim.elapsedTicks);
    }
    // Each number first shows a whole second after the one before it; 5 shows as the intro ends.
    expect(LAVA_RUSH_COUNTDOWN_TICK).toBe(60);
    expect([5, 4, 3, 2, 1].map((n) => shownAt.get(n))).toEqual([60, 120, 180, 240, 300]);
    expect(LAVA_RUSH_TIMER_TICKS).toBe(360);
    expect(LAVA_RUSH_SPREAD_TICKS).toBe(30);
    expect(lavaEvents.map(({ tick: at, event }) => `${event.type}@${at}`)).toEqual([
      'lavaStarted@360',
      'lavaSpread@390',
      'lavaSpread@420',
    ]);
  });

  it('leaves the other mazes their own ring time', () => {
    const plain = createMazeSim(ANTECHAMBER, DRAKE_HATCHLING, 1, 3);
    expect(plain.lava.spreadTicks).toBe(LAVA_SPREAD_TICKS);
    expect(plain.ticksLeft).toBe(ANTECHAMBER.timeLimitSec * 60);
  });

  it('lets the hero move from the moment the maze appears', () => {
    const sim = lavaRushSim();
    const route = ROUTES[0] ?? [];
    for (let i = 0; i < 20; i++) tick(sim, followRoute(route, sim.hero.to));
    expect(sim.hero.steps).toBeGreaterThan(0);
  });

  it('gives a hero who starts walking at the countdown about 10% of the walk to spare', () => {
    // The walk itself: from the first held key to standing on the exit, with nothing in the way.
    // 58 steps of 140 ms: 486 ticks, 8.1 s (measured).
    const walkTicks = walkAfter(0, ROUTES[0] ?? []).ticks;
    expect(walkTicks).toBe(486);

    // Starting at the countdown, the latest start that still wins.
    let spareTicks = -1;
    while (clearsAfter(LAVA_RUSH_COUNTDOWN_TICK + spareTicks + 1)) spareTicks += 1;
    const spare = spareTicks / walkTicks;    expect(spare).toBeGreaterThanOrEqual(0.09);
    expect(spare).toBeLessThan(0.11);

    // The same, said as Suryansh's rule: 9% late still clears, 11% late burns.
    expect(clearsAfter(LAVA_RUSH_COUNTDOWN_TICK + Math.round(0.09 * walkTicks))).toBe(true);
    for (const route of ROUTES) {
      expect(walkAfter(LAVA_RUSH_COUNTDOWN_TICK + Math.round(0.11 * walkTicks), route).status).toBe('burned');
    }
    // About 100 walks: some 2 s alone, but far longer while the whole suite runs in parallel.
  }, 30_000);

  it('plays only on maze 6, and each trial brings its own rules', () => {
    const order = ['a', 'b', 'c', 'd', 'forge', 'antechamber'];
    const run = startRun(1, order, createRandom(1));
    const cleared = (id: string): MazeResult => ({ mazeId: id, name: id, shortestPath: 50, par: 60, steps: 60, verdict: 0 });
    const atMaze6: RunState = { ...run, results: order.slice(0, 5).map(cleared) };
    const lookUp = (id: ChallengeId): ChallengeDef => {
      const def = CHALLENGES.find((challenge) => challenge.id === id);
      if (!def) throw new Error(id);
      return def;
    };

    expect(finalTrial({ ...run, trial: 'lavaRush' }, lookUp)).toBeNull();
    expect(finalTrial({ ...atMaze6, trial: null }, lookUp)).toBeNull();
    expect(finalTrial({ ...atMaze6, trial: 'lavaRush' }, lookUp)?.kind).toBe('lavaRush');
    for (const id of MVP_CHALLENGES) {
      expect(finalTrial({ ...atMaze6, trial: 'challenge', challenge: id }, lookUp)?.kind).toBe(id);
    }
  });
});
