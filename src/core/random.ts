/**
 * Seeded random numbers (architecture rule 3: never Math.random() in core/).
 *
 * This is "mulberry32", a tiny, well-known generator. Its whole state is one
 * 32-bit number, so it can be saved with the rest of the game state, and the
 * same seed always produces the same sequence. That is what makes a run
 * repeatable: same seed + same inputs = same run.
 * It is not secure randomness, and doesn't need to be.
 */
export interface Random {
  state: number;
}

export function createRandom(seed: number): Random {
  // `>>> 0` turns any number into an unsigned 32-bit integer.
  return { state: seed >>> 0 };
}

/** A number in [0, 1). Advances the generator. */
export function nextFloat(random: Random): number {
  random.state = (random.state + 0x6d2b79f5) >>> 0;
  let t = random.state;
  // Math.imul multiplies as 32-bit integers, the same in every browser.
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** A whole number in [0, maxExclusive). */
export function nextInt(random: Random, maxExclusive: number): number {
  return Math.floor(nextFloat(random) * maxExclusive);
}

/** One item picked at random. Throws on an empty list (always a bug in the caller). */
export function pickOne<T>(random: Random, items: readonly T[]): T {
  const item = items[nextInt(random, items.length)];
  if (item === undefined) throw new RangeError('pickOne: the list is empty');
  return item;
}
