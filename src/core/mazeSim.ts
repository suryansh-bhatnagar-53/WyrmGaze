/**
 * One maze being played: the hero, the hunters, the timer and the lava.
 *
 * The whole game state is this plain object, and tick() moves it forward by
 * exactly 1/60 s. MazeScene calls tick() at a fixed rate and draws the state;
 * the tests call tick() directly. Nothing in here reads the clock or
 * Math.random(), so the same seed and the same inputs always give the same run.
 *
 * Inside one tick, things always happen in this order:
 *   1. the hero moves
 *   2. the timer counts down (at 0 the vents open)
 *   3. the lava spreads
 *   4. the hunters decide and move
 *   5. collisions: lava first (BURNED), then the exit (cleared), then hunters
 *      (a heart; every hunter on the hero's trail cools down)
 * The fixed order is what makes ties fair and repeatable: reaching the exit in
 * the same tick a hunter touches the hero counts as cleared.
 *
 * The final trial (maze 6) adds its own rules through hooks at fixed points in
 * this order (core/trial.ts); mazes 1–5 have none.
 */
import { distanceAt, distancesFrom, nearestWhere, UNREACHABLE } from './bfs';
import { canStandOn, findTiles, samePoint, tileAt, type Point } from './grid';
import {
  coolDownAfterCatch,
  createHunter,
  recruitAround,
  updateHunter,
  type EnemyType,
  type Hunter,
  type HunterWorld,
} from './enemy';
import { createLava, isLava, openVents, updateLava, type Lava } from './lava';
import { clamp } from './math';
import { isOpenTile, type Maze } from './maze';
import { currentTile, distanceBetween, placeAt } from './mover';
import { createHero, updateHero, type Hero, type MoveInput } from './player';
import { createRandom, type Random } from './random';
import type { TrialRules } from './trial';
import {
  AMPHIBIOUS_HOME_RANGE,
  CONTACT_DISTANCE,
  INVULNERABLE_MS,
  msToTicks,
  SAFE_ZONE_RADIUS,
  TICKS_PER_SECOND,
} from './tuning';

export type SimStatus = 'playing' | 'cleared' | 'burned' | 'caught';

/** Things that happened during a tick, for the game layer to show and play. */
export type SimEvent =
  | { readonly type: 'bumped' }
  | { readonly type: 'shout'; readonly hunterId: string; readonly at: Point; readonly recruited: readonly string[] }
  | { readonly type: 'lavaStarted' }
  | { readonly type: 'lavaSpread'; readonly tiles: readonly Point[] }
  | { readonly type: 'hunterBurned'; readonly hunterId: string }
  | { readonly type: 'heartLost'; readonly heartsLeft: number }
  | { readonly type: 'cleared' }
  | { readonly type: 'burned' }
  | { readonly type: 'caught' }
  // The final trial's own events (core/trials/).
  | { readonly type: 'runeTaken'; readonly at: Point; readonly runesLeft: number }
  | { readonly type: 'gateUnsealed' }
  | { readonly type: 'gazeWarning' }
  | { readonly type: 'gazeOpen' }
  | { readonly type: 'gazeShut' }
  | { readonly type: 'gazeSpotted'; readonly recruited: readonly string[] }
  | { readonly type: 'huntersBowed'; readonly hunterIds: readonly string[] };

/** The route a clear is judged against: the maze's own, unless the trial changes it (Sealed Gate). */
export interface Scoring {
  readonly shortestPath: number;
  readonly par: number;
}

export interface MazeSim {
  readonly maze: Maze;
  readonly enemyType: EnemyType;
  readonly seed: number;
  readonly random: Random;
  /** The final trial's rules (maze 6), or null for mazes 1–5. */
  readonly trial: TrialRules | null;
  /** Shortest path and par for the end screens: the maze's, or the trial's (set in onMazeStart). */
  scoring: Scoring;
  status: SimStatus;
  elapsedTicks: number;
  ticksLeft: number;
  readonly hero: Hero;
  readonly hunters: Hunter[];
  readonly lava: Lava;
  /** BFS steps from the hero over hunter tiles, refreshed every tick. */
  heroDistance: number[];
  /** BFS steps from the nearest water tile, over open tiles (all UNREACHABLE in a dry maze). Fixed per maze. */
  readonly waterDistance: readonly number[];
  /** Playtest measure: the elapsedTicks value when the vents opened. null = not yet. */
  lavaStartTick: number | null;
  /** Playtest measure: the closest the lava came to the hero, in BFS steps. null = it never started. */
  closestLava: number | null;
}

export const INVULNERABLE_TICKS = msToTicks(INVULNERABLE_MS);

/**
 * Starts a maze. Hunters take the first `hunterCount` spawn slots, in order.
 * `trial` is the final trial's rules, for maze 6 only.
 */
