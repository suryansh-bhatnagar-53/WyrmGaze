/**
 * Hunters: the enemy types (data) and the state machine every hunter runs.
 *
 *   wander --detects the hero--> shout --0.4 s--> chase --lost for 3 s--> search --> wander
 *                                  |                ^
 *                                  +-- recruits ----+  (hunters in earshot join the chase)
 *
 * Every distance here is in BFS steps, never a straight line, so walls block
 * sight and sound follows the corridors.
 */
import { distanceAt, distancesFrom, nextStepToward, routeTo, UNREACHABLE } from './bfs';
import { neighbours, pointAt, samePoint, type Grid, type Point } from './grid';
import { isOpenTile, type Maze } from './maze';
import { advance, createMover, currentTile, isMoving, standStill, startStep, type Mover } from './mover';
import { HERO_TILES_PER_TICK } from './player';
import { pickOne, type Random } from './random';
import {
  EXIT_AVOID_RADIUS,
  LAVA_FLEE_RADIUS,
  LOSE_AFTER_MS,
  LOSE_RADIUS,
  msToTicks,
  SHOUT_PAUSE_MS,
  TICK_MS,
  TICKS_PER_SECOND,
} from './tuning';

/** One kind of enemy, as written in src/data/enemies.json. */
export interface EnemyType {
  readonly id: string;
  readonly name: string;
  readonly spriteKey: string;
  /** Time to walk one tile while wandering. */
  readonly wanderStepMs: number;
  /** Chase speed as a percentage of the hero's speed: starts here... */
  readonly chaseStartPct: number;
  /** ...and ramps up to this cap, which must stay under 100 so a chase can always be escaped. */
  readonly chaseCapPct: number;
  /** Percentage points added per second of chasing. */
  readonly chaseRampPerSec: number;
  /** Sees the hero within this many BFS steps. */
  readonly detectRadius: number;
  /** Its shout reaches hunters within this many BFS steps. */
  readonly shoutRadius: number;
  /** A special ability (Milestone 3+); null for none. */
  readonly ability: string | null;
}

export type HunterState = 'wander' | 'shout' | 'chase' | 'search';

export interface Hunter extends Mover {
  readonly id: string;
  alive: boolean;
  state: HunterState;
  /** Tiles still to walk to reach a wander or search destination. */
  route: Point[];
  /** The tile it came from, so it doesn't turn straight back. */
  previous: Point | null;
  shoutTicksLeft: number;
  /** How long this chase has lasted; drives the speed ramp. */
  chaseTicks: number;
  /** How long the hero has been out of range during this chase. */
  lostTicks: number;
  /** Where the hero was last seen: the search goes there. */
  lastSeen: Point | null;
}

/** What a hunter needs to know about the world this tick. Built by mazeSim.ts. */
export interface HunterWorld {
  readonly maze: Maze;
  readonly type: EnemyType;
  readonly random: Random;
  /** Tiles hunters may stand on: not walls, not lava, not the safe zone. */
  readonly canWalk: (point: Point) => boolean;
  /** BFS steps from the hero over hunter tiles. All UNREACHABLE while the hero is in the safe zone. */
  readonly heroDistance: readonly number[];
  readonly heroTile: Point;
  /** BFS steps from the nearest lava (all UNREACHABLE before the lava starts). */
  readonly lavaDistance: readonly number[];
}

export const SHOUT_TICKS = msToTicks(SHOUT_PAUSE_MS);
export const LOSE_TICKS = msToTicks(LOSE_AFTER_MS);

export function createHunter(id: string, at: Point): Hunter {
  return {
    ...createMover(at),
    id,
    alive: true,
    state: 'wander',
    route: [],
    previous: null,
    shoutTicksLeft: 0,
    chaseTicks: 0,
    lostTicks: 0,
    lastSeen: null,
  };
}

