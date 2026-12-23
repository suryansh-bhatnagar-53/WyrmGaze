import { describe, expect, it } from 'vitest';
import type { MazeResult } from '../../src/core/run';
import { REPORT_COLUMNS, REPORT_HEADER, reportRows, reportWidth } from '../../src/game/runReport';

function mossy(steps: number, verdict: MazeResult['verdict']): MazeResult {
  return { mazeId: 'mossy-entrance', name: 'Mossy Entrance', shortestPath: 50, par: 60, steps, verdict };
}

// The cells fitting their columns in the real font: fontMetrics.test.ts.
describe('reportRows: the end-screen table', () => {
  it('a header, then a row per cleared maze: cave, steps, shortest, par, verdict', () => {
    expect(reportRows([mossy(50, 3), mossy(56, 1)])).toEqual([
      ['#', 'Cave', 'Steps', 'Shortest', 'Par', 'Verdict'],
      ['1', 'Mossy Entrance', '50', '50', '60', '+3'],
      ['2', 'Mossy Entrance', '56', '50', '60', '+1'],
    ]);
  });

  it('adds the maze the hero died in, marked CAUGHT or BURNED, with no verdict', () => {
    const death = { mazeNumber: 2, name: 'Mossy Entrance', shortestPath: 50, par: 60, steps: 83, cause: 'caught' as const };
    const rows = reportRows([mossy(91, -1)], death);
    expect(rows[1]).toEqual(['1', 'Mossy Entrance', '91', '50', '60', '-1']);
    expect(rows[2]).toEqual(['2', 'Mossy Entrance', '83', '50', '60', 'CAUGHT']);
    expect(reportRows([], { ...death, mazeNumber: 1, cause: 'burned' })[1]?.[5]).toBe('BURNED');
  });

  it('marks the final trial instead of giving it a verdict', () => {
    const rows = reportRows([mossy(50, 3), mossy(50, 3), mossy(50, 3), mossy(50, 3), mossy(50, 3), mossy(60, null)]);
    expect(rows).toHaveLength(7);
    expect(rows[6]?.[0]).toBe('6');
    expect(rows[6]?.[5]).toBe('(trial)');
  });

  it('has a column for every cell, and fits the 480 px screen', () => {
    expect(REPORT_COLUMNS).toHaveLength(REPORT_HEADER.length);
    expect(reportWidth()).toBeLessThanOrEqual(444);
  });
});
