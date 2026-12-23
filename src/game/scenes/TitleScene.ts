import Phaser from 'phaser';
import { judgeRun } from '../../core/run';
import { startNewGame } from '../../core/save';
import { SFX, TITLE_EYES, TITLE_IMAGES, TITLE_SPEC, TITLE_VIDEO_FILE } from '../assets/manifest';
import { playSfx } from '../audio/sfx';
import { pickedByFor } from '../cardText';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../display';
import { currentBindings, onAction } from '../input/actions';
import { menuMoveHint } from '../input/bindings';
import { devTrialFromUrl, newRun, newRunAtFinalTrial } from '../runSetup';
import { SceneKey } from '../sceneKeys';
import { CHAPTER_2_COMING, NEW_GAME_ANSWERS, NEW_GAME_QUESTION, TITLE_MENU_LABELS, titleHint } from '../screenText';
import { saves } from '../storage/saveStore';
import {
  TITLE_MENU_LAYOUT,
  blinkLengthMs,
  blinkOverlay,
  continueChoice,
  eyeFrame,
  newGameAsksFirst,
  nextBlinkDelayMs,
  readTitleSpec,
  type EyeSide,
  type TitleSpec,
} from '../titleScreen';
import { createMenu } from '../ui/menu';
import { addText, setTextColor } from '../ui/text';
import { assetsOf } from './AssetScene';
import type { CardSceneData } from './ChallengeCardScene';
import type { LadderSceneData } from './LadderScene';
import type { OptionsSceneData } from './OptionsScene';

/** The poster fades in over the stand-in, and the video over the poster, in about 0.3 s (ASSETS.md). */
const FADE_MS = 300;
/** How long "Chapter 2 is coming." stays in the hint's place. */
const CHAPTER_2_LINE_MS = 2500;
/** The New Game question's two lines, one outlined Wyrm 6 line apart. */
const QUESTION_LINE_PITCH = 11;

/** Back to front: whatever is loaded arrives under the menu, never over it. */
const DEPTH = { standIn: 0, poster: 1, video: 2, eyes: 3, menu: 4 } as const;

/** Which of the two menus takes the keys: the title menu, or the New Game question. */
type Mode = 'menu' | 'question';

interface Eye {
  readonly side: EyeSide;
  readonly look: Phaser.GameObjects.Image;
  /** The blink's overlay, drawn over the look frame (hidden between blinks). */
  readonly lid: Phaser.GameObjects.Image;
}

/**
 * Boot, step 4: the title screen (pack v1.5, ASSETS.md "Title screen"; the rules in titleScreen.ts).
 *
 * The background arrives in steps, each fading in over the last: a dark screen with the wordmark
 * (or the title in text, if even that hasn't loaded), the poster (the video's first frame), then the
 * looping video once it can play through. If the video fails, the poster stays: the screen is
 * complete without it. The Wyrm's eyes, over the poster, follow the mouse and blink every 4–9 s.
 * The title theme plays. The menu works from the first frame.
 */
export class TitleScene extends Phaser.Scene {
  private spec: TitleSpec | null = null;
  private standIn: Phaser.GameObjects.GameObject[] = [];
  private standInIsText = false;
  private posterShown = false;
  /** The poster has finished fading in: the eyes may come. */
  private backdropReady = false;
  private eyes: Eye[] = [];
  /** Where the mouse last was (null until it moves: the eyes look straight ahead). */
  private cursor: { x: number; y: number } | null = null;
  private nextBlinkAt = 0;
  private mode: Mode = 'menu';
  /** Both menus hear the same key press; neither may act in the frame the other handed over. */
  private modeChangedOnFrame = -1;
  private leaving = false;
  private hintTimer: Phaser.Time.TimerEvent | null = null;
  // The `!` tells TypeScript these are set in create(), before anything uses them.
  private hint!: Phaser.GameObjects.BitmapText;
  private menuTexts: Phaser.GameObjects.BitmapText[] = [];
  private questionTexts: Phaser.GameObjects.BitmapText[] = [];

  constructor() {
    super(SceneKey.Title);
  }

