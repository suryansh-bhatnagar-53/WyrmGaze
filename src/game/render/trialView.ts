import type Phaser from 'phaser';
import type { MazeSim, SimEvent } from '../../core/mazeSim';
import type { FinalTrial } from '../../core/trials/finalTrial';
import { createGazeView } from './gazeView';
import { createLavaRushView } from './lavaRushView';
import type { Rgb } from './light';
import { createLightsOutView } from './lightsOutView';
import type { LitMaze } from './mazeLighting';
import type { MazeLayout } from './mazeView';
import { createSealedGateView } from './sealedGateView';

/**
 * What maze 6's trial adds to the maze on screen. MazeScene calls the same methods whatever the
 * trial is; each trial's own file decides what they draw and play. The rules are in
 * core/trials/; these only read them.
 */
export interface TrialView {
  /** After every tick, with that tick's events: the trial's sounds and one-off effects. */
  afterTick(sim: MazeSim, events: readonly SimEvent[]): void;
  /** Once per frame, before the actors are placed (Lights Out darkens the maze first). */
  update(sim: MazeSim): void;
  /**
   * How much of a hunter standing in this light is drawn, 0 (hidden) to 1. Only Lights Out has
   * it; without it every hunter is drawn.
   */
  readonly hunterVisibility?: (light: Rgb) => number;
}

/**
 * Made before the actors (see TRIAL_OVERLAY_DEPTH in trialArt.ts). `litMaze` is null when the
 * maze is drawn from placeholder blocks.
 */
export function createTrialView(
  scene: Phaser.Scene,
  trial: FinalTrial,
  sim: MazeSim,
  layout: MazeLayout,
  litMaze: LitMaze | null,
): TrialView {
  switch (trial.kind) {
    case 'lavaRush':
      return createLavaRushView(scene, layout, sim.maze.exit);
    case 'sealed-gate':
      return createSealedGateView(scene, trial.rules, layout, sim.maze.exit);
    case 'the-gaze':
      return createGazeView(scene, trial.rules);
    case 'lights-out':
      return createLightsOutView(scene, trial.rules.params, layout, litMaze);
  }
}
