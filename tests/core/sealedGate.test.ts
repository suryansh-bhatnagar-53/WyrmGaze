/**
 * Sealed Gate on the real Wyrm's Antechamber (Suryansh's D7): 2 runes, each at least 12 BFS
 * steps from S, X and the other; par and the time limit through the better rune order; the exit
 * stays shut until both are picked up.
 */
import { describe, expect, it } from 'vitest';
import wyrmsAntechamber from '../../src/data/mazes/wyrms-antechamber.json';
import { distanceAt, distancesFrom, pathBetween } from '../../src/core/bfs';
import { samePoint, type Point } from '../../src/core/grid';
import { isOpenTile, loadMaze, ruleTimeLimitSec } from '../../src/core/maze';
import { createMazeSim, isInSafeZone, tick, type MazeSim, type SimEvent } from '../../src/core/mazeSim';
import { currentTile } from '../../src/core/mover';
import type { MoveInput } from '../../src/core/player';
import { createRandom } from '../../src/core/random';
import { parFor } from '../../src/core/scoring';
import { createSealedGate, placeRunes, runeCandidates, shortestThroughRunes } from '../../src/core/trials/sealedGate';
import { DRAKE_HATCHLING, directionBetween, hold } from './testMazes';

const ANTECHAMBER = loadMaze(wyrmsAntechamber);
const GRID = ANTECHAMBER.grid;
const PARAMS = { runes: 2, minRuneDistance: 12 };
const NO_INPUT: MoveInput = { pressed: [], held: [] };
const open = (point: Point): boolean => isOpenTile(GRID, point);
const stepsBetween = (a: Point, b: Point): number => distanceAt(GRID, distancesFrom(GRID, [a], open), b);

function gateSim(seed: number, hunters = 0) {
  const gate = createSealedGate(PARAMS);
  const sim = createMazeSim(ANTECHAMBER, DRAKE_HATCHLING, seed, hunters, gate);
  return { gate, sim };
}

/**
 * Walks a route tile by tile, even one that goes back the way it came (out of a dead end),
 * holding the key for the next tile. Returns every event, stopping when the maze ends.
 */
function walk(sim: MazeSim, route: readonly Point[], extraTicks = 30): SimEvent[] {
  const events: SimEvent[] = [];
  let at = 0;
  let idle = 0;
  while (sim.status === 'playing' && idle < extraTicks) {
    const next = route[at + 1];
    if (next && samePoint(sim.hero.to, next)) at += 1;
    const from = route[at];
    const target = route[at + 1];
    if (!from || !target) idle += 1;
    events.push(...tick(sim, from && target ? hold(directionBetween(from, target)) : NO_INPUT));
  }
  return events;
}

/** S → the runes in the better order → X, as one list of tiles. */
function bestRouteThrough(runes: readonly Point[]): Point[] {
  const [a, b] = runes as [Point, Point];
  const legs = (stops: Point[]): Point[] => {
    const route: Point[] = [ANTECHAMBER.start];
    for (let i = 1; i < stops.length; i++) route.push(...(pathBetween(GRID, stops[i - 1] as Point, stops[i] as Point, open) ?? []));
    return route;
  };
  const one = legs([ANTECHAMBER.start, a, b, ANTECHAMBER.exit]);
  const other = legs([ANTECHAMBER.start, b, a, ANTECHAMBER.exit]);
  return one.length <= other.length ? one : other;
}

describe('Sealed Gate: where the runes go', () => {
  const candidates = runeCandidates(ANTECHAMBER, PARAMS.minRuneDistance);

  it('only on plain floor, never on a spawn slot, in the safe zone or near the exit', () => {
    expect(candidates.length).toBeGreaterThan(20);
    for (const tile of candidates) {
      expect(GRID.tiles[tile.y * GRID.width + tile.x]).toBe('floor');
      expect(ANTECHAMBER.spawnSlots.some((slot) => samePoint(slot, tile))).toBe(false);
      expect(isInSafeZone(ANTECHAMBER, tile)).toBe(false);
      expect(distanceAt(GRID, ANTECHAMBER.distanceFromStart, tile)).toBeGreaterThanOrEqual(12);
      expect(distanceAt(GRID, ANTECHAMBER.distanceFromExit, tile)).toBeGreaterThanOrEqual(12);
    }
  });

  it('always has room for the second rune, wherever the first goes', () => {
    for (const first of candidates) {
      expect(candidates.some((other) => stepsBetween(first, other) >= 12), `(${first.x}, ${first.y})`).toBe(true);
    }
  });

  it('places 2 runes at least 12 steps apart, the same for the same seed, different across seeds', () => {
    const pairs = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      const runes = placeRunes(ANTECHAMBER, createRandom(seed), 2, 12);
      expect(runes).toHaveLength(2);
      const [a, b] = runes as [Point, Point];
      expect(stepsBetween(a, b)).toBeGreaterThanOrEqual(12);
      expect(placeRunes(ANTECHAMBER, createRandom(seed), 2, 12)).toEqual(runes);
      pairs.add(JSON.stringify(runes));
    }
    expect(pairs.size).toBeGreaterThan(100);
  });

  it('refuses a maze with no room', () => {
    expect(() => placeRunes(ANTECHAMBER, createRandom(1), 2, 40)).toThrow(/no room for rune/);
  });
});

