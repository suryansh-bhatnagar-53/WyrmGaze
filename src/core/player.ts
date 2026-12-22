/**
 * The hero's movement: one tile at a time, one queued input, hold to repeat.
 *
 * Input arrives once per tick as a MoveInput (built by game/input/movementInput.ts):
 * the direction keys pressed since the last tick, and the ones held right now.
 */
import { stepFrom, type Direction, type Point } from './grid';
import { advance, createMover, isMoving, standStill, startStep, type Mover } from './mover';
import { HERO_STEP_MS, HOLD_REPEAT_MS, STARTING_HEARTS, TICK_MS } from './tuning';

export interface MoveInput {
  /** Direction keys pressed since the last tick, oldest first. */
  readonly pressed: readonly Direction[];
  /** Direction keys held down right now, most recently pressed first. */
  readonly held: readonly Direction[];
}

export const NO_INPUT: MoveInput = { pressed: [], held: [] };

/** How far the hero walks in one tick. 140 ms per tile = 0.119 tiles per tick. */
export const HERO_TILES_PER_TICK = TICK_MS / HERO_STEP_MS;

export interface Hero extends Mover {
  facing: Direction;
  /** The one queued input. A newer press replaces it, so inputs can't pile up and skip tiles. */
  queued: Direction | null;
  /** Ticks in a row with at least one direction key held. */
  holdTicks: number;
  /** Steps taken. Counted when a step starts, and never reset by being caught. */
  steps: number;
  hearts: number;
  invulnerableTicks: number;
}

export function createHero(start: Point): Hero {
  return {
    ...createMover(start),
    facing: 'down',
    queued: null,
    holdTicks: 0,
    steps: 0,
    hearts: STARTING_HEARTS,
    invulnerableTicks: 0,
  };
}

/**
 * Moves the hero for one tick. `canEnter` says which tiles the hero may walk
 * onto (everything but walls; walking onto lava is allowed, and burns).
 *
 * Returns true when the hero bumped into a wall: a fresh key press, made while
 * standing still, that a wall blocked (the game plays a bump for it). Holding a
 * key against a wall bumps once, not every repeat, and a press queued while
 * walking that turns out blocked on arrival is a turn that didn't happen yet,
 * not a bump.
 */
export function updateHero(hero: Hero, input: MoveInput, canEnter: (point: Point) => boolean): boolean {
  const newest = input.pressed[input.pressed.length - 1];
  if (newest) hero.queued = newest;
  hero.holdTicks = input.held.length > 0 ? hero.holdTicks + 1 : 0;

  const arrived = advance(hero, HERO_TILES_PER_TICK);
  if (isMoving(hero)) return false;

  // Standing on a tile (or just arrived): pick the next step.
  if (tryStep(hero, hero.queued, canEnter)) {
    hero.queued = null;
    return false;
  }
  // A queued press into a wall is dropped: it does nothing and costs no step.
  // Standing still, the queue only ever holds this tick's press (it is emptied every tick).
  const bumped = hero.queued !== null && !arrived;
  hero.queued = null;

  // Holding keys repeats the move once the key has been down long enough, so a
  // quick tap moves exactly one tile. Held keys are tried newest first: hold the
  // new direction early and the hero turns at the first opening.
  if (hero.holdTicks * TICK_MS >= HOLD_REPEAT_MS) {
    for (const direction of input.held) {
      if (tryStep(hero, direction, canEnter)) return false;
    }
  }
  standStill(hero);
  return bumped;
}

function tryStep(hero: Hero, direction: Direction | null, canEnter: (point: Point) => boolean): boolean {
  if (!direction) return false;
  hero.facing = direction;
  const target = stepFrom(hero.from, direction);
  if (!canEnter(target)) return false;
  startStep(hero, target);
  hero.steps += 1;
  return true;
}
