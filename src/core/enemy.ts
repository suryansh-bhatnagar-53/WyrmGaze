/**
 * Hunters: the enemy types (data) and the state machine every hunter runs.
 *
 *   wander --detects the hero--> shout --0.4 s--> chase --gives up--> search --> wander
 *                                  |                ^
 *                                  +-- recruits ----+  (hunters in earshot join the chase)
 *
 *   A chase gives up when the hero has been out of range for 2 s, or after
 *   8 s of chasing (stamina: then 3 s of cooldown too).
 *   After a catch, every hunter shouting, chasing or searching forgets the
 *   hero: cooldown (4 s, wandering away from the entry), then wander.
 *   While cooling down, a hunter can't detect the hero or be recruited.
 *
 *   A final trial may hold a hunter still (`held`: The Gaze's hatchlings bow while the eyes are
 *   open). A held hunter finishes the step it is on, then stands; nothing else about it runs, so
 *   when it is let go it carries on exactly where it was.
 *
 * Every distance here is in BFS steps, never a straight line, so walls block
 * sight and sound follows the corridors.
 *
 * Amphibious hunters (the Cave Eel) run the same machine, with two changes:
 * out of the water they move at AMPHIBIOUS_LAND_SPEED, and they wander only
 * in their home range (water, or land close to it): its tiles are their only
 * destinations, and once home their routes stay inside it. After a chase onto
 * land they go back to the river.
 */
import { distanceAt, distancesFrom, nextStepToward, routeTo, UNREACHABLE } from './bfs';
import { neighbours, pointAt, samePoint, TERRAINS, tileAt, type Grid, type Point, type Terrain } from './grid';
import { isOpenTile, type Maze } from './maze';
import { advance, createMover, currentTile, isMoving, standStill, startStep, type Mover } from './mover';
import { HERO_TILES_PER_TICK } from './player';
import { pickOne, type Random } from './random';
import {
  AMPHIBIOUS_LAND_SPEED,
  COOLDOWN_MIN_ENTRY_DISTANCE,
  EXIT_AVOID_RADIUS,
  LAVA_FLEE_RADIUS,
  LOSE_AFTER_MS,
  LOSE_MARGIN,
  MAX_CHASE_MS,
  msToTicks,
  POST_CATCH_COOLDOWN_MS,
  SHOUT_PAUSE_MS,
  STAMINA_COOLDOWN_MS,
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
  /**
   * 'land': every open tile. 'water': only '~' tiles, so it could only see,
   * chase and catch a hero standing in water (no type uses it now).
   * 'amphibious' (the Cave Eel): every open tile, slower on land, and it keeps
   * to its home range near the water.
   */
  readonly movesOn: Terrain;
  /** A special ability (not built yet; see CLAUDE.md, "Enemy abilities"); null for none. */
  readonly ability: string | null;
}

/**
 * An enemy type as a JSON import gives it: `movesOn` is a plain string there.
 * checkEnemyType() turns it into an EnemyType (the same idea as MazeDef and loadMaze()).
 */
export type EnemyTypeDef = Omit<EnemyType, 'movesOn'> & { readonly movesOn: string };

/** Checks an enemy type from the JSON. Throws if `movesOn` isn't 'land', 'water' or 'amphibious'. */
export function checkEnemyType(def: EnemyTypeDef): EnemyType {
  const movesOn = TERRAINS.find((terrain) => terrain === def.movesOn);
  if (!movesOn) {
    throw new Error(`Enemy type '${def.id}': movesOn must be 'land', 'water' or 'amphibious', not '${def.movesOn}'`);
  }
  return { ...def, movesOn };
}

export type HunterState = 'wander' | 'shout' | 'chase' | 'search' | 'cooldown';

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
  /**
   * While above 0, the hunter can't detect the hero or be recruited by a shout.
   * Set after a catch (with the 'cooldown' state) and when a chase runs out of stamina.
   */
  cooldownTicks: number;
  /**
   * Held still by the final trial (The Gaze: bowing to the Wyrm while its eyes are open). It
   * finishes the step it is on, then stands. Its clocks (shout, chase, lost, cooldown) don't run,
   * it doesn't look for the hero, and a shout can't recruit it. Set each tick by the trial's
   * onEnemyDecide hook; always false in mazes 1–5.
   */
  held: boolean;
}

/** What a hunter needs to know about the world this tick. Built by mazeSim.ts. */
export interface HunterWorld {
  readonly maze: Maze;
  readonly type: EnemyType;
  readonly random: Random;
  /** Tiles hunters may stand on: not walls, not lava, not the safe zone (and only water, for water movers). */
  readonly canWalk: (point: Point) => boolean;
  /** BFS steps from the hero over hunter tiles. All UNREACHABLE while the hero is in the safe zone. */
  readonly heroDistance: readonly number[];
  readonly heroTile: Point;
  /** BFS steps from the nearest lava (all UNREACHABLE before the lava starts). */
  readonly lavaDistance: readonly number[];
  /**
   * Tiles it may pick as a destination: every tile for most hunters; for
   * amphibious ones only their home range (water, or land near it).
   */
  readonly isHome: (point: Point) => boolean;
}

