import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../display';
import { SceneKey } from '../sceneKeys';
import { createMenu } from '../ui/menu';
import { addText } from '../ui/text';
import { assetsOf } from './AssetScene';
import type { OptionsSceneData } from './OptionsScene';

/**
 * Boot, step 4: the title menu.
 * Continue is greyed out until chapter saves exist (Milestone 5).
 */
export class TitleScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Title);
  }

  create(): void {
    const centerX = GAME_WIDTH / 2;
    // Back from a run (Quit to title, or the end screens): the cave's music fades out.
    assetsOf(this).music.stop();

    addText(this, centerX, 50, 'WYRMGAZE', 'title', COLORS.crimsonText).setOrigin(0.5);
    addText(this, centerX, 72, 'Rise of the Slayer', 'body', COLORS.highlight).setOrigin(0.5);

    createMenu(this, centerX, 130, [
      { label: 'New Game', onSelect: () => this.scene.start(SceneKey.Intro) },
      { label: 'Continue Game', onSelect: () => undefined, enabled: false },
      { label: 'Options', onSelect: () => this.openOptions() },
      { label: 'Exit', onSelect: () => this.scene.start(SceneKey.Thanks) },
    ]);

    addText(this, centerX, GAME_HEIGHT - 12, 'Arrows/WASD + Enter, or click', 'small', COLORS.dimText).setOrigin(0.5);
  }

  /** Options is an overlay: the title stays underneath, paused, until Options closes. */
  private openOptions(): void {
    const data: OptionsSceneData = { returnTo: SceneKey.Title };
    this.scene.launch(SceneKey.Options, data);
    this.scene.pause();
  }
}
