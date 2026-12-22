/**
 * Lights Out: the rules don't change, only what the player sees and hears. The wall torches go
 * dark, only the hero's torch lights the way, and the exit still glows (render/mazeLighting.ts).
 *
 * Suryansh's D3 (option A): hunters outside the torch light aren't drawn at all, but they are
 * heard. Each step of the nearest `hearNearest` (2) hunters within `hearSteps` (10) BFS steps
 * plays a footstep, louder the closer it is. This file decides who can be heard; how loud and
 * from which side is the game layer's (game/lightsOutTimeline.ts).
 */
import { distanceAt, distancesFrom, UNREACHABLE } from '../bfs';
import type { Point } from '../grid';
import { isOpenTile } from '../maze';
import type { MazeSim } from '../mazeSim';
import { currentTile } from '../mover';
import type { TrialRules } from '../trial';

export interface LightsOutParams {
  /** The light everywhere instead of the baked light (ASSETS.md: 0.03). */
  readonly ambient: number;
  /** Glowing pixels stay lit only this close to the exit, in tiles. */
  readonly exitGlowTiles: number;
  readonly hearSteps: number;
  readonly hearNearest: number;
}

export interface LightsOut extends TrialRules {
  readonly params: LightsOutParams;
}

/** No hooks: Lights Out keeps every rule as it is. */
export function createLightsOut(params: LightsOutParams): LightsOut {
  return { params };
}

export interface HeardHunter {
  readonly hunterId: string;
  /** BFS steps from the hero, through open tiles. */
  readonly steps: number;
}

/**
 * The hunters the hero can hear: the nearest `nearest` living ones within `maxSteps` BFS steps.
 * Sound follows the corridors (open tiles, walls block), as a shout's does. Nearest first; at
 * the same distance, in the hunters' own order.
 */
export function huntersInEarshot(sim: MazeSim, maxSteps: number, nearest: number): HeardHunter[] {
  const grid = sim.maze.grid;
  const fromHero = distancesFrom(grid, [currentTile(sim.hero)], (point: Point) => isOpenTile(grid, point));
  const heard: HeardHunter[] = [];
  for (const hunter of sim.hunters) {
    if (!hunter.alive) continue;
    const steps = distanceAt(grid, fromHero, currentTile(hunter));
    if (steps !== UNREACHABLE && steps <= maxSteps) heard.push({ hunterId: hunter.id, steps });
  }
  // Array.sort is stable, so equal distances keep the hunters' order.
  return heard.sort((a, b) => a.steps - b.steps).slice(0, nearest);
}
