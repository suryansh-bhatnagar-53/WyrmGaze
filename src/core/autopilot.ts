/**
 * Autopilot: the keys a player would press to walk the hero along a route. Used by the trial
 * validator (core/trials/trialValidator.ts) and by the cards' looping demos.
 *
 * The route starts on the hero's tile and may go back the way it came (out of a dead end to a
 * rune and back). From standing, the key is a press, so the step starts at once (a key that is
 * only held waits out the 180 ms hold delay first); while walking it is held, so the hero turns
 * at the next tile without stopping, exactly as turn buffering lets a player do it.
 */
import { pathBetween, type CanEnter } from './bfs';
import { DIRECTIONS, samePoint, stepFrom, type Direction, type Grid, type Point } from './grid';
import { isMoving } from './mover';
import { NO_INPUT, type Hero, type MoveInput } from './player';

export interface Autopilot {
  readonly route: readonly Point[];
  /** The index in `route` of the tile the hero is on, or walking to. */
  at: number;
}

export function createAutopilot(route: readonly Point[]): Autopilot {
  return { route, at: 0 };
}

/**
 * This tick's input. `mayStart` false holds every key back, so no new step starts (a step under
 * way still finishes): The Gaze's walker waits like that while the eyes are open.
 */
export function autopilotInput(pilot: Autopilot, hero: Hero, mayStart = true): MoveInput {
  const next = pilot.route[pilot.at + 1];
  if (next && samePoint(hero.to, next)) pilot.at += 1;
  const from = pilot.route[pilot.at];
  const target = pilot.route[pilot.at + 1];
  if (!from || !target || !mayStart) return NO_INPUT;
  const direction = directionTo(from, target);
  return isMoving(hero) ? { pressed: [], held: [direction] } : { pressed: [direction], held: [direction] };
}

/** True once the hero has reached (or is walking onto) the route's last tile. */
export function autopilotDone(pilot: Autopilot): boolean {
  return pilot.at >= pilot.route.length - 1;
}

/** One route through every stop in order, each leg a shortest one; the first stop is included. */
export function routeThrough(grid: Grid, stops: readonly Point[], canEnter: CanEnter): Point[] {
  const [first, ...rest] = stops;
  if (!first) return [];
  const route: Point[] = [first];
  for (const stop of rest) {
    const leg = pathBetween(grid, route[route.length - 1] as Point, stop, canEnter);
    if (!leg) throw new Error(`Autopilot: no way to (${stop.x}, ${stop.y})`);
    route.push(...leg);
  }
  return route;
}

function directionTo(from: Point, to: Point): Direction {
  const direction = DIRECTIONS.find((d) => samePoint(stepFrom(from, d), to));
  if (!direction) throw new Error(`Autopilot: (${to.x}, ${to.y}) is not next to (${from.x}, ${from.y})`);
  return direction;
}
