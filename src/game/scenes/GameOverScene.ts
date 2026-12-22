import Phaser from 'phaser';
import type { RunState } from '../../core/run';
import { SFX } from '../assets/manifest';
import { playSfx } from '../audio/sfx';
import { GAME_WIDTH } from '../display';
import { showDevLine, type DevLineData } from '../input/debugKeys';
import { reportLines, type DeathRow } from '../runReport';
import { newRun } from '../runSetup';
import { SceneKey } from '../sceneKeys';
import { createMenu, onBack } from '../ui/menu';
import { drawPlaceholder } from '../ui/placeholder';
import { drawReportTable } from '../ui/reportTable';
import { assetsOf } from './AssetScene';
import type { LadderSceneData } from './LadderScene';

export interface GameOverSceneData extends DevLineData {
  /** The run as it was when the hero died (the fatal maze is not in its results). */
  run: RunState;
  death: DeathRow;
}

/**
 * The run is over: BURNED (touched lava) or CAUGHT (lost the last heart).
 * The first reveal of steps against par: a row for each maze cleared so far,
 * then the maze the hero died in, with no verdict.
 */
export class GameOverScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.GameOver);
  }

  create(data: GameOverSceneData): void {
    assetsOf(this).music.stop();
    playSfx(this, SFX.gameOver);
    const burned = data.death.cause === 'burned';
    drawPlaceholder(this, {
      title: burned ? 'BURNED' : 'CAUGHT',
      lines: [`${burned ? 'The lava took you.' : 'The hunters caught you.'} Death means a new run of the chapter.`],
      hint: 'Esc: title',
    });
    const tableBottom = drawReportTable(this, 88, reportLines(data.run.results, data.death));

    // A local flag so a double press (key + click in one frame) acts once.
    let leaving = false;
    const leave = (start: () => void) => (): void => {
      if (leaving) return;
      leaving = true;
      start();
    };
    const toTitle = leave(() => this.scene.start(SceneKey.Title));
    const menuTop = Math.max(tableBottom + 14, 150);
    createMenu(this, GAME_WIDTH / 2, menuTop, [
      {
        label: 'Try again',
        // A new run from maze 1 (new seed, new order), without the intro: down the ladder instead,
        // which also waits for the new maze 1's art.
        onSelect: leave(() => {
          const ladderData: LadderSceneData = { run: newRun() };
          this.scene.start(SceneKey.Ladder, ladderData);
        }),
      },
      { label: 'Title', onSelect: toTitle },
    ]);
    onBack(this, toTitle);
    showDevLine(this, menuTop + 38, data.devLine);
  }
}
