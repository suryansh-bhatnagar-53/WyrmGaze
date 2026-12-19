import Phaser from 'phaser';
import { COLORS, GAME_WIDTH } from '../display';
import { onAction } from '../input/actions';
import { SceneKey } from '../sceneKeys';
import { createMenu } from '../ui/menu';
import { drawDimLayer } from '../ui/placeholder';
import { addText } from '../ui/text';

export interface OptionsSceneData {
  /** The paused scene underneath (Title or Pause) to hand control back to. */
  returnTo: SceneKey;
}

/** The settings each section will hold (Milestone 5 makes them work). */
const SECTIONS: readonly string[] = [
  'Audio: master, music, effects, ambience, mute',
  'Display: full screen, brightness',
  'Gameplay: text speed',
  'Accessibility: reduce screen shake, reduce flashes',
  'Data: reset progress',
];

/** The Options overlay, opened from the title menu or the pause menu. */
export class OptionsScene extends Phaser.Scene {
  private returnTo: SceneKey = SceneKey.Title;

  constructor() {
    super(SceneKey.Options);
  }

  init(data: OptionsSceneData): void {
    this.returnTo = data.returnTo;
  }

  create(): void {
    const centerX = GAME_WIDTH / 2;
    drawDimLayer(this, 0.95);

    addText(this, centerX, 30, 'OPTIONS', 'title', COLORS.crimsonText).setOrigin(0.5);
    SECTIONS.forEach((line, index) => {
      addText(this, centerX, 70 + index * 16, line).setOrigin(0.5);
    });
    addText(this, centerX, 160, '(placeholders: settings arrive in Milestone 5)', 'small', COLORS.dimText).setOrigin(0.5);

    createMenu(this, centerX, 220, [{ label: 'Back (Esc)', onSelect: () => this.close() }]);
    onAction(this, 'back', () => this.close());
  }

  private close(): void {
    this.scene.resume(this.returnTo);
    this.scene.stop();
  }
}
