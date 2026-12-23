import Phaser from 'phaser';
import { currentMazeId, huntersFor, type RunState } from '../../core/run';
import type { Verdict } from '../../core/scoring';
import { SFX } from '../assets/manifest';
import { playSfx } from '../audio/sfx';
import { mazeById } from '../content';
import { GAME_WIDTH } from '../display';
import { showDevLine, type DevLineData } from '../input/debugKeys';
import { SceneKey } from '../sceneKeys';
import { createTextButton, onConfirm } from '../ui/menu';
import { drawPlaceholder } from '../ui/placeholder';
import { typeTexts } from '../ui/typewriter';
import { verdictScreenLines } from '../verdictText';
import type { LadderSceneData } from './LadderScene';

export interface VerdictSceneData extends DevLineData {
  /** The run with the cleared maze already recorded. */
  run: RunState;
  verdict: Verdict;
  /** How far the hunters really move after the clamp (see core/run.ts recordClear). */
  modifierChange: number;
}

/**
 * Between mazes 1–4: the Wyrm's judgement and threat (or its taunt, when the
 * clamp stops the hunters), the real hunter change, and the next cave with its
 * real hunter count (verdictScreenLines() in verdictText.ts). Steps against
 * par stay hidden until the end screen (CLAUDE.md).
 */
export class VerdictScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Verdict);
  }

  create(data: VerdictSceneData): void {
    // The sound follows the real change after the clamp, like the hunter line below.
    const change = data.modifierChange;
    playSfx(this, change > 0 ? SFX.verdictMore : change < 0 ? SFX.verdictFewer : SFX.verdictSame);

    const cleared = data.run.results.length;
    // The run has already moved on, so its current maze is the next one.
    // Same count as MazeScene will use: huntersFor(base, modifier).
    const nextMaze = mazeById(currentMazeId(data.run));
    const hunters = huntersFor(nextMaze.baseEnemyCount, data.run.modifier);
    const lines = drawPlaceholder(this, {
      title: "THE WYRM'S VERDICT",
      lines: verdictScreenLines({
        mazesCleared: cleared,
        verdict: data.verdict,
        modifierChange: data.modifierChange,
        nextCaveName: nextMaze.name,
        nextHunters: hunters,
      }),
    });
    // The Wyrm speaks letter by letter, at the player's text speed (Options → Gameplay).
    const typing = typeTexts(this, lines);

    // A local flag so a double press (key + click in one frame) moves on once.
    let leaving = false;
    const next = (): void => {
      // Enter while the Wyrm is still speaking shows the rest of its words first.
      if (!typing.done()) {
        typing.finish();
        return;
      }
      if (leaving) return;
      leaving = true;
      // Down the ladder to the next maze.
      const ladderData: LadderSceneData = { run: data.run };
      this.scene.start(SceneKey.Ladder, ladderData);
    };
    createTextButton(this, GAME_WIDTH / 2, 220, 'Next maze (Enter)', next);
    onConfirm(this, next);
    // Below the last body line: at most 6 lines (VERDICT_MAX_LINES), the last centred at y 142.
    showDevLine(this, 160, data.devLine);
  }
}
