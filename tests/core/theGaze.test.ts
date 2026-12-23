/**
 * The Gaze (Suryansh's D5) on the real Wyrm's Antechamber, with challenges.json's own numbers:
 * shut 7 s, warning 1 s, open 2 s, every 10 s. Starting a step while the eyes are open is seen;
 * a step already under way, or started in the tick they open, is not.
 *
 * Reverence (Suryansh, 2026-12-23): while the eyes are open every hatchling finishes its step and
 * bows, its clocks stopped, blind and deaf; when they shut it carries on exactly as it was. Seen
 * moving, every hatchling not cooling down after a catch rises and chases at once, once per opening.
 */
import { describe, expect, it } from 'vitest';
import challenges from '../../src/data/challenges.json';
import wyrmsAntechamber from '../../src/data/mazes/wyrms-antechamber.json';
import { distanceAt, pathBetween, UNREACHABLE } from '../../src/core/bfs';
import { challengeParam, checkChallengeDef } from '../../src/core/challenge';
import { recruitAround, type Hunter } from '../../src/core/enemy';
import { neighbours, type Direction, type Point } from '../../src/core/grid';
import { isOpenTile, loadMaze } from '../../src/core/maze';
import { createMazeSim, hunterWorld, isInSafeZone, tick, type MazeSim, type SimEvent } from '../../src/core/mazeSim';
import { currentTile, isMoving, placeAt } from '../../src/core/mover';
import type { MoveInput } from '../../src/core/player';
import { GAZE_RISE_TICKS, createTheGaze, gazePhaseAt, gazeTiming, type GazeParams } from '../../src/core/trials/theGaze';
import { DRAKE_HATCHLING, directionBetween, press } from './testMazes';

const ANTECHAMBER = loadMaze(wyrmsAntechamber);
const NO_INPUT: MoveInput = { pressed: [], held: [] };

const def = checkChallengeDef((challenges as unknown[]).find((entry) => (entry as { id: string }).id === 'the-gaze'));
const PARAMS: GazeParams = {
  firstWarningMs: challengeParam(def, 'firstWarningMs'),
  warningMs: challengeParam(def, 'warningMs'),
  openMs: challengeParam(def, 'openMs'),
  cycleMs: challengeParam(def, 'cycleMs'),
};
const TIMING = gazeTiming(PARAMS);

/** The first step on the way to the exit, from S. */
const FIRST_STEP: Direction = directionBetween(
  ANTECHAMBER.start,
  (pathBetween(ANTECHAMBER.grid, ANTECHAMBER.start, ANTECHAMBER.exit, (p) => isOpenTile(ANTECHAMBER.grid, p)) ?? [])[0] ?? ANTECHAMBER.start,
);

function gazeSim(hunters = 3) {
  const gaze = createTheGaze(TIMING);
  return { gaze, sim: createMazeSim(ANTECHAMBER, DRAKE_HATCHLING, 11, hunters, gaze) };
}

/** Ticks with no input until the next tick will be number `tickNumber`; returns the events. */
function waitUntilTick(sim: MazeSim, tickNumber: number): SimEvent[] {
  const events: SimEvent[] = [];
  while (sim.elapsedTicks < tickNumber - 1) events.push(...tick(sim, NO_INPUT));
  return events;
}

/** Taps the key once in tick `tickNumber` (a step starts in that tick), then lets go. */
function stepOnTick(sim: MazeSim, tickNumber: number, direction: Direction): SimEvent[] {
  const events = waitUntilTick(sim, tickNumber);
  events.push(...tick(sim, press(direction)));
  return events;
}

const spotted = (events: readonly SimEvent[]) => events.filter((event) => event.type === 'gazeSpotted');