describe('Sealed Gate: par and time limit through the runes', () => {
  it('takes the better of the two orders', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const runes = placeRunes(ANTECHAMBER, createRandom(seed), 2, 12);
      const [a, b] = runes as [Point, Point];
      const fromStart = (p: Point): number => distanceAt(GRID, ANTECHAMBER.distanceFromStart, p);
      const toExit = (p: Point): number => distanceAt(GRID, ANTECHAMBER.distanceFromExit, p);
      const byHand = Math.min(fromStart(a) + stepsBetween(a, b) + toExit(b), fromStart(b) + stepsBetween(a, b) + toExit(a));
      expect(shortestThroughRunes(ANTECHAMBER, runes)).toBe(byHand);
      // Never shorter than the maze's own shortest path. Equal is possible: on about 5% of seeds
      // both runes land on a shortest route (D7 doesn't forbid it; reported at checkpoint 2).
      expect(byHand).toBeGreaterThanOrEqual(ANTECHAMBER.shortestPath);
    }
  });

  it('sets the timer by the same rule as every maze, on the par through the runes', () => {
    // The plan's examples: shortest 98 (par 118) -> 105 s; shortest 118 (par 142) -> 115 s.
    expect(ruleTimeLimitSec(parFor(98), 3)).toBe(105);
    expect(ruleTimeLimitSec(parFor(118), 3)).toBe(115);
    // And the rule still gives the Antechamber's own 80 s.
    expect(ruleTimeLimitSec(ANTECHAMBER.par, 3)).toBe(ANTECHAMBER.timeLimitSec);

    for (let seed = 1; seed <= 50; seed++) {
      const { gate, sim } = gateSim(seed);
      const shortest = shortestThroughRunes(ANTECHAMBER, gate.runes.map((rune) => rune.at));
      expect(sim.scoring).toEqual({ shortestPath: shortest, par: parFor(shortest) });
      expect(sim.ticksLeft).toBe(ruleTimeLimitSec(parFor(shortest), 3) * 60);
    }
  });

  it("doesn't change how the hunters wander (the runes have their own stream of the seed)", () => {
    const plain = createMazeSim(ANTECHAMBER, DRAKE_HATCHLING, 7, 6);
    const { sim } = gateSim(7, 6);
    for (let i = 0; i < 600; i++) {
      tick(plain, NO_INPUT);
      tick(sim, NO_INPUT);
      expect(sim.hunters.map(currentTile)).toEqual(plain.hunters.map(currentTile));
    }
  });
});

describe('Sealed Gate: the exit', () => {
  it('stays shut to a hero without the runes', () => {
    const { sim } = gateSim(3);
    const route = [ANTECHAMBER.start, ...(pathBetween(GRID, ANTECHAMBER.start, ANTECHAMBER.exit, open) ?? [])];
    const events = walk(sim, route);
    expect(currentTile(sim.hero)).toEqual(ANTECHAMBER.exit);
    expect(sim.status).toBe('playing');
    expect(events.some((event) => event.type === 'cleared')).toBe(false);
  });

  it('opens once both runes are picked up, and the best walk takes exactly the new shortest path', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { gate, sim } = gateSim(seed);
      const route = bestRouteThrough(gate.runes.map((rune) => rune.at));
      const events = walk(sim, route);
      const kinds = events.map((event) => event.type);
      expect(kinds.filter((kind) => kind === 'runeTaken')).toHaveLength(2);
      expect(events.filter((event) => event.type === 'runeTaken').map((event) => event.runesLeft)).toEqual([1, 0]);
      expect(kinds.indexOf('gateUnsealed')).toBeLessThan(kinds.indexOf('cleared'));
      expect(sim.status).toBe('cleared');
      expect(sim.hero.steps).toBe(sim.scoring.shortestPath);
      expect(gate.runes.every((rune) => rune.taken)).toBe(true);
    }
  });
});
