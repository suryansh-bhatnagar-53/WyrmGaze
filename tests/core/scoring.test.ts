import { describe, expect, it } from 'vitest';
import {
  BORED_AT,
  devClearSteps,
  formatVerdict,
  IMPRESSED_AT,
  judgeMood,
  MOOD_MAX,
  MOOD_MIN,
  nearPerfectAllowance,
  parFor,
  verdictFor,
  type Verdict,
} from '../../src/core/scoring';
import { MIN_SHORTEST_PATH } from '../../src/core/tuning';

/** The verdict for each step count in [from, to]. */
function verdictsFor(shortest: number, from: number, to: number): Verdict[] {
  return Array.from({ length: to - from + 1 }, (_, i) => verdictFor(from + i, shortest));
}

describe('verdictFor: the five tiers', () => {
  it('Mossy Entrance (shortest 50, par 60)', () => {
    expect(nearPerfectAllowance(50)).toBe(2);
    expect(verdictFor(50, 50)).toBe(3);
    expect(verdictFor(51, 50)).toBe(2);
    expect(verdictFor(52, 50)).toBe(2);
    expect(verdictFor(53, 50)).toBe(1);
    expect(verdictFor(59, 50)).toBe(1);
    expect(verdictFor(60, 50)).toBe(0);
    expect(verdictFor(90, 50)).toBe(0);
    expect(verdictFor(91, 50)).toBe(-1);
  });

  it('the smallest maze allowed (shortest 21, par 26)', () => {
    expect(MIN_SHORTEST_PATH).toBe(21);
    expect(verdictsFor(21, 21, 26)).toEqual([3, 2, 2, 1, 1, 0]);
    expect(verdictFor(39, 21)).toBe(0); // 1.5 × 26 = 39
    expect(verdictFor(40, 21)).toBe(-1);
  });

  it('the +2 allowance grows with the maze: 5% of shortest, never under 2', () => {
    expect(nearPerfectAllowance(21)).toBe(2);
    expect(nearPerfectAllowance(59)).toBe(2);
    expect(nearPerfectAllowance(60)).toBe(3);
    expect(nearPerfectAllowance(100)).toBe(5);
    // shortest 100: par 120; +2 up to 105, +1 from 106 to 119.
    expect(verdictFor(105, 100)).toBe(2);
    expect(verdictFor(106, 100)).toBe(1);
    expect(verdictFor(119, 100)).toBe(1);
    expect(verdictFor(120, 100)).toBe(0);
    expect(verdictFor(180, 100)).toBe(0);
    expect(verdictFor(181, 100)).toBe(-1);
  });

  it('never gets better with more steps', () => {
    for (let shortest = MIN_SHORTEST_PATH; shortest <= 200; shortest++) {
      const verdicts = verdictsFor(shortest, shortest, 2 * parFor(shortest));
      for (let i = 1; i < verdicts.length; i++) expect(verdicts[i]).toBeLessThanOrEqual(verdicts[i - 1] ?? 3);
    }
  });
});

describe('grid parity: every tier can really be walked', () => {
  // Each step changes the colour of the chessboard square the hero stands on, so
  // a clear always takes shortest, shortest + 2, shortest + 4, ... steps.
  function walkableVerdicts(shortest: number): Set<Verdict> {
    const seen = new Set<Verdict>();
    for (let steps = shortest; steps <= 2 * parFor(shortest); steps += 2) seen.add(verdictFor(steps, shortest));
    return seen;
  }

  it('from the minimum shortest path (21) up to 200, all five verdicts can be earned', () => {
    for (let shortest = MIN_SHORTEST_PATH; shortest <= 200; shortest++) {
      expect([...walkableVerdicts(shortest)].sort(), `shortest ${shortest}`).toEqual([-1, 0, 1, 2, 3]);
    }
  });

  it('at shortest 20 the +1 tier would be 23 steps only, which can never be walked (why the minimum is 21)', () => {
    expect(verdictsFor(20, 20, 24)).toEqual([3, 2, 2, 1, 0]);
    expect(walkableVerdicts(20).has(1)).toBe(false);
  });
});

describe('devClearSteps: the dev keys 1/2/3', () => {
  it('Mossy: 50, 60 and 91 steps', () => {
    expect(devClearSteps(50)).toEqual({ perfect: 50, atPar: 60, tooMany: 91 });
  });

  it('give +3, 0 and −1 for every allowed maze size', () => {
    for (let shortest = MIN_SHORTEST_PATH; shortest <= 200; shortest++) {
      const steps = devClearSteps(shortest);
      expect(verdictFor(steps.perfect, shortest)).toBe(3);
      expect(verdictFor(steps.atPar, shortest)).toBe(0);
      expect(verdictFor(steps.tooMany, shortest)).toBe(-1);
    }
  });
});

describe('formatVerdict', () => {
  it('signs positive verdicts', () => {
    expect([3, 2, 1, 0, -1].map(formatVerdict)).toEqual(['+3', '+2', '+1', '0', '-1']);
  });
});

describe('judgeMood', () => {
  it('impressed at +8 or more, bored at −3 or less, otherwise a coin toss', () => {
    expect(IMPRESSED_AT).toBe(8);
    expect(BORED_AT).toBe(-3);
    expect(judgeMood(8)).toBe('impressed');
    expect(judgeMood(7)).toBe('coinToss');
    expect(judgeMood(0)).toBe('coinToss');
    expect(judgeMood(-2)).toBe('coinToss');
    expect(judgeMood(-3)).toBe('bored');
  });

  it('handles the extremes of five verdicts', () => {
    expect([MOOD_MIN, MOOD_MAX]).toEqual([-5, 15]);
    expect(judgeMood(MOOD_MIN)).toBe('bored');
    expect(judgeMood(MOOD_MAX)).toBe('impressed');
  });
});
