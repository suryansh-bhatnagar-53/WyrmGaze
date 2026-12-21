import Phaser from 'phaser';
import type { RunState } from '../../core/run';
import type { Verdict } from '../../core/scoring';
import { GAME_WIDTH } from '../display';
import { onAction } from '../input/actions';
import { showDevLine, type DevLineData } from '../input/debugKeys';
import { SceneKey } from '../sceneKeys';
import { createTextButton } from '../ui/menu';
import { drawPlaceholder } from '../ui/placeholder';
import { hunterChangeLines, wyrmLine } from '../verdictText';
import type { MazeSceneData } from './MazeScene';

export interface VerdictSceneData extends DevLineData {
  /** The run with the cleared maze already recorded. */
  run: RunState;
  verdict: Verdict;
  /** How far the hunters really move after the clamp (see core/run.ts recordClear). */
  modifierChange: number;
}

/**
 * Between mazes 1–4: the Wyrm's verdict line and the hunter change only.
 * Steps against par stay hidden until the end screen (CLAUDE.md).
 */
export class VerdictScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Verdict);
  }

  create(data: VerdictSceneData): void {
    const cleared = data.run.results.length;
    drawPlaceholder(this, {
      title: "THE WYRM'S VERDICT",
      lines: [`Maze ${cleared} cleared.`, wyrmLine(data.verdict), '', ...hunterChangeLines(data.verdict, data.modifierChange)],
    });

    // A local flag so a double press (key + click in one frame) moves on once.
    let leaving = false;
    const next = (): void => {
      if (leaving) return;
      leaving = true;
      const mazeData: MazeSceneData = { run: data.run };
      this.scene.start(SceneKey.Maze, mazeData);
    };
    createTextButton(this, GAME_WIDTH / 2, 220, 'Next maze (Enter)', next);
    onAction(this, 'confirm', next);
    showDevLine(this, 150, data.devLine);
  }
}
