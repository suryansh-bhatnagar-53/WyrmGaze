/**
 * Sealed Gate on the real Wyrm's Antechamber (Suryansh's D7): 2 runes, each at least 12 BFS
 * steps from S, X and the other, with the walk through both 20–60 steps longer than the shortest
 * path (the detour band); par and the time limit through the better rune order; the exit stays
 * shut until both are picked up.
 */
import { describe, expect, it } from 'vitest';
import wyrmsAntechamber from '../../src/data/mazes/wyrms-antechamber.json';
import { distanceAt, distancesFrom, pathBetween } from '../../src/core/bfs';
import { samePoint, type Point } from '../../src/core/grid';
import { isOpenTile, loadMaze, minimumFairTimeSec, ruleTimeLimitSec } from '../../src/core/maze';
import { createMazeSim, isInSafeZone, tick, type MazeSim, type SimEvent } from '../../src/core/mazeSim';
import { currentTile } from '../../src/core/mover';
import type { MoveInput } from '../../src/core/player';
import { parFor } from '../../src/core/scoring';
import { createSealedGate, pickRunePair, runeCandidates, runePairs, shortestThroughRunes } from '../../src/core/trials/sealedGate';
import { DRAKE_HATCHLING, directionBetween, hold } from './testMazes';

const ANTECHAMBER = loadMaze(wyrmsAntechamber);
const GRID = ANTECHAMBER.grid;
// As in challenges.json (content.test.ts pins those).
const PARAMS = { runes: 2, minRuneDistance: 12, minDetour: 20, maxDetour: 60 };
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
  const pairs = runePairs(ANTECHAMBER, PARAMS);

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

  it('lists exactly the pairs 12+ steps apart whose walk lies in the band (78–118 on the Antechamber)', () => {
    // By hand: every pair of candidates, its walk written out both ways round.
    const fromStart = (p: Point): number => distanceAt(GRID, ANTECHAMBER.distanceFromStart, p);
    const toExit = (p: Point): number => distanceAt(GRID, ANTECHAMBER.distanceFromExit, p);
    const valid: { runes: [Point, Point]; detour: number }[] = [];
    candidates.forEach((a, i) => {
      const fromA = distancesFrom(GRID, [a], open);
      for (const b of candidates.slice(i + 1)) {
        const between = distanceAt(GRID, fromA, b);
        const walk = Math.min(fromStart(a) + between + toExit(b), fromStart(b) + between + toExit(a));
        if (between >= 12) valid.push({ runes: [a, b], detour: walk - ANTECHAMBER.shortestPath });
      }
    });
    const inBand = valid.filter((pair) => pair.detour >= 20 && pair.detour <= 60).map((pair) => pair.runes);
    expect(pairs.map((pair) => pair.runes)).toEqual(inBand);
    for (const pair of pairs) expect(pair.shortestPath).toBe(shortestThroughRunes(ANTECHAMBER, pair.runes));
    // Claude chat counted the same independently (Suryansh, 2026-12-23): 1,776 pairs, 23% of the
    // valid ones, with the vents as they were then. Since the vents moved (runes go on plain floor,
    // never a vent): 1,778 pairs of 7,481, 24%.
    expect([pairs.length, valid.length, Math.round((100 * pairs.length) / valid.length)]).toEqual([1778, 7481, 24]);
  });

  it('for seeds 1–1000, picks a pair in the band, the same for the same seed, many different ones', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 1000; seed++) {
      const { runes, shortestPath } = pickRunePair(pairs, seed);
      const [a, b] = runes;
      expect(stepsBetween(a, b)).toBeGreaterThanOrEqual(12);
      expect(shortestPath).toBe(shortestThroughRunes(ANTECHAMBER, runes));
      expect(shortestPath - ANTECHAMBER.shortestPath).toBeGreaterThanOrEqual(20);
      expect(shortestPath - ANTECHAMBER.shortestPath).toBeLessThanOrEqual(60);
      seen.add(JSON.stringify(runes));
    }
    expect(pickRunePair(pairs, 7)).toEqual(pickRunePair(pairs, 7));
    expect(seen.size).toBeGreaterThan(500);
  });

  it('places the pair the seed picks when the maze starts', () => {
    for (let seed = 1; seed <= 10; seed++) {
      expect(gateSim(seed).gate.runes.map((rune) => rune.at)).toEqual(pickRunePair(pairs, seed).runes);
    }
  });

  it('refuses a maze with no pair in the band, and anything but 2 runes', () => {
    const impossible = { ...PARAMS, minDetour: 200, maxDetour: 300 };
    expect(runePairs(ANTECHAMBER, impossible)).toEqual([]);
    expect(() => createMazeSim(ANTECHAMBER, DRAKE_HATCHLING, 1, 0, createSealedGate(impossible))).toThrow(/no rune pair/);
    expect(() => createSealedGate({ ...PARAMS, runes: 3 })).toThrow(/must be 2/);
  });
});

describe('Sealed Gate: par and time limit through the runes', () => {
  it('takes the better of the two orders', () => {
    for (const { runes } of runePairs(ANTECHAMBER, PARAMS).slice(0, 200)) {
      const [a, b] = runes;
      const fromStart = (p: Point): number => distanceAt(GRID, ANTECHAMBER.distanceFromStart, p);
      const toExit = (p: Point): number => distanceAt(GRID, ANTECHAMBER.distanceFromExit, p);
      const byHand = Math.min(fromStart(a) + stepsBetween(a, b) + toExit(b), fromStart(b) + stepsBetween(a, b) + toExit(a));
      expect(shortestThroughRunes(ANTECHAMBER, runes)).toBe(byHand);
    }
  });

  it('sets the timer by the same rule as every maze, on the par through the runes', () => {
    // The plan's examples: shortest 98 (par 118) -> 105 s; shortest 118 (par 142) -> 115 s.
    expect(ruleTimeLimitSec(parFor(98), 3)).toBe(105);
    expect(ruleTimeLimitSec(parFor(118), 3)).toBe(115);
    // And the rule still gives the Antechamber's own 80 s.
    expect(ruleTimeLimitSec(ANTECHAMBER.par, 3)).toBe(ANTECHAMBER.timeLimitSec);

    // Whichever pair is picked, its timer passes the fairness rule at the most hunters (6), and
    // walking its route takes well under that (the trial validator relies on this).
    for (const { shortestPath } of runePairs(ANTECHAMBER, PARAMS)) {
      const limitSec = ruleTimeLimitSec(parFor(shortestPath), 3);
      expect(limitSec).toBeGreaterThanOrEqual(minimumFairTimeSec(parFor(shortestPath), 6));
      expect(shortestPath * 0.14).toBeLessThan(limitSec / 2);
    }

    for (let seed = 1; seed <= 20; seed++) {
      const { gate, sim } = gateSim(seed);
      const shortest = shortestThroughRunes(ANTECHAMBER, gate.runes.map((rune) => rune.at) as [Point, Point]);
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
