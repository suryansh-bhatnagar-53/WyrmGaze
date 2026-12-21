/**
 * Starting a new run: pick the run seed, plan the six mazes, toss the coin.
 * The rules are in core/run.ts; this file only adds the parts core/ may not
 * touch (Math.random and the address bar).
 */
import { createRandom } from '../core/random';
import { planRunOrder, startRun, type RunState } from '../core/run';
import { MAZES_PER_RUN } from '../core/runShape';
import { mazePool } from './content';

export function newRun(): RunState {
  const seed = chooseRunSeed();
  const random = createRandom(seed);
  const order = planRunOrder(mazePool(), random) ?? standInOrder();
  return startRun(seed, order, random);
}

/**
 * Milestone 2 has only Mossy Entrance, which is not enough for a real run,
 * so every slot plays the first maze in the pool. Milestone 3 adds the other
 * seven caves and deletes this fallback.
 */
function standInOrder(): string[] {
  const first = mazePool()[0];
  if (!first) throw new Error('there are no mazes in src/data/mazes/');
  return Array<string>(MAZES_PER_RUN).fill(first.id);
}

/**
 * The run seed. Math.random() is fine here: only core/ must be repeatable,
 * and the seed is its input. In dev builds `?seed=123` in the address bar
 * replays a run: the same mazes in the same order, the same coin, and hunters
 * that wander the same way until they first spot the hero (after that, the
 * hero's own moves change what they do).
 */
function chooseRunSeed(): number {
  if (import.meta.env.DEV) {
    const fromUrl = Number(new URLSearchParams(window.location.search).get('seed'));
    if (Number.isInteger(fromUrl) && fromUrl > 0) return fromUrl;
  }
  return Math.floor(Math.random() * 0xfffffffe) + 1;
}
