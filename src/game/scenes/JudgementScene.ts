import Phaser from 'phaser';
import { judgeRun, moodScore, verdictsSoFar, type RunState } from '../../core/run';
import { BORED_AT, formatVerdict, IMPRESSED_AT, MOOD_MAX, MOOD_MIN, type Judgement } from '../../core/scoring';
import { COLORS, GAME_WIDTH } from '../display';
import { onAction } from '../input/actions';
import { onDebugKey, showDebugHint, showDevLine, type DevLineData } from '../input/debugKeys';
import { SceneKey } from '../sceneKeys';
import { createTextButton } from '../ui/menu';
import { drawPlaceholder } from '../ui/placeholder';
import { addText } from '../ui/text';
import { judgementLine } from '../verdictText';
import type { CardSceneData } from './ChallengeCardScene';

export interface JudgementSceneData extends DevLineData {
  /** The run with the Forge (maze 5) recorded. */
  run: RunState;
}

const CHIP_Y = 72;
const CHIP_SPACING = 64;
const BAR_WIDTH = 240;
const BAR_Y = 112;
/** Time before each step of the reveal: chips 1–4, a longer wait, the Forge's chip, the bar, the outcome. */
const REVEAL_DELAYS_MS = [300, 300, 300, 300, 800, 500, 700];

/**
 * After the Forge: the Wyrm weighs its five verdicts. The chips appear one by
 * one, the Forge's last, then the mood bar fills and the outcome shows.
 * Impressed: a challenge. Bored: Lava Rush. In between: a coin toss.
 * Enter during the reveal shows everything at once; Enter after it moves on.
 */
export class JudgementScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Judgement);
  }

  create(data: JudgementSceneData): void {
    const run = data.run;
    drawPlaceholder(this, { title: "THE WYRM'S JUDGEMENT" });

    // Each step shows one part; `instant` skips its animation.
    const steps: Array<(instant: boolean) => void> = [
      ...verdictsSoFar(run).map((verdict, i) => this.chipStep(i, formatVerdict(verdict))),
      this.moodBarStep(moodScore(run)),
      this.outcomeStep(judgementLine(judgeRun(run))),
    ];
    let shown = 0;
    let timer: Phaser.Time.TimerEvent | undefined;
    const revealNext = (): void => {
      steps[shown]?.(false);
      shown++;
      if (shown < steps.length) timer = this.time.delayedCall(REVEAL_DELAYS_MS[shown] ?? 300, revealNext);
    };
    timer = this.time.delayedCall(REVEAL_DELAYS_MS[0] ?? 300, revealNext);

    let leaving = false;
    const next = (): void => {
      if (shown < steps.length) {
        // Still revealing: show the rest at once.
        timer?.remove();
        steps.slice(shown).forEach((step) => step(true));
        shown = steps.length;
        return;
      }
      if (leaving) return;
      leaving = true;
      this.goTo(judgeRun(run), run);
    };
    onAction(this, 'confirm', next);
    // The button exists from the start, so a click can also skip the reveal.
    createTextButton(this, GAME_WIDTH / 2, 218, 'Continue (Enter)', next);

    showDevLine(this, 156, data.devLine);
    showDebugHint(this, 236, '1 impressed  2 bored  3 coin toss');
    onDebugKey(this, 'ONE', () => this.goTo('impressed', run));
    onDebugKey(this, 'TWO', () => this.goTo('bored', run));
    onDebugKey(this, 'THREE', () => this.goTo('coinToss', run));
  }

  private goTo(judgement: Judgement, run: RunState): void {
    const data: CardSceneData = { run };
    const scene = { impressed: SceneKey.ChallengeCard, bored: SceneKey.LavaRushCard, coinToss: SceneKey.CoinToss }[judgement];
    this.scene.start(scene, data);
  }

  /** One verdict chip: maze 1–4, or the Forge for the fifth. Returned hidden; the step shows it. */
  private chipStep(index: number, label: string): () => void {
    const x = GAME_WIDTH / 2 + (index - 2) * CHIP_SPACING;
    const parts = [
      addText(this, x, CHIP_Y - 14, index === 4 ? 'Forge' : `Maze ${index + 1}`, 'small', COLORS.dimText).setOrigin(0.5),
      this.add.rectangle(x, CHIP_Y, 40, 16, COLORS.panel).setStrokeStyle(1, COLORS.panelEdge),
      addText(this, x, CHIP_Y, label, 'body', COLORS.highlight).setOrigin(0.5),
    ];
    parts.forEach((part) => part.setVisible(false));
    return () => parts.forEach((part) => part.setVisible(true));
  }

  /** The mood bar, with ticks where "bored" and "impressed" begin. It fills up to the mood in its step. */
  private moodBarStep(mood: number): (instant: boolean) => void {
    const left = (GAME_WIDTH - BAR_WIDTH) / 2;
    const xForMood = (value: number): number => left + ((value - MOOD_MIN) / (MOOD_MAX - MOOD_MIN)) * BAR_WIDTH;

    this.add.rectangle(left, BAR_Y, BAR_WIDTH, 8, COLORS.panel).setOrigin(0, 0.5).setStrokeStyle(1, COLORS.panelEdge);
    const fill = this.add.rectangle(left, BAR_Y, Math.max(1, xForMood(mood) - left), 6, COLORS.crimson).setOrigin(0, 0.5);
    fill.scaleX = 0;
    for (const threshold of [BORED_AT, IMPRESSED_AT]) {
      this.add.rectangle(xForMood(threshold), BAR_Y, 1, 14, COLORS.highlightFill);
    }
    addText(this, left, BAR_Y + 10, 'bored', 'small', COLORS.dimText);
    addText(this, left + BAR_WIDTH, BAR_Y + 10, 'impressed', 'small', COLORS.dimText).setOrigin(1, 0);
    const label = addText(this, GAME_WIDTH / 2, BAR_Y - 16, `Mood ${formatVerdict(mood)}`, 'body').setOrigin(0.5).setVisible(false);

    return (instant) => {
      label.setVisible(true);
      if (instant) fill.scaleX = 1;
      else this.tweens.add({ targets: fill, scaleX: 1, duration: 500 });
    };
  }

  private outcomeStep(line: string): () => void {
    const text = addText(this, GAME_WIDTH / 2, 140, line, 'body', COLORS.crimsonText).setOrigin(0.5).setVisible(false);
    return () => text.setVisible(true);
  }
}
