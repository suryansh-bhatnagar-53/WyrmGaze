/**
 * The game's content: every maze in src/data/mazes/, plus the cave (palette)
 * and hunter type that go with each one.
 *
 * import.meta.glob is a Vite feature: at build time it finds every matching
 * file and bundles it, so adding a maze is just adding its JSON file (the
 * validator tests check it). `eager: true` loads them all at start-up, which
 * is fine for a few small text files.
 */
import challenges from '../data/challenges.json';
import enemies from '../data/enemies.json';
import environments from '../data/environments.json';
import { checkChallengeDef, type ChallengeDef } from '../core/challenge';
import { checkEnemyType, type EnemyType } from '../core/enemy';
import {
  findById,
  layoutForHunters,
  loadMaze,
  loadOpenLayout,
  type Environment,
  type LayoutKind,
  type Maze,
  type MazeDef,
} from '../core/maze';
import { huntersFor, type PoolMaze } from '../core/run';
import type { ChallengeId } from '../core/runShape';
import { mazeAssetInfo, type MazeAssetInfo } from './assets/manifest';

const mazeFiles = import.meta.glob<MazeDef>('../data/mazes/*.json', { eager: true, import: 'default' });
const MAZE_DEFS: readonly MazeDef[] = Object.values(mazeFiles);

/** Every maze, loaded and checked once. Sorted by id, so the pool's order never depends on the file system. */
const MAZES: readonly Maze[] = MAZE_DEFS.map((def) => loadMaze(def)).sort((a, b) => a.id.localeCompare(b.id));

/** The open layout of each maze that has extra-hunter openings (only the Obsidian Forge), by id. */
const OPEN_LAYOUTS: ReadonlyMap<string, Maze> = new Map(
  MAZE_DEFS.flatMap((def) => {
    const open = loadOpenLayout(def);
    return open ? [[def.id, open] as const] : [];
  }),
);

/**
 * The cards' demo mazes (15 × 7, game/cardDemos.ts). A folder of their own (D1): the run pool and
 * the validator read every file in data/mazes/, and a demo is neither a cave nor 29 × 15.
 */
const demoFiles = import.meta.glob<MazeDef>('../data/demos/*.json', { eager: true, import: 'default' });
const DEMO_MAZES: readonly Maze[] = Object.values(demoFiles)
  .map((def) => loadMaze(def))
  .sort((a, b) => a.id.localeCompare(b.id));

/** Every enemy type, checked once (movesOn must be 'land', 'water' or 'amphibious'). */
const ENEMY_TYPES: readonly EnemyType[] = enemies.map(checkEnemyType);

/** Every challenge, checked once (ids must be MVP_CHALLENGES ids, params numbers). */
const CHALLENGES: readonly ChallengeDef[] = (challenges as unknown[]).map(checkChallengeDef);

export function allChallenges(): readonly ChallengeDef[] {
  return CHALLENGES;
}

export function challengeById(id: ChallengeId): ChallengeDef {
  return findById(CHALLENGES, id, 'challenge');
}

export function mazeById(id: string): Maze {
  return findById(MAZES, id, 'maze');
}

/** Every maze, sorted by id (the content tests check them all). */
export function allMazes(): readonly Maze[] {
  return MAZES;
}

/** A maze in one of its layouts. Throws for 'open' on a maze without openings. */
export function mazeLayoutById(id: string, layout: LayoutKind): Maze {
  if (layout === 'base') return mazeById(id);
  const open = OPEN_LAYOUTS.get(id);
  if (!open) throw new Error(`Maze '${id}' has no open layout`);
  return open;
}

/** Every open layout (the content tests run the validator on them too). */
export function allOpenLayouts(): readonly Maze[] {
  return [...OPEN_LAYOUTS.values()];
}

/**
 * A maze as the run will play it: its active hunters (base + the Wyrm's modifier), and the layout
 * they give (core/maze.ts layoutForHunters(): the Forge opens with more than 3). MazeScene plays
 * it; the ladder and the intro fetch its art.
 */
export function playedMaze(id: string, modifier: number): { readonly maze: Maze; readonly hunters: number } {
  const base = mazeById(id);
  const hunters = huntersFor(base.baseEnemyCount, modifier);
  return { maze: mazeLayoutById(id, layoutForHunters(base, hunters)), hunters };
}

export function demoMazeById(id: string): Maze {
  return findById(DEMO_MAZES, id, 'demo maze');
}

/** Every card demo's maze, sorted by id. */
export function allDemoMazes(): readonly Maze[] {
  return DEMO_MAZES;
}

/** Every enemy type, in file order. */
export function allEnemyTypes(): readonly EnemyType[] {
  return ENEMY_TYPES;
}

/** Every cave, in file order. */
export function allEnvironments(): readonly Environment[] {
  return environments;
}

/** What the run planner sees: each maze's id and difficulty. */
export function mazePool(): PoolMaze[] {
  return MAZES.map((maze) => ({ id: maze.id, difficulty: maze.difficulty }));
}

/** The cave a maze is set in, and the hunters that live there. */
export function caveFor(maze: Maze): { readonly environment: Environment; readonly enemyType: EnemyType } {
  const environment = findById(environments, maze.environmentId, 'environment');
  const enemyType = findById(ENEMY_TYPES, environment.enemyTypeId, 'enemy type');
  return { environment, enemyType };
}

/** What AssetScene loads for a maze (the build ships the same, see vite.config.ts). */
export function mazeAssetInfoFor(mazeId: string): MazeAssetInfo {
  return mazeAssetInfo(findById(MAZE_DEFS, mazeId, 'maze'), environments, ENEMY_TYPES);
}
