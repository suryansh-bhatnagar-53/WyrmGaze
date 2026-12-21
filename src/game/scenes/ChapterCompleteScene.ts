import Phaser from 'phaser';
import { MAZES_PER_RUN } from '../../core/runShape';
import { GAME_WIDTH } from '../display';
import { onAction } from '../input/actions';
import { showDevLine, type DevLineData } from '../input/debugKeys';
import { SceneKey } from '../sceneKeys';
import { createTextButton } from '../ui/menu';
import { drawPlaceholder } from '../ui/placeholder';

/** The end of Chapter 1, where steps against par are finally revealed for every maze. */
export class ChapterCompleteScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.ChapterComplete);
  }

  /** Reached by clearing the final trial (maze 6); the data carries its dev playtest line. */
  create(data: DevLineData): void {
    const rows: string[] = [];
    for (let maze = 1; maze <= MAZES_PER_RUN; maze++) {
      rows.push(`Maze ${maze}    steps --    par --`);
    }
    drawPlaceholder(this, { title: 'CHAPTER 1 COMPLETE', lines: rows });

    const toTitle = (): void => {
      this.scene.start(SceneKey.Title);
    };
    createTextButton(this, GAME_WIDTH / 2, 240, 'Back to title (Enter)', toTitle);
    onAction(this, 'confirm', toTitle);
    showDevLine(this, 172, data.devLine);
  }
}
