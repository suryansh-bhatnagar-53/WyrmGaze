import { describe, expect, it } from 'vitest';
import { clamp } from '../../src/core/math';

describe('clamp', () => {
  it('leaves a value inside the range unchanged', () => {
    expect(clamp(5, 1, 10)).toBe(5);
  });

  it('raises a value below the range to min', () => {
    expect(clamp(-3, 1, 10)).toBe(1);
  });

  it('lowers a value above the range to max', () => {
    expect(clamp(42, 1, 10)).toBe(10);
  });

  it('keeps the edges of the range', () => {
    expect(clamp(1, 1, 10)).toBe(1);
    expect(clamp(10, 1, 10)).toBe(10);
  });

  // The hunter rule from CLAUDE.md: activeEnemies = clamp(base + modifier, 1, 2 × base).
  it('applies the hunter clamp: base 3 never drops below 1 or above 6', () => {
    const base = 3;
    expect(clamp(base + -5, 1, 2 * base)).toBe(1);
    expect(clamp(base + 2, 1, 2 * base)).toBe(5);
    expect(clamp(base + 9, 1, 2 * base)).toBe(6);
  });

  it('throws when min is greater than max', () => {
    expect(() => clamp(5, 10, 1)).toThrow(RangeError);
  });
});
