import { describe, expect, it } from 'vitest';
import { createRandom } from '../../src/core/random';
import { huntersFor, recordClear, startRun } from '../../src/core/run';
import { devClearSteps } from '../../src/core/scoring';
import {
  CAP_LINE,
  FLOOR_LINE,
  hunterChangeLines,
  judgementLine,
  nextCaveLine,
  wyrmLine,
} from '../../src/game/verdictText';

describe('nextCaveLine: the next cave and its real hunter count', () => {
  it('names the cave and the count, with "hunter" for one', () => {
    expect(nextCaveLine('Fungal Grotto', 3)).toBe('Next: Fungal Grotto · 3 hunters');
    expect(nextCaveLine('Crystal Veins', 1)).toBe('Next: Crystal Veins · 1 hunter');
  });

  it('hand test: keys 1, 1, 3, 2 on mazes 1–4 (bases 2, 2, 3, 3, then the Forge, 3) say 4, 6, 5 and 5 hunters', () => {
    const bases = [2, 2, 3, 3, 3];
    const keys = devClearSteps(50); // any maze size works the same way
    const steps = [keys.perfect, keys.perfect, keys.tooMany, keys.atPar]; // +3, +3, −1, 0
    let run = startRun(1, ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'], createRandom(1));
    const lines: string[] = [];
    steps.forEach((count, i) => {
      const nextBase = bases[i + 1] ?? 0;
      run = recordClear(run, { mazeId: `m${i + 1}`, name: 'Cave', shortestPath: 50, par: 60, steps: count }, nextBase).run;
      lines.push(nextCaveLine(i === 3 ? 'Obsidian Forge' : 'Cave', huntersFor(nextBase, run.modifier)));
    });
    expect(lines).toEqual([
      'Next: Cave · 4 hunters',
      'Next: Cave · 6 hunters',
      'Next: Cave · 5 hunters',
      'Next: Obsidian Forge · 5 hunters',
    ]);
  });
});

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
