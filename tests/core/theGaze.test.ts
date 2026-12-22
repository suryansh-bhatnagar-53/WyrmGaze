/**
 * The Gaze (Suryansh's D5) on the real Wyrm's Antechamber, with challenges.json's own numbers:
 * shut 7 s, warning 1 s, open 2 s, every 10 s. Starting a step while the eyes are open is seen;
 * a step already under way, or started in the tick they open, is not. Being seen recruits every
 * hunter that isn't cooling down, once per opening.
 */
import { describe, expect, it } from 'vitest';
import challenges from '../../src/data/challenges.json';
import wyrmsAntechamber from '../../src/data/mazes/wyrms-antechamber.json';
import { pathBetween } from '../../src/core/bfs';
import { challengeParam, checkChallengeDef } from '../../src/core/challenge';
import type { Direction } from '../../src/core/grid';
import { isOpenTile, loadMaze } from '../../src/core/maze';
import { createMazeSim, tick, type MazeSim, type SimEvent } from '../../src/core/mazeSim';
import type { MoveInput } from '../../src/core/player';
import { createTheGaze, gazePhaseAt, gazeTiming, type GazeParams } from '../../src/core/trials/theGaze';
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

  it('sees a step started while the eyes are open, and every hunter joins the chase', () => {
    const { gaze, sim } = gazeSim();
    const events = stepOnTick(sim, 500, FIRST_STEP);
    expect(spotted(events)).toEqual([{ type: 'gazeSpotted', recruited: sim.hunters.map((hunter) => hunter.id) }]);
    expect(gaze.spottedTick).toBe(500);
    expect(sim.hunters.every((hunter) => hunter.state === 'chase')).toBe(true);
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

  it('leaves hunters that are cooling down alone, as a shout would', () => {
    const { sim } = gazeSim();
    waitUntilTick(sim, 500);
    const resting = sim.hunters[0];
    if (!resting) throw new Error('no hunter');
    resting.cooldownTicks = 120;
    const stateBefore = resting.state;
    const events = stepOnTick(sim, 500, FIRST_STEP);
    expect(spotted(events)[0]).toEqual({ type: 'gazeSpotted', recruited: sim.hunters.slice(1).map((hunter) => hunter.id) });
    expect(resting.state).toBe(stateBefore);
  });
});