  // init() runs on every start (back from a run, from Thanks): forget the last visit's state.
  init(): void {
    this.spec = null;
    this.standIn = [];
    this.standInIsText = false;
    this.posterShown = false;
    this.backdropReady = false;
    this.eyes = [];
    this.cursor = null;
    this.mode = 'menu';
    this.modeChangedOnFrame = -1;
    this.leaving = false;
    this.hintTimer = null;
  }

  create(): void {
    const assets = assetsOf(this);
    // Asks again for anything that failed to download, and starts the theme (from a cave's music,
    // or the end screens' silence, with the usual fades).
    assets.loadTitle();
    assets.playTitleTheme();

    this.drawStandIn();
    if (this.textures.exists(TITLE_IMAGES.poster.key)) this.showPoster(false);
    this.createMenus();

    this.input.on(Phaser.Input.Events.POINTER_MOVE, (pointer: Phaser.Input.Pointer) => {
      this.cursor = { x: pointer.x, y: pointer.y };
    });
  }

  override update(time: number): void {
    if (this.spec === null && this.cache.json.exists(TITLE_SPEC.key)) this.spec = readTitleSpecOrNull(this.cache.json.get(TITLE_SPEC.key));
    if (!this.posterShown) {
      if (this.textures.exists(TITLE_IMAGES.poster.key)) this.showPoster(true);
      else if (this.standInIsText && this.textures.exists(TITLE_IMAGES.wordmark.key)) this.drawStandIn();
    }
    if (this.backdropReady && this.eyes.length === 0 && this.spec && this.textures.exists(TITLE_EYES.key)) this.showEyes(this.spec, time);
    this.updateEyes(time);
  }

  // ---------------------------------------------------------------------------
  // The background.

  /** A dark screen with the wordmark, until the poster arrives; the title in text if the wordmark hasn't either. */
  private drawStandIn(): void {
    for (const object of this.standIn) object.destroy();
    const centerX = GAME_WIDTH / 2;
    if (this.textures.exists(TITLE_IMAGES.wordmark.key)) {
      // title.json puts it at x 104, y 10: centred (it is 272 px wide), as in the poster.
      this.standIn = [this.add.image(centerX, 10, TITLE_IMAGES.wordmark.key).setOrigin(0.5, 0).setDepth(DEPTH.standIn)];
      this.standInIsText = false;
    } else {
      this.standIn = [
        addText(this, centerX, 40, 'WYRMGAZE', 'heading', COLORS.crimsonText).setOrigin(0.5).setDepth(DEPTH.standIn),
        addText(this, centerX, 62, 'RISE OF THE SLAYER', 'ui', COLORS.highlight).setOrigin(0.5).setDepth(DEPTH.standIn),
      ];
      this.standInIsText = true;
    }
  }

  private showPoster(fade: boolean): void {
    this.posterShown = true;
    const poster = this.add.image(0, 0, TITLE_IMAGES.poster.key).setOrigin(0).setDepth(DEPTH.poster);
    const ready = (): void => {
      for (const object of this.standIn) object.destroy();
      this.standIn = [];
      this.backdropReady = true;
    };
    if (fade) {
      poster.setAlpha(0);
      this.tweens.add({ targets: poster, alpha: 1, duration: FADE_MS, onComplete: ready });
    } else {
      ready();
    }
    // The video loads after the poster, so the two don't share the bandwidth.
    this.startVideo();
  }

