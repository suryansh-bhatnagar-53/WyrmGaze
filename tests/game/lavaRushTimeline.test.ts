import { describe, expect, it } from 'vitest';
import wyrmsAntechamber from '../../src/data/mazes/wyrms-antechamber.json';
import { loadMaze } from '../../src/core/maze';
import { createMazeSim, tick } from '../../src/core/mazeSim';
import { createLavaRush } from '../../src/core/trials/lavaRush';
import { BEAM_COUNTDOWN_STRENGTH, beamAppearsOn, beamStrength, countdownDigit } from '../../src/game/lavaRushTimeline';
import { DRAKE_HATCHLING } from '../core/testMazes';

const NO_INPUT = { pressed: [], held: [] };

describe('the Lava Rush beam', () => {
  it('appears with the burn (0.3 s), is full by 0.6 s and stays full until the countdown (1 s)', () => {
    expect(beamStrength(17, null)).toBe(0);
    expect(beamStrength(18, null)).toBe(0);
    expect(beamStrength(27, null)).toBeCloseTo(0.5);
    expect(beamStrength(36, null)).toBe(1);
    expect(beamStrength(59, null)).toBe(1);
  });

  it('settles to half during the countdown, then fades out over 0.4 s once the vents open', () => {
    expect(beamStrength(60, null)).toBe(1);
    expect(beamStrength(75, null)).toBeCloseTo(0.75);
    expect(beamStrength(90, null)).toBe(BEAM_COUNTDOWN_STRENGTH);
    expect(beamStrength(359, null)).toBe(BEAM_COUNTDOWN_STRENGTH);
    expect(beamStrength(360, 360)).toBe(BEAM_COUNTDOWN_STRENGTH);
    expect(beamStrength(372, 360)).toBeCloseTo(BEAM_COUNTDOWN_STRENGTH / 2);
    expect(beamStrength(384, 360)).toBe(0);
    expect(beamStrength(600, 360)).toBe(0);
  });

  it('plays its sound on one tick only, the burn', () => {
    const ticks = Array.from({ length: 400 }, (_, i) => i + 1).filter(beamAppearsOn);
    expect(ticks).toEqual([18]);
  });
});

describe('the Lava Rush countdown', () => {
  it('shows 5, 4, 3, 2, 1, a second each from 1 s, and nothing once the vents open', () => {
    const drake = DRAKE_HATCHLING;
    const sim = createMazeSim(loadMaze(wyrmsAntechamber), drake, 1, 3, createLavaRush());
    const changes: string[] = [];
    let last = countdownDigit(sim);
    while (sim.elapsedTicks < 420) {
      tick(sim, NO_INPUT);
      const digit = countdownDigit(sim);
      if (digit !== last) changes.push(`${String(digit)}@${sim.elapsedTicks}`);
      last = digit;
    }
    expect(countdownDigit(createMazeSim(loadMaze(wyrmsAntechamber), drake, 1, 3, createLavaRush()))).toBeNull();
    expect(changes).toEqual(['5@60', '4@120', '3@180', '2@240', '1@300', 'null@360']);
  });
});