export const SHOUT_TICKS = msToTicks(SHOUT_PAUSE_MS);
export const LOSE_TICKS = msToTicks(LOSE_AFTER_MS);
export const MAX_CHASE_TICKS = msToTicks(MAX_CHASE_MS);
export const STAMINA_COOLDOWN_TICKS = msToTicks(STAMINA_COOLDOWN_MS);
export const POST_CATCH_COOLDOWN_TICKS = msToTicks(POST_CATCH_COOLDOWN_MS);

/** A chaser keeps tracking the hero within this many BFS steps (Cave Bat: 5 + 3 = 8). */
export function loseRadius(type: EnemyType): number {
  return type.detectRadius + LOSE_MARGIN;
}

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
    cooldownTicks: 0,
    held: false,
  };
}

/** Chase speed as a fraction of the hero's: start + ramp × seconds, never above the cap. */
export function chasePct(type: EnemyType, chaseTicks: number): number {
  return Math.min(type.chaseCapPct, type.chaseStartPct + (type.chaseRampPerSec * chaseTicks) / TICKS_PER_SECOND);
}

/**
 * Tiles per tick. Chasing uses the ramp; every other moving state uses the wander pace.
 * An amphibious hunter on land (`onLand`: the tile it counts as standing on isn't water)
 * moves at AMPHIBIOUS_LAND_SPEED of either; other hunters ignore `onLand`.
 */
export function hunterSpeed(hunter: Hunter, type: EnemyType, onLand: boolean): number {
  const slowedOnLand = type.movesOn === 'amphibious' && onLand;
  return baseSpeed(hunter, type) * (slowedOnLand ? AMPHIBIOUS_LAND_SPEED : 1);
}

function baseSpeed(hunter: Hunter, type: EnemyType): number {
  switch (hunter.state) {
    case 'chase':
      return (HERO_TILES_PER_TICK * chasePct(type, hunter.chaseTicks)) / 100;
    case 'shout':
      return 0;
    case 'wander':
    case 'search':
    case 'cooldown':
      return TICK_MS / type.wanderStepMs;
  }
}

/**
 * Runs one hunter for one tick. Returns true on the tick it shouts, so the
 * simulation can recruit the hunters in earshot (see recruitAround()).
 */
export function updateHunter(hunter: Hunter, world: HunterWorld): boolean {
  if (!hunter.alive) return false;
  if (hunter.held) {
    finishStep(hunter, world);
    return false;
  }

  if (hunter.cooldownTicks > 0) {
    hunter.cooldownTicks -= 1;
    // The cooldown after a catch ends in ordinary wandering (it keeps its current route).
    if (hunter.cooldownTicks === 0 && hunter.state === 'cooldown') hunter.state = 'wander';
  }

  if (hunter.state === 'shout') {
    hunter.shoutTicksLeft -= 1;
    if (hunter.shoutTicksLeft <= 0) startChase(hunter, world.heroTile);
    return false;
  }

  if (hunter.state === 'chase') {
    hunter.chaseTicks += 1;
    const distance = distanceAt(world.maze.grid, world.heroDistance, currentTile(hunter));
    if (distance !== UNREACHABLE && distance <= loseRadius(world.type)) {
      hunter.lostTicks = 0;
      hunter.lastSeen = world.heroTile;
    } else {
      hunter.lostTicks += 1;
    }
    if (hunter.lostTicks >= LOSE_TICKS) giveUp(hunter, 0, world);
    else if (hunter.chaseTicks >= MAX_CHASE_TICKS) giveUp(hunter, STAMINA_COOLDOWN_TICKS, world);
  }

  finishStep(hunter, world);
  if (isMoving(hunter)) return false;

  return decide(hunter, world);
}

