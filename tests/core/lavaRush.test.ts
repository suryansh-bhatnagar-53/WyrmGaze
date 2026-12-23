/**
 * Lava Rush on the real Wyrm's Antechamber: the burn, the study time, the countdown its first step
 * (or the study's end) starts, the ring time, and the tuning Suryansh asked for (D6): a hero who
 * starts walking when the countdown starts, along a shortest route, has about 10% of the walk to
 * spare. (A hero who walks from its first step starts the countdown with it, so it has that spare.)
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
  LAVA_RUSH_COUNTDOWN_TICKS,
  LAVA_RUSH_SPREAD_TICKS,
  LAVA_RUSH_STUDY_END_TICK,
  LAVA_RUSH_STUDY_TICK,
  type LavaRush,
} from '../../src/core/trials/lavaRush';
import { LAVA_SPREAD_TICKS } from '../../src/core/lava';
import { DRAKE_HATCHLING, followRoute } from './testMazes';

const ANTECHAMBER = loadMaze(wyrmsAntechamber);
const CHALLENGES = (challenges as unknown[]).map(checkChallengeDef);
const NO_INPUT: MoveInput = { pressed: [], held: [] };

function lavaRush(hunters = 6, seed = 1): { sim: MazeSim; rush: LavaRush } {
  const rush = createLavaRush();
  return { sim: createMazeSim(ANTECHAMBER, DRAKE_HATCHLING, seed, hunters, rush), rush };
}

function lavaRushSim(hunters = 6, seed = 1): MazeSim {
  return lavaRush(hunters, seed).sim;
}

/** The tick the vents open on, for a hero whose one step (then standing) starts on `firstStepTick` (null: no step). */
function ventsOpenAfterStepAt(firstStepTick: number | null): { ventsAt: number; rush: LavaRush } {
  const { sim, rush } = lavaRush();
  const route = ROUTES[0] ?? [];
  while (!sim.lava.started) {
    // This tick will be sim.elapsedTicks + 1: press the route's first key on the tick asked for.
    const firstKey = followRoute(route, sim.hero.to).held;
    tick(sim, sim.elapsedTicks + 1 === firstStepTick ? { pressed: firstKey, held: [] } : NO_INPUT);
  }
  return { ventsAt: sim.elapsedTicks, rush };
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

  it('studies for 15 s after the 1 s intro with the lava clock standing still, then counts down 5-4-3-2-1 and opens the vents', () => {
    // No step at all: the study's end (1 s + 15 s) starts the countdown, and the vents open 5 s later.
    const { sim, rush } = lavaRush();
    expect(secondsLeft(sim)).toBe(5);
    const shownAt = new Map<number, number>();
    const lavaEvents: { tick: number; event: SimEvent }[] = [];
    let timerStoodStill = true;
    while (sim.elapsedTicks < LAVA_RUSH_STUDY_END_TICK + LAVA_RUSH_COUNTDOWN_TICKS + 2 * LAVA_RUSH_SPREAD_TICKS) {
      for (const event of tick(sim, NO_INPUT)) {
        if (event.type === 'lavaStarted' || event.type === 'lavaSpread') lavaEvents.push({ tick: sim.elapsedTicks, event });
      }
      if (rush.countdownStartTick === null && sim.ticksLeft !== LAVA_RUSH_COUNTDOWN_TICKS) timerStoodStill = false;
      if (rush.countdownStartTick === null) continue;
      const shown = secondsLeft(sim);
      if (!shownAt.has(shown)) shownAt.set(shown, sim.elapsedTicks);
    }
    expect([LAVA_RUSH_STUDY_TICK, LAVA_RUSH_STUDY_END_TICK, LAVA_RUSH_COUNTDOWN_TICKS]).toEqual([60, 960, 300]);
    expect(timerStoodStill).toBe(true);
    expect(rush.firstStepTick).toBeNull();
    expect(rush.countdownStartTick).toBe(960);
    // Each number first shows a whole second after the one before it; 5 as the countdown starts.
    expect([5, 4, 3, 2, 1].map((n) => shownAt.get(n))).toEqual([960, 1020, 1080, 1140, 1200]);
    expect(LAVA_RUSH_SPREAD_TICKS).toBe(30);
    expect(lavaEvents.map(({ tick: at, event }) => `${event.type}@${at}`)).toEqual([
      'lavaStarted@1260', // 15 s + 5 s after the study started
      'lavaSpread@1290',
      'lavaSpread@1320',
    ]);
  });

  it.each([1, LAVA_RUSH_BURN_TICK, 59, LAVA_RUSH_STUDY_TICK, 61, 500, LAVA_RUSH_STUDY_END_TICK - 1])(
    'a first step on tick %i starts the countdown: the vents open 5 s later',
    (firstStepTick) => {
      const { ventsAt, rush } = ventsOpenAfterStepAt(firstStepTick);
      expect(rush.firstStepTick).toBe(firstStepTick);
      expect(rush.countdownStartTick).toBe(firstStepTick);
      expect(ventsAt).toBe(firstStepTick + LAVA_RUSH_COUNTDOWN_TICKS);
    },
  );

  it('a first step after the study has ended changes nothing: the countdown is already running', () => {
    expect(ventsOpenAfterStepAt(1000).ventsAt).toBe(LAVA_RUSH_STUDY_END_TICK + LAVA_RUSH_COUNTDOWN_TICKS);
    expect(ventsOpenAfterStepAt(1000).rush.countdownStartTick).toBe(LAVA_RUSH_STUDY_END_TICK);
  });

  it("counts the study time on the rules' clock, so pausing the maze (no ticks) freezes it", () => {
    // A game loop at 60 frames a second, paused for 10 s in the middle of the study: MazeScene
    // runs no ticks while the Pause overlay is up.
    const { sim, rush } = lavaRush();
    const pausedFrames = { from: 301, to: 900 };
    let frames = 0;
    while (rush.countdownStartTick === null) {
      frames += 1;
      if (frames >= pausedFrames.from && frames <= pausedFrames.to) continue;
      tick(sim, NO_INPUT);
    }
    expect(rush.countdownStartTick).toBe(LAVA_RUSH_STUDY_END_TICK);
    expect(frames).toBe(LAVA_RUSH_STUDY_END_TICK + 600);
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
    // 58 steps of 140 ms: 486 ticks, 8.1 s (measured). Its first step starts the countdown.
    const firstWalk = walkAfter(0, ROUTES[0] ?? []);
    expect(firstWalk).toEqual({ status: 'cleared', ticks: 486 });
    const walkTicks = firstWalk.ticks;

    // The spare is measured from the countdown's start, so the countdown must start before the
    // hero moves: it stands through the whole study time, and the study's end starts it. Then
    // the latest start that still wins.
    let spareTicks = -1;
    while (clearsAfter(LAVA_RUSH_STUDY_END_TICK + spareTicks + 1)) spareTicks += 1;
    const spare = spareTicks / walkTicks;
    expect(spare).toBeGreaterThanOrEqual(0.09);
    expect(spare).toBeLessThan(0.11);

    // The same, said as Suryansh's rule: 9% late still clears, 11% late burns.
    expect(clearsAfter(LAVA_RUSH_STUDY_END_TICK + Math.round(0.09 * walkTicks))).toBe(true);
    for (const route of ROUTES) {
      expect(walkAfter(LAVA_RUSH_STUDY_END_TICK + Math.round(0.11 * walkTicks), route).status).toBe('burned');
    }
    // About 100 walks: some 2 s alone, but far longer while the whole suite runs in parallel.
  }, 30_000);

  it('lets a hero who walks the better shortest route from its first step clear, whenever it sets off', () => {
    const [better, other] = ROUTES as [Point[], Point[]];
    for (const waitTicks of [0, 59, LAVA_RUSH_STUDY_TICK, 500, LAVA_RUSH_STUDY_END_TICK - 1]) {
      expect(walkAfter(waitTicks, better).status, `set off after ${waitTicks} ticks`).toBe('cleared');
    }
    // The tuning is measured on the better route (up column 27, through the top corridor). The
    // other, along row 5 past the vents at (17, 4) and (25, 4), burns even from the first step,
    // as it did from the countdown's start before the study time.
    expect([better[37], other[37]]).toEqual([{ x: 27, y: 6 }, { x: 26, y: 7 }]); // where they split
    expect(walkAfter(0, other).status).toBe('burned');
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
