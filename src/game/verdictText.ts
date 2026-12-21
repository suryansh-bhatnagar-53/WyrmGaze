/**
 * The words on the Verdict and Judgement screens. No Phaser here, so the
 * rules for what is said can be unit-tested.
 */
import type { Judgement, Verdict } from '../core/scoring';
import type { FinalTrialMode } from '../core/runShape';

/** What the Wyrm says for each verdict. Placeholders until the real lines are written. */
const WYRM_LINES: Record<Verdict, string> = {
  3: '"Not one step wasted. Then I shall send more."',
  2: '"Nearly perfect. Let us raise the stakes."',
  1: '"Better than most. A little harder, then."',
  0: '"Adequate. Nothing changes."',
  '-1': '"Lost, little slayer? I will call some back."',
};

export function wyrmLine(verdict: Verdict): string {
  return WYRM_LINES[verdict];
}

/** Placeholder lines for when the clamp stops the verdict from moving the hunters. */
export const CAP_LINE = 'The Wyrm can send no more.';
export const FLOOR_LINE = 'The Wyrm can call back no more.';

/**
 * The hunter change, as it really happens after the clamp (`change` is the
 * modifier's change, not the verdict). Never shows "+3" when the count
 * doesn't move: if the cap or the floor stops the verdict, it says so.
 */
export function hunterChangeLines(verdict: Verdict, change: number): string[] {
  if (change > 0) {
    const line = `Hunters in the next maze: +${change}`;
    return change < verdict ? [line, CAP_LINE] : [line];
  }
  if (change < 0) return [`Hunters in the next maze: ${change}`];
  if (verdict > 0) return [CAP_LINE];
  if (verdict < 0) return [FLOOR_LINE];
  return ['Hunters in the next maze: no change'];
}

/**
 * The next cave and how many hunters really wait there, e.g. "Next: Fungal
 * Grotto · 3 hunters". It sits apart from the Wyrm's change line on purpose:
 * a harder cave has a bigger base count, and that jump must never look like
 * the Wyrm's doing (Decisions log, 2026-12-21).
 */
export function nextCaveLine(caveName: string, hunters: number): string {
  return `Next: ${caveName} · ${hunters} ${hunters === 1 ? 'hunter' : 'hunters'}`;
}

/** What the Judgement screen says the Wyrm decided. */
export function judgementLine(judgement: Judgement): string {
  switch (judgement) {
    case 'impressed':
      return 'The Wyrm laughs. It is impressed: a challenge awaits.';
    case 'bored':
      return '"Meh." The Wyrm is bored: Lava Rush.';
    case 'coinToss':
      return 'The Wyrm cannot decide. The coin will.';
  }
}

/** What the coin shows once it stops. */
export function coinLine(side: FinalTrialMode): string {
  return side === 'challenge' ? 'The eye sigil: a challenge.' : 'The flame sigil: Lava Rush.';
}
