import Phaser from 'phaser';
import { currentMazeId, type RunState } from '../../core/run';
import { markIntroSeen } from '../../core/save';
import { INTRO_CUES, INTRO_MUSIC_KEY, INTRO_POSTER, INTRO_VIDEO_FILE } from '../assets/manifest';
import { enableMuteKey } from '../audio/mute';
import { playedMaze } from '../content';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../display';
import { createHeldCheck, currentBindings } from '../input/actions';
import { keyHint } from '../input/bindings';
import {
  INTRO_LOAD_GIVE_UP_MS,
  POSTER_FADE_MS,
  SKIP_BAR,
  SKIP_HOLD_MS,
  cuesDue,
  introCanStart,
  readIntroCues,
  skipHintAlpha,
  soundtrackFix,
  type IntroCue,
} from '../introTimeline';
import { flashScreen, shakeCameraPixels } from '../render/cameraEffects';
import { MAZE_PREP_BUDGET_MS, type MazePrep } from '../render/mazePrep';
import { newRun } from '../runSetup';
import { SceneKey } from '../sceneKeys';
import { INTRO_LOADING, introSkipHint } from '../screenText';
import { saves } from '../storage/saveStore';
import { addText } from '../ui/text';
import { assetsOf, type AssetScene } from './AssetScene';
import { nextMazeGuess, startPrepFor, type MazeSceneData } from './MazeScene';

/** Waiting for the files, fading the poster out, playing, or on the way to maze 1. */
type Phase = 'loading' | 'posterOut' | 'playing' | 'leaving';

/** The poster above the video (it fades out before the video starts), the hints above both. */
const DEPTH = { video: 0, poster: 1, hint: 2 } as const;

/** The last moment before maze 1: a quick fade to black (after the closing title card, or a skip). */
const LEAVE_FADE_MS = 300;

/**
 * The intro (Milestone 5, phase 5; D1, D2): a video, streamed and muted, with the soundtrack on the
 * music channel and the shakes and flashes played by the game (pack v1.9.1, ASSETS.md "The intro").
 * New Game always plays it; hold Space (the skip key) for 1 s to skip; M (the mute key) mutes. It ends
 * with the hero falling into maze 1, so maze 1 follows without the ladder.
 *
 * 1. Loading: the poster (once it is in) with "Loading…" and the skip hint, while the video buffers
 *    and the soundtrack and cues load. The title theme fades out meanwhile.
 * 2. When the video can play through, the soundtrack has loaded (or failed: then the intro plays
 *    silent) and the music channel is quiet, the poster fades out and the video starts. The
 *    soundtrack starts on the video's first frame, at the video's time.
 * 3. Every frame the video's clock starts the cues that are due and keeps the soundtrack with the
 *    video (introTimeline.ts).
 * 4. At the video's end, a skip, a video that fails, or 30 s of "Loading…": the save records
 *    `introSeen`, and maze 1 starts.
 *
 * Maze 1's files download while the video plays; once its art is here, its lighting and particles
 * are set up a few milliseconds a frame (render/mazePrep.ts) and handed to the maze, so maze 1's
 * first frame is an ordinary one, as after the ladder.
 */
export class IntroScene extends Phaser.Scene {
  private phase: Phase = 'loading';
  // The `!` tells TypeScript these are set in create(), before update() runs.
  private run!: RunState;
  private assets!: AssetScene;
  private loadingText!: Phaser.GameObjects.BitmapText;
  private skipHint!: Phaser.GameObjects.BitmapText;
  private skipTrack!: Phaser.GameObjects.Rectangle;
  private skipFill!: Phaser.GameObjects.Rectangle;
  private video: Phaser.GameObjects.Video | null = null;
  private videoCanPlay = false;
  private poster: Phaser.GameObjects.Image | null = null;
  private cues: readonly IntroCue[] = [];
  /** The video time asked last frame: the cues after it and up to now are due. */
  private lastVideoS = -1;
  /** The soundtrack plays (it loaded, started, and hasn't ended yet). */
  private soundOn = false;
  /** The soundtrack is paused, waiting for the video to catch up. */
  private soundWaiting = false;
  /** The video was paused because the window lost focus (Phaser pauses all sound then). */
  private pausedOnBlur = false;
  private loadingMs = 0;
  private heldMs = 0;
  /** Since the video started or a key was pressed: the skip hint shows for a while after either. */
  private hintMs = 0;
  private isSkipHeld: () => boolean = () => false;
  /** Maze 1's setup, worked on once its art is here; the maze takes it over. */
  private prep: MazePrep | null = null;

