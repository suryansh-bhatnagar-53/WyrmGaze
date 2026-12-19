/**
 * Small number helpers shared by the rules.
 * Plain TypeScript: no Phaser, no browser APIs (architecture rule 1).
 */

/**
 * Keeps `value` inside [min, max].
 * Used by the Wyrm's verdicts: activeEnemies = clamp(base + modifier, 1, 2 × base).
 */
export function clamp(value: number, min: number, max: number): number {
  if (min > max) {
    // A reversed range is always a bug in the caller, so fail loudly.
    throw new RangeError(`clamp: min (${min}) is greater than max (${max})`);
  }
  return Math.min(Math.max(value, min), max);
}
