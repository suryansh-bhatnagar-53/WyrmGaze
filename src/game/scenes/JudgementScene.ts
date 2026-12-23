import Phaser from 'phaser';
import { judgeRun, verdictsSoFar, type RunState } from '../../core/run';
import { formatVerdict, type Judgement } from '../../core/scoring';
import { SFX } from '../assets/manifest';
import { playSfx } from '../audio/sfx';
import { COLORS, GAME_WIDTH } from '../display';
import { onDebugKey, showDebugHint, showDevLine, type DevLineData } from '../input/debugKeys';
import { judgementReveal, markerStops, MARKER_MOVE_MS, MOOD_SLOTS, MOOD_ZONES, moodPosition } from '../judgementTimeline';
import { SceneKey } from '../sceneKeys';
import { createTextButton, onConfirm } from '../ui/menu';
import { drawPlaceholder } from '../ui/placeholder';
import { addText } from '../ui/text';
import { typeTexts, type Typing } from '../ui/typewriter';
import { judgementLine } from '../verdictText';
import type { CardSceneData } from './ChallengeCardScene';

export interface JudgementSceneData extends DevLineData {
  /** The run with the Forge (maze 5) recorded. */
  run: RunState;
}

const CHIP_Y = 72;
const CHIP_SPACING = 64;
/** 12 px per mood slot, so every slot (and the marker's stops) falls on whole pixels. */
const BAR_WIDTH = MOOD_SLOTS * 12;
const BAR_LEFT = (GAME_WIDTH - BAR_WIDTH) / 2;
const BAR_Y = 112;
const OUTCOME_Y = 140;

/** Each zone dim while the marker moves, lit once it has decided. Placeholder colours. */
const ZONE_COLORS: Record<Judgement, { readonly dim: number; readonly lit: number; readonly label: string }> = {
  bored: { dim: 0x26303f, lit: 0x5a7090, label: 'bored' },
  coinToss: { dim: 0x3a3018, lit: 0x9a7a2a, label: 'coin toss' },
  impressed: { dim: 0x3e141c, lit: COLORS.crimson, label: 'impressed' },
};

const OUTCOME_SOUND: Record<Judgement, string | null> = {
  impressed: SFX.wyrmLaugh,
  bored: SFX.wyrmMeh,
  coinToss: null, // the coin toss screen opens with the heartbeat
};

const barX = (mood: number): number => BAR_LEFT + moodPosition(mood) * BAR_WIDTH;

/**
 * After the Forge: the Wyrm weighs its five verdicts. The chips appear one by one, the Forge's
 * last, and each moves the marker on the mood bar by its verdict (judgementTimeline.ts). Then the
 * zone it stopped in lights up and the Wyrm decides: impressed (it laughs): a challenge; bored
 * ("meh"): Lava Rush; in between: the coin. Enter during the reveal shows everything at once;
 * Enter after it moves on.
 */
