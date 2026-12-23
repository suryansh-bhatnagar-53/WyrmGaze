/**
 * The end-screen table: the first time the player sees their steps against
 * par (Chapter 1 complete, or Game Over). One row per cleared maze, plus the
 * maze the hero died in. No Phaser here, so it can be unit-tested.
 *
 *   #  Cave                Steps  Shortest  Par  Verdict
 *   1  Mossy Entrance         50        50   60  +3
 *   2  Mossy Entrance         83        50   60  CAUGHT
 *
 * The game's font (Wyrm 6) isn't monospace, so the table can't line up by
 * padding with spaces: each row is a list of cells, and ui/reportTable.ts draws
 * every column at its own x, left- or right-aligned (REPORT_COLUMNS). The
 * column widths are in pixels; the font tests check every real cell fits.
 */
import type { MazeResult } from '../core/run';
import type { DeathCause } from '../core/runShape';
import { formatVerdict } from '../core/scoring';

/** The maze the run ended in. */
export interface DeathRow {
  readonly mazeNumber: number;
  readonly name: string;
  readonly shortestPath: number;
  readonly par: number;
  /** Steps taken before the end, including steps after a catch. */
  readonly steps: number;
  readonly cause: DeathCause;
}

/** One row's cells: #, cave, steps, shortest, par, and the verdict (or how the run ended). */
export type ReportRow = readonly [number: string, cave: string, steps: string, shortest: string, par: string, last: string];

export interface ReportColumn {
  /** In game pixels, at the ui font's size. */
  readonly width: number;
  readonly align: 'left' | 'right';
}

/** The six columns, in ReportRow's order; numbers are right-aligned so their digits line up. */
export const REPORT_COLUMNS: readonly ReportColumn[] = [
  { width: 8, align: 'right' },
  { width: 90, align: 'left' },
  { width: 26, align: 'right' },
  { width: 40, align: 'right' },
  { width: 20, align: 'right' },
  { width: 34, align: 'left' },
];

/** The space between two columns, in game pixels. */
export const REPORT_COLUMN_GAP = 10;

export const REPORT_HEADER: ReportRow = ['#', 'Cave', 'Steps', 'Shortest', 'Par', 'Verdict'];

/** The table's rows, the header first. */
export function reportRows(results: readonly MazeResult[], death?: DeathRow): ReportRow[] {
  const rows: ReportRow[] = [REPORT_HEADER];
  results.forEach((result, i) => {
    // The final trial gets no verdict.
    const verdict = result.verdict === null ? '(trial)' : formatVerdict(result.verdict);
    rows.push([String(i + 1), result.name, String(result.steps), String(result.shortestPath), String(result.par), verdict]);
  });
  if (death) {
    rows.push([
      String(death.mazeNumber),
      death.name,
      String(death.steps),
      String(death.shortestPath),
      String(death.par),
      death.cause.toUpperCase(),
    ]);
  }
  return rows;
}

/** The table's whole width in game pixels: the columns and the gaps between them. */
export function reportWidth(): number {
  return REPORT_COLUMNS.reduce((sum, column) => sum + column.width, 0) + REPORT_COLUMN_GAP * (REPORT_COLUMNS.length - 1);
}