describe('The Gaze: the cycle', () => {
  it('uses challenges.json: warning at 7 s, open 8–10 s, then every 10 s', () => {
    expect(TIMING).toEqual({ firstWarningTicks: 420, warningTicks: 60, openTicks: 120, cycleTicks: 600 });
    const phases = (ticks: number[]) => ticks.map((t) => gazePhaseAt(t, TIMING));
    expect(phases([0, 419, 420, 479, 480, 599, 600, 1019, 1020, 1079, 1080, 1199, 1200])).toEqual([
      'shut', 'shut', 'warning', 'warning', 'open', 'open', 'shut', 'shut', 'warning', 'warning', 'open', 'open', 'shut',
    ]);
  });

  it('refuses a cycle the warning and the opening do not fit in', () => {
    expect(() => gazeTiming({ ...PARAMS, cycleMs: 3000 })).toThrow(/shorter than the cycle/);
  });

  it('reports each change of the eyes in the tick it happens', () => {
    const { sim } = gazeSim(0);
    const seen: string[] = [];
    while (sim.elapsedTicks < 1210) {
      for (const event of tick(sim, NO_INPUT)) {
        if (event.type.startsWith('gaze')) seen.push(`${event.type}@${sim.elapsedTicks}`);
      }
    }
    expect(seen).toEqual(['gazeWarning@420', 'gazeOpen@480', 'gazeShut@600', 'gazeWarning@1020', 'gazeOpen@1080', 'gazeShut@1200']);
  });
});

describe('The Gaze: being seen', () => {
  it('never sees a hero standing still', () => {
    const { sim } = gazeSim();
    expect(spotted(waitUntilTick(sim, 1300))).toEqual([]);
  });

  it('sees a step started while the eyes are open: every hatchling rises (standing up takes 0.08 s) and chases, the eyes still open', () => {
    const { gaze, sim } = gazeSim();
    const events = stepOnTick(sim, 500, FIRST_STEP);
    expect(spotted(events)).toEqual([{ type: 'gazeSpotted', recruited: sim.hunters.map((hunter) => hunter.id) }]);
    expect(gaze.spottedTick).toBe(500);
    // Chasing from now, but held for the 5 ticks it takes to stand up (500–504), so none slides
    // along while the game still shows the bowing frame.
    expect(GAZE_RISE_TICKS).toBe(5);
    expect(sim.hunters.every((hunter) => hunter.state === 'chase' && hunter.held)).toBe(true);
    waitUntilTick(sim, 505);
    expect(sim.hunters.every((hunter) => hunter.held)).toBe(true);
    tick(sim, NO_INPUT); // 505: up
    expect(sim.hunters.every((hunter) => hunter.state === 'chase' && !hunter.held)).toBe(true);

    expect(waitUntilTick(sim, 540).filter((event) => event.type === 'huntersBowed'), 'no bowing again in this opening').toEqual([]);
  });

  it('the risen hatchlings really come, while the eyes are still open', () => {
    // A hero inside the entry's safe zone can't be seen at all, so this one is out on the route
    // (a test shortcut: put there while the hatchlings bow, so none saw it arrive).
    const { gaze, sim } = gazeSim();
    const route = pathBetween(ANTECHAMBER.grid, ANTECHAMBER.start, ANTECHAMBER.exit, (p) => isOpenTile(ANTECHAMBER.grid, p)) ?? [];
    const [out, next] = [route[5], route[6]];
    if (!out || !next) throw new Error('route too short');
    waitUntilTick(sim, 499);
    placeAt(sim.hero, out);
    const distance = (hunter: Hunter): number => distanceAt(sim.maze.grid, sim.heroDistance, currentTile(hunter));

    stepOnTick(sim, 500, directionBetween(out, next));
    expect(sim.hunters.every((hunter) => hunter.state === 'chase')).toBe(true);
    // Hunters never cross the safe zone, and in the Antechamber it cuts some tiles off from others:
    // every hatchling that can reach the hero comes closer (seed 11: one of the three can).
    const before = sim.hunters.map(distance);
    const able = sim.hunters.filter((_hunter, i) => before[i] !== UNREACHABLE);
    expect(able.length).toBeGreaterThan(0);
    waitUntilTick(sim, 560);
    expect(gaze.phase).toBe('open');
    for (const hunter of able) expect(distance(hunter)).toBeLessThan(before[sim.hunters.indexOf(hunter)] ?? 0);
  });

  it('is safe in the tick the eyes open, but not in the next one', () => {
    const atOpening = gazeSim();
    expect(spotted(stepOnTick(atOpening.sim, 480, FIRST_STEP))).toEqual([]);
    const justAfter = gazeSim();
    expect(spotted(stepOnTick(justAfter.sim, 481, FIRST_STEP))).toHaveLength(1);
  });

  it('is safe for a step already under way when the eyes open', () => {
    // A step takes 140 ms (8.4 ticks): started at 475, it ends after 480, and no new one starts.
    const { sim } = gazeSim();
    const events = stepOnTick(sim, 475, FIRST_STEP);
    events.push(...waitUntilTick(sim, 600));
    expect(sim.hero.steps).toBe(1);
    expect(spotted(events)).toEqual([]);
  });

  it('sees the hero once per opening, and again in the next one', () => {
    const { sim } = gazeSim();
    const back: Direction = { up: 'down', down: 'up', left: 'right', right: 'left' }[FIRST_STEP] as Direction;
    const events = [
      ...stepOnTick(sim, 500, FIRST_STEP),
      ...stepOnTick(sim, 540, back),
      ...stepOnTick(sim, 1100, FIRST_STEP),
    ];
    expect(sim.hero.steps).toBe(3);
    expect(spotted(events)).toHaveLength(2);
  });

  it('leaves a hatchling cooling down after a catch bowed; a stamina cooldown rises; a chaser keeps its own chase', () => {
    const { sim } = gazeSim();
    waitUntilTick(sim, 500);
    const [cooling, tired, chaser] = threeHunters(sim);
    cooling.state = 'cooldown';
    cooling.cooldownTicks = 120;
    tired.state = 'search';
    tired.cooldownTicks = 120;
    tired.lastSeen = tired.from;
    chaser.state = 'chase';
    chaser.chaseTicks = 200;

    const events = stepOnTick(sim, 500, FIRST_STEP);
    expect(spotted(events)[0]).toEqual({ type: 'gazeSpotted', recruited: [tired.id, chaser.id] });
    expect(cooling).toMatchObject({ state: 'cooldown', held: true, cooldownTicks: 120 });
    // Standing up (held, clocks paused) for ticks 500–504.
    expect(tired).toMatchObject({ state: 'chase', held: true, cooldownTicks: 0, chaseTicks: 0 });
    expect(chaser).toMatchObject({ state: 'chase', held: true, chaseTicks: 200 });

    waitUntilTick(sim, 506); // up at 505
    expect(cooling).toMatchObject({ state: 'cooldown', held: true, cooldownTicks: 120 });
    expect(tired).toMatchObject({ state: 'chase', held: false, chaseTicks: 1 });
    // Its chase goes on from where it was (one more tick of it), not from the start.
    expect(chaser).toMatchObject({ state: 'chase', held: false, chaseTicks: 201 });
  });
});

