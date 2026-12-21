/**
 * Scoring a maze and the Wyrm's judgement (CLAUDE.md, "Scoring a maze",
 * "The Wyrm's verdict after each maze", "The Wyrm's mood and judgement").
 *
 * Everything here uses whole numbers only (ceil(n / 5) instead of
 * ceil(0.2 × n), 2 × steps ≤ 3 × par instead of steps ≤ 1.5 × par), so no
 * result depends on how a decimal is rounded in binary floating point.
 */

/**
 * par = shortestPath + ceil(0.2 × shortestPath), written as ceil(shortestPath / 5).
 * A test checks both forms agree for every length a maze can have.
 */
export function parFor(shortestPath: number): number {
  return shortestPath + Math.ceil(shortestPath / 5);
}

/** The Wyrm's verdict on one maze: how many hunters it adds to the next one. */
export type Verdict = 3 | 2 | 1 | 0 | -1;

/**
 * How many steps over the shortest path still count as +2:
 * max(2, floor(0.05 × shortestPath)).
 *
 * Why never less than 2: a grid is coloured like a chessboard, and every step
 * moves the hero onto the other colour. So every route from S to X has the
 * same odd/even length as the shortest path: without being caught, a player
 * can take shortest, shortest + 2, shortest + 4... steps, but never
 * shortest + 1. An allowance of 1 would make +2 impossible to earn.
 */
export function nearPerfectAllowance(shortestPath: number): number {
  return Math.max(2, Math.floor(shortestPath / 20));
}

/** The verdict table, checked top to bottom; the first row that matches wins. */
export function verdictFor(steps: number, shortestPath: number): Verdict {
  const par = parFor(shortestPath);
  // Fewer steps than the shortest path is impossible; "<=" just keeps the function total.
  if (steps <= shortestPath) return 3;
  if (steps <= shortestPath + nearPerfectAllowance(shortestPath)) return 2;
  if (steps < par) return 1;
  if (2 * steps <= 3 * par) return 0; // steps <= 1.5 × par
  return -1;
}

/** Every verdict, best first. */
export const ALL_VERDICTS: readonly Verdict[] = [3, 2, 1, 0, -1];

/**
 * The verdicts a player can really earn on a maze with this shortest path,
 * best first. Grid parity means a clear takes shortest, shortest + 2,
 * shortest + 4... steps (see nearPerfectAllowance), so this tries exactly those
 * counts, up to twice par: well past the −1 line at 1.5 × par.
 * (Wasting 2 steps is always possible: step away and back.)
 */
export function walkableVerdicts(shortestPath: number): Verdict[] {
  const seen = new Set<Verdict>();
  for (let steps = shortestPath; steps <= 2 * parFor(shortestPath); steps += 2) seen.add(verdictFor(steps, shortestPath));
  return ALL_VERDICTS.filter((verdict) => seen.has(verdict));
}

/** "+3", "+1", "0", "-1": how a verdict is written on screen. */
export function formatVerdict(verdict: number): string {
  return verdict > 0 ? `+${verdict}` : String(verdict);
}

/**
 * Dev keys 1–3 in a maze clear it as if the hero took these many steps:
 * exactly the shortest path (+3), exactly par (0), and one step over 1.5 × par (−1).
 */
export function devClearSteps(shortestPath: number): { readonly perfect: number; readonly atPar: number; readonly tooMany: number } {
  const par = parFor(shortestPath);
  return { perfect: shortestPath, atPar: par, tooMany: Math.floor((3 * par) / 2) + 1 };
}

/** Five verdicts from −1 to +3 add up to a mood between −5 and +15. */
export const MOOD_MIN = -5;
export const MOOD_MAX = 15;
/** At or above this the Wyrm is impressed: a challenge. */
export const IMPRESSED_AT = 8;
/** At or below this the Wyrm is bored: Lava Rush. */
export const BORED_AT = -3;

/** What the Wyrm makes of the five verdicts. In between, a coin decides. */
export type Judgement = 'impressed' | 'bored' | 'coinToss';

export function judgeMood(mood: number): Judgement {
  if (mood >= IMPRESSED_AT) return 'impressed';
  if (mood <= BORED_AT) return 'bored';
  return 'coinToss';
}