  /**
   * The background loop, streamed by a Video object (Phaser's loader doesn't download videos). It
   * stays invisible until it can play through and its first frame is drawn, then fades in over the
   * poster. On an error (or a browser that can't play it) it is dropped and the poster stays.
   */
  private startVideo(): void {
    const video = this.add.video(0, 0).setOrigin(0).setDepth(DEPTH.video).setAlpha(0);
    // Muted (noAudio): the theme is the game's own music, and a muted video may always play.
    video.loadURL(TITLE_VIDEO_FILE, true);
    const element = video.video;
    if (!element) {
      video.destroy();
      return;
    }
    // noAudio also sets `autoplay`, so the browser would start the video by itself; then play() sees
    // it already playing and returns before it asks for frames, and the video never gets a texture.
    // So no autoplay: it buffers (preload "auto") and play() below starts it.
    element.removeAttribute('autoplay');
    let gone = false;
    const play = (): void => {
      if (!gone) video.play(true);
    };
    video.once(Phaser.GameObjects.Events.DESTROY, () => {
      gone = true;
      element.removeEventListener('canplaythrough', play);
    });
    if (element.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) play();
    else element.addEventListener('canplaythrough', play, { once: true });

    video.once(Phaser.GameObjects.Events.VIDEO_PLAY, () => {
      // 960×540, so each game pixel is a 2×2 block (the video's compression would smear single
      // pixels): drawn at half size, and pixelArt keeps it sharp.
      video.setDisplaySize(GAME_WIDTH, GAME_HEIGHT);
      this.tweens.add({ targets: video, alpha: 1, duration: FADE_MS });
    });
    const drop = (): void => {
      if (import.meta.env.DEV) console.warn('[WyrmGaze dev] the title video failed: the poster stays');
      this.time.delayedCall(0, () => video.destroy());
    };
    video.once(Phaser.GameObjects.Events.VIDEO_ERROR, drop);
    video.once(Phaser.GameObjects.Events.VIDEO_UNSUPPORTED, drop);
  }

  // ---------------------------------------------------------------------------
  // The Wyrm's eyes.

  private showEyes(spec: TitleSpec, time: number): void {
    this.eyes = spec.eyes.map((eye) => ({
      side: eye.side,
      look: this.add.image(eye.x, eye.y, TITLE_EYES.key, eyeFrame(eye.side, null, spec.look)).setOrigin(0).setDepth(DEPTH.eyes),
      lid: this.add
        .image(eye.x, eye.y, TITLE_EYES.key, `${eye.side}_${spec.blink.sequence[0] ?? 'shut'}`)
        .setOrigin(0)
        .setDepth(DEPTH.eyes)
        .setVisible(false),
    }));
    this.nextBlinkAt = time + nextBlinkDelayMs(Math.random(), spec.blink);
  }

  /** Every frame: the pupils follow the mouse, and a blink plays its overlays when one is due. */
  private updateEyes(time: number): void {
    const spec = this.spec;
    if (spec === null || this.eyes.length === 0) return;
    // Math.random() is fine here: when the Wyrm blinks changes nothing in the rules.
    if (time - this.nextBlinkAt >= blinkLengthMs(spec.blink)) this.nextBlinkAt = time + nextBlinkDelayMs(Math.random(), spec.blink);
    const overlay = blinkOverlay(time - this.nextBlinkAt, spec.blink);
    for (const eye of this.eyes) {
      eye.look.setFrame(eyeFrame(eye.side, this.cursor, spec.look));
      eye.lid.setVisible(overlay !== null);
      if (overlay !== null) eye.lid.setFrame(`${eye.side}_${overlay}`);
    }
  }

  // ---------------------------------------------------------------------------
  // The menu.

