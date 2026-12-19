import Phaser from 'phaser';
import { COLORS, GAME_WIDTH } from '../display';
import { onDebugKey, showDebugHint } from '../input/debugKeys';
import { SceneKey } from '../sceneKeys';
import { drawPlaceholder } from '../ui/placeholder';

/**
 * When the Wyrm is neither impressed nor bored, the eyes stare while a coin
 * spins. Eye sigil: a challenge. Flame sigil: Lava Rush.
 * Milestone 4 flips it with the seeded random; for now dev keys pick the side.
 */
export class CoinTossScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.CoinToss);
  }

  create(): void {
    drawPlaceholder(this, {
      title: 'THE COIN TOSS',
      lines: ['The eyes stare. The coin spins...', 'Eye sigil: challenge     Flame sigil: Lava Rush'],
    });

    // A placeholder coin: squashing it sideways and back looks like a spin.
    const coin = this.add.circle(GAME_WIDTH / 2, 140, 18, COLORS.crimson).setStrokeStyle(2, COLORS.panelEdge);
    this.tweens.add({ targets: coin, scaleX: 0.1, duration: 250, yoyo: true, repeat: -1 });

    showDebugHint(this, 200, '1 eye  2 flame');
    onDebugKey(this, 'ONE', () => this.scene.start(SceneKey.ChallengeCard));
    onDebugKey(this, 'TWO', () => this.scene.start(SceneKey.LavaRushCard));
  }
}
