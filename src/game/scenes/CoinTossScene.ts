import Phaser from 'phaser';
import type { RunState } from '../../core/run';
import type { FinalTrialMode } from '../../core/runShape';
import { ATLASES, SFX } from '../assets/manifest';
import { playSfx, startLoop, type GameSound } from '../audio/sfx';
import { coinPose, COIN_REST_Y, cuesBetween, eyesLook, eyesShut, LAND_AT_MS, type CoinCue, type CoinSide } from '../coinTossTimeline';
import { COLORS, GAME_WIDTH } from '../display';
import { onDebugKey, showDebugHint } from '../input/debugKeys';
import { makePixelTexture } from '../render/trialArt';
import { SceneKey } from '../sceneKeys';
import { createTextButton, onConfirm } from '../ui/menu';
import { drawPlaceholder } from '../ui/placeholder';
import { addText } from '../ui/text';
import { coinLine } from '../verdictText';
import type { CardSceneData } from './ChallengeCardScene';

export interface CoinTossSceneData {
  run: RunState;
}

/** The Wyrm's eyes, big: the HUD's 42 × 8 frames at 4×, from 52 to 84 px down. */
const EYES_Y = 68;
const EYES_SCALE = 4;
/** The coin's 24 × 24 frames at 2×. */
const COIN_SCALE = 2;
const RESULT_Y = 200;

/** Until asset pack v1.6 (sprites/coin): each sigil drawn in code, and the edge frames as the face squashed. */
const COIN_KEY: Record<CoinSide, string> = { eye: 'coin-placeholder-eye', flame: 'coin-placeholder-flame' };
const EDGE_SQUASH = { edge0: 0.7, edge1: 0.4, edge2: 0.12 } as const;
/** The eyes' blink until v1.6 brings the 'shut' frame: the usual frame squashed (as in the HUD). */
const SHUT_SQUASH = 0.25;

/**
 * When the Wyrm is neither impressed nor bored, its eyes stare while a coin spins. Eye sigil: a
 * challenge. Flame sigil: Lava Rush. The coin was tossed when the run started (core/run.ts
 * startRun), so the run seed decides it; this screen only shows it. The whole sequence is
 * coinTossTimeline.ts, read from the scene's own clock every frame.
 * Enter during the toss lands the coin at once; Enter after it moves on.
 */
export class CoinTossScene extends Phaser.Scene {
  private run!: RunState;
  private elapsedMs = 0;
  private eyes!: Phaser.GameObjects.Image;
  private coin!: Phaser.GameObjects.Image;
  private result!: Phaser.GameObjects.Text;
  private heartbeat: GameSound | null = null;
  private spin: GameSound | null = null;

  constructor() {
    super(SceneKey.CoinToss);
  }

  create(data: CoinTossSceneData): void {
    this.run = data.run;
    this.elapsedMs = 0;
    this.heartbeat = null;
    this.spin = null;
    drawPlaceholder(this, { title: 'THE COIN TOSS', hint: 'Eye sigil: a challenge     Flame sigil: Lava Rush' });

    makeCoinTextures(this);
    this.eyes = this.add.image(GAME_WIDTH / 2, EYES_Y, ATLASES.wyrmEyes.key, 'look+0').setScale(EYES_SCALE);
    // Where the coin will land, so the eyes have something to stare at before the flip.
    this.add.ellipse(GAME_WIDTH / 2, COIN_REST_Y + 22, 36, 6, 0x000000, 0.6);
    this.coin = this.add.image(GAME_WIDTH / 2, 0, COIN_KEY.eye).setScale(COIN_SCALE).setVisible(false);
    this.result = addText(this, GAME_WIDTH / 2, RESULT_Y, coinLine(this.run.coin), 'body', COLORS.highlight).setOrigin(0.5).setVisible(false);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.stopLoops());

    let leaving = false;
    const next = (): void => {
      if (this.elapsedMs < LAND_AT_MS) {
        this.landNow();
        return;
      }
      if (leaving) return;
      leaving = true;
      this.goTo(this.run.coin);
    };
    onConfirm(this, next);
    createTextButton(this, GAME_WIDTH / 2, 218, 'Continue (Enter)', next);

    showDebugHint(this, 236, '1 eye  2 flame');
    onDebugKey(this, 'ONE', () => this.goTo('challenge'));
    onDebugKey(this, 'TWO', () => this.goTo('lavaRush'));

