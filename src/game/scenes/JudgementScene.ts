import Phaser from 'phaser';
import { COLORS, GAME_WIDTH } from '../display';
import { onDebugKey, showDebugHint, showDevLine, type DevLineData } from '../input/debugKeys';
import { SceneKey } from '../sceneKeys';
import { drawPlaceholder } from '../ui/placeholder';
import { addText } from '../ui/text';

/** The mood score's range and thresholds (CLAUDE.md, "The Wyrm's mood"). */
const MOOD_MIN = -5;
const MOOD_MAX = 15;
const BORED_AT_OR_BELOW = -3;
const IMPRESSED_AT_OR_ABOVE = 8;

const BAR_WIDTH = 240;
const BAR_Y = 120;

/**
 * After the Forge: the Wyrm weighs its five verdicts.
 * Impressed: a challenge. Bored: Lava Rush. In between: a coin toss.
 * Milestone 4 computes the mood; for now dev keys pick the outcome.
 */
export class JudgementScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Judgement);
  }

  /** Reached by clearing the Forge (maze 5); the data carries its dev playtest line. */
  create(data: DevLineData): void {
    drawPlaceholder(this, {
      title: "THE WYRM'S JUDGEMENT",
      lines: ['Mood: ? (the real judgement arrives in Milestone 4)'],
    });
    this.drawMoodBar();

    showDevLine(this, 150, data.devLine);
    showDebugHint(this, 200, '1 impressed  2 bored  3 coin toss');
    onDebugKey(this, 'ONE', () => this.scene.start(SceneKey.ChallengeCard));
    onDebugKey(this, 'TWO', () => this.scene.start(SceneKey.LavaRushCard));
    onDebugKey(this, 'THREE', () => this.scene.start(SceneKey.CoinToss));
  }

  /** An empty mood bar with ticks where "bored" and "impressed" begin. */
  private drawMoodBar(): void {
    const left = (GAME_WIDTH - BAR_WIDTH) / 2;
    const xForMood = (mood: number): number => left + ((mood - MOOD_MIN) / (MOOD_MAX - MOOD_MIN)) * BAR_WIDTH;

    this.add.rectangle(left, BAR_Y, BAR_WIDTH, 8, COLORS.panel).setOrigin(0, 0.5).setStrokeStyle(1, COLORS.panelEdge);
    for (const mood of [BORED_AT_OR_BELOW, IMPRESSED_AT_OR_ABOVE]) {
      this.add.rectangle(xForMood(mood), BAR_Y, 1, 14, COLORS.crimson);
    }

    addText(this, left, BAR_Y + 12, 'bored', 'small', COLORS.dimText);
    addText(this, left + BAR_WIDTH, BAR_Y + 12, 'impressed', 'small', COLORS.dimText).setOrigin(1, 0);
  }
}
