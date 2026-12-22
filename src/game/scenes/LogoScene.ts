import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../display';
import { SceneKey } from '../sceneKeys';
import { onConfirm } from '../ui/menu';
import { addText } from '../ui/text';

/** How long the logo stays up before moving on by itself. */
const LOGO_DURATION_MS = 2000;

/** Boot, step 2: the SURYABIT GAMES logo (placeholder text until the image arrives in Milestone 5). */
export class LogoScene extends Phaser.Scene {
  private leaving = false;

  constructor() {
    super(SceneKey.Logo);
  }

  init(): void {
    this.leaving = false;
  }

  create(): void {
    const centerX = GAME_WIDTH / 2;
    const centerY = GAME_HEIGHT / 2;
    addText(this, centerX, centerY - 8, 'SURYABIT GAMES', 'title', COLORS.highlight).setOrigin(0.5);
    addText(this, centerX, centerY + 14, '(logo placeholder)', 'small', COLORS.dimText).setOrigin(0.5);
    addText(this, centerX, GAME_HEIGHT - 12, 'Enter: skip', 'small', COLORS.dimText).setOrigin(0.5);

    this.time.delayedCall(LOGO_DURATION_MS, () => this.next());
    onConfirm(this, () => this.next());
  }

  private next(): void {
    // The timer and Enter could both fire; move on only once.
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start(SceneKey.Disclaimer);
  }
}
