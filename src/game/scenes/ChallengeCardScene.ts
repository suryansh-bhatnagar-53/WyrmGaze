import Phaser from 'phaser';
import { withTrial, type RunState } from '../../core/run';
import { SceneKey } from '../sceneKeys';
import { createCard } from '../ui/card';
import type { LadderSceneData } from './LadderScene';

/** Both cards (and the coin toss) get the run, to hand on to the final trial. */
export interface CardSceneData {
  run: RunState;
}

/** The challenge card: the Wyrm names its challenge for the final trial. */
export class ChallengeCardScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.ChallengeCard);
  }

  create(data: CardSceneData): void {
    createCard(this, {
      heading: 'CHALLENGE',
      name: '(challenge name)',
      rule: 'One rule line goes here (Milestone 4).',
      onReady: () => {
        // Down the ladder to the final trial.
        const ladderData: LadderSceneData = { run: withTrial(data.run, 'challenge') };
        this.scene.start(SceneKey.Ladder, ladderData);
      },
    });
  }
}
