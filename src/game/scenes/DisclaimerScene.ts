import Phaser from 'phaser';
import { GAME_WIDTH } from '../display';
import { SceneKey } from '../sceneKeys';
import { saves } from '../storage/saveStore';
import { createTextButton, onConfirm } from '../ui/menu';
import { drawPlaceholder } from '../ui/placeholder';

/** Boot, step 3: the disclaimer. */
export class DisclaimerScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Disclaimer);
  }

  create(): void {
    drawPlaceholder(this, {
      title: 'DISCLAIMER',
      lines: ['(disclaimer text placeholder)', 'The final wording arrives in Milestone 5.'],
    });

    const next = (): void => {
      // The first visit is remembered from here: on later visits Enter skips the logo and this
      // screen (Milestone 5, decision 7). Writing the save as it is stores it for the first time.
      saves().persist();
      this.scene.start(SceneKey.Title);
    };
    createTextButton(this, GAME_WIDTH / 2, 220, 'Continue (Enter)', next);
    onConfirm(this, next);
  }
}
