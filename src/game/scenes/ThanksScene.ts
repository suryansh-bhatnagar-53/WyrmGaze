import Phaser from 'phaser';
import { COLORS, GAME_WIDTH } from '../display';
import { SceneKey } from '../sceneKeys';
import { CREDITS_HEADING, CREDITS_LINES, MADE_WITH_LINE, THANKS_CLOSE_LINE, THANKS_LINES, THANKS_TITLE } from '../screenText';
import { createTextButton, onConfirm } from '../ui/menu';
import { addText } from '../ui/text';

/** A Wyrm 6 line every 11 px. */
const LINE_PITCH = 11;

/**
 * "Exit" in the browser, with the credits (Milestone 5, D16). A web page can't close a tab it
 * didn't open, so Exit shows this screen instead. The Android build (later) will really quit,
 * through a platform adapter. The title theme plays on.
 */
export class ThanksScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Thanks);
  }

  create(): void {
    const centerX = GAME_WIDTH / 2;
    addText(this, centerX, 36, THANKS_TITLE, 'heading', COLORS.crimsonText).setOrigin(0.5);
    THANKS_LINES.forEach((line, index) => {
      addText(this, centerX, 66 + index * LINE_PITCH, line, 'ui', index === 0 ? COLORS.highlight : COLORS.text).setOrigin(0.5, 0);
    });

    addText(this, centerX, 106, CREDITS_HEADING, 'ui', COLORS.dimText).setOrigin(0.5, 0);
    CREDITS_LINES.forEach((line, index) => {
      addText(this, centerX, 119 + index * LINE_PITCH, line).setOrigin(0.5, 0);
    });

    addText(this, centerX, 160, MADE_WITH_LINE).setOrigin(0.5, 0);
    addText(this, centerX, 186, THANKS_CLOSE_LINE, 'ui', COLORS.dimText).setOrigin(0.5, 0);

    let leaving = false;
    const toTitle = (): void => {
      if (leaving) return;
      leaving = true;
      this.scene.start(SceneKey.Title);
    };
    createTextButton(this, centerX, 230, 'Back to title (Enter)', toTitle);
    onConfirm(this, toTitle);
  }
}
