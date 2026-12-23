import Phaser from 'phaser';
import { judgeRun } from '../../core/run';
import { pickedByFor } from '../cardText';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../display';
import { devTrialFromUrl, newRunAtFinalTrial } from '../runSetup';
import { SceneKey } from '../sceneKeys';
import { createMenu } from '../ui/menu';
import { addText } from '../ui/text';
import { assetsOf } from './AssetScene';
import type { CardSceneData } from './ChallengeCardScene';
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

    addText(this, centerX, 50, 'WYRMGAZE', 'heading', COLORS.crimsonText).setOrigin(0.5);
    addText(this, centerX, 72, 'Rise of the Slayer', 'ui', COLORS.highlight).setOrigin(0.5);

    // The title menu is the only one in the menu font (Cinzel), as in the approved title preview.
    createMenu(
      this,
      centerX,
      130,
      [
        { label: 'New Game', onSelect: () => this.newGame() },
        { label: 'Continue Game', onSelect: () => undefined, enabled: false },
        { label: 'Options', onSelect: () => this.openOptions() },
        { label: 'Exit', onSelect: () => this.scene.start(SceneKey.Thanks) },
      ],
      16,
      'menu',
    );

    addText(this, centerX, GAME_HEIGHT - 12, 'Arrows/WASD + Enter, or click', 'ui', COLORS.dimText).setOrigin(0.5);
  }

  /**
   * New Game plays the intro, then maze 1. In dev builds, `?trial=gaze|lights|gate|rush` skips
   * straight to that final trial's card instead (CLAUDE.md, section 8). The check is written
   * out here, inside `import.meta.env.DEV`, so a production build contains none of it.
   */
  private newGame(): void {
    if (import.meta.env.DEV) {
      const trial = devTrialFromUrl();
      if (trial) {
        const run = newRunAtFinalTrial(trial);
        // Five clears at par give mood 0, a coin toss: the card speaks as after the coin.
        const data: CardSceneData = { run, pickedBy: pickedByFor(judgeRun(run)) };
        this.scene.start(trial.card === 'challenge' ? SceneKey.ChallengeCard : SceneKey.LavaRushCard, data);
        return;
      }
    }
    this.scene.start(SceneKey.Intro);
  }

  /** Options is an overlay: the title stays underneath, paused, until Options closes. */
  private openOptions(): void {
    const data: OptionsSceneData = { returnTo: SceneKey.Title };
    this.scene.launch(SceneKey.Options, data);
    this.scene.pause();
  }
}
