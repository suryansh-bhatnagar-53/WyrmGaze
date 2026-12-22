/**
 * Helpers shared by the core tests (not a test file itself: no ".test" in the name).
 */
import enemies from '../../src/data/enemies.json';
import { checkEnemyType, type EnemyType } from '../../src/core/enemy';
import { samePoint, type Direction, type Point } from '../../src/core/grid';
import { loadMaze, type Maze } from '../../src/core/maze';
import type { MoveInput } from '../../src/core/player';

function enemyFromData(id: string): EnemyType {
  const def = enemies.find((enemy) => enemy.id === id);
  if (!def) throw new Error(`enemies.json has no ${id}`);
  return checkEnemyType(def);
}

/** The real Cave Bat numbers from enemies.json. */
export const CAVE_BAT: EnemyType = enemyFromData('cave-bat');
/** The real Cave Eel numbers from enemies.json: it is amphibious (water and land). */
export const CAVE_EEL: EnemyType = enemyFromData('cave-eel');
/** The real Drake Hatchling numbers: the Wyrm's Antechamber's hunters. */
export const DRAKE_HATCHLING: EnemyType = enemyFromData('drake-hatchling');

const SLOT_IDS = 'abcdefgh';

/**
 * Builds a small test maze from text rows. Each spawn point gets an id 'a',
 * 'b', ... in order. The loader wants 2 × baseEnemyCount slots, so an odd
 * number of spawns is padded with a copy of the last one.
 */
export function makeMaze(rows: string[], spawns: Point[] = [], timeLimitSec = 60): Maze {
  const baseEnemyCount = Math.max(1, Math.ceil(spawns.length / 2));
  const slots = spawns.map((point, i) => ({ id: SLOT_IDS.charAt(i), x: point.x, y: point.y }));
  while (slots.length < 2 * baseEnemyCount) {
    const last = slots[slots.length - 1];
    // With no spawns at all, put the padding slots on the first floor tile.
    const fallback = last ?? firstFloor(rows);
    slots.push({ id: `pad${slots.length}`, x: fallback.x, y: fallback.y });
  }
  return loadMaze({
    id: 'test',
    name: 'Test maze',
    difficulty: 'easy',
    environmentId: 'test',
    timeLimitSec,
    baseEnemyCount,
    grid: rows,
    spawnSlots: slots,
  });
}

function firstFloor(rows: string[]): Point {
  for (let y = 0; y < rows.length; y++) {
    const x = rows[y]?.indexOf('.') ?? -1;
    if (x >= 0) return { x, y };
  }
  throw new Error('test maze has no floor tile');
}

export function press(direction: Direction): MoveInput {
  return { pressed: [direction], held: [direction] };
}

export function hold(...directions: Direction[]): MoveInput {
  return { pressed: [], held: directions };
}

export function directionBetween(from: Point, to: Point): Direction {
  if (to.x > from.x) return 'right';
  if (to.x < from.x) return 'left';
  if (to.y > from.y) return 'down';
  return 'up';
}

/**
 * Autopilot along a route: holds the key for the step after the tile the hero
 * is on (or arriving at). `route` starts with the hero's starting tile.
 */
export function followRoute(route: readonly Point[], heroTarget: Point): MoveInput {
  const index = route.findIndex((point) => samePoint(point, heroTarget));
  const next = route[index + 1];
  if (index < 0 || !next) return { pressed: [], held: [] };
  return hold(directionBetween(heroTarget, next));
}
