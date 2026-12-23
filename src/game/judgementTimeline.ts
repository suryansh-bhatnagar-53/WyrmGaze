/**
 * The Judgement screen as plain data (no Phaser, unit-tested): where the mood marker stops, the
 * bar's three zones, and when each part of the reveal shows.
 *
 * The marker starts at 0, and each verdict chip moves it by that verdict, so a −1 moves it down.
 * After the fifth chip (the Forge's, revealed last) it stands on the mood. The bar has one slot
 * per mood from −5 to +15 and the zones' edges fall between slots, so the marker is always plainly
 * inside one: bored (−5 … −3), the coin (−2 … +7), impressed (+8 … +15).
 */
import { BORED_AT, IMPRESSED_AT, MOOD_MAX, MOOD_MIN, type Judgement, type Verdict } from '../core/scoring';

/** Where the marker stands after each chip: the running total of the verdicts so far. */
export function markerStops(verdicts: readonly Verdict[]): number[] {
  let mood = 0;
  return verdicts.map((verdict) => (mood += verdict));
}

/** One slot per mood, −5 … +15. */
export const MOOD_SLOTS = MOOD_MAX - MOOD_MIN + 1;

/** The middle of a mood's slot, as a share of the bar's width (0 = its left end, 1 = its right end). */
export function moodPosition(mood: number): number {
  return (mood - MOOD_MIN + 0.5) / MOOD_SLOTS;
}

export interface MoodZone {
  readonly judgement: Judgement;
  /** Shares of the bar's width. */
  readonly from: number;
  readonly to: number;
}

const slotEdge = (mood: number): number => (mood - MOOD_MIN) / MOOD_SLOTS;

/** Left to right: bored up to BORED_AT, the coin in between, impressed from IMPRESSED_AT. */
export const MOOD_ZONES: readonly MoodZone[] = [
  { judgement: 'bored', from: 0, to: slotEdge(BORED_AT + 1) },
  { judgement: 'coinToss', from: slotEdge(BORED_AT + 1), to: slotEdge(IMPRESSED_AT) },
  { judgement: 'impressed', from: slotEdge(IMPRESSED_AT), to: 1 },
];

/** The zone a point of the bar is in (a zone owns its left edge). */
export function zoneAt(position: number): Judgement | null {
  return MOOD_ZONES.find((zone) => position >= zone.from && position < zone.to)?.judgement ?? null;
}

// The reveal. Chips 1–4 come at an even beat, the Forge's after a longer wait (it is the one that
// can still change the outcome), then the outcome once the marker has settled.
export const FIRST_CHIP_MS = 400;
export const CHIP_GAP_MS = 450;
export const FORGE_WAIT_MS = 1000;
/** How long the marker takes to slide to its next stop. */
export const MARKER_MOVE_MS = 300;
export const OUTCOME_WAIT_MS = 700;

export interface JudgementReveal {
  /** When each chip appears and the marker sets off for its stop; the last one is the Forge's. */
  readonly chipAtMs: readonly number[];
  /** When the zone lights up, the outcome line shows and the Wyrm laughs or says "meh". */
  readonly outcomeAtMs: number;
}

export function judgementReveal(chips: number): JudgementReveal {
  const chipAtMs = Array.from({ length: chips }, (_, i) =>
    i < chips - 1 ? FIRST_CHIP_MS + i * CHIP_GAP_MS : FIRST_CHIP_MS + (chips - 2) * CHIP_GAP_MS + FORGE_WAIT_MS,
  );
  const lastChip = chipAtMs[chipAtMs.length - 1] ?? 0;
  return { chipAtMs, outcomeAtMs: lastChip + MARKER_MOVE_MS + OUTCOME_WAIT_MS };
}