    this.cue('heartbeatStart');
    this.draw();
  }

  override update(_time: number, delta: number): void {
    const before = this.elapsedMs;
    this.elapsedMs += delta;
    for (const cue of cuesBetween(before, this.elapsedMs)) this.cue(cue);
    this.draw();
  }

  private cue(cue: CoinCue): void {
    switch (cue) {
      case 'heartbeatStart':
        this.heartbeat = startLoop(this, SFX.heartbeat);
        break;
      case 'flip':
        playSfx(this, SFX.coinFlip);
        break;
      case 'spinStart':
        this.spin = startLoop(this, SFX.coinSpin);
        break;
      case 'land':
        stopSound(this.spin);
        this.spin = null;
        playSfx(this, SFX.coinLand);
        this.result.setVisible(true);
        break;
      case 'heartbeatStop':
        stopSound(this.heartbeat);
        this.heartbeat = null;
        break;
    }
  }

  /** Enter during the toss: the landing now; the heartbeat still stops a moment later. */
  private landNow(): void {
    this.elapsedMs = LAND_AT_MS;
    this.cue('land');
    this.draw();
  }

  private draw(): void {
    const pose = coinPose(this.elapsedMs, this.run.coin);
    const squash = pose.frame === 'eye' || pose.frame === 'flame' ? 1 : EDGE_SQUASH[pose.frame];
    this.coin
      .setVisible(pose.visible)
      .setPosition(GAME_WIDTH / 2 + pose.x, pose.y)
      .setTexture(COIN_KEY[pose.side])
      .setScale(COIN_SCALE * squash, COIN_SCALE);

    const look = eyesLook(this.elapsedMs, this.run.coin);
    const shut = eyesShut(this.elapsedMs);
    const hasShutFrame = this.textures.get(ATLASES.wyrmEyes.key).has('shut');
    this.eyes.setFrame(shut && hasShutFrame ? 'shut' : `look${look >= 0 ? '+' : ''}${look}`);
    this.eyes.setScale(EYES_SCALE, EYES_SCALE * (shut && !hasShutFrame ? SHUT_SQUASH : 1));
  }

  private stopLoops(): void {
    stopSound(this.heartbeat);
    stopSound(this.spin);
    this.heartbeat = null;
    this.spin = null;
  }

  private goTo(side: FinalTrialMode): void {
    const data: CardSceneData = { run: this.run, pickedBy: 'coin' };
    this.scene.start(side === 'challenge' ? SceneKey.ChallengeCard : SceneKey.LavaRushCard, data);
  }
}

/** Sounds belong to the game, not the scene: a loop must be stopped and destroyed by hand. */
function stopSound(sound: GameSound | null): void {
  sound?.stop();
  sound?.destroy();
}

/**
 * The two faces, 24 × 24, until pack v1.6: a gold coin with a dark rim and its sigil, an eye with
 * a slit pupil or a flame. Coordinates are measured from the coin's middle.
 */
function makeCoinTextures(scene: Phaser.Scene): void {
  const coin = (sigil: (dx: number, dy: number) => string | null) => (x: number, y: number): string | null => {
    const dx = x + 0.5 - 12;
    const dy = y + 0.5 - 12;
    const r = Math.hypot(dx, dy);
    if (r > 11.5) return null;
    if (r > 10.2) return '#7a5a1c';
    return sigil(dx, dy) ?? '#d8b048';
  };
  makePixelTexture(
    scene,
    COIN_KEY.eye,
    24,
    coin((dx, dy) => {
      if (Math.abs(dx) <= 1 && Math.abs(dy) <= 3) return '#2a0a0a';
      return (dx * dx) / 56 + (dy * dy) / 12 <= 1 ? '#f0e2b8' : null;
    }),
  );
  makePixelTexture(
    scene,
    COIN_KEY.flame,
    24,
    coin((dx, dy) => {
      // A teardrop: round at the bottom, tapering to a tip at the top.
      const inDrop = (bottomY: number, radius: number, tipY: number): boolean =>
        dy >= bottomY ? dx * dx + (dy - bottomY) ** 2 <= radius * radius : dy >= tipY && Math.abs(dx) <= (radius * (dy - tipY)) / (bottomY - tipY);
      if (inDrop(3.5, 2.5, -1)) return '#ffcc40';
      if (inDrop(3, 5, -8)) return '#c8401a';
      return null;
    }),
  );
}