/** Moves along the current step at the hunter's speed (nothing happens if it is standing). */
function finishStep(hunter: Hunter, world: HunterWorld): void {
  const leaving = hunter.from;
  const onLand = tileAt(world.maze.grid, currentTile(hunter)) !== 'water';
  if (advance(hunter, hunterSpeed(hunter, world.type, onLand))) hunter.previous = leaving;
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

  // 2. Wandering or searching hunters look for the hero, unless they are cooling down.
  if ((hunter.state === 'wander' || hunter.state === 'search') && hunter.cooldownTicks === 0) {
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
  if (hunter.state === 'wander' || hunter.state === 'cooldown') next = wanderStep(hunter, world);

  if (next) startStep(hunter, next);
  else standStill(hunter);
  return false;
}

/**
 * Ends a chase: go and look at the last-seen tile, then wander. Out of
 * stamina, it also can't detect the hero or be recruited for a while.
 * An amphibious hunter doesn't search outside its home range: if the hero
 * was last seen too far from the water, it goes straight back to wandering,
 * which takes it home.
 */
function giveUp(hunter: Hunter, cooldownTicks: number, world: HunterWorld): void {
  const searchHere = hunter.lastSeen !== null && world.isHome(hunter.lastSeen);
  hunter.state = searchHere ? 'search' : 'wander';
  if (!searchHere) hunter.lastSeen = null;
  hunter.route = [];
  hunter.cooldownTicks = cooldownTicks;
}

/**
 * After a catch: every hunter shouting, chasing or searching forgets the hero
 * and cools down, wandering away from the entry. Wandering hunters carry on.
 */
export function coolDownAfterCatch(hunters: readonly Hunter[]): void {
  for (const hunter of hunters) {
    if (!hunter.alive) continue;
    if (hunter.state !== 'shout' && hunter.state !== 'chase' && hunter.state !== 'search') continue;
    hunter.state = 'cooldown';
    hunter.cooldownTicks = POST_CATCH_COOLDOWN_TICKS;
    hunter.lastSeen = null;
    hunter.route = [];
  }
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

/**
 * Follows the current wander route, picking a new random destination when it
 * runs out. Cooling down after a catch, it only picks tiles far from the entry
 * (any tile, if the maze has none that far). Either way, an amphibious hunter
 * only picks tiles in its home range.
 */
function wanderStep(hunter: Hunter, world: HunterWorld): Point | null {
  const next = hunter.route[0];
  if (next && world.canWalk(next)) {
    hunter.route.shift();
    return next;
  }
  if (hunter.state === 'cooldown') hunter.route = pickWanderRoute(hunter, world, COOLDOWN_MIN_ENTRY_DISTANCE);
  if (hunter.state !== 'cooldown' || hunter.route.length === 0) hunter.route = pickWanderRoute(hunter, world);
  return hunter.route.shift() ?? null;
}

/**
 * A route to a random tile. The tile it just came from is blocked, so it never
 * turns straight back; in a dead end that leaves nowhere to go, so it tries
 * again without the block. Destinations near the exit are skipped so hunters
 * don't camp there, and so are those closer than `minEntryDistance` BFS steps
 * to the entry, and those outside the hunter's home range (amphibious hunters).
 * A hunter already at home also keeps its whole route inside the home range:
 * the shortest way between two bends of a river can run overland, far from
 * the water. Away from home (after a chase), any walkable tile will do to get
 * back. For land and water hunters every tile is home, so nothing changes.
 */
export function pickWanderRoute(hunter: Hunter, world: HunterWorld, minEntryDistance = 0): Point[] {
  const grid = world.maze.grid;
  const attempts = hunter.previous ? [hunter.previous, null] : [null];
  const stayHome = world.isHome(hunter.from);

  for (const blocked of attempts) {
    const canEnter = (point: Point): boolean =>
      world.canWalk(point) && (!stayHome || world.isHome(point)) && !(blocked && samePoint(point, blocked));
    const distances = distancesFrom(grid, [hunter.from], canEnter);
    const destinations = reachableTiles(grid, distances).filter(
      (point) =>
        distanceAt(grid, world.maze.distanceFromExit, point) > EXIT_AVOID_RADIUS &&
        distanceAt(grid, world.maze.distanceFromStart, point) >= minEntryDistance &&
        world.isHome(point),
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
 * joins the chase at once, unless it is cooling down. Distance is BFS steps
 * through open tiles from the shouter, so sound follows the corridors instead
 * of passing through walls. Recruits don't shout themselves, so one shout
 * can't chain across the cave. Returns the ids of the hunters that joined.
 */
export function recruitAround(shouter: Hunter, hunters: readonly Hunter[], world: HunterWorld): string[] {
  const grid = world.maze.grid;
  const heard = distancesFrom(grid, [currentTile(shouter)], (point) => isOpenTile(grid, point));
  const recruited: string[] = [];
  for (const hunter of hunters) {
    if (hunter === shouter || !canBeRecruited(hunter)) continue;
    const distance = distanceAt(grid, heard, currentTile(hunter));
    if (distance !== UNREACHABLE && distance <= world.type.shoutRadius) {
      startChase(hunter, world.heroTile);
      recruited.push(hunter.id);
    }
  }
  return recruited;
}

/**
 * The Gaze sees the hero move while the hatchlings bow: every living hunter not in its cooldown
 * after a catch rises (no longer held) and chases at once, wherever it is. A hunter already chasing
 * carries on with its own chase; any other starts one, as a shout's recruit would, and a stamina
 * cooldown ends there (Suryansh, 2026-12-23: only the cooldown after a catch keeps one down).
 * Under the normal chase rules from then on: a far-off hunter that can't close in gives up after
 * 2 s and searches the tile the hero was seen on. Returns the ids of the hunters that rose.
 */
export function riseAndChase(hunters: readonly Hunter[], heroTile: Point): string[] {
  const risen: string[] = [];
  for (const hunter of hunters) {
    if (!hunter.alive || hunter.state === 'cooldown') continue;
    hunter.held = false;
    if (hunter.state !== 'chase') {
      startChase(hunter, heroTile);
      hunter.cooldownTicks = 0;
    }
    risen.push(hunter.id);
  }
  return risen;
}

/** Alive, wandering or searching, not cooling down, and not held still by the trial. */
function canBeRecruited(hunter: Hunter): boolean {
  return hunter.alive && (hunter.state === 'wander' || hunter.state === 'search') && hunter.cooldownTicks === 0 && !hunter.held;
}