export function createMazeSim(
  maze: Maze,
  enemyType: EnemyType,
  seed: number,
  hunterCount: number,
  trial: TrialRules | null = null,
): MazeSim {
  const count = clamp(hunterCount, 0, maze.spawnSlots.length);
  const sim: MazeSim = {
    maze,
    enemyType,
    seed,
    random: createRandom(seed),
    trial,
    scoring: { shortestPath: maze.shortestPath, par: maze.par },
    status: 'playing',
    elapsedTicks: 0,
    ticksLeft: Math.round(maze.timeLimitSec * TICKS_PER_SECOND),
    hero: createHero(maze.start),
    // Copy just x and y, so the slot's id doesn't ride along inside the hunter's position.
    hunters: maze.spawnSlots.slice(0, count).map((slot) => createHunter(slot.id, { x: slot.x, y: slot.y })),
    lava: createLava(maze.grid),
    heroDistance: [],
    waterDistance: distancesFrom(maze.grid, findTiles(maze.grid, 'water'), (point) => isOpenTile(maze.grid, point)),
    lavaStartTick: null,
    closestLava: null,
  };
  sim.heroDistance = heroDistanceMap(sim);
  trial?.onMazeStart?.(sim);
  return sim;
}

/** Tiles within SAFE_ZONE_RADIUS BFS steps of the entry. Hunters never enter them. */
export function isInSafeZone(maze: Maze, point: Point): boolean {
  const distance = distanceAt(maze.grid, maze.distanceFromStart, point);
  return distance !== UNREACHABLE && distance <= SAFE_ZONE_RADIUS;
}

/**
 * Hunters treat walls, lava and the safe zone alike: they can't go there.
 * Water-only movers also can't leave the water; amphibious ones (the Cave Eel)
 * can. Because the BFS from the hero runs over these tiles too, a hunter sees
 * the hero wherever it could walk to him: no hunter sees a hero in the safe zone.
 */
export function canHunterWalk(sim: MazeSim, point: Point): boolean {
  const grid = sim.maze.grid;
  return (
    canStandOn(tileAt(grid, point), sim.enemyType.movesOn) && !isLava(sim.lava, grid, point) && !isInSafeZone(sim.maze, point)
  );
}

/**
 * Where a hunter may choose to go. Every tile, except for amphibious hunters:
 * their home range is the water and land within AMPHIBIOUS_HOME_RANGE steps of it.
 */
export function isInHomeRange(sim: MazeSim, point: Point): boolean {
  if (sim.enemyType.movesOn !== 'amphibious') return true;
  const distance = distanceAt(sim.maze.grid, sim.waterDistance, point);
  return distance !== UNREACHABLE && distance <= AMPHIBIOUS_HOME_RANGE;
}

export function secondsLeft(sim: MazeSim): number {
  return Math.ceil(sim.ticksLeft / TICKS_PER_SECOND);
}

/** DEV key 4: sets the timer so the lava can be tested without waiting. Ignored once the lava is out. */
export function setTimeLeft(sim: MazeSim, seconds: number): void {
  if (sim.lava.started || sim.status !== 'playing') return;
  sim.ticksLeft = Math.max(1, Math.round(seconds * TICKS_PER_SECOND));
}

/** Moves the whole maze forward by one tick (1/60 s). Returns what happened. */
export function tick(sim: MazeSim, input: MoveInput): SimEvent[] {
  if (sim.status !== 'playing') return [];
  const events: SimEvent[] = [];
  const { maze, hero, lava, trial } = sim;
  const grid = maze.grid;
  sim.elapsedTicks += 1;

  // 1. The hero moves. Walls block; lava doesn't (stepping on it burns).
  if (hero.invulnerableTicks > 0) hero.invulnerableTicks -= 1;
  const stepsBefore = hero.steps;
  if (updateHero(hero, input, (point) => isOpenTile(grid, point))) events.push({ type: 'bumped' });
  if (hero.steps > stepsBefore) trial?.onPlayerStep?.(sim, events);

  // 2. The timer counts down; at 0 the vents open (the lava spreads from the next tick).
  const lavaWasOut = sim.ticksLeft <= 0;
  if (!lavaWasOut) {
    sim.ticksLeft -= 1;
    if (sim.ticksLeft === 0) {
      openVents(lava, grid, maze.vents);
      sim.lavaStartTick = sim.elapsedTicks;
      events.push({ type: 'lavaStarted' });
    }
  }
  trial?.onTick?.(sim, events);

  // 3. The lava spreads.
  if (lavaWasOut) {
    const lit = updateLava(lava, grid);
    if (lit.length > 0) events.push({ type: 'lavaSpread', tiles: lit });
  }

  // 4. Hunters. One BFS from the hero serves every hunter's detection and chase.
  sim.heroDistance = heroDistanceMap(sim);
  const world = hunterWorld(sim);
  for (const hunter of sim.hunters) {
    if (hunter.alive) trial?.onEnemyDecide?.(sim, hunter);
    if (updateHunter(hunter, world)) {
      const recruited = recruitAround(hunter, sim.hunters, world);
      events.push({ type: 'shout', hunterId: hunter.id, at: currentTile(hunter), recruited });
    }
  }

  // 5. Collisions.
  resolveCollisions(sim, events);
  if (sim.status === 'playing') measureLava(sim);
  return events;
}

