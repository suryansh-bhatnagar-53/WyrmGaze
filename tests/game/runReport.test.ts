import { describe, expect, it } from 'vitest';
import type { MazeResult } from '../../src/core/run';
import { reportLines } from '../../src/game/runReport';

const sp = (n: number): string => ' '.repeat(n);
const HEADER = `#  Cave${sp(16)}Steps  Shortest  Par  Verdict`;

function mossy(steps: number, verdict: MazeResult['verdict']): MazeResult {
  return { mazeId: 'mossy-entrance', name: 'Mossy Entrance', shortestPath: 50, par: 60, steps, verdict };
}

describe('reportLines: the end-screen table', () => {
  it('a row per cleared maze: cave, steps, shortest, par, verdict', () => {
    const lines = reportLines([mossy(50, 3), mossy(56, 1)]);
    expect(lines.map((line) => line.trimEnd())).toEqual([
      HEADER,
      `1  Mossy Entrance${sp(9)}50${sp(8)}50${sp(3)}60  +3`,
      `2  Mossy Entrance${sp(9)}56${sp(8)}50${sp(3)}60  +1`,
    ]);
  });

  it('adds the maze the hero died in, marked CAUGHT or BURNED, with no verdict', () => {
    const death = { mazeNumber: 2, name: 'Mossy Entrance', shortestPath: 50, par: 60, steps: 83, cause: 'caught' as const };
    const lines = reportLines([mossy(91, -1)], death);
    expect(lines[1]?.trimEnd()).toBe(`1  Mossy Entrance${sp(9)}91${sp(8)}50${sp(3)}60  -1`);
    expect(lines[2]?.trimEnd()).toBe(`2  Mossy Entrance${sp(9)}83${sp(8)}50${sp(3)}60  CAUGHT`);
    expect(reportLines([], { ...death, mazeNumber: 1, cause: 'burned' })[1]).toContain('BURNED');
  });

  it('marks the final trial instead of giving it a verdict', () => {
    const lines = reportLines([mossy(50, 3), mossy(50, 3), mossy(50, 3), mossy(50, 3), mossy(50, 3), mossy(60, null)]);
    expect(lines).toHaveLength(7);
    expect(lines[6]?.trimEnd()).toMatch(/^6 .* \(trial\)$/);
  });

  it('pads every line to the same length, so a centred block lines up', () => {
    const death = { mazeNumber: 3, name: 'A cave with a very long name indeed', shortestPath: 120, par: 144, steps: 1234, cause: 'burned' as const };
    const lines = reportLines([mossy(50, 3), mossy(60, 0)], death);
    expect(new Set(lines.map((line) => line.length)).size).toBe(1);
    expect(lines[3]).toContain('A cave with a very'); // cut to the column width
  });
});