/** Chase speed as a fraction of the hero's: start + ramp × seconds, never above the cap. */
export function chasePct(type: EnemyType, chaseTicks: number): number {
  return Math.min(type.chaseCapPct, type.chaseStartPct + (type.chaseRampPerSec * chaseTicks) / TICKS_PER_SECOND);
}

/** Tiles per tick. Wandering and searching use the wander pace; chasing uses the ramp. */
export function hunterSpeed(hunter: Hunter, type: EnemyType): number {
  switch (hunter.state) {
    case 'chase':
      return (HERO_TILES_PER_TICK * chasePct(type, hunter.chaseTicks)) / 100;
    case 'shout':
      return 0;
    case 'wander':
    case 'search':
      return TICK_MS / type.wanderStepMs;
  }
}

/**
 * Runs one hunter for one tick. Returns true on the tick it shouts, so the
 * simulation can recruit the hunters in earshot (see recruitAround()).
 */
export function updateHunter(hunter: Hunter, world: HunterWorld): boolean {
  if (!hunter.alive) return false;

  if (hunter.state === 'shout') {
    hunter.shoutTicksLeft -= 1;
    if (hunter.shoutTicksLeft <= 0) startChase(hunter, world.heroTile);
    return false;
  }

  if (hunter.state === 'chase') {
    hunter.chaseTicks += 1;
    const distance = distanceAt(world.maze.grid, world.heroDistance, currentTile(hunter));
    if (distance !== UNREACHABLE && distance <= LOSE_RADIUS) {
      hunter.lostTicks = 0;
      hunter.lastSeen = world.heroTile;
    } else {
      hunter.lostTicks += 1;
      if (hunter.lostTicks >= LOSE_TICKS) {
        hunter.state = 'search';
        hunter.route = [];
      }
    }
  }

  const leaving = hunter.from;
  if (advance(hunter, hunterSpeed(hunter, world.type))) hunter.previous = leaving;
  if (isMoving(hunter)) return false;

  return decide(hunter, world);
}

/** Standing on a tile: choose what to do next. Returns true if it starts shouting. */
function decide(hunter: Hunter, world: HunterWorld): boolean {
  const here = hunter.from;
  const grid = world.maze.grid;

  // 1. Lava close by beats everything: step to the neighbour furthest from it.
  const lavaHere = distanceAt(grid, world.lavaDistance, here);
  if (lavaHere !== UNREACHABLE && lavaHere <= LAVA_FLEE_RADIUS) {
    const escape = fleeStep(here, world);
    if (escape) {
      hunter.route = [];
      startStep(hunter, escape);
      return false;
    }
  }

  // 2. Wandering or searching hunters look for the hero.
  if (hunter.state === 'wander' || hunter.state === 'search') {
    const distance = distanceAt(grid, world.heroDistance, here);
    if (distance !== UNREACHABLE && distance <= world.type.detectRadius) {
      hunter.state = 'shout';
      hunter.shoutTicksLeft = SHOUT_TICKS;
      hunter.lastSeen = world.heroTile;
      hunter.route = [];
      standStill(hunter);
      return true;
    }
  }

  // 3. Otherwise move according to the state.
  let next: Point | null = null;
  if (hunter.state === 'chase') {
    next = nextStepToward(grid, world.heroDistance, here) ?? stepToward(hunter, hunter.lastSeen, world);
  } else if (hunter.state === 'search') {
    next = stepToward(hunter, hunter.lastSeen, world);
    if (!next) {
      // Reached the last-seen tile (or can't get there): give up and wander.
      hunter.state = 'wander';
      hunter.lastSeen = null;
    }
  }
  if (hunter.state === 'wander') next = wanderStep(hunter, world);

  if (next) startStep(hunter, next);
  else standStill(hunter);
  return false;
}

