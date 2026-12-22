import Phaser from 'phaser';
import { withTrial } from '../../core/run';
import { SceneKey } from '../sceneKeys';
import { createCard } from '../ui/card';
import type { CardSceneData } from './ChallengeCardScene';
import type { LadderSceneData } from './LadderScene';

/**
 * The Lava Rush card. After Ready (Milestone 4): every enemy burns away, a beam
 * reveals the exit, a 5 s countdown runs while the hero can move, then every
 * vent opens.
 */
export class LavaRushCardScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.LavaRushCard);
  }

  create(data: CardSceneData): void {
    createCard(this, {
      heading: 'LAVA RUSH',
      name: 'The Wyrm is bored.',
      rule: 'Every vent opens. Reach the exit before the lava does.',
      onReady: () => {
        // Down the ladder to the final trial.
        const ladderData: LadderSceneData = { run: withTrial(data.run, 'lavaRush') };
        this.scene.start(SceneKey.Ladder, ladderData);
      },
    });
  }
}
