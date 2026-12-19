/**
 * Scoring a maze (CLAUDE.md, "Scoring a maze").
 *
 * par = shortestPath + ceil(0.2 × shortestPath), written here as
 * ceil(shortestPath / 5): whole numbers only, so the result is exact by
 * construction instead of relying on how 0.2 is rounded in binary floating
 * point. A test checks both forms agree for every length a maze can have.
 */
export function parFor(shortestPath: number): number {
  return shortestPath + Math.ceil(shortestPath / 5);
}
