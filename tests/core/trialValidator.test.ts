/**
 * The trial validator's self-tests (Suryansh's D8): each rule is broken on purpose, to prove it
 * fires. content.test.ts runs the validator on the real final maze.
 */
import { describe, expect, it } from 'vitest';
import challenges from '../../src/data/challenges.json';
import wyrmsAntechamber from '../../src/data/mazes/wyrms-antechamber.json';
import { checkChallengeDef, type ChallengeDef } from '../../src/core/challenge';
import { autopilotInput, createAutopilot } from '../../src/core/autopilot';
import { loadMaze, shortestRoutes, type Maze, type MazeDef } from '../../src/core/maze';
import { createMazeSim, tick } from '../../src/core/mazeSim';
import type { ChallengeId } from '../../src/core/runShape';
import { createLavaRush, LAVA_RUSH_STUDY_END_TICK } from '../../src/core/trials/lavaRush';
import { finalTrialProblems } from '../../src/core/trials/trialValidator';
import { DRAKE_HATCHLING, makeMaze } from './testMazes';

const ANTECHAMBER = loadMaze(wyrmsAntechamber);
const REAL = (challenges as unknown[]).map(checkChallengeDef);

/** The real challenges, with some numbers changed. */
function challengesWith(changes: Partial<Record<ChallengeId, Record<string, number>>> = {}): (id: ChallengeId) => ChallengeDef {
  return (id) => {
    const def = REAL.find((challenge) => challenge.id === id);
    if (!def) throw new Error(`no ${id}`);
    return { ...def, params: { ...def.params, ...changes[id] } };
  };
}

const problemsOf = (maze: Maze, changes = {}): string[] => finalTrialProblems(maze, DRAKE_HATCHLING, challengesWith(changes));
const about = (problems: string[], trial: string): string[] => problems.filter((problem) => problem.startsWith(trial));

/** Lava Rush: the hero stands through the study time, then walks the shortest route `lateTicks` after the countdown starts. */
function clearsSettingOffAfter(maze: Maze, lateTicks: number): boolean {
  const sim = createMazeSim(maze, DRAKE_HATCHLING, 1, 0, createLavaRush());
  const pilot = createAutopilot(shortestRoutes(maze)[0] ?? []);
  while (sim.status === 'playing' && sim.elapsedTicks < 3000) {
    tick(sim, autopilotInput(pilot, sim.hero, sim.elapsedTicks >= LAVA_RUSH_STUDY_END_TICK + lateTicks));
  }
  return sim.status === 'cleared';
}

/** A 47-step corridor from S to X, with one vent under the corridor at column `ventX`. */
function corridor(ventX: number): Maze {
  const wall = '#'.repeat(50);
  const below = wall.slice(0, ventX) + 'V' + wall.slice(ventX + 1);
  return makeMaze([wall, `#S${'.'.repeat(46)}X#`, below]);
}

describe('the trial validator', () => {
  it('passes the real Antechamber with the real numbers', () => {
    expect(problemsOf(ANTECHAMBER)).toEqual([]);
  });

  it('Lava Rush: fires when the lava cuts off a hero who sets off 10% late after the countdown starts', () => {
    // A vent by S: the lava chases him from behind and never catches up. A vent next to X: it
    // reaches the corridor 5.4 s after the countdown starts, when he is still 10 tiles away.
    expect(about(problemsOf(corridor(3)), 'Lava Rush')).toEqual([]);
    expect(about(problemsOf(corridor(47)), 'Lava Rush')).toEqual([
      'Lava Rush: on shortest route 1 of 1, a hero who sets off 40 ticks after the countdown starts (10% of its 394-tick walk) ends burned; every shortest route needs at least 10% to spare',
    ]);
  });

  it('Lava Rush: fires when a route clears from the countdown start, but with less than 10% to spare', () => {
    // Column 36: setting off as the countdown starts, he is past the vent's tile as the lava
    // reaches it; 40 ticks (10%) later, he isn't.
    expect(clearsSettingOffAfter(corridor(36), 0)).toBe(true);
    expect(clearsSettingOffAfter(corridor(36), 40)).toBe(false);
    expect(about(problemsOf(corridor(36)), 'Lava Rush')).toHaveLength(1);
  });

  it('Lava Rush: checks every shortest route (the Antechamber with its old vents fails on both)', () => {
    // Before 2026-12-23 the vents at (17, 4) and (25, 4) left the route up column 27 6% to spare
    // (29 ticks) and cut off the one along row 5 even from the countdown's start.
    const oldVents = loadMaze({
      ...(wyrmsAntechamber as MazeDef),
      grid: wyrmsAntechamber.grid.map((row, y) => {
        if (y === 3) return '#.#...#...#.#.#.....#...#...#';
        if (y === 4) return '#.#.#.#.#.#.#.###V#.#####V#.#';
        if (y === 11) return '#.....#.#.#...#.#.#.V.....#.#';
        return row;
      }),
    });
    expect(about(problemsOf(oldVents), 'Lava Rush')).toEqual([
      'Lava Rush: on shortest route 1 of 2, a hero who sets off 49 ticks after the countdown starts (10% of its 486-tick walk) ends burned; every shortest route needs at least 10% to spare',
      'Lava Rush: on shortest route 2 of 2, a hero who sets off 49 ticks after the countdown starts (10% of its 486-tick walk) ends burned; every shortest route needs at least 10% to spare',
    ]);
  });

  it('Sealed Gate: fires when no rune pair fits the placement rules and the detour band', () => {
    expect(problemsOf(ANTECHAMBER, { 'sealed-gate': { minDetour: 200, maxDetour: 300 } })).toEqual([
      'Sealed Gate: no pair of rune tiles is 12+ steps from S, X and each other with a walk through both of shortest + 200 to + 300 steps',
    ]);
    // In a corridor every pair lies on the only route: no detour at all.
    expect(about(problemsOf(corridor(3)), 'Sealed Gate')).toHaveLength(1);
  });

  it('The Gaze: fires when the eyes leave too little walking time for the fairness rule', () => {
    // Open 7 s of every 10: 24 s of walking in 80 s, below the fair 32.7 s. The walk still clears.
    expect(problemsOf(ANTECHAMBER, { 'the-gaze': { warningMs: 500, openMs: 7000 } })).toEqual([
      "The Gaze: the eyes leave 30% of the time for walking: 24.0 s of the 80 s timer, below the fairness rule's 32.7 s",
    ]);
  });

  it('The Gaze: fires when a hero who waits out every opening runs out of time', () => {
    // Open from the start and 94% of the time: he walks 0.6 s in every 10, and the lava wins.
    const problems = problemsOf(ANTECHAMBER, { 'the-gaze': { firstWarningMs: 0, warningMs: 300, openMs: 9400 } });
    expect(problems).toHaveLength(2);
    expect(problems[1]).toBe('The Gaze: a hero who stands still while the eyes are open ends burned, not cleared unseen');
  });

  it("Lights Out: fires when the exit doesn't glow, or the hunters in the dark can't be heard", () => {
    expect(problemsOf(ANTECHAMBER, { 'lights-out': { exitGlowTiles: 0 } })).toEqual([
      "Lights Out: the exit must keep its glow (exitGlowTiles at least 1), or it can't be found in the dark",
    ]);
    expect(problemsOf(ANTECHAMBER, { 'lights-out': { hearNearest: 0 } })).toEqual([
      'Lights Out: the hunters outside the light must be heard (hearNearest and hearSteps at least 1)',
    ]);
  });
});