function resolveCollisions(sim: MazeSim, events: SimEvent[]): void {
  const { maze, hero, lava } = sim;
  const heroTile = currentTile(hero);

  // Lava first: anything standing on lava burns, the hero included, whatever hearts are left.
  for (const hunter of sim.hunters) {
    if (hunter.alive && isLava(lava, maze.grid, currentTile(hunter))) {
      hunter.alive = false;
      events.push({ type: 'hunterBurned', hunterId: hunter.id });
    }
  }
  if (isLava(lava, maze.grid, heroTile)) {
    sim.status = 'burned';
    sim.closestLava = 0;
    events.push({ type: 'burned' });
    return;
  }

  // Then the exit, before hunters: a tie goes to the player (Chapter 1 is meant to be easy).
  // A final trial may keep it shut for now (canExit).
  if (samePoint(heroTile, maze.exit) && (sim.trial?.canExit?.(sim) ?? true)) {
    sim.status = 'cleared';
    events.push({ type: 'cleared' });
    return;
  }

  // Then hunters. Touching means drawn positions less than half a tile apart,
  // which also catches a head-on pass that a "same tile" check would miss.
  if (hero.invulnerableTicks > 0) return;
  const touched = sim.hunters.some((hunter) => hunter.alive && distanceBetween(hunter, hero) < CONTACT_DISTANCE);
  if (!touched) return;

  hero.hearts -= 1;
  events.push({ type: 'heartLost', heartsLeft: hero.hearts });
  if (hero.hearts <= 0) {
    sim.status = 'caught';
    events.push({ type: 'caught' });
    return;
  }
  // Back to the entry, or the nearest lava-free tile if lava has it.
  // The timer and the step count both keep going.
  const respawn = respawnPoint(sim);
  if (!respawn) {
    // Lava has the entry and every tile next to it: nowhere safe to come back to.
    sim.status = 'burned';
    sim.closestLava = 0;
    events.push({ type: 'burned' });
    return;
  }
  placeAt(hero, respawn);
  hero.queued = null;
  hero.invulnerableTicks = INVULNERABLE_TICKS;
  // Every hunter on the hero's trail forgets him for a while, so a catch
  // isn't followed straight away by another one.
  coolDownAfterCatch(sim.hunters);
}

/**
 * Where a caught hero comes back: the entry if it isn't lava. Otherwise the
 * nearest lava-free tile, found by BFS from the entry that only steps onto
 * lava-free tiles (ties go to the fixed neighbour order: up, right, down, left).
 * null if there is none. Because the search never crosses lava, the answer is
 * always the entry or a tile next to it: a lava-free pocket beyond a wall of
 * lava doesn't count.
 */
export function respawnPoint(sim: MazeSim): Point | null {
  const grid = sim.maze.grid;
  const lavaFree = (point: Point): boolean => isOpenTile(grid, point) && !isLava(sim.lava, grid, point);
  return nearestWhere(grid, [sim.maze.start], lavaFree, lavaFree);
}

/** Everything a hunter needs to know this tick (exported for the enemy tests). */
export function hunterWorld(sim: MazeSim): HunterWorld {
  return {
    maze: sim.maze,
    type: sim.enemyType,
    random: sim.random,
    canWalk: (point) => canHunterWalk(sim, point),
    heroDistance: sim.heroDistance,
    heroTile: currentTile(sim.hero),
    lavaDistance: sim.lava.distance,
    isHome: (point) => isInHomeRange(sim, point),
  };
}

/** BFS from the hero over hunter tiles; a hero in the safe zone can't be reached or seen. */
function heroDistanceMap(sim: MazeSim): number[] {
  const grid = sim.maze.grid;
  const heroTile = currentTile(sim.hero);
  if (!canHunterWalk(sim, heroTile)) return new Array<number>(grid.width * grid.height).fill(UNREACHABLE);
  return distancesFrom(grid, [heroTile], (point) => canHunterWalk(sim, point));
}

/** Remembers how close the lava front came to the hero (for the playtest notes). */
function measureLava(sim: MazeSim): void {
  if (!sim.lava.started) return;
  const distance = distanceAt(sim.maze.grid, sim.lava.distance, currentTile(sim.hero));
  if (distance === UNREACHABLE) return;
  sim.closestLava = sim.closestLava === null ? distance : Math.min(sim.closestLava, distance);
}
