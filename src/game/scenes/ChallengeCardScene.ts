import Phaser from 'phaser';
import { FINAL_TRIAL_MAZE_NUMBER } from '../../core/runShape';
import { SceneKey } from '../sceneKeys';
import { createCard } from '../ui/card';
import type { MazeSceneData } from './MazeScene';

/** The challenge card: the Wyrm names its challenge for the final trial. */
export class ChallengeCardScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.ChallengeCard);
  }

  create(): void {
    createCard(this, {
      heading: 'CHALLENGE',
      name: '(challenge name)',
      rule: 'One rule line goes here (Milestone 4).',
      onReady: () => {
        const data: MazeSceneData = { mazeNumber: FINAL_TRIAL_MAZE_NUMBER, finalTrial: 'challenge' };
        this.scene.start(SceneKey.Maze, data);
      },
    });
  }
}
