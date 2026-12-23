/**
 * The Wyrm's lines appear letter by letter, at the speed set in Options → Gameplay (Milestone 5,
 * D10: the Verdict screen, the Judgement's outcome and the cards' words). Enter shows the rest at
 * once. This is the timeline as plain functions; ui/typewriter.ts puts it on screen.
 *
 * No Phaser here, so it is unit-tested (tests/game/typewriter.test.ts).
 */
import type { TextSpeed } from '../core/save';

/** Letters a second at each speed. "Instant" shows the whole line at once. */
export const CHARS_PER_SECOND: Readonly<Record<TextSpeed, number>> = {
  instant: Number.POSITIVE_INFINITY,
  fast: 80,
  normal: 40,
  slow: 20,
};

/** Every speed's name on the Options page, in the order the arrows go through them. */
export const TEXT_SPEED_LABELS: Readonly<Record<TextSpeed, string>> = {
  instant: 'Instant',
  fast: 'Fast',
  normal: 'Normal',
  slow: 'Slow',
};

/** How many of `total` letters show `elapsedMs` after the typing started (spaces count as letters). */
export function charsShown(total: number, elapsedMs: number, speed: TextSpeed): number {
  const perSecond = CHARS_PER_SECOND[speed];
  if (!Number.isFinite(perSecond)) return total;
  return Math.min(total, Math.max(0, Math.floor((elapsedMs * perSecond) / 1000)));
}

/** Several lines typed one after the other: what each shows so far. */
export function typedLines(lines: readonly string[], elapsedMs: number, speed: TextSpeed): string[] {
  let left = charsShown(totalChars(lines), elapsedMs, speed);
  return lines.map((line) => {
    const shown = Math.min(line.length, left);
    left -= shown;
    return line.slice(0, shown);
  });
}

/** How long typing the lines takes, in ms (0 when instant). */
export function typingMs(lines: readonly string[], speed: TextSpeed): number {
  const perSecond = CHARS_PER_SECOND[speed];
  if (!Number.isFinite(perSecond)) return 0;
  return Math.ceil((totalChars(lines) * 1000) / perSecond);
}

function totalChars(lines: readonly string[]): number {
  return lines.reduce((sum, line) => sum + line.length, 0);
}
