import Phaser from 'phaser';
import { GAME_WIDTH } from '../display';
import { onAction } from '../input/actions';
import { showDevLine, type DevLineData } from '../input/debugKeys';
import { SceneKey } from '../sceneKeys';
import { createTextButton } from '../ui/menu';
import { drawPlaceholder } from '../ui/placeholder';
import type { MazeSceneData } from './MazeScene';

export interface VerdictSceneData extends DevLineData {
  /** The maze just cleared. */
  mazeNumber: number;
}

/**
 * Between mazes: the Wyrm's verdict line and the hunter change only.
 * Steps against par stay hidden until the end screen (CLAUDE.md).
 */
export class VerdictScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Verdict);
  }

  create(data: VerdictSceneData): void {
    drawPlaceholder(this, {
      title: "THE WYRM'S VERDICT",
      lines: [
        `Maze ${data.mazeNumber} cleared.`,
        '"..." (the verdict line arrives in Milestone 2)',
        'Hunters in the next maze: +0',
      ],
    });

    const next = (): void => {
      const mazeData: MazeSceneData = { mazeNumber: data.mazeNumber + 1 };
      this.scene.start(SceneKey.Maze, mazeData);
    };
    createTextButton(this, GAME_WIDTH / 2, 220, 'Next maze (Enter)', next);
    onAction(this, 'confirm', next);
    showDevLine(this, 150, data.devLine);
  }
}
