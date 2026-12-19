import Phaser from 'phaser';
import { GAME_WIDTH } from '../display';
import { onAction } from '../input/actions';
import { SceneKey } from '../sceneKeys';
import { createTextButton } from '../ui/menu';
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
      this.scene.start(SceneKey.Title);
    };
    createTextButton(this, GAME_WIDTH / 2, 220, 'Continue (Enter)', next);
    onAction(this, 'confirm', next);
  }
}
