import Phaser from 'phaser';
import type { LayoutKind } from '../../core/maze';
import { currentMazeId, mazeNumber, type RunState } from '../../core/run';
import { MAZES_PER_RUN } from '../../core/runShape';
import { LADDER_ATLASES, LADDER_IMAGES, LADDER_SFX, LADDER_SPEC } from '../assets/manifest';
import { enableMuteKey } from '../audio/mute';
import { effectVolume, playSfx, startLoop, type GameSound } from '../audio/sfx';
import { mazeById, playedMaze } from '../content';
import { GAME_HEIGHT, GAME_WIDTH } from '../display';
import { onAction } from '../input/actions';
import { ladderMoment, ladderTiming, readLadderSpec, type LadderMoment, type LadderSpec, type LadderTiming } from '../ladderTimeline';
import { MAZE_PREP_BUDGET_MS, type MazePrep } from '../render/mazePrep';
import { SceneKey } from '../sceneKeys';
import { addText } from '../ui/text';
import { assetsOf, type AssetScene } from './AssetScene';
import { nextMazeGuess, startPrepFor, type MazeSceneData } from './MazeScene';

export interface LadderSceneData {
  /** The run; the maze at the bottom of the ladder is its current one. */
  run: RunState;
}

/** The caption's colours and the dark band behind it, as in the approved preview (tools/art/ladder_preview.py). */
const CAPTION_NUMBER_COLOR = '#8a7a9a';
const CAPTION_NAME_COLOR = '#7cc8ff';
/** The band starts 4 px above the first line and is 36 px tall; at full strength it darkens by 55%. */
const BAND_ABOVE_PX = 4;
const BAND_HEIGHT_PX = 36;
const BAND_DARKNESS = 0.55;
/** Bloom like the maze camera's, so the flames glow the same way (WebGL only). */
const BLOOM = { threshold: 0.85, blurRadius: 2, blendAmount: 0.6 } as const;

/**
 * Between screens: the hero climbs down a ladder in a torch-lit shaft, lands, and the scene fades
 * into the next maze (ASSETS.md, "Ladder transition"; every number from ladder.json).
 *
 * It is also the loading screen: it climbs for at least 1.2 s, and on until AssetScene has the next
 * maze's art (or has given up on it after two tries), then lands. Once the art is here, the climb
 * also sets the lit maze up, a few milliseconds a frame (render/mazePrep.ts: the wall distances,
 * the prewarmed particles), and hands that to the maze, whose first frame is then an ordinary one;
 * then it asks for the next maze's files, so that isn't on the maze's first frame either. The
 * timeline is one pure function, ladderMoment() in ladderTimeline.ts; this scene only feeds it the
 * time, whether the maze is ready and whether Enter or Space was pressed, and draws and plays what
 * it returns.
 *
 * Plays before mazes 2–6 and before maze 1 after "Try again"; not after the intro, which ends with
 * the hero falling into maze 1. If the ladder's own files aren't loaded (they load in the
 * background after "Press any key"), it goes straight to the maze, whose "Loading…" still works.
 */
export class LadderScene extends Phaser.Scene {
  // Set in create(), before update() runs.
  private run!: RunState;
  private mazeId!: string;
  /** Which of the maze's layouts it will be played in (the Forge has two). */
  private layout: LayoutKind = 'base';
  private assets!: AssetScene;
  private spec!: LadderSpec;
  private timing!: LadderTiming;
  private strip!: Phaser.GameObjects.TileSprite;
  private bottom!: Phaser.GameObjects.Image;
  private hero!: Phaser.GameObjects.Image;
  private heroGlow!: Phaser.GameObjects.Image;
  private fadeCover!: Phaser.GameObjects.Rectangle;
  /** The wall-torch flames on screen; grows as needed and is reused every frame. */
  private flames: Phaser.GameObjects.Image[] = [];
  private crackle: GameSound | null = null;
  /** The maze's setup, worked on during the climb once its art is here; the maze takes it over. */
  private prep: MazePrep | null = null;

  private elapsedMs = 0;
  /**
   * When the next maze was ready (its art here and set up, or failed for good), or null while it is
   * on its way.
   */
  private readyAtMs: number | null = null;
  private skippedAtMs: number | null = null;
  private last: LadderMoment | null = null;
  private leaving = false;

  constructor() {
    super(SceneKey.Ladder);
  }

  init(data: LadderSceneData): void {
    this.run = data.run;
    this.elapsedMs = 0;
    this.readyAtMs = null;
    this.skippedAtMs = null;
    this.last = null;
    this.leaving = false;
    this.flames = [];
    this.crackle = null;
    this.prep = null;
  }

