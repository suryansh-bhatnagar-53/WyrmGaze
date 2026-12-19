import Phaser from 'phaser';
import { FINAL_TRIAL_MAZE_NUMBER } from '../../core/runShape';
import { SceneKey } from '../sceneKeys';
import { createCard } from '../ui/card';
import type { MazeSceneData } from './MazeScene';

/**
 * The Lava Rush card. After Ready (Milestone 4): every enemy burns away, a beam
 * reveals the exit, a 5 s countdown runs while the hero can move, then every
 * vent opens.
 */
export class LavaRushCardScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.LavaRushCard);
  }

  create(): void {
    createCard(this, {
      heading: 'LAVA RUSH',
      name: 'The Wyrm is bored.',
      rule: 'Every vent opens. Reach the exit before the lava does.',
      onReady: () => {
        const data: MazeSceneData = { mazeNumber: FINAL_TRIAL_MAZE_NUMBER, finalTrial: 'lavaRush' };
        this.scene.start(SceneKey.Maze, data);
      },
    });
  }
}
