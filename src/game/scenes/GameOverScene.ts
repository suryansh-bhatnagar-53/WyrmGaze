import Phaser from 'phaser';
import type { DeathCause } from '../../core/runShape';
import { GAME_WIDTH } from '../display';
import { onAction } from '../input/actions';
import { showDevLine, type DevLineData } from '../input/debugKeys';
import { SceneKey } from '../sceneKeys';
import { createMenu } from '../ui/menu';
import { drawPlaceholder } from '../ui/placeholder';
import type { MazeSceneData } from './MazeScene';

export interface GameOverSceneData extends DevLineData {
  cause: DeathCause;
}

/** The run is over: BURNED (touched lava) or CAUGHT (lost the last heart). */
export class GameOverScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.GameOver);
  }

  create(data: GameOverSceneData): void {
    const burned = data.cause === 'burned';
    drawPlaceholder(this, {
      title: burned ? 'BURNED' : 'CAUGHT',
      lines: [burned ? 'The lava took you.' : 'The hunters caught you.', 'Death means a new run of the chapter.'],
      hint: 'Esc: title',
    });

    const toTitle = (): void => {
      this.scene.start(SceneKey.Title);
    };
    createMenu(this, GAME_WIDTH / 2, 150, [
      {
        label: 'Try again',
        onSelect: () => {
          const mazeData: MazeSceneData = { mazeNumber: 1 };
          this.scene.start(SceneKey.Maze, mazeData);
        },
      },
      { label: 'Title', onSelect: toTitle },
    ]);
    onAction(this, 'back', toTitle);
    showDevLine(this, 196, data.devLine);
  }
}
