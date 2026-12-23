import Phaser from 'phaser';
import { withTrial } from '../../core/run';
import { cardText } from '../cardText';
import { SceneKey } from '../sceneKeys';
import { createCard } from '../ui/card';
import type { CardSceneData } from './ChallengeCardScene';
import type { LadderSceneData } from './LadderScene';

/**
 * The Lava Rush card. After Ready, in the Antechamber: every hunter burns away, a beam reveals the
 * exit, a 5 s countdown runs while the hero can move, then every vent opens (core/trials/lavaRush.ts).
 * It plays the same whether the Wyrm was bored or the coin picked it; only the Wyrm's words differ.
 */
export class LavaRushCardScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.LavaRushCard);
  }

  create(data: CardSceneData): void {
    createCard(this, { trial: 'lavaRush', text: cardText('lavaRush', data.pickedBy) }, () => {
      // Down the ladder to the final trial.
      const ladderData: LadderSceneData = { run: withTrial(data.run, 'lavaRush') };
      this.scene.start(SceneKey.Ladder, ladderData);
    });
  }
}
