/**
 * The words on the Verdict and Judgement screens (and the open Forge's cue). No Phaser here, so
 * the rules for what is said can be unit-tested.
 */
import type { Judgement, Verdict } from '../core/scoring';
import type { FinalTrialMode } from '../core/runShape';

/**
 * What the Wyrm says for each verdict, in two parts: its judgement of the maze just cleared, and
 * its threat for the next one. The threat is said only when it comes true: when the clamp stops it,
 * the Wyrm taunts instead (verdictScreenLines()). Placeholders until the real lines are written.
 */
export const WYRM_WORDS: Record<Verdict, { readonly judgement: string; readonly threat: string }> = {
  3: { judgement: 'Not one step wasted.', threat: 'Then I shall send more.' },
  2: { judgement: 'Nearly perfect.', threat: 'Let us raise the stakes.' },
  1: { judgement: 'Better than most.', threat: 'A little harder, then.' },
  0: { judgement: 'Adequate.', threat: 'Nothing changes.' },
  '-1': { judgement: 'Lost, little slayer?', threat: 'I will call some back.' },
};

/** The cap stops the whole rise: said instead of the threat. */
export const TAUNT_ALL_SENT = 'Every hunter I have is already after you. Keep this up, if you can.';
/** The cap stops part of the rise: said after the real change. */
export const TAUNT_LAST_SENT = 'That is every hunter I have. Keep this up, if you can.';
/**
 * The floor stops a −1: said instead of the threat. At the floor the modifier is 1 − base, so the
 * next maze always has exactly 1 hunter (huntersFor() in core/run.ts): hence "one hunter".
 */
export const TAUNT_NONE_BACK = "I'll call none back. Even one hunter is too many for you.";

/**
 * The Verdict screen fits 6 body lines: they start at y 72, 14 px apart, so the 6th sits at 142,
 * above the dev line (160) and the button (220). Each line is Wyrm 6 (the `ui` font, 9 px line) on
 * a 480 px screen; fontMetrics.test.ts measures every line in the real font.
 */
export const VERDICT_MAX_LINES = 6;

export interface VerdictScreen {
  /** How many mazes are cleared (the run has already moved on to the next). */
  readonly mazesCleared: number;
  readonly verdict: Verdict;
  /** How far the modifier really moved after the clamp (core/run.ts recordClear), not the verdict. */
  readonly modifierChange: number;
  readonly nextCaveName: string;
  /** The next maze's real hunter count. */
  readonly nextHunters: number;
}

/**
 * Every body line of the Verdict screen. No two lines may contradict each other, so the Wyrm's
 * threat ("Then I shall send more.") is said only when the hunters really move that way, and the
 * Wyrm itself taunts when the clamp stops it (no narrator line):
 * - **normal** (the change is the verdict): judgement and threat, then the change;
 * - **the cap stops the whole rise**: the judgement, then TAUNT_ALL_SENT, and no change line
 *   (the Next line already gives the count);
 * - **the cap stops part of it**: judgement and threat, the real change, then TAUNT_LAST_SENT;
 * - **the floor stops a −1**: the judgement, then TAUNT_NONE_BACK, and no change line.
 * The last line is always the next cave and its real count (nextCaveLine()).
 */
export function verdictScreenLines(screen: VerdictScreen): string[] {
  const { verdict, modifierChange: change } = screen;
  const { judgement, threat } = WYRM_WORDS[verdict];
  const lines = [`Maze ${screen.mazesCleared} cleared.`];
  if (change === verdict) {
    lines.push(said(`${judgement} ${threat}`), '', hunterChangeLine(change));
  } else if (verdict > 0 && change === 0) {
    lines.push(said(judgement), said(TAUNT_ALL_SENT), '');
  } else if (verdict > 0 && change > 0 && change < verdict) {
    lines.push(said(`${judgement} ${threat}`), '', hunterChangeLine(change), said(TAUNT_LAST_SENT));
  } else if (verdict < 0 && change === 0) {
    lines.push(said(judgement), said(TAUNT_NONE_BACK), '');
  } else {
    // A change against the verdict, or bigger than it. The clamp can't do that while a run's base
    // counts never shrink (easy 2, then 3 from the first medium on), but if it ever did, the Wyrm
    // makes no threat at all rather than a wrong one.
    lines.push(said(judgement), '', hunterChangeLine(change));
  }
  lines.push(nextCaveLine(screen.nextCaveName, screen.nextHunters));
  return lines;
}

/** "Hunters in the next maze: +2" (or -1, or no change). */
function hunterChangeLine(change: number): string {
  if (change === 0) return 'Hunters in the next maze: no change';
  return `Hunters in the next maze: ${change > 0 ? '+' : ''}${change}`;
}

/** The Wyrm's words are in quotes. */
function said(words: string): string {
  return `"${words}"`;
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

/**
 * Shown for about 2 s as a maze's open layout appears (the Forge with more than 3 hunters: the Wyrm
 * cooled its lava pits to let them in). Suryansh's wording, 2026-12-23. It is on the maze, not the
 * Verdict screen, so the Verdict screen's 6 lines are untouched.
 */
export const OPEN_LAYOUT_CUE = 'The pits have cooled. New paths are open.';
