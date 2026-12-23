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
/**
 * A chaser keeps tracking the hero while the hero is within its type's
 * detectRadius + LOSE_MARGIN BFS steps (Cave Bat: 5 + 3 = 8).
 */
export const LOSE_MARGIN = 3;
/** A chaser that can't track the hero for this long gives up and searches the last-seen tile. */
export const LOSE_AFTER_MS = 2000;
/** Chase stamina: one chase lasts at most this long, then the hunter gives up the same way. */
export const MAX_CHASE_MS = 8000;
/** A hunter that ran out of stamina can't detect the hero or be recruited for this long. */
export const STAMINA_COOLDOWN_MS = 3000;
/** After a catch, every hunter on the hero's trail forgets him and cools down for this long. */
export const POST_CATCH_COOLDOWN_MS = 4000;
/** While cooling down after a catch, hunters only wander to tiles at least this far from the entry. */
export const COOLDOWN_MIN_ENTRY_DISTANCE = 8;
/** Hero and hunter touch when their drawn positions are closer than this (in tiles). */
export const CONTACT_DISTANCE = 0.5;
/**
 * Amphibious hunters (the Cave Eel) out of the water: their chase and wander
 * speeds are multiplied by this. In water they keep their enemies.json numbers.
 */
export const AMPHIBIOUS_LAND_SPEED = 0.75;
/**
 * An amphibious hunter's home range: water tiles, and land tiles within this
 * many BFS steps of water. Wandering, cooling down or giving up, it only picks
 * destinations there, so it lives in and around the river.
 */
export const AMPHIBIOUS_HOME_RANGE = 3;

// --- Lava -------------------------------------------------------------------

/** Lava grows by one ring (every floor tile touching lava catches) this often. */
export const LAVA_SPREAD_MS = 400;
/** Hunters run from lava once it is this close (BFS steps). */
export const LAVA_FLEE_RADIUS = 4;

// --- Lava Rush (the final trial when the Wyrm is bored, or the coin shows the flame) ---

/** Every hunter burns this long after the maze appears, so the player sees them first. */
export const LAVA_RUSH_BURN_MS = 300;
/** The burn and the beam over the exit play for this long; then the study time starts. */
export const LAVA_RUSH_INTRO_MS = 1000;
/**
 * The study time (Suryansh, after the Milestone 4 playtest): the hero may look over the cave this
 * long while the lava clock stands still. Its first step, or the end of this, starts the countdown.
 */
export const LAVA_RUSH_STUDY_MS = 15_000;
/**
 * The 5-4-3-2-1 countdown. The vents open at its end. The hero may move all along. The lava then
 * spreads at the usual LAVA_SPREAD_MS (Lava Rush's own 500 ms went with the 2026-12-23 vents): a
 * hero who starts walking when the countdown starts (as one walking from its first step does)
 * has 11.3% of the walk to spare on either of the Antechamber's two shortest routes
 * (tests/core/lavaRush.test.ts measures it; the trial validator requires at least 10%).
 */
export const LAVA_RUSH_COUNTDOWN_MS = 5000;

// --- The Gaze (its cycle is in data/challenges.json) -------------------------

/**
 * A bowed hatchling takes this long to stand up (the eyes shut, or the hero moved under them) before
 * it moves again: held still, clocks paused, while the game shows `bow0` (ASSETS.md: about 0.08 s),
 * so it never slides along in its bowing frame. 5 ticks.
 */
export const GAZE_RISE_MS = 80;

// --- Maze rules checked by the validator ----------------------------------

/**
 * Every maze is 29 × 15 tiles: at 16 px a tile that is 464 × 240 px, which
 * fills the play area under the 30 px HUD at 480 × 270.
 */
export const MAZE_WIDTH = 29;
export const MAZE_HEIGHT = 15;
/**
 * A water or amphibious hunter's pool (the '~' tiles joined to its spawn slot)
 * must be at least this big, so a Cave Eel has room to wander instead of
 * sitting in a puddle.
 */
export const MIN_POOL_TILES = 10;

/**
 * Every maze's shortest path must be at least this long, so every verdict row
 * can be earned. At 20, par is 24 and +2 ends at 22, so +1 would need exactly
 * 23 steps: an odd count, which a 20-step maze never allows (see scoring.ts).
 */
export const MIN_SHORTEST_PATH = 21;
/** Fairness: timeLimit ≥ 1.5 × par × stepTime + 3 s per active enemy. */
export const FAIR_TIME_FACTOR = 1.5;
export const FAIR_SECONDS_PER_ENEMY = 3;
/**
 * How each maze's time limit was chosen: the fair minimum at the most hunters
 * × this, rounded up to the next 5 s, so every cave has the same slack.
 * A starting point only (Mossy's untuned 60 s ÷ 24.6 s); Milestone 5 tunes it
 * with fresh players. The content tests check every maze follows it.
 */
export const TIME_LIMIT_SLACK = 2.4;
