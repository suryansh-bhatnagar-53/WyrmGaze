import Phaser from 'phaser';
import { GAME_WIDTH } from '../display';
import { onAction } from '../input/actions';
import { SceneKey } from '../sceneKeys';
import { createTextButton } from '../ui/menu';
import { drawPlaceholder } from '../ui/placeholder';

/**
 * "Exit" in the browser. A web page can't close a tab it didn't open, so
 * Exit shows this screen instead. The Android build (later) will really quit,
 * through a platform adapter.
 */
export class ThanksScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Thanks);
  }

  create(): void {
    drawPlaceholder(this, {
      title: 'THANKS FOR PLAYING',
      lines: ['WyrmGaze: Rise of the Slayer', 'You can close this tab now.'],
    });

    const toTitle = (): void => {
      this.scene.start(SceneKey.Title);
    };
    createTextButton(this, GAME_WIDTH / 2, 220, 'Back to title (Enter)', toTitle);
    onAction(this, 'confirm', toTitle);
  }
}
