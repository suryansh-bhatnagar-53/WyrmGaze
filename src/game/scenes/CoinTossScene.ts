import Phaser from 'phaser';
import type { RunState } from '../../core/run';
import type { FinalTrialMode } from '../../core/runShape';
import { COLORS, GAME_WIDTH } from '../display';
import { onAction } from '../input/actions';
import { onDebugKey, showDebugHint } from '../input/debugKeys';
import { SceneKey } from '../sceneKeys';
import { createTextButton } from '../ui/menu';
import { drawPlaceholder } from '../ui/placeholder';
import { addText } from '../ui/text';
import { coinLine } from '../verdictText';
import type { CardSceneData } from './ChallengeCardScene';

export interface CoinTossSceneData {
  run: RunState;
}

const COIN_Y = 130;
const SPIN_MS = 1500;

/**
 * When the Wyrm is neither impressed nor bored, the eyes stare while a coin
 * spins. Eye sigil: a challenge. Flame sigil: Lava Rush. The coin was tossed
 * when the run started (core/run.ts startRun), so the run seed decides it.
 * Enter during the spin stops it at once; Enter after it moves on.
 */
export class CoinTossScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.CoinToss);
  }

  create(data: CoinTossSceneData): void {
    const run = data.run;
    drawPlaceholder(this, {
      title: 'THE COIN TOSS',
      lines: ['The eyes stare. The coin spins...', 'Eye sigil: challenge     Flame sigil: Lava Rush'],
    });

    // A placeholder coin: squashing it sideways and back looks like a spin.
    const coin = this.add.circle(GAME_WIDTH / 2, COIN_Y, 18, COLORS.crimson).setStrokeStyle(2, COLORS.panelEdge);
    const spin = this.tweens.add({ targets: coin, scaleX: 0.1, duration: 125, yoyo: true, repeat: -1 });
    const result = addText(this, GAME_WIDTH / 2, COIN_Y + 32, coinLine(run.coin), 'body', COLORS.highlight).setOrigin(0.5).setVisible(false);

    let landed = false;
    const land = (): void => {
      if (landed) return;
      landed = true;
      spin.stop();
      coin.scaleX = 1;
      this.drawSigil(run.coin);
      result.setVisible(true);
    };
    const timer = this.time.delayedCall(SPIN_MS, land);

    let leaving = false;
    const next = (): void => {
      if (!landed) {
        timer.remove();
        land();
        return;
      }
      if (leaving) return;
      leaving = true;
      this.goTo(run.coin, run);
    };
    onAction(this, 'confirm', next);
    createTextButton(this, GAME_WIDTH / 2, 218, 'Continue (Enter)', next);

    showDebugHint(this, 236, '1 eye  2 flame');
    onDebugKey(this, 'ONE', () => this.goTo('challenge', run));
    onDebugKey(this, 'TWO', () => this.goTo('lavaRush', run));
  }

  private goTo(side: FinalTrialMode, run: RunState): void {
    const data: CardSceneData = { run };
    this.scene.start(side === 'challenge' ? SceneKey.ChallengeCard : SceneKey.LavaRushCard, data);
  }

  /** Placeholder sigils: an eye (a slit with a pupil) or a flame (a triangle). */
  private drawSigil(side: FinalTrialMode): void {
    const x = GAME_WIDTH / 2;
    if (side === 'challenge') {
      this.add.ellipse(x, COIN_Y, 22, 10, COLORS.highlightFill);
      this.add.rectangle(x, COIN_Y, 3, 8, COLORS.background);
    } else {
      this.add.triangle(x, COIN_Y, 0, 16, 7, 0, 14, 16, 0xffa040).setOrigin(0.5);
    }
  }
}
