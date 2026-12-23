import { describe, expect, it } from 'vitest';
import wyrmsAntechamber from '../../src/data/mazes/wyrms-antechamber.json';
import { loadMaze } from '../../src/core/maze';
import { createMazeSim, tick, type MazeSim } from '../../src/core/mazeSim';
import type { MoveInput } from '../../src/core/player';
import { LAVA_RUSH_STUDY_END_TICK, createLavaRush, type LavaRush } from '../../src/core/trials/lavaRush';
import {
  BEAM_COUNTDOWN_STRENGTH,
  VENT_STUDY_GLOW,
  beamAppearsOn,
  beamStrength,
  countdownDigit,
  studyReadout,
  studySecondsLeft,
  ventGlow,
} from '../../src/game/lavaRushTimeline';
import { DRAKE_HATCHLING } from '../core/testMazes';

const NO_INPUT: MoveInput = { pressed: [], held: [] };
/** A first step: right of the Antechamber's entry is open floor. */
const STEP_RIGHT: MoveInput = { pressed: ['right'], held: [] };

function lavaRush(): { sim: MazeSim; rush: LavaRush } {
  const rush = createLavaRush();
  return { sim: createMazeSim(loadMaze(wyrmsAntechamber), DRAKE_HATCHLING, 1, 3, rush), rush };
}

describe('the Lava Rush beam', () => {
  it('appears with the burn (0.3 s), is full by 0.6 s and stays full until the study time (1 s)', () => {
    expect(beamStrength(17, null)).toBe(0);
    expect(beamStrength(18, null)).toBe(0);
    expect(beamStrength(27, null)).toBeCloseTo(0.5);
    expect(beamStrength(36, null)).toBe(1);
    expect(beamStrength(59, null)).toBe(1);
  });

  it('settles to half for the study time and the countdown, then fades out over 0.4 s once the vents open', () => {
    expect(beamStrength(60, null)).toBe(1);
    expect(beamStrength(75, null)).toBeCloseTo(0.75);
    expect(beamStrength(90, null)).toBe(BEAM_COUNTDOWN_STRENGTH);
    expect(beamStrength(1259, null)).toBe(BEAM_COUNTDOWN_STRENGTH);
    expect(beamStrength(1260, 1260)).toBe(BEAM_COUNTDOWN_STRENGTH);
    expect(beamStrength(1272, 1260)).toBeCloseTo(BEAM_COUNTDOWN_STRENGTH / 2);
    expect(beamStrength(1284, 1260)).toBe(0);
    expect(beamStrength(1500, 1260)).toBe(0);
  });

  it('plays its sound on one tick only, the burn', () => {
    const ticks = Array.from({ length: 400 }, (_, i) => i + 1).filter(beamAppearsOn);
    expect(ticks).toEqual([18]);
  });

  it('with Reduce flashes, never goes above the strength it settles at, and is otherwise the same (D9)', () => {
    for (let t = 0; t <= 1400; t++) {
      const lavaStart = t >= 1260 ? 1260 : null;
      const normal = beamStrength(t, lavaStart);
      const reduced = beamStrength(t, lavaStart, true);
      expect(reduced, `tick ${t}`).toBeLessThanOrEqual(BEAM_COUNTDOWN_STRENGTH);
      expect(reduced, `tick ${t}`).toBe(Math.min(normal, BEAM_COUNTDOWN_STRENGTH));
    }
    // Still there to find the exit by, through the study time and the countdown.
    expect(beamStrength(600, null, true)).toBe(BEAM_COUNTDOWN_STRENGTH);
  });
});

describe('the study time', () => {
  it('shows "MOVE WHEN READY" with the study time left, full through the intro, until the countdown starts', () => {
    const { sim, rush } = lavaRush();
    const changes: string[] = [];
    let last = studyReadout(rush, sim.elapsedTicks);
    expect(last).toBe('MOVE WHEN READY 0:15');
    while (sim.elapsedTicks < LAVA_RUSH_STUDY_END_TICK + 10) {
      tick(sim, NO_INPUT);
      const line = studyReadout(rush, sim.elapsedTicks);
      if (line !== last) changes.push(`${String(line)}@${sim.elapsedTicks}`);
      last = line;
    }
    // 0:15 from the start through the intro and the study's first second (rounded up, like the
    // timer); one less each second after; gone at 16 s, as the countdown starts.
    expect(changes[0]).toBe('MOVE WHEN READY 0:14@120');
    expect(changes[13]).toBe('MOVE WHEN READY 0:01@900');
    expect(changes[14]).toBe(`null@${LAVA_RUSH_STUDY_END_TICK}`);
    expect(changes).toHaveLength(15);
  });

  it('ends with the first step', () => {
    const { sim, rush } = lavaRush();
    for (let i = 0; i < 200; i++) tick(sim, NO_INPUT);
    expect(studySecondsLeft(rush, sim.elapsedTicks)).toBe(13);
    tick(sim, STEP_RIGHT);
    expect(sim.hero.steps).toBe(1);
    expect(studySecondsLeft(rush, sim.elapsedTicks)).toBeNull();
    expect(studyReadout(rush, sim.elapsedTicks)).toBeNull();
  });

  it('stands still while the maze is paused (no ticks run)', () => {
    const { sim, rush } = lavaRush();
    for (let i = 0; i < 300; i++) tick(sim, NO_INPUT);
    const beforePause = studyReadout(rush, sim.elapsedTicks);
    // Paused: MazeScene runs no ticks however long the Pause overlay is up.
    expect(studyReadout(rush, sim.elapsedTicks)).toBe(beforePause);
    tick(sim, NO_INPUT);
    expect(beforePause).toBe('MOVE WHEN READY 0:11');
    expect(studyReadout(rush, sim.elapsedTicks)).toBe('MOVE WHEN READY 0:11');
  });
});

describe("the vents' glow", () => {
  it('rises with the beam to a faint glow while the hero studies, swells over the countdown, and goes as the vents open', () => {
    const { sim, rush } = lavaRush();
    expect(ventGlow(rush, sim)).toBe(0);
    for (let i = 0; i < 100; i++) tick(sim, NO_INPUT);
    expect(ventGlow(rush, sim)).toBeCloseTo(VENT_STUDY_GLOW);
    tick(sim, STEP_RIGHT); // tick 101 starts the countdown
    expect(ventGlow(rush, sim)).toBeCloseTo(VENT_STUDY_GLOW);
    for (let i = 0; i < 150; i++) tick(sim, NO_INPUT);
    expect(ventGlow(rush, sim)).toBeCloseTo((VENT_STUDY_GLOW + 1) / 2);
    while (!sim.lava.started) tick(sim, NO_INPUT);
    expect(sim.elapsedTicks).toBe(401);
    expect(ventGlow(rush, sim)).toBe(0);
  });
});

describe('the Lava Rush countdown', () => {
  it('shows nothing while the hero studies, then 5, 4, 3, 2, 1 a second each from its first step, and nothing once the vents open', () => {
    const { sim, rush } = lavaRush();
    const changes: string[] = [];
    let last = countdownDigit(rush, sim);
    expect(last).toBeNull();
    while (sim.elapsedTicks < 800) {
      tick(sim, sim.elapsedTicks + 1 === 400 ? STEP_RIGHT : NO_INPUT);
      const digit = countdownDigit(rush, sim);
      if (digit !== last) changes.push(`${String(digit)}@${sim.elapsedTicks}`);
      last = digit;
    }
    expect(changes).toEqual(['5@400', '4@460', '3@520', '2@580', '1@640', 'null@700']);
  });
});
