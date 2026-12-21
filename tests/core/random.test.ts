import { describe, expect, it } from 'vitest';
import { createRandom, nextFloat, nextInt, pickOne, shuffled } from '../../src/core/random';

describe('seeded random', () => {
  it('gives the same sequence for the same seed', () => {
    const a = createRandom(42);
    const b = createRandom(42);
    const first = Array.from({ length: 20 }, () => nextFloat(a));
    const second = Array.from({ length: 20 }, () => nextFloat(b));
    expect(first).toEqual(second);
  });

  it('gives a different sequence for a different seed', () => {
    const a = createRandom(1);
    const b = createRandom(2);
    expect(nextFloat(a)).not.toBe(nextFloat(b));
  });

  it('can be saved and resumed from its one number of state', () => {
    const original = createRandom(7);
    nextFloat(original);
    const copy = createRandom(0);
    copy.state = original.state;
    expect(nextFloat(copy)).toBe(nextFloat(original));
  });

  it('stays in range', () => {
    const random = createRandom(123);
    for (let i = 0; i < 1000; i++) {
      const float = nextFloat(random);
      expect(float).toBeGreaterThanOrEqual(0);
      expect(float).toBeLessThan(1);
      const int = nextInt(random, 6);
      expect(Number.isInteger(int)).toBe(true);
      expect(int).toBeGreaterThanOrEqual(0);
      expect(int).toBeLessThan(6);
    }
  });

  it('picks every item of a list eventually, and refuses an empty list', () => {
    const random = createRandom(9);
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) seen.add(pickOne(random, ['a', 'b', 'c']));
    expect([...seen].sort()).toEqual(['a', 'b', 'c']);
    expect(() => pickOne(random, [])).toThrow(RangeError);
  });
});

describe('shuffled', () => {
  const items = ['a', 'b', 'c', 'd'] as const;

  it('returns the same items in a new list and leaves the original alone', () => {
    const original = [...items];
    const result = shuffled(createRandom(5), original);
    expect([...result].sort()).toEqual([...items]);
    expect(original).toEqual([...items]);
    expect(result).not.toBe(original);
  });

  it('is repeatable for a seed', () => {
    expect(shuffled(createRandom(77), items)).toEqual(shuffled(createRandom(77), items));
  });

  it('puts every item first sometimes, across seeds', () => {
    const firsts = new Set<string>();
    for (let seed = 1; seed <= 100; seed++) firsts.add(shuffled(createRandom(seed), items)[0] ?? '');
    expect([...firsts].sort()).toEqual([...items]);
  });

  it('copes with empty and one-item lists', () => {
    expect(shuffled(createRandom(1), [])).toEqual([]);
    expect(shuffled(createRandom(1), ['x'])).toEqual(['x']);
  });
});
