/**
 * Starting a new run: pick the run seed, plan the six mazes, toss the coin.
 * The rules are in core/run.ts; this file only adds the parts core/ may not
 * touch (Math.random and the address bar).
 */
import { createRandom } from '../core/random';
import { planRunOrder, startRun, type RunState } from '../core/run';
import { mazePool } from './content';

export function newRun(): RunState {
  const seed = chooseRunSeed();
  const random = createRandom(seed);
  const order = planRunOrder(mazePool(), random);
  // The content tests prove the real pool always makes a run; this only fires if a maze file goes missing.
  if (!order) throw new Error('the maze pool needs 2+ easy, 2+ medium, 1 hard and 1 final maze');
  return startRun(seed, order, random);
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
