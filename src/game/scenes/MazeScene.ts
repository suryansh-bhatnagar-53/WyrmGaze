import Phaser from 'phaser';
import {
  FINAL_TRIAL_MAZE_NUMBER,
  FORGE_MAZE_NUMBER,
  MAZES_PER_RUN,
  type DeathCause,
  type FinalTrialMode,
} from '../../core/runShape';
import { enableMuteKey } from '../audio/mute';
import { COLORS, GAME_HEIGHT, GAME_WIDTH, HUD_HEIGHT, TILE_SIZE } from '../display';
import { onAction } from '../input/actions';
import { onDebugKey, showDebugHint } from '../input/debugKeys';
import { SceneKey } from '../sceneKeys';
import { addText } from '../ui/text';
import type { GameOverSceneData } from './GameOverScene';
import type { HudSceneData } from './HudScene';
import type { VerdictSceneData } from './VerdictScene';

export interface MazeSceneData {
  /** 1–6 within the run. */
  mazeNumber: number;
  /** Only for maze 6: how the Wyrm set up the final trial. */
  finalTrial?: FinalTrialMode;
}

/** The largest maze is 29×15 tiles; the placeholder frame shows that area. */
const MAX_MAZE_COLUMNS = 29;
const MAX_MAZE_ROWS = 15;

/**
 * One maze. In Milestone 0 it is a placeholder frame; Milestone 1 brings the
 * grid, the hero, the enemies and the lava clock. The HUD is a separate scene
 * drawn on top (see HudScene).
 */
export class MazeScene extends Phaser.Scene {
  private mazeNumber = 1;
  private finalTrial: FinalTrialMode | undefined;

  constructor() {
    super(SceneKey.Maze);
  }

  init(data: MazeSceneData): void {
    this.mazeNumber = data.mazeNumber;
    this.finalTrial = data.finalTrial;
  }

  create(): void {
    const caveName = placeholderCaveName(this.mazeNumber);
    this.drawPlaceholderMaze(caveName);

    const hudData: HudSceneData = { mazeNumber: this.mazeNumber, caveName };
    this.scene.launch(SceneKey.Hud, hudData);

    onAction(this, 'pause', () => this.openPause());
    enableMuteKey(this);

    onDebugKey(this, 'ONE', () => this.clearMaze());
    onDebugKey(this, 'TWO', () => this.endRun('burned'));
    onDebugKey(this, 'THREE', () => this.endRun('caught'));

    // Hiding the browser tab pauses the game. The game's event emitter outlives
    // this scene, so the listener must be removed when the scene shuts down.
    const onHidden = (): void => this.openPause();
    this.game.events.on(Phaser.Core.Events.HIDDEN, onHidden);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(Phaser.Core.Events.HIDDEN, onHidden);
      // The HUD belongs to the maze, so it closes with it.
      this.scene.stop(SceneKey.Hud);
    });
  }

  private drawPlaceholderMaze(caveName: string): void {
    const width = MAX_MAZE_COLUMNS * TILE_SIZE;
    const height = MAX_MAZE_ROWS * TILE_SIZE;
    const left = (GAME_WIDTH - width) / 2;
    this.add.rectangle(left, HUD_HEIGHT, width, height, COLORS.panel).setOrigin(0).setStrokeStyle(1, COLORS.panelEdge);

    const centerX = GAME_WIDTH / 2;
    const centerY = HUD_HEIGHT + height / 2;
    addText(this, centerX, centerY - 30, `MAZE ${this.mazeNumber}/${MAZES_PER_RUN}`, 'title', COLORS.crimsonText).setOrigin(0.5);
    addText(this, centerX, centerY - 8, caveName, 'body', COLORS.highlight).setOrigin(0.5);
    if (this.finalTrial) {
      const trial = this.finalTrial === 'challenge' ? 'challenge' : 'Lava Rush';
      addText(this, centerX, centerY + 8, `Final trial: ${trial}`).setOrigin(0.5);
    }
    addText(this, centerX, centerY + 26, 'The maze arrives in Milestone 1.', 'small', COLORS.dimText).setOrigin(0.5);

    showDebugHint(this, GAME_HEIGHT - 34, '1 clear maze  2 burned  3 caught');
    addText(this, centerX, GAME_HEIGHT - 20, 'Esc pause   M mute', 'small', COLORS.dimText).setOrigin(0.5);
  }

  private openPause(): void {
    // Already paused (e.g. the tab is hidden while the pause menu is open).
    if (this.scene.isPaused()) return;
    this.scene.pause();
    this.scene.launch(SceneKey.Pause);
  }

  /**
   * Where a cleared maze leads (CLAUDE.md, "Run structure").
   * Milestone 2 moves this decision into core/ along with the real run state.
   */
  private clearMaze(): void {
    if (this.mazeNumber < FORGE_MAZE_NUMBER) {
      const data: VerdictSceneData = { mazeNumber: this.mazeNumber };
      this.scene.start(SceneKey.Verdict, data);
    } else if (this.mazeNumber === FORGE_MAZE_NUMBER) {
      this.scene.start(SceneKey.Judgement);
    } else {
      this.scene.start(SceneKey.ChapterComplete);
    }
  }

  private endRun(cause: DeathCause): void {
    const data: GameOverSceneData = { cause };
    this.scene.start(SceneKey.GameOver, data);
  }
}

/** Mazes 1–4 are random caves (picked in Milestone 2); 5 and 6 are fixed. */
function placeholderCaveName(mazeNumber: number): string {
  if (mazeNumber === FORGE_MAZE_NUMBER) return 'Obsidian Forge';
  if (mazeNumber === FINAL_TRIAL_MAZE_NUMBER) return "Wyrm's Antechamber";
  return 'Random cave';
}
