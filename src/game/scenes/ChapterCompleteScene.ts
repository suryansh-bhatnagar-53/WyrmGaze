import Phaser from 'phaser';
import type { RunState } from '../../core/run';
import { CHAPTER } from '../../core/runShape';
import { completeChapter } from '../../core/save';
import { SFX } from '../assets/manifest';
import { playSfx } from '../audio/sfx';
import { GAME_WIDTH } from '../display';
import { showDevLine, type DevLineData } from '../input/debugKeys';
import { reportRows } from '../runReport';
import { SceneKey } from '../sceneKeys';
import { saves } from '../storage/saveStore';
import { createTextButton, onConfirm } from '../ui/menu';
import { drawPlaceholder } from '../ui/placeholder';
import { drawReportTable } from '../ui/reportTable';
import { assetsOf } from './AssetScene';

export interface ChapterCompleteSceneData extends DevLineData {
  /** The finished run: all six mazes recorded. */
  run: RunState;
}

/** The end of Chapter 1, where steps against par are finally revealed for every maze. */
export class ChapterCompleteScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.ChapterComplete);
  }

  create(data: ChapterCompleteSceneData): void {
    // The chapter is saved as finished: Continue now says Chapter 2 is coming.
    saves().update((save) => completeChapter(save, CHAPTER));
    assetsOf(this).music.stop();
    playSfx(this, SFX.chapterComplete);
    drawPlaceholder(this, { title: 'CHAPTER 1 COMPLETE', lines: ['Your steps, revealed at last:'] });
    const tableBottom = drawReportTable(this, 88, reportRows(data.run.results));

    let leaving = false;
    const toTitle = (): void => {
      if (leaving) return;
      leaving = true;
      this.scene.start(SceneKey.Title);
    };
    createTextButton(this, GAME_WIDTH / 2, 240, 'Back to title (Enter)', toTitle);
    onConfirm(this, toTitle);
    showDevLine(this, tableBottom + 12, data.devLine);
  }
}