export class JudgementScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Judgement);
  }

  create(data: JudgementSceneData): void {
    const run = data.run;
    const judgement = judgeRun(run);
    drawPlaceholder(this, { title: "THE WYRM'S JUDGEMENT" });

    const verdicts = verdictsSoFar(run);
    const stops = markerStops(verdicts);
    const zones = this.drawBar();
    const marker = this.drawMarker();
    const moveMarker = (mood: number, instant: boolean): void => {
      marker.label.setText(`Mood ${formatVerdict(mood)}`);
      this.tweens.killTweensOf(marker.parts);
      if (instant) marker.parts.forEach((part) => part.setX(barX(mood)));
      else this.tweens.add({ targets: marker.parts, x: barX(mood), duration: MARKER_MOVE_MS, ease: 'Sine.easeInOut' });
    };

    let typing: Typing | null = null;
    // Each step shows one part; `instant` skips its animation.
    const steps: Array<(instant: boolean) => void> = [
      ...verdicts.map((verdict, i) => {
        const showChip = this.chip(i, formatVerdict(verdict));
        return (instant: boolean) => {
          showChip();
          moveMarker(stops[i] ?? 0, instant);
        };
      }),
      (instant: boolean) => {
        zones[judgement].setFillStyle(ZONE_COLORS[judgement].lit);
        const outcome = addText(this, GAME_WIDTH / 2, OUTCOME_Y, judgementLine(judgement), 'ui', COLORS.crimsonText).setOrigin(0.5);
        // The Wyrm's decision is typed at the player's text speed; Enter during the reveal shows it whole.
        typing = typeTexts(this, [outcome]);
        if (instant) typing.finish();
        const sound = OUTCOME_SOUND[judgement];
        if (sound) playSfx(this, sound);
      },
    ];
    let shown = 0;
    const runStep = (index: number, instant: boolean): void => {
      if (index !== shown) return;
      steps[index]?.(instant);
      shown++;
    };
    const reveal = judgementReveal(verdicts.length);
    const stepTimes = [...reveal.chipAtMs, reveal.outcomeAtMs];
    const timers = steps.map((_, i) => this.time.delayedCall(stepTimes[i] ?? 0, () => runStep(i, false)));

    let leaving = false;
    const next = (): void => {
      if (shown < steps.length) {
        // Still revealing: show the rest at once.
        timers.forEach((timer) => timer.remove());
        while (shown < steps.length) runStep(shown, true);
        return;
      }
      if (typing && !typing.done()) {
        typing.finish();
        return;
      }
      if (leaving) return;
      leaving = true;
      this.goTo(judgement, run);
    };
    onConfirm(this, next);
    // The button exists from the start, so a click can also skip the reveal.
    createTextButton(this, GAME_WIDTH / 2, 218, 'Continue (Enter)', next);

    showDevLine(this, 156, data.devLine);
    showDebugHint(this, 236, '1 impressed  2 bored  3 coin toss');
    onDebugKey(this, 'ONE', () => this.goTo('impressed', run));
    onDebugKey(this, 'TWO', () => this.goTo('bored', run));
    onDebugKey(this, 'THREE', () => this.goTo('coinToss', run));
  }

  private goTo(judgement: Judgement, run: RunState): void {
    // Only a card reads pickedBy: the mood picked it (impressed or bored; dev keys 1 and 2 too).
    const data: CardSceneData = { run, pickedBy: 'mood' };
    const scene = { impressed: SceneKey.ChallengeCard, bored: SceneKey.LavaRushCard, coinToss: SceneKey.CoinToss }[judgement];
    this.scene.start(scene, data);
  }

  /** One verdict chip: maze 1–4, or the Forge for the fifth. Made hidden; the function shows it. */
  private chip(index: number, label: string): () => void {
    const x = GAME_WIDTH / 2 + (index - 2) * CHIP_SPACING;
    const parts = [
      addText(this, x, CHIP_Y - 14, index === 4 ? 'Forge' : `Maze ${index + 1}`, 'ui', COLORS.dimText).setOrigin(0.5),
      this.add.rectangle(x, CHIP_Y, 40, 16, COLORS.panel).setStrokeStyle(1, COLORS.panelEdge),
      addText(this, x, CHIP_Y, label, 'ui', COLORS.highlight).setOrigin(0.5),
    ];
    parts.forEach((part) => part.setVisible(false));
    return () => parts.forEach((part) => part.setVisible(true));
  }

  /** The bar's three zones, each labelled underneath. Returns the zones, to light the chosen one. */
  private drawBar(): Record<Judgement, Phaser.GameObjects.Rectangle> {
    const zones = {} as Record<Judgement, Phaser.GameObjects.Rectangle>;
    for (const zone of MOOD_ZONES) {
      const left = BAR_LEFT + zone.from * BAR_WIDTH;
      const width = (zone.to - zone.from) * BAR_WIDTH;
      const colors = ZONE_COLORS[zone.judgement];
      zones[zone.judgement] = this.add.rectangle(left, BAR_Y, width, 8, colors.dim).setOrigin(0, 0.5);
      addText(this, left + width / 2, BAR_Y + 10, colors.label, 'ui', COLORS.dimText).setOrigin(0.5, 0);
    }
    this.add.rectangle(BAR_LEFT, BAR_Y, BAR_WIDTH, 8).setOrigin(0, 0.5).setStrokeStyle(1, COLORS.panelEdge);
    return zones;
  }

  /** The marker: a pointer over the bar with the mood above it, starting at 0. */
  private drawMarker(): { parts: Phaser.GameObjects.Components.Transform[]; label: Phaser.GameObjects.BitmapText } {
    const x = barX(0);
    const pointer = this.add.triangle(x, BAR_Y - 8, 0, 0, 8, 0, 4, 5, COLORS.highlightFill).setOrigin(0.5, 0);
    const line = this.add.rectangle(x, BAR_Y, 2, 10, COLORS.highlightFill);
    const label = addText(this, x, BAR_Y - 18, 'Mood 0', 'ui', COLORS.highlight).setOrigin(0.5);
    return { parts: [pointer, line, label], label };
  }
}