  create(): void {
    this.assets = assetsOf(this);
    // A setup not handed to the maze (enterMaze() clears the field) is freed with the ladder.
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.prep?.destroy();
      this.prep = null;
    });
    this.mazeId = currentMazeId(this.run);
    // The layout the maze will be played in: now the last maze's verdict is in, the Forge's is known.
    this.layout = playedMaze(this.mazeId, this.run.modifier).maze.layout;
    // Usually loaded, or on its way, since the last maze; asking again costs nothing.
    this.assets.prefetchMaze(this.mazeId, this.layout);

    const spec = this.readSpec();
    if (!spec || !this.assets.ladderLoaded()) {
      // Ask again for whatever is missing, for the next ladder, and go straight to the maze.
      this.assets.loadLadder();
      if (import.meta.env.DEV) console.warn('[WyrmGaze dev] the ladder art is not loaded (yet), so this goes straight to the maze.');
      this.enterMaze();
      return;
    }
    this.spec = spec;
    this.timing = ladderTiming(spec, GAME_HEIGHT / spec.scale);
    this.drawScene();

    // The cave's music fades out as the climb starts; the next cave's starts with the maze.
    this.assets.music.stop();
    this.crackle = startLoop(this, LADDER_SFX.loop);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.crackle?.stop();
      this.crackle?.destroy();
      this.crackle = null;
    });

    onAction(this, 'confirm', () => this.skip());
    onAction(this, 'skip', () => this.skip());
    enableMuteKey(this);
  }

  override update(_time: number, delta: number): void {
    if (this.leaving) return;
    this.elapsedMs += delta;
    if (this.readyAtMs === null && this.mazeReady()) this.readyAtMs = this.elapsedMs;

    const moment = ladderMoment(this.timing, this.elapsedMs, this.readyAtMs, this.skippedAtMs);
    this.draw(moment);
    this.playSounds(moment);
    this.last = moment;
    if (moment.phase === 'done') this.enterMaze();
  }

  /**
   * Is the maze ready to land in? Its art must have settled; art that is ready is then set up, a few
   * milliseconds this frame (MAZE_PREP_BUDGET_MS). Once ready, the next maze's files are asked for.
   */
  private mazeReady(): boolean {
    if (!this.assets.mazeArtSettled(this.mazeId, this.layout)) return false;
    if (this.assets.mazeArtState(this.mazeId, this.layout) === 'ready') {
      this.prep ??= startPrepFor(this, this.run);
      if (!this.prep.step(MAZE_PREP_BUDGET_MS)) return false;
    }
    // Asked for here rather than on the maze's first frame (opening a dozen downloads takes a few
    // milliseconds); the maze asks again, which then does nothing.
    this.assets.enterMaze(this.mazeId, this.layout, nextMazeGuess(this.run));
    return true;
  }

  /** Enter or Space: straight to the fade, once the art is ready. */
  private skip(): void {
    if (this.skippedAtMs === null && this.last?.canSkip === true) this.skippedAtMs = this.elapsedMs;
  }

  private readSpec(): LadderSpec | null {
    if (!this.cache.json.exists(LADDER_SPEC.key)) return null;
    try {
      return readLadderSpec(this.cache.json.get(LADDER_SPEC.key));
    } catch (error) {
      console.warn('No ladder:', error);
      return null;
    }
  }

  /** Back to front: the strip, the bottom piece, the flames, the hero, the caption, the fade. */
  private drawScene(): void {
    const { scale, hero } = this.spec;
    const screenCells = GAME_HEIGHT / scale;
    // One screen of strip, tiled up and down; draw() scrolls it.
    this.strip = this.add.tileSprite(0, 0, this.spec.strip.w, screenCells, LADDER_IMAGES.strip.key).setOrigin(0).setScale(scale);
    this.bottom = this.add.image(0, 0, LADDER_IMAGES.bottom.key).setOrigin(0).setScale(scale).setVisible(false);
    // Enough flames for the most torches ever on screen: a screen (135 cells) spans at most two
    // strip tiles (192), plus the bottom piece's. drawFlames() places them every frame.
    const flameCount = 2 * this.spec.torchesInStrip.length + this.spec.torchesInBottom.length;
    this.flames = Array.from({ length: flameCount }, () =>
      this.add.image(0, 0, LADDER_ATLASES.flame.key, 'flame0').setOrigin(0).setScale(scale).setVisible(false),
    );
    const firstFrame = hero.climbFrames[0] ?? hero.landFrame;
    this.hero = this.add.image(hero.x * scale, hero.y * scale, LADDER_ATLASES.hero.key, firstFrame).setOrigin(0).setScale(scale);
    // The torch flame on his back, added on top at full brightness (like the maze's sprites).
    this.heroGlow = this.add
      .image(hero.x * scale, hero.y * scale, LADDER_ATLASES.heroGlow.key, firstFrame)
      .setOrigin(0)
      .setScale(scale)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.drawCaption();
    this.fadeCover = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000).setOrigin(0).setAlpha(0);
    if (this.renderer.type === Phaser.WEBGL) Phaser.Actions.AddEffectBloom(this.cameras.main, BLOOM);
  }

  /** "MAZE n/6" and the cave's name, over a dark band, fading in (ladder.json "caption"). */
  private drawCaption(): void {
    const { scale, caption } = this.spec;
    const [numberY, nameY] = caption.y;
    const [fadeFrom, fadeTo] = caption.fadeInSeconds;
    const band = this.add.rectangle(0, numberY * scale - BAND_ABOVE_PX, GAME_WIDTH, BAND_HEIGHT_PX, 0x000000).setOrigin(0).setAlpha(0);
    const number = addText(this, GAME_WIDTH / 2, numberY * scale, `MAZE ${mazeNumber(this.run)}/${MAZES_PER_RUN}`, 'ui', CAPTION_NUMBER_COLOR);
    const name = addText(this, GAME_WIDTH / 2, nameY * scale, mazeById(this.mazeId).name.toUpperCase(), 'ui', CAPTION_NAME_COLOR);
    number.setOrigin(0.5, 0).setAlpha(0);
    name.setOrigin(0.5, 0).setAlpha(0);
    const fadeIn = { delay: fadeFrom * 1000, duration: (fadeTo - fadeFrom) * 1000 };
    this.tweens.add({ targets: [number, name], alpha: 1, ...fadeIn });
    this.tweens.add({ targets: band, alpha: BAND_DARKNESS, ...fadeIn });
  }

  private draw(moment: LadderMoment): void {
    const { scale } = this.spec;
    // Whole cells, so the 2× pixels stay sharp.
    const top = Math.round(moment.cameraTop);
    this.strip.tilePositionY = top;
    if (moment.bottomTop === null) {
      this.bottom.setVisible(false);
    } else {
      this.bottom.setVisible(true).setY((moment.bottomTop - top) * scale);
    }
    this.drawFlames(top, moment.bottomTop);
    this.hero.setFrame(moment.heroFrame);
    this.heroGlow.setFrame(moment.heroFrame);
    this.fadeCover.setAlpha(moment.fade);
  }

  /**
   * A flame at every wall torch on screen: the strip's (it repeats every strip.h cells, and stops at
   * the bottom piece) and the bottom piece's. Each torch starts on a different frame.
   */
  private drawFlames(top: number, bottomTop: number | null): void {
    const { scale, strip, flameOffset, torchesInStrip, torchesInBottom } = this.spec;
    const screenCells = GAME_HEIGHT / scale;
    const beat = Math.floor((this.elapsedMs / 1000) * flameOffset.fps);
    const torches: { readonly x: number; readonly y: number; readonly index: number }[] = [];
    for (let tile = Math.floor(top / strip.h) - 1; tile <= Math.floor((top + screenCells) / strip.h); tile++) {
      torchesInStrip.forEach((torch, i) => {
        const y = tile * strip.h + torch.y;
        if (bottomTop === null || y < bottomTop) torches.push({ x: torch.x, y, index: tile * torchesInStrip.length + i });
      });
    }
    if (bottomTop !== null) {
      torchesInBottom.forEach((torch, i) => torches.push({ x: torch.x, y: bottomTop + torch.y, index: 1000 + i }));
    }

    let used = 0;
    for (const torch of torches) {
      const y = (torch.y + flameOffset.y - top) * scale;
      // Off screen (a flame is 7 cells tall).
      if (y >= GAME_HEIGHT || y <= -7 * scale) continue;
      const flame = this.flames[used];
      if (!flame) break;
      const frame = (((beat + torch.index * 3) % 4) + 4) % 4;
      flame.setVisible(true).setPosition((torch.x + flameOffset.x) * scale, y).setFrame(`flame${frame}`);
      used += 1;
    }
    for (const flame of this.flames.slice(used)) flame.setVisible(false);
  }

  /** Footsteps on the climb frames that grip a rung (ladder.json), the landing, the crackle fading out. */
  private playSounds(moment: LadderMoment): void {
    const previous = this.last;
    if (!moment.landed && moment.heroFrame !== previous?.heroFrame && this.spec.climb.stepSoundOnFrames.includes(moment.heroFrame)) {
      const steps = LADDER_SFX.steps;
      // Which recording plays changes nothing in the rules, so Math.random() is fine (as in audio/sfx.ts).
      playSfx(this, steps[Math.floor(Math.random() * steps.length)] ?? steps[0]);
    }
    if (moment.landed && previous?.landed === false) playSfx(this, LADDER_SFX.land);
    this.crackle?.setVolume(effectVolume() * (1 - moment.fade));
  }

  private enterMaze(): void {
    if (this.leaving) return;
    this.leaving = true;
    // The setup goes with the maze (it frees it); without one the maze makes its own.
    const data: MazeSceneData = this.prep ? { run: this.run, prep: this.prep } : { run: this.run };
    this.prep = null;
    this.scene.start(SceneKey.Maze, data);
  }
}