  private createMenus(): void {
    const { centreX, firstY, spacing, hintY } = TITLE_MENU_LAYOUT;
    // Asked each time the menu is drawn: Options' Reset progress can take the save away.
    const canContinue = (): boolean => continueChoice(saves().current) !== 'none';

    // The title menu is the only one in the menu font (Cinzel), as in the approved title preview.
    this.menuTexts = createMenu(
      this,
      centreX,
      firstY,
      [
        { label: TITLE_MENU_LABELS.newGame, onSelect: () => this.newGame() },
        { label: TITLE_MENU_LABELS.continueGame, onSelect: () => this.continueGame(), enabled: canContinue },
        { label: TITLE_MENU_LABELS.options, onSelect: () => this.openOptions() },
        { label: TITLE_MENU_LABELS.exit, onSelect: () => this.leave(SceneKey.Thanks) },
      ],
      spacing,
      'menu',
      () => this.isMode('menu'),
    );

    // New Game with a save: the question takes the menu's place, "No" first. The small text here
    // (the question, the hint) is outlined, like text over the maze: the video behind it is bright.
    const question = NEW_GAME_QUESTION.map((line, index) =>
      addText(this, centreX, firstY + index * QUESTION_LINE_PITCH, line, 'outline', index === 0 ? COLORS.highlight : COLORS.text).setOrigin(0.5),
    );
    const answers = createMenu(
      this,
      centreX,
      firstY + 2 * spacing,
      [
        { label: NEW_GAME_ANSWERS.keep, onSelect: () => this.setMode('menu') },
        { label: NEW_GAME_ANSWERS.replace, onSelect: () => this.startNewGame() },
      ],
      spacing,
      'menu',
      () => this.isMode('question'),
    );
    this.questionTexts = [...question, ...answers];
    onAction(this, 'back', () => {
      if (!this.isMode('question')) return;
      playSfx(this, SFX.uiBack);
      this.setMode('menu');
    });

    this.hint = addText(this, centreX, hintY, currentTitleHint(), 'outline', COLORS.dimText).setOrigin(0.5);
    for (const text of [...this.menuTexts, ...this.questionTexts, this.hint]) text.setDepth(DEPTH.menu);
    this.setMode('menu');
    // Back from Options: the keys may have changed (the "Chapter 2" line keeps its 2.5 s).
    const refreshHint = (): void => {
      if (this.hintTimer === null) this.hint.setText(currentTitleHint());
    };
    this.events.on(Phaser.Scenes.Events.RESUME, refreshHint);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off(Phaser.Scenes.Events.RESUME, refreshHint));
  }

  private isMode(mode: Mode): boolean {
    return this.mode === mode && this.game.loop.frame !== this.modeChangedOnFrame;
  }

  private setMode(mode: Mode): void {
    this.mode = mode;
    this.modeChangedOnFrame = this.game.loop.frame;
    for (const text of this.menuTexts) text.setVisible(mode === 'menu');
    for (const text of this.questionTexts) text.setVisible(mode === 'question');
  }

  private newGame(): void {
    if (newGameAsksFirst(saves().current)) this.setMode('question');
    else this.startNewGame();
  }

  /**
   * New Game: the save starts Chapter 1 again (the settings stay), then the intro and maze 1. In dev
   * builds, `?trial=gaze|lights|gate|rush` skips straight to that final trial's card instead
   * (CLAUDE.md, section 8). The check is written out here, inside `import.meta.env.DEV`, so a
   * production build contains none of it.
   */
  private startNewGame(): void {
    if (this.leaving) return;
    saves().update(startNewGame);
    if (import.meta.env.DEV) {
      const trial = devTrialFromUrl();
      if (trial) {
        const run = newRunAtFinalTrial(trial);
        // Five clears at par give mood 0, a coin toss: the card speaks as after the coin.
        const data: CardSceneData = { run, pickedBy: pickedByFor(judgeRun(run)) };
        this.leave(trial.card === 'challenge' ? SceneKey.ChallengeCard : SceneKey.LavaRushCard, data);
        return;
      }
    }
    this.leave(SceneKey.Intro);
  }

  /** Continue: Chapter 1 again from maze 1, down the ladder (no intro); after Chapter 1, a line. */
  private continueGame(): void {
    if (continueChoice(saves().current) === 'newRun') {
      const data: LadderSceneData = { run: newRun() };
      this.leave(SceneKey.Ladder, data);
      return;
    }
    setTextColor(this.hint.setText(CHAPTER_2_COMING), COLORS.highlight);
    this.hintTimer?.remove();
    this.hintTimer = this.time.delayedCall(CHAPTER_2_LINE_MS, () => {
      this.hintTimer = null;
      setTextColor(this.hint.setText(currentTitleHint()), COLORS.dimText);
    });
  }

  /** Options is an overlay: the title stays underneath, paused, until Options closes. */
  private openOptions(): void {
    const data: OptionsSceneData = { returnTo: SceneKey.Title };
    this.scene.launch(SceneKey.Options, data);
    this.scene.pause();
  }

  /** A click and a key in the same frame must not start two screens. */
  private leave(key: SceneKey, data?: object): void {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start(key, data);
  }
}

/** The hint under the menu, naming the menu keys in use (Options → Controls can change them). */
function currentTitleHint(): string {
  return titleHint(menuMoveHint(currentBindings()));
}

function readTitleSpecOrNull(json: unknown): TitleSpec | null {
  try {
    return readTitleSpec(json);
  } catch (error) {
    if (import.meta.env.DEV) console.warn('[WyrmGaze dev] title.json:', error);
    return null;
  }
}