/** The first three hunters, which every test here has. */
function threeHunters(sim: MazeSim): [Hunter, Hunter, Hunter] {
  const [a, b, c] = sim.hunters;
  if (!a || !b || !c) throw new Error('three hunters expected');
  return [a, b, c];
}

describe('The Gaze: reverence', () => {
  it('when the eyes open, every hatchling finishes the step it is on, then stands still until they shut', () => {
    const { sim } = gazeSim();
    waitUntilTick(sim, 480);
    // The tile each one is stepping onto (or standing on) as the eyes open.
    const stepEnds = sim.hunters.map((hunter) => ({ ...hunter.to }));
    tick(sim, NO_INPUT);
    expect(sim.hunters.every((hunter) => hunter.held)).toBe(true);

    // A drake's wander step is 300 ms: by 0.5 s every one has arrived, and none moves again.
    waitUntilTick(sim, 511);
    sim.hunters.forEach((hunter, i) => {
      expect(isMoving(hunter)).toBe(false);
      expect(hunter.from).toEqual(stepEnds[i]);
    });
    waitUntilTick(sim, 600);
    sim.hunters.forEach((hunter, i) => expect(hunter.from).toEqual(stepEnds[i]));

    // The eyes shut at 600: they carry on wandering.
    waitUntilTick(sim, 640);
    expect(sim.hunters.every((hunter) => !hunter.held)).toBe(true);
    expect(sim.hunters.some((hunter) => isMoving(hunter))).toBe(true);
  });

  it('while bowed, no clock runs: a chase, a stamina cooldown and a cooldown after a catch carry on where they were', () => {
    const { sim } = gazeSim();
    waitUntilTick(sim, 480);
    const [chaser, tired, cooling] = threeHunters(sim);
    chaser.state = 'chase';
    chaser.chaseTicks = 200;
    // The hero stands in the safe zone, out of sight: unbowed, 90 more ticks of this would end the chase.
    chaser.lostTicks = 30;
    tired.state = 'search';
    tired.cooldownTicks = 90;
    tired.lastSeen = tired.from;
    cooling.state = 'cooldown';
    cooling.cooldownTicks = 100;

    // The whole opening (ticks 480–599), then standing up as the eyes shut (600–604).
    waitUntilTick(sim, 605);
    expect(chaser).toMatchObject({ state: 'chase', chaseTicks: 200, lostTicks: 30 });
    expect(tired).toMatchObject({ state: 'search', cooldownTicks: 90 });
    expect(cooling).toMatchObject({ state: 'cooldown', cooldownTicks: 100 });

    tick(sim, NO_INPUT); // 605: up, and every clock moves on by one tick
    expect(chaser).toMatchObject({ state: 'chase', chaseTicks: 201, lostTicks: 31 });
    expect(tired.cooldownTicks).toBe(89);
    expect(cooling).toMatchObject({ state: 'cooldown', cooldownTicks: 99 });
  });

  it('while bowed, a hatchling neither sees the hero beside it nor answers a shout; once up again it does', () => {
    const { sim } = gazeSim();
    waitUntilTick(sim, 541);
    const [watcher, shouter] = threeHunters(sim);
    expect(watcher.state).toBe('wander');
    // A test shortcut: put the hero on a tile next to the bowed hatchling, outside the safe zone.
    const beside = neighbours(sim.maze.grid, watcher.from).find(
      (point: Point) => isOpenTile(sim.maze.grid, point) && !isInSafeZone(sim.maze, point),
    );
    if (!beside) throw new Error('no tile beside the hatchling');
    placeAt(sim.hero, beside);

    const whileOpen = waitUntilTick(sim, 600);
    expect(whileOpen.filter((event) => event.type === 'shout')).toEqual([]);
    expect(watcher.state).toBe('wander');
    expect(recruitAround(shouter, sim.hunters, hunterWorld(sim))).toEqual([]);

    // The eyes shut at 600; standing up holds it for 600–604 (still blind); at 605 it sees the hero.
    const standingUp = waitUntilTick(sim, 605);
    expect(standingUp.filter((event) => event.type === 'shout')).toEqual([]);
    const up = tick(sim, NO_INPUT);
    expect(up.some((event) => event.type === 'shout' && event.hunterId === watcher.id)).toBe(true);
  });

  it('reports each hatchling bowing once per opening, and again in the next', () => {
    const { sim } = gazeSim();
    const bowed: { id: string; at: number }[] = [];
    while (sim.elapsedTicks < 1200) {
      for (const event of tick(sim, NO_INPUT)) {
        if (event.type === 'huntersBowed') bowed.push(...event.hunterIds.map((id) => ({ id, at: sim.elapsedTicks })));
      }
    }
    const ids = sim.hunters.map((hunter) => hunter.id).sort();
    const inOpening = (from: number) => bowed.filter(({ at }) => at >= from && at < from + 120);
    for (const opening of [480, 1080]) {
      expect(inOpening(opening).map(({ id }) => id).sort()).toEqual(ids);
      // Each within its last step's time (300 ms, plus the tick it is seen in).
      expect(inOpening(opening).every(({ at }) => at <= opening + 19)).toBe(true);
    }
    expect(bowed).toHaveLength(2 * ids.length);
  });

  it('records when each bowed hatchling stands up (for the rising frames): as the eyes shut, or as it rises', () => {
    const { gaze, sim } = gazeSim();
    waitUntilTick(sim, 600);
    expect(gaze.bowedAt.size).toBe(3);
    expect(gaze.roseAt.size).toBe(0);
    tick(sim, NO_INPUT); // 600: the eyes shut
    expect(gaze.bowedAt.size).toBe(0);
    expect([...gaze.roseAt.values()]).toEqual([600, 600, 600]);

    // The next opening: they bow again; the hero moves at 1110 and they all rise at once.
    stepOnTick(sim, 1110, FIRST_STEP);
    expect(gaze.bowedAt.size).toBe(0);
    expect([...gaze.roseAt.values()]).toEqual([1110, 1110, 1110]);
  });
});
