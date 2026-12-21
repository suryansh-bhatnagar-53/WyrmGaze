/**
 * The end-screen table: the first time the player sees their steps against
 * par (Chapter 1 complete, or Game Over). One row per cleared maze, plus the
 * maze the hero died in. No Phaser here, so it can be unit-tested.
 *
 *   #  Cave                Steps  Shortest  Par  Verdict
 *   1  Mossy Entrance         50        50   60  +3
 *   2  Mossy Entrance         83        50   60  CAUGHT
 *
 * (Steps, Shortest and Par are right-aligned; the death row has no verdict.)
 *
 * Every line is padded to the same length, so the block can be centred and
 * still line up in a monospace font.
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

const CAVE_WIDTH = 18;

function row(number: string, cave: string, steps: string, shortest: string, par: string, last: string): string {
  return [
    number.padEnd(1),
    cave.slice(0, CAVE_WIDTH).padEnd(CAVE_WIDTH),
    steps.padStart(5),
    shortest.padStart(8),
    par.padStart(3),
    last.padEnd(7),
  ].join('  ');
}

export function reportLines(results: readonly MazeResult[], death?: DeathRow): string[] {
  const lines = [row('#', 'Cave', 'Steps', 'Shortest', 'Par', 'Verdict')];
  results.forEach((result, i) => {
    // The final trial gets no verdict.
    const verdict = result.verdict === null ? '(trial)' : formatVerdict(result.verdict);
    lines.push(row(String(i + 1), result.name, String(result.steps), String(result.shortestPath), String(result.par), verdict));
  });
  if (death) {
    lines.push(
      row(String(death.mazeNumber), death.name, String(death.steps), String(death.shortestPath), String(death.par), death.cause.toUpperCase()),
    );
  }
  return lines;
}