/** The first step of a BFS route towards `target`, or null if already there or no route. */
function stepToward(hunter: Hunter, target: Point | null, world: HunterWorld): Point | null {
  if (!target || samePoint(hunter.from, target)) return null;
  const distances = distancesFrom(world.maze.grid, [target], world.canWalk);
  return nextStepToward(world.maze.grid, distances, hunter.from);
}

/** The walkable neighbour furthest from lava, if it is further than here. */
function fleeStep(here: Point, world: HunterWorld): Point | null {
  const grid = world.maze.grid;
  // Tiles lava can never reach count as infinitely far away.
  const lavaDistance = (point: Point): number => {
    const distance = distanceAt(grid, world.lavaDistance, point);
    return distance === UNREACHABLE ? Infinity : distance;
  };
  let best: Point | null = null;
  let bestDistance = lavaDistance(here);
  for (const next of neighbours(grid, here).filter(world.canWalk)) {
    if (lavaDistance(next) > bestDistance) {
      best = next;
      bestDistance = lavaDistance(next);
    }
  }
  return best;
}

/** Follows the current wander route, picking a new random destination when it runs out. */
function wanderStep(hunter: Hunter, world: HunterWorld): Point | null {
  const next = hunter.route[0];
  if (next && world.canWalk(next)) {
    hunter.route.shift();
    return next;
  }
  hunter.route = pickWanderRoute(hunter, world);
  return hunter.route.shift() ?? null;
}

/**
 * A route to a random tile. The tile it just came from is blocked, so it never
 * turns straight back; in a dead end that leaves nowhere to go, so it tries
 * again without the block. Destinations near the exit are skipped so hunters
 * don't camp there.
 */
export function pickWanderRoute(hunter: Hunter, world: HunterWorld): Point[] {
  const grid = world.maze.grid;
  const attempts = hunter.previous ? [hunter.previous, null] : [null];

  for (const blocked of attempts) {
    const canEnter = (point: Point): boolean => world.canWalk(point) && !(blocked && samePoint(point, blocked));
    const distances = distancesFrom(grid, [hunter.from], canEnter);
    const destinations = reachableTiles(grid, distances).filter(
      (point) => distanceAt(grid, world.maze.distanceFromExit, point) > EXIT_AVOID_RADIUS,
    );
    if (destinations.length > 0) {
      return routeTo(grid, distances, pickOne(world.random, destinations)) ?? [];
    }
  }
  return [];
}

/** Every tile with a distance above 0, in reading order (so the random pick is repeatable). */
function reachableTiles(grid: Grid, distances: readonly number[]): Point[] {
  const tiles: Point[] = [];
  distances.forEach((distance, index) => {
    if (distance > 0) tiles.push(pointAt(grid, index));
  });
  return tiles;
}

function startChase(hunter: Hunter, heroTile: Point): void {
  hunter.state = 'chase';
  hunter.chaseTicks = 0;
  hunter.lostTicks = 0;
  hunter.lastSeen = heroTile;
  hunter.route = [];
}

/**
 * A shout: every wandering or searching hunter within the shouter's shoutRadius
 * joins the chase at once. Distance is BFS steps through open tiles from the
 * shouter, so sound follows the corridors instead of passing through walls.
 * Recruits don't shout themselves, so one shout can't chain across the cave.
 * Returns the ids of the hunters that joined.
 */
export function recruitAround(shouter: Hunter, hunters: readonly Hunter[], world: HunterWorld): string[] {
  const grid = world.maze.grid;
  const heard = distancesFrom(grid, [currentTile(shouter)], (point) => isOpenTile(grid, point));
  const recruited: string[] = [];
  for (const hunter of hunters) {
    if (hunter === shouter || !hunter.alive) continue;
    if (hunter.state !== 'wander' && hunter.state !== 'search') continue;
    const distance = distanceAt(grid, heard, currentTile(hunter));
    if (distance !== UNREACHABLE && distance <= world.type.shoutRadius) {
      startChase(hunter, world.heroTile);
      recruited.push(hunter.id);
    }
  }
  return recruited;
}
