import Phaser from 'phaser';
import { currentMazeId, type RunState } from '../../core/run';
import { playedMaze } from '../content';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../display';
import { createHeldCheck } from '../input/actions';
import { newRun } from '../runSetup';
import { SceneKey } from '../sceneKeys';
import { addText } from '../ui/text';
import { assetsOf } from './AssetScene';
import type { MazeSceneData } from './MazeScene';

/** Stand-in length of the intro video; the real video decides this in Milestone 5. */
const INTRO_PLACEHOLDER_MS = 5000;

/** Space must be held this long to skip, so a stray tap can't skip the story. */
const SKIP_HOLD_MS = 1000;

const SKIP_BAR_WIDTH = 80;

/** The intro video (placeholder). Hold Space for about 1 s to skip. */
export class IntroScene extends Phaser.Scene {
  private leaving = false;
  private heldMs = 0;
  private isSkipHeld: () => boolean = () => false;
  // The `!` tells TypeScript these are set in create(), before update() runs.
  private skipFill!: Phaser.GameObjects.Rectangle;
  private run!: RunState;

  constructor() {
    super(SceneKey.Intro);
  }

  init(): void {
    this.leaving = false;
    this.heldMs = 0;
  }

  create(): void {
    // Every new game is a new run: new seed, new maze order, new coin. It is made now, not at
    // the end, so maze 1's art and music download while the intro plays.
    this.run = newRun();
    const firstMazeId = currentMazeId(this.run);
    assetsOf(this).prefetchMaze(firstMazeId, playedMaze(firstMazeId, this.run.modifier).maze.layout);

    const centerX = GAME_WIDTH / 2;
    addText(this, centerX, GAME_HEIGHT / 2 - 10, 'INTRO VIDEO', 'title', COLORS.crimsonText).setOrigin(0.5);
    addText(this, centerX, GAME_HEIGHT / 2 + 14, '(placeholder: the video arrives in Milestone 5)', 'small', COLORS.dimText).setOrigin(0.5);

    // "Hold Space to skip" with a bar that fills while Space is held.
    const barX = GAME_WIDTH - SKIP_BAR_WIDTH - 12;
    const barY = GAME_HEIGHT - 12;
    addText(this, barX - 6, barY, 'Hold Space to skip', 'small', COLORS.dimText).setOrigin(1, 0.5);
    this.add.rectangle(barX, barY, SKIP_BAR_WIDTH, 4, COLORS.panel).setOrigin(0, 0.5);
    this.skipFill = this.add.rectangle(barX, barY, SKIP_BAR_WIDTH, 4, COLORS.crimson).setOrigin(0, 0.5);
    this.skipFill.scaleX = 0;

    this.isSkipHeld = createHeldCheck(this, 'skip');
    this.time.delayedCall(INTRO_PLACEHOLDER_MS, () => this.finish());
  }

  override update(_time: number, delta: number): void {
    // Letting go resets the hold, so the skip needs one steady second.
    this.heldMs = this.isSkipHeld() ? this.heldMs + delta : 0;
    this.skipFill.scaleX = Math.min(this.heldMs / SKIP_HOLD_MS, 1);

    if (this.heldMs >= SKIP_HOLD_MS) this.finish();
  }

  private finish(): void {
    if (this.leaving) return;
    this.leaving = true;
    const data: MazeSceneData = { run: this.run };
    this.scene.start(SceneKey.Maze, data);
  }
}
