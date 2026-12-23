import type Phaser from 'phaser';
import type { MazeSim, SimEvent } from '../../core/mazeSim';
import type { FinalTrial } from '../../core/trials/finalTrial';
import { playSfx } from '../audio/sfx';
import type { Rect } from '../display';
import type { BowFrame } from '../gazeTimeline';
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
  /** A hunter's bow (The Gaze's reverence), or null for its usual sprite. Only The Gaze has it. */
  readonly hunterPose?: (hunterId: string, sim: MazeSim) => BowFrame | null;
}

/** Where a trial is shown: in a maze, or in a card's demo (game/scenes/CardDemoScene.ts). */
export interface TrialViewOptions {
  /** What the overlays cover (the Gaze's red edge; the countdown sits in its middle): the play area, or the demo's box. */
  readonly frame: Rect;
  /** False: no sounds (a card's demo looping on its own; it plays them on its first run and on Replay). */
  readonly sound: boolean;
}

/** How a trial's view plays an effect: playSfx(), or nothing when its sounds are off. */
export type PlayEffect = (name: string, volume?: number, pan?: number) => void;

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
  options: TrialViewOptions,
): TrialView {
  const play: PlayEffect = (name, volume, pan) => {
    if (options.sound) playSfx(scene, name, volume, pan);
  };
  switch (trial.kind) {
    case 'lavaRush':
      return createLavaRushView(scene, trial.rules, layout, sim.maze.exit, sim.maze.vents, options.frame, play);
    case 'sealed-gate':
      return createSealedGateView(scene, trial.rules, layout, sim.maze.exit, litMaze, play);
    case 'the-gaze':
      return createGazeView(scene, trial.rules, options.frame, play);
    case 'lights-out':
      return createLightsOutView(scene, trial.rules.params, layout, litMaze, play);
  }
}
