/**
 * Lights Out (Suryansh's D3): the rules don't change, but the hero hears the nearest 2 hunters
 * within 10 BFS steps. Sound follows the corridors: a hunter just through a wall can be far away.
 */
import { describe, expect, it } from 'vitest';
import challenges from '../../src/data/challenges.json';
import { challengeParam, checkChallengeDef } from '../../src/core/challenge';
import { createMazeSim } from '../../src/core/mazeSim';
import { createLightsOut, huntersInEarshot } from '../../src/core/trials/lightsOut';
import { DRAKE_HATCHLING, makeMaze } from './testMazes';

// Row 1 and row 3 meet only at (9, 2). From S, by BFS: (5, 1) is 4 steps, (8, 1) 7, (10, 1) and
// (9, 2) both 9, (9, 3) 10, (10, 3) 11, and (2, 3), two tiles below S, 17.
const ROWS = [
  '#############',
  '#S..........#',
  '#########.###',
  '#X..........#',
  '#############',
];

function simWithHuntersAt(spawns: { x: number; y: number }[]) {
  const maze = makeMaze(ROWS, spawns);
  return createMazeSim(maze, DRAKE_HATCHLING, 1, spawns.length, createLightsOut({ ambient: 0.03, exitGlowTiles: 2, hearSteps: 10, hearNearest: 2 }));
}

describe('Lights Out: who the hero can hear', () => {
  it('hears the nearest hunters first, by steps through the corridors, never past maxSteps', () => {
    const sim = simWithHuntersAt([
      { x: 2, y: 3 }, // 17 steps: right below S, but behind the wall
      { x: 8, y: 1 }, // 7
      { x: 10, y: 3 }, // 11
      { x: 5, y: 1 }, // 4
      { x: 9, y: 3 }, // 10
    ]);
    const ids = sim.hunters.map((hunter) => hunter.id);
    expect(huntersInEarshot(sim, 10, 5)).toEqual([
      { hunterId: ids[3], steps: 4 },
      { hunterId: ids[1], steps: 7 },
      { hunterId: ids[4], steps: 10 },
    ]);
    expect(huntersInEarshot(sim, 10, 2).map((heard) => heard.steps)).toEqual([4, 7]);
  });

  it('keeps the hunters own order at the same distance, and never hears a burned one', () => {
    const sim = simWithHuntersAt([
      { x: 10, y: 1 },
      { x: 9, y: 2 },
      { x: 5, y: 1 },
    ]);
    const [first, second, nearest] = sim.hunters;
    if (!first || !second || !nearest) throw new Error('three hunters expected');
    nearest.alive = false;
    expect(huntersInEarshot(sim, 10, 2)).toEqual([
      { hunterId: first.id, steps: 9 },
      { hunterId: second.id, steps: 9 },
    ]);
  });

  it("uses challenges.json's numbers: the nearest 2 within 10 steps, in a flat 0.03 light", () => {
    const def = checkChallengeDef((challenges as unknown[]).find((entry) => (entry as { id: string }).id === 'lights-out'));
    expect(['ambient', 'exitGlowTiles', 'hearSteps', 'hearNearest'].map((key) => challengeParam(def, key))).toEqual([0.03, 2, 10, 2]);
  });

  it('adds no rules: no hooks at all', () => {
    expect(Object.keys(createLightsOut({ ambient: 0.03, exitGlowTiles: 2, hearSteps: 10, hearNearest: 2 }))).toEqual(['params']);
  });
});
