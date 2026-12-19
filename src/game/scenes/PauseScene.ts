import Phaser from 'phaser';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../display';
import { onAction } from '../input/actions';
import { SceneKey } from '../sceneKeys';
import { createMenu } from '../ui/menu';
import { drawDimLayer } from '../ui/placeholder';
import { addText } from '../ui/text';
import type { OptionsSceneData } from './OptionsScene';

/** Resume counts down 3, 2, 1 so the player has their hands ready. */
const COUNTDOWN_FROM = 3;
const COUNTDOWN_STEP_MS = 1000;

/**
 * The pause overlay. MazeScene is paused underneath: it still draws, but it
 * gets no updates and no input until this scene resumes it.
 */
export class PauseScene extends Phaser.Scene {
  private countingDown = false;

  constructor() {
    super(SceneKey.Pause);
  }

  init(): void {
    this.countingDown = false;
  }

  create(): void {
    const centerX = GAME_WIDTH / 2;
    drawDimLayer(this);

    const title = addText(this, centerX, 70, 'PAUSED', 'title', COLORS.crimsonText).setOrigin(0.5);
    const menu = createMenu(this, centerX, 120, [
      { label: 'Resume', onSelect: () => this.startResume([title, ...menu]) },
      { label: 'Options', onSelect: () => this.openOptions() },
      { label: 'Quit to title', onSelect: () => this.quitToTitle() },
    ]);
    addText(this, centerX, GAME_HEIGHT - 12, 'Esc: resume', 'small', COLORS.dimText).setOrigin(0.5);

    onAction(this, 'back', () => this.startResume([title, ...menu]));
  }

  /** Hides the menu, counts 3-2-1, then hands control back to the maze. */
  private startResume(toHide: Phaser.GameObjects.Text[]): void {
    if (this.countingDown) return;
    this.countingDown = true;
    toHide.forEach((text) => text.setVisible(false));

    let remaining = COUNTDOWN_FROM;
    const countdown = addText(this, GAME_WIDTH / 2, GAME_HEIGHT / 2, String(remaining), 'title', COLORS.highlight).setOrigin(0.5);

    this.time.addEvent({
      delay: COUNTDOWN_STEP_MS,
      repeat: COUNTDOWN_FROM - 1,
      callback: () => {
        remaining--;
        if (remaining > 0) {
          countdown.setText(String(remaining));
        } else {
          this.scene.resume(SceneKey.Maze);
          this.scene.stop();
        }
      },
    });
  }

  private openOptions(): void {
    if (this.countingDown) return;
    const data: OptionsSceneData = { returnTo: SceneKey.Pause };
    this.scene.launch(SceneKey.Options, data);
    this.scene.pause();
  }

  private quitToTitle(): void {
    if (this.countingDown) return;
    // Stopping the maze also stops its HUD (see MazeScene's shutdown handler).
    this.scene.stop(SceneKey.Maze);
    this.scene.start(SceneKey.Title);
  }
}
