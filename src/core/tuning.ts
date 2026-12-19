/**
 * Every tunable number in the rules, in one place, so playtest tuning never
 * means hunting through the code. Per-enemy numbers live in data/enemies.json.
 *
 * Time inside the rules is counted in ticks: 60 per second (architecture rule 2).
 * Durations are written here in milliseconds, which are easier to think about,
 * and converted to whole ticks once with msToTicks().
 */

export const TICKS_PER_SECOND = 60;
export const TICK_MS = 1000 / TICKS_PER_SECOND;

/** Converts a duration to whole ticks (rounded to the nearest tick). */
export function msToTicks(ms: number): number {
  return Math.round(ms / TICK_MS);
}

// --- The hero -----------------------------------------------------------

/** Time to walk one tile. */
export const HERO_STEP_MS = 140;
/** A direction key held this long keeps the hero walking tile after tile. */
export const HOLD_REPEAT_MS = 180;
export const STARTING_HEARTS = 3;
/** After being caught, the hero can't be caught again for this long. */
export const INVULNERABLE_MS = 1500;

// --- Hunters --------------------------------------------------------------

/** Hunters never enter tiles this close to the entry (BFS steps). */
export const SAFE_ZONE_RADIUS = 3;
/** Spawn slots must be at least this far from the entry (BFS steps). Checked by the validator. */
export const MIN_SPAWN_DISTANCE = 10;
/** Wandering hunters never pick a destination this close to the exit (BFS steps). */
export const EXIT_AVOID_RADIUS = 3;
/** How long a hunter stands still shouting "!" before it starts the chase. */
export const SHOUT_PAUSE_MS = 400;
/** A chaser keeps tracking the hero while the hero is within this many BFS steps. */
export const LOSE_RADIUS = 10;
/** A chaser that can't track the hero for this long goes to search the last-seen tile. */
export const LOSE_AFTER_MS = 3000;
/** Hero and hunter touch when their drawn positions are closer than this (in tiles). */
export const CONTACT_DISTANCE = 0.5;

// --- Lava -------------------------------------------------------------------

/** Lava grows by one ring (every floor tile touching lava catches) this often. */
export const LAVA_SPREAD_MS = 400;
/** Hunters run from lava once it is this close (BFS steps). */
export const LAVA_FLEE_RADIUS = 4;

// --- Maze rules checked by the validator ----------------------------------

/** Every maze's shortest path must be at least this long, so all verdict rows stay distinct. */
export const MIN_SHORTEST_PATH = 20;
/** Fairness: timeLimit ≥ 1.5 × par × stepTime + 3 s per active enemy. */
export const FAIR_TIME_FACTOR = 1.5;
export const FAIR_SECONDS_PER_ENEMY = 3;
