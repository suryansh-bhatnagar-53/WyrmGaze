import Phaser from 'phaser';
import type { CardText, CardTrial } from '../cardText';
import { COLORS, GAME_WIDTH, type Rect } from '../display';
import { onAction } from '../input/actions';
import type { CardDemoSceneData } from '../scenes/CardDemoScene';
import { SceneKey } from '../sceneKeys';
import { createTextButton, onConfirm } from './menu';
import { addText } from './text';

/** What a card shows: the trial (for its demo) and its words (cardText.ts). */
export interface CardContent {
  readonly trial: CardTrial;
  readonly text: CardText;
}

export interface Card {
  /** Shows another trial on the same card: its words, rule and demo (the challenge card's dev keys). */
  show(content: CardContent): void;
}

/** The demo's box: a 15 × 7 demo maze at 1× (240 × 112), centred under the words. */
export const DEMO_BOX: Rect = { x: (GAME_WIDTH - 240) / 2, y: 74, width: 240, height: 112 };

const TITLE_Y = 22;
const WORDS_Y = 44;
const RULE_Y = 58;
const BUTTONS_Y = 206;

/**
 * The card shown before the final trial. The challenge card and the Lava Rush card share it: the
 * trial's name, the Wyrm's words, one rule line, the looping demo, Replay (R) and Ready (Enter).
 * Nothing starts until Ready.
 *
 * The demo is its own scene (CardDemoScene), launched beside the card like the HUD beside a maze;
 * the card stops it when it closes. It plays its sounds on its first run and after Replay.
 */
export function createCard(scene: Phaser.Scene, first: CardContent, onReady: () => void): Card {
  const centerX = GAME_WIDTH / 2;
  const title = addText(scene, centerX, TITLE_Y, '', 'title', COLORS.crimsonText).setOrigin(0.5);
  const words = addText(scene, centerX, WORDS_Y, '', 'body', COLORS.highlight).setOrigin(0.5);
  const rule = addText(scene, centerX, RULE_Y, '').setOrigin(0.5);
  // The demo's frame, and a dark panel behind it while its first frame is on its way.
  scene.add
    .rectangle(DEMO_BOX.x - 1, DEMO_BOX.y - 1, DEMO_BOX.width + 2, DEMO_BOX.height + 2, COLORS.panel)
    .setOrigin(0)
    .setStrokeStyle(1, COLORS.panelEdge);

  let current = first;
  /** Launching a scene that is already running starts it again (Phaser's SceneManager). */
  const playDemo = (sound: boolean): void => {
    const data: CardDemoSceneData = { card: current.trial, box: DEMO_BOX, sound };
    scene.scene.launch(SceneKey.CardDemo, data);
  };
  const show = (content: CardContent): void => {
    current = content;
    title.setText(content.text.title);
    words.setText(content.text.words);
    rule.setText(content.text.rule);
    playDemo(true);
  };
  show(first);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.scene.stop(SceneKey.CardDemo));

  const replay = (): void => playDemo(true);
  // A local flag so a double press (key + click in one frame) starts the trial once.
  let started = false;
  const ready = (): void => {
    if (started) return;
    started = true;
    onReady();
  };

  createTextButton(scene, centerX - 60, BUTTONS_Y, 'Replay (R)', replay);
  createTextButton(scene, centerX + 60, BUTTONS_Y, 'Ready (Enter)', ready);
  onAction(scene, 'replay', replay);
  onConfirm(scene, ready);

  return { show };
}