  constructor() {
    super(SceneKey.Intro);
  }

  init(): void {
    this.phase = 'loading';
    this.video = null;
    this.videoCanPlay = false;
    this.poster = null;
    this.cues = [];
    this.lastVideoS = -1;
    this.soundOn = false;
    this.soundWaiting = false;
    this.pausedOnBlur = false;
    this.loadingMs = 0;
    this.heldMs = 0;
    this.hintMs = 0;
    this.prep = null;
  }

  create(): void {
    // Every new game is a new run: new seed, new maze order, new coin. It is made now, not at the
    // end, so maze 1's art and music can download while the intro plays.
    this.run = newRun();
    this.assets = assetsOf(this);
    // Black behind the picture: a shake uncovers up to 4 px at the edges, and the video's own edges are
    // dark (the game's usual background is a dark blue).
    this.cameras.main.setBackgroundColor(0x000000);
    // The music rule: the title theme fades out, and the soundtrack starts only once it has.
    this.assets.music.stop();
    this.assets.loadIntro();

    this.loadingText = addText(this, GAME_WIDTH / 2, GAME_HEIGHT / 2, INTRO_LOADING, 'outline', COLORS.text)
      .setOrigin(0.5)
      .setDepth(DEPTH.hint);
    this.createSkipHint();
    this.isSkipHeld = createHeldCheck(this, 'skip');
    // M mutes here as in the mazes. Muting silences Phaser's master gain, so the soundtrack keeps
    // playing and stays in step with the video (tests/game/muteKey.test.ts).
    enableMuteKey(this);
    this.input.keyboard?.on(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, () => {
      this.hintMs = 0;
    });

    // Phaser pauses all sound while the window has no focus, so the video waits with it.
    const onBlur = (): void => {
      if (this.phase !== 'playing' || !this.video) return;
      this.pausedOnBlur = true;
      this.video.pause();
    };
    const onFocus = (): void => {
      if (!this.pausedOnBlur || !this.video) return;
      this.pausedOnBlur = false;
      this.video.resume();
    };
    this.game.events.on(Phaser.Core.Events.BLUR, onBlur);
    this.game.events.on(Phaser.Core.Events.FOCUS, onFocus);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(Phaser.Core.Events.BLUR, onBlur);
      this.game.events.off(Phaser.Core.Events.FOCUS, onFocus);
      // A setup not handed to the maze (enterMaze() clears the field).
      this.prep?.destroy();
      this.prep = null;
    });

    this.startLoadingVideo();
  }

  override update(_time: number, delta: number): void {
    // Through the last fade too: the more of it is done here, the less the maze has to do.
    this.prepareFirstMaze();
    if (this.phase === 'leaving') return;
    // Letting go resets the hold, so the skip needs one steady second.
    this.heldMs = this.isSkipHeld() ? this.heldMs + delta : 0;
    this.skipFill.scaleX = Math.min(this.heldMs / SKIP_HOLD_MS, 1);
    if (this.heldMs >= SKIP_HOLD_MS) {
      this.finish();
      return;
    }
    this.hintMs += delta;
    // Always shown while loading or while the key is held; otherwise for a while after a key press.
    const hintAlpha = this.phase === 'playing' && this.heldMs === 0 ? skipHintAlpha(this.hintMs) : 1;
    for (const part of [this.skipHint, this.skipTrack, this.skipFill]) part.setAlpha(hintAlpha);

    if (this.phase === 'loading') this.updateLoading(delta);
    else if (this.phase === 'playing') this.updatePlaying();
  }

  /** "Hold Space to skip" and its bar, top right, clear of the video's dialogue boxes (the outlined font: the video is bright). */
  private createSkipHint(): void {
    const barX = GAME_WIDTH - SKIP_BAR.margin - SKIP_BAR.width;
    const barY = SKIP_BAR.margin;
    const hint = introSkipHint(keyHint(currentBindings(), 'skip'));
    this.skipHint = addText(this, barX - SKIP_BAR.gap, barY, hint, 'outline', COLORS.text).setOrigin(1, 0.5).setDepth(DEPTH.hint);
    this.skipTrack = this.add.rectangle(barX, barY, SKIP_BAR.width, SKIP_BAR.height, COLORS.panel).setOrigin(0, 0.5).setDepth(DEPTH.hint);
    this.skipFill = this.add.rectangle(barX, barY, SKIP_BAR.width, SKIP_BAR.height, COLORS.crimson).setOrigin(0, 0.5).setDepth(DEPTH.hint);
    this.skipFill.scaleX = 0;
  }

  /**
   * The video, streamed by a Video object (the loader doesn't download videos) and muted (its sound
   * is the soundtrack). It buffers now and plays once everything is ready (updateLoading()).
   */
  private startLoadingVideo(): void {
    const video = this.add.video(0, 0).setOrigin(0).setDepth(DEPTH.video);
    video.loadURL(INTRO_VIDEO_FILE, true);
    const element = video.video;
    if (!element) {
      video.destroy();
      this.videoFailed();
      return;
    }
    // noAudio also sets `autoplay`; then Phaser's play() would find it already playing and never ask
    // for frames (the title video's lesson). Without it, the video only buffers until play().
    element.removeAttribute('autoplay');
    this.video = video;
    const canPlay = (): void => {
      this.videoCanPlay = true;
    };
    if (element.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) canPlay();
    else element.addEventListener('canplaythrough', canPlay, { once: true });
    video.once(Phaser.GameObjects.Events.DESTROY, () => element.removeEventListener('canplaythrough', canPlay));

    video.once(Phaser.GameObjects.Events.VIDEO_PLAY, () => this.startSoundtrack());
    video.once(Phaser.GameObjects.Events.VIDEO_COMPLETE, () => this.finish());
    video.once(Phaser.GameObjects.Events.VIDEO_ERROR, () => this.videoFailed());
    video.once(Phaser.GameObjects.Events.VIDEO_UNSUPPORTED, () => this.videoFailed());
  }

  private updateLoading(delta: number): void {
    this.showPosterOnceLoaded();
    this.loadingMs += delta;
    if (this.loadingMs >= INTRO_LOAD_GIVE_UP_MS) {
      if (import.meta.env.DEV) console.warn('[WyrmGaze dev] the intro video could not play through in time: straight to maze 1');
      this.finish();
      return;
    }
    const ready = introCanStart({
      videoCanPlay: this.videoCanPlay,
      soundtrack: this.assets.introFileState('soundtrack'),
      cues: this.assets.introFileState('cues'),
      musicQuiet: this.assets.music.isQuiet(),
    });
    if (!ready) return;

    this.cues = this.readCues();
    this.phase = 'posterOut';
    this.loadingText.setVisible(false);
    const poster = this.poster;
    if (!poster) {
      this.play();
      return;
    }
    this.tweens.killTweensOf(poster);
    this.tweens.add({ targets: poster, alpha: 0, duration: POSTER_FADE_MS, onComplete: () => this.play() });
  }

  /** The poster fades in once it has loaded (and simply never shows if it fails). */
  private showPosterOnceLoaded(): void {
    if (this.poster || !this.textures.exists(INTRO_POSTER.key)) return;
    // 960×540, so each game pixel is a 2×2 block: drawn at half size, and pixelArt keeps it sharp.
    this.poster = this.add
      .image(0, 0, INTRO_POSTER.key)
      .setOrigin(0)
      .setDisplaySize(GAME_WIDTH, GAME_HEIGHT)
      .setDepth(DEPTH.poster)
      .setAlpha(0);
    this.tweens.add({ targets: this.poster, alpha: 1, duration: POSTER_FADE_MS });
  }

  /** The cues, or none if the file failed or is broken (the intro still plays, without them). */
  private readCues(): IntroCue[] {
    try {
      return readIntroCues(this.cache.json.get(INTRO_CUES.key));
    } catch (error) {
      if (import.meta.env.DEV) console.warn('[WyrmGaze dev] the intro plays without its shakes and flashes:', error);
      return [];
    }
  }

  private play(): void {
    if (this.phase !== 'posterOut' || !this.video) return;
    this.phase = 'playing';
    this.poster?.destroy();
    this.poster = null;
    this.hintMs = 0;
    this.video.play(false);
    // Maze 1's files now, behind the video's head start.
    const firstMazeId = currentMazeId(this.run);
    this.assets.prefetchMaze(firstMazeId, playedMaze(firstMazeId, this.run.modifier).maze.layout);
  }

  /** Maze 1's setup, MAZE_PREP_BUDGET_MS a frame, once its art is here (play() asked for it). */
  private prepareFirstMaze(): void {
    if (this.prep?.done) return;
    if (!this.prep) {
      const mazeId = currentMazeId(this.run);
      // 'loading' until play() has asked for it.
      if (this.assets.mazeArtState(mazeId, playedMaze(mazeId, this.run.modifier).maze.layout) !== 'ready') return;
      this.prep = startPrepFor(this, this.run);
    }
    this.prep.step(MAZE_PREP_BUDGET_MS);
  }

  /** On the video's first frame: the picture at half size, and the soundtrack from the video's time. */
  private startSoundtrack(): void {
    const video = this.video;
    if (!video || this.phase !== 'playing') return;
    // 960×540 like the poster: half size, sharp.
    video.setDisplaySize(GAME_WIDTH, GAME_HEIGHT);
    // play() takes a moment to start the video, so the soundtrack starts where the video really is.
    if (this.assets.introFileState('soundtrack') === 'ready') {
      this.soundOn = this.assets.music.playOnce(INTRO_MUSIC_KEY, video.getCurrentTime());
    } else if (import.meta.env.DEV) {
      console.warn('[WyrmGaze dev] the intro soundtrack failed to load: the intro plays silent');
    }
  }

  private updatePlaying(): void {
    const video = this.video;
    if (!video) return;
    const videoS = video.getCurrentTime();
    for (const cue of cuesDue(this.cues, this.lastVideoS, videoS)) this.playCue(cue);
    this.lastVideoS = videoS;
    this.keepSoundtrackWithVideo(videoS);
  }

  /** Through the comfort helpers: no shake with Reduce screen shake, a soft wash with Reduce flashes. */
  private playCue(cue: IntroCue): void {
    const durationMs = cue.durationS * 1000;
    if (cue.kind === 'shake') shakeCameraPixels(this, durationMs, cue.px, cue.decay);
    else flashScreen(this, cue.color, { strength: cue.strength, durationMs, decay: cue.decay });
  }

  /** The video is the clock: a soundtrack ahead of it waits, one behind it jumps (soundtrackFix()). */
  private keepSoundtrackWithVideo(videoS: number): void {
    if (!this.soundOn) return;
    const music = this.assets.music;
    const soundS = music.position();
    if (soundS === null) {
      // It has ended (a moment before the video does).
      this.soundOn = false;
      return;
    }
    const fix = soundtrackFix(videoS, soundS, this.soundWaiting);
    if (fix.kind === 'wait') {
      music.pause();
      this.soundWaiting = true;
    } else if (fix.kind === 'resume') {
      music.seek(fix.atS);
      music.resume();
      this.soundWaiting = false;
    } else if (fix.kind === 'jump') {
      music.seek(fix.toS);
    }
  }

  private videoFailed(): void {
    if (import.meta.env.DEV) console.warn('[WyrmGaze dev] the intro video failed: straight to maze 1');
    this.finish();
  }

  /**
   * The end, a skip or a failure: the soundtrack fades out and is let go, and the save records the
   * intro as seen (D2: it still plays on every New Game), then maze 1 after a short fade.
   */
  private finish(): void {
    if (this.phase === 'leaving') return;
    this.phase = 'leaving';
    this.assets.music.stop();
    this.assets.releaseIntro();
    this.video?.stop();
    saves().update(markIntroSeen);
    // Maze 1's files (usually here already) and then maze 2's: asked for now, with the video
    // stopped, rather than on maze 1's first frame (the maze asks again, which then does nothing).
    const firstMazeId = currentMazeId(this.run);
    this.assets.enterMaze(firstMazeId, playedMaze(firstMazeId, this.run.modifier).maze.layout, nextMazeGuess(this.run));
    const camera = this.cameras.main;
    camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.enterMaze());
    camera.fadeOut(LEAVE_FADE_MS);
  }

  /** Maze 1, with its setup as far as it got (the maze finishes it if needed, and frees it). */
  private enterMaze(): void {
    const data: MazeSceneData = this.prep ? { run: this.run, prep: this.prep } : { run: this.run };
    this.prep = null;
    this.scene.start(SceneKey.Maze, data);
  }
}
