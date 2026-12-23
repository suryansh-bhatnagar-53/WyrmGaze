/**
 * The trial validator's self-tests (Suryansh's D8): each rule is broken on purpose, to prove it
 * fires. content.test.ts runs the validator on the real final maze.
 */
import { describe, expect, it } from 'vitest';
import challenges from '../../src/data/challenges.json';
import wyrmsAntechamber from '../../src/data/mazes/wyrms-antechamber.json';
import { checkChallengeDef, type ChallengeDef } from '../../src/core/challenge';
import { loadMaze, type Maze } from '../../src/core/maze';
import type { ChallengeId } from '../../src/core/runShape';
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

  it('Lava Rush: fires when the lava cuts off a hero who walks from its first step', () => {
    // A vent by S: the lava chases him from behind and never catches up. A vent next to X:
    // it reaches the corridor 5.5 s after his first step, when he is still 7 tiles away.
    expect(about(problemsOf(corridor(3)), 'Lava Rush')).toEqual([]);
    expect(about(problemsOf(corridor(47)), 'Lava Rush')).toEqual([
      'Lava Rush: a hero who walks the shortest route from its first step ends burned, not cleared',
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
