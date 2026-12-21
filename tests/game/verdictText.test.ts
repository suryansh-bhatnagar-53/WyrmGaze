import { describe, expect, it } from 'vitest';
import { CAP_LINE, FLOOR_LINE, hunterChangeLines, judgementLine, wyrmLine } from '../../src/game/verdictText';

describe('hunterChangeLines: the real change after the clamp', () => {
  it('shows the change when the verdict moves the hunters in full', () => {
    expect(hunterChangeLines(3, 3)).toEqual(['Hunters in the next maze: +3']);
    expect(hunterChangeLines(1, 1)).toEqual(['Hunters in the next maze: +1']);
    expect(hunterChangeLines(-1, -1)).toEqual(['Hunters in the next maze: -1']);
  });

  it('Mossy +3, +3, −1: "+2" with the cap line, then the cap line alone, then "-1"', () => {
    expect(hunterChangeLines(3, 2)).toEqual(['Hunters in the next maze: +2', CAP_LINE]);
    expect(hunterChangeLines(3, 0)).toEqual([CAP_LINE]);
    expect(hunterChangeLines(-1, -1)).toEqual(['Hunters in the next maze: -1']);
  });

  it('never shows a + when the count does not move', () => {
    for (const verdict of [3, 2, 1] as const) {
      const lines = hunterChangeLines(verdict, 0);
      expect(lines).toEqual([CAP_LINE]);
      expect(lines.join(' ')).not.toContain('+');
    }
  });

  it('says so when the floor stops a −1', () => {
    expect(hunterChangeLines(-1, 0)).toEqual([FLOOR_LINE]);
  });

  it('a 0 verdict changes nothing', () => {
    expect(hunterChangeLines(0, 0)).toEqual(['Hunters in the next maze: no change']);
  });
});

describe('the Wyrm\'s words', () => {
  it('has a line for every verdict', () => {
    for (const verdict of [3, 2, 1, 0, -1] as const) expect(wyrmLine(verdict).length).toBeGreaterThan(0);
    expect(new Set([3, 2, 1, 0, -1].map((v) => wyrmLine(v as 3 | 2 | 1 | 0 | -1))).size).toBe(5);
  });

  it('names the outcome of the judgement', () => {
    expect(judgementLine('impressed')).toContain('challenge');
    expect(judgementLine('bored')).toContain('Lava Rush');
    expect(judgementLine('coinToss')).toContain('coin');
  });
});
