import Phaser from 'phaser';
import { COLORS, GAME_WIDTH } from '../display';
import { SceneKey } from '../sceneKeys';
import { DISCLAIMER_PARAGRAPHS, DISCLAIMER_TITLE, DISCLAIMER_WARNING_PARAGRAPH } from '../screenText';
import { saves } from '../storage/saveStore';
import { createTextButton, onConfirm } from '../ui/menu';
import { addText } from '../ui/text';

/** Where the text goes: the title, then the paragraphs, a 9 px Wyrm 6 line every 11 px. */
const TITLE_Y = 32;
const BODY_TOP = 62;
const LINE_PITCH = 11;
const PARAGRAPH_GAP = 8;

/**
 * A short pause before Enter works, so an Enter pressed twice to skip the logo can't skip this
 * screen too before it is seen.
 */
const READ_GUARD_MS = 500;

/** Boot, step 3: the disclaimer (screenText.ts; Suryansh's final text). */
export class DisclaimerScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Disclaimer);
  }

  create(): void {
    const centerX = GAME_WIDTH / 2;
    addText(this, centerX, TITLE_Y, DISCLAIMER_TITLE, 'heading', COLORS.crimsonText).setOrigin(0.5);

    let y = BODY_TOP;
    DISCLAIMER_PARAGRAPHS.forEach((lines, paragraph) => {
      // The photosensitivity warning in the highlight colour, so it isn't missed.
      const color = paragraph === DISCLAIMER_WARNING_PARAGRAPH ? COLORS.highlight : COLORS.text;
      for (const line of lines) {
        addText(this, centerX, y, line, 'ui', color).setOrigin(0.5, 0);
        y += LINE_PITCH;
      }
      y += PARAGRAPH_GAP;
    });

    const openedAt = this.time.now;
    let leaving = false;
    const next = (): void => {
      if (leaving || this.time.now - openedAt < READ_GUARD_MS) return;
      leaving = true;
      // The first visit is remembered from here: on later visits Enter skips the logo and this
      // screen (Milestone 5, decision 7). Writing the save as it is stores it for the first time.
      saves().persist();
      this.scene.start(SceneKey.Title);
    };
    createTextButton(this, centerX, 230, 'Continue (Enter)', next);
    onConfirm(this, next);
  }
}
