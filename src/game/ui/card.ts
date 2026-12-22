import Phaser from 'phaser';
import { COLORS, GAME_WIDTH } from '../display';
import { onAction } from '../input/actions';
import { createTextButton, onConfirm } from './menu';
import { addText } from './text';

export interface CardContent {
  /** "CHALLENGE" or "LAVA RUSH". */
  heading: string;
  name: string;
  /** The single rule line the player must remember. */
  rule: string;
  /** Called once, when the player presses Ready. */
  onReady: () => void;
}

/**
 * The card shown before the final trial. The challenge card and the Lava Rush
 * card share this layout: a name, one rule line, a looping demo, Replay (R)
 * and Ready (Enter). Nothing starts until Ready.
 */
export function createCard(scene: Phaser.Scene, card: CardContent): void {
  const centerX = GAME_WIDTH / 2;

  addText(scene, centerX, 30, card.heading, 'title', COLORS.crimsonText).setOrigin(0.5);
  addText(scene, centerX, 56, card.name, 'body', COLORS.highlight).setOrigin(0.5);
  addText(scene, centerX, 72, card.rule).setOrigin(0.5);

  // Placeholder for the looping demo (Milestone 4).
  const demo = scene.add
    .rectangle(centerX, 140, 220, 90, COLORS.panel)
    .setStrokeStyle(1, COLORS.panelEdge);
  addText(scene, centerX, 140, 'looping demo\n(Milestone 4)', 'small', COLORS.dimText)
    .setOrigin(0.5)
    .setAlign('center');

  const replay = (): void => {
    // Placeholder: a flash stands in for restarting the demo.
    demo.setAlpha(0.2);
    scene.tweens.add({ targets: demo, alpha: 1, duration: 300 });
  };

  // A local flag so a double press (key + click in one frame) starts the trial once.
  let started = false;
  const ready = (): void => {
    if (started) return;
    started = true;
    card.onReady();
  };

  createTextButton(scene, centerX - 60, 220, 'Replay (R)', replay);
  createTextButton(scene, centerX + 60, 220, 'Ready (Enter)', ready);
  onAction(scene, 'replay', replay);
  onConfirm(scene, ready);
}
