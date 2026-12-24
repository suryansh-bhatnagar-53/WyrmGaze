import Phaser from 'phaser';
import { pointAt, type Point } from '../../core/grid';
import type { Maze } from '../../core/maze';
import type { SimEvent } from '../../core/mazeSim';
import { drawnPosition } from '../../core/mover';
import { TICK_MS } from '../../core/tuning';
import { SFX, alertSfx } from '../assets/manifest';
import { playLavaSpread, playSfx } from '../audio/sfx';
import { CARD_DEMOS, demoOver, demoTick, startDemo, type DemoRun } from '../cardDemos';
import type { CardTrial } from '../cardText';
import { caveFor, challengeById, demoMazeById } from '../content';
import { COLORS, type Rect } from '../display';
import { studyReadout } from '../lavaRushTimeline';
import { createActorView, type ActorView } from '../render/actorView';
import { createLavaView, type LavaView } from '../render/lavaView';
import type { Rgb } from '../render/light';
import { MAZE_BLOOM, createLitMaze, type DarkMode, type LitMaze } from '../render/mazeLighting';
import { drawPlaceholderMaze, type MazeLayout } from '../render/mazeView';
import { TRIAL_OVERLAY_DEPTH } from '../render/trialArt';
import { createTrialView, type TrialView } from '../render/trialView';
import { createWyrmEyes, type WyrmEyes } from '../render/wyrmEyes';
import { SceneKey } from '../sceneKeys';
import { addText } from '../ui/text';
import { assetsOf } from './AssetScene';

export interface CardDemoSceneData {
  card: CardTrial;
  /** Where the demo shows on screen: the card's box, the demo maze's size (240 × 112). */
  box: Rect;
  /** Its sounds: on the first run and after Replay, not while it loops on its own. */
  sound: boolean;
}

/** As in MazeScene: after a stall, slow down for a moment instead of jumping ahead. */
const MAX_CATCH_UP_MS = 100;
/** The demo maze fills its camera, which the box places on screen. */
const LAYOUT: MazeLayout = { left: 0, top: 0 };
/** The Gaze's eyes sit on the demo maze's top wall row, at 1× (42 × 8), the HUD's at half size. */
const EYES_Y = 8;
const EYES_SCALE = 1;
/** Lava Rush's study line sits on the same row (there is no HUD in a demo). */
const STUDY_LINE_Y = 8;
/** Full light: sprites over the placeholder blocks, or with the Canvas renderer. */
const UNLIT = (): Rgb => [1, 1, 1];

/**
 * A card's looping demo (Suryansh's D1): the trial's real rules and real views on a 15 × 7 maze,
 * walked by a script (cardDemos.ts decides everything; this scene only runs and draws it). It runs
 * beside the card scene, like the HUD beside a maze, with its camera cut down to the card's box.
 * When the demo has made its point it starts again, silent; the card's Replay (R) starts it again
 * with sound. The card stops it when the card closes.
 */
export class CardDemoScene extends Phaser.Scene {
  // Set in init() and create(), before the first update().
  private settings!: CardDemoSceneData;
  private run!: DemoRun;
  private trialView!: TrialView;
  private actorView!: ActorView;
  private lavaView!: LavaView;
  /** The lit maze, or null when the art isn't here and the placeholder blocks stand in. */
  private litMaze: LitMaze | null = null;
  /** The Wyrm's eyes, for The Gaze only. */
  private eyes: WyrmEyes | null = null;
  /** Lava Rush's study line ("MOVE WHEN READY 0:15"), the HUD's in the maze; Lava Rush only. */
  private studyLine: Phaser.GameObjects.BitmapText | null = null;
  private accumulatorMs = 0;
  private restarting = false;

  constructor() {
    super(SceneKey.CardDemo);
  }

  init(data: CardDemoSceneData): void {
    this.settings = data;
    this.litMaze = null;
    this.eyes = null;
    this.studyLine = null;
    this.accumulatorMs = 0;
    this.restarting = false;
  }

  create(): void {
    const { card, box, sound } = this.settings;
    const maze = demoMazeById(CARD_DEMOS[card].mazeId);
    const { environment, enemyType } = caveFor(maze);
    this.run = startDemo(card, maze, enemyType, challengeById);
    this.cameras.main.setViewport(box.x, box.y, box.width, box.height);

    const assets = assetsOf(this);
    // The demo maze's lighting is set up once for the whole game (AssetScene, render/mazePrep.ts), so
    // a loop or a Replay only makes the shader again.
    const prepared = assets.demoPrep(maze.id);
    if (prepared) {
      this.litMaze = createLitMaze(this, maze.grid, LAYOUT, prepared, this.darkMode(maze));
    } else {
      // Still on its way (or it failed): ask again, and use the blocks until the next loop.
      assets.loadDemos();
      drawPlaceholderMaze(this, maze, environment, LAYOUT);
    }
    this.lavaView = createLavaView(this, maze.grid, LAYOUT);
    // The same order as MazeScene: the trial's runes and seal under the actors, its overlays above.
    this.trialView = createTrialView(this, this.run.trial, this.run.sim, LAYOUT, this.litMaze, {
      frame: { x: 0, y: 0, width: box.width, height: box.height },
      sound,
    });
    this.actorView = createActorView(this, this.run.sim, LAYOUT);
    if (card === 'the-gaze') this.eyes = createWyrmEyes(this, box.width / 2, EYES_Y, EYES_SCALE);
    if (card === 'lavaRush') {
      this.studyLine = addText(this, box.width / 2, STUDY_LINE_Y, '', 'outline', COLORS.highlight)
        .setOrigin(0.5)
        .setDepth(TRIAL_OVERLAY_DEPTH);
    }
    if (this.renderer.type === Phaser.WEBGL) Phaser.Actions.AddEffectBloom(this.cameras.main, MAZE_BLOOM);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.litMaze?.destroy());
  }

  override update(_time: number, delta: number): void {
    const run = this.run;
    this.accumulatorMs += Math.min(delta, MAX_CATCH_UP_MS);
    while (this.accumulatorMs >= TICK_MS && !demoOver(run)) {
      this.accumulatorMs -= TICK_MS;
      const wasPlaying = run.sim.status === 'playing';
      const events = demoTick(run);
      this.handleEvents(events);
      // Only while the maze runs: its clock stops when it ends, and a view keyed to one tick
      // (the Lava Rush beam's reveal) would fire again on every held tick.
      if (wasPlaying) this.trialView.afterTick(run.sim, events);
    }
    if (demoOver(run) && !this.restarting) {
      // Again from the start, without sound (Replay brings it back).
      this.restarting = true;
      this.scene.restart({ ...this.settings, sound: false });
      return;
    }

    // As in MazeScene: the trial first (Lights Out darkens the maze before the actors read its light).
    this.trialView.update(run.sim);
    const litMaze = this.litMaze;
    this.actorView.update(
      run.sim,
      litMaze ? (at) => litMaze.lightAt(at) : UNLIT,
      this.trialView.hunterVisibility,
      this.trialView.hunterPose,
    );
    litMaze?.setTorch(this.actorView.torch());
    litMaze?.setEnemyLights(this.actorView.enemyLights());
    litMaze?.update();
    this.lavaView.update(this.time.now);
    if (this.eyes && run.trial.kind === 'the-gaze') {
      this.eyes.show(drawnPosition(run.sim.hero).x, run.sim.maze.grid.width, run.trial.rules.phase);
    }
    if (this.studyLine && run.trial.kind === 'lavaRush') {
      const line = studyReadout(run.trial.rules, run.sim.elapsedTicks);
      this.studyLine.setVisible(line !== null);
      if (line !== null && this.studyLine.text !== line) this.studyLine.setText(line);
    }
  }

  /** Lights Out's darkness for the lit maze, as in the Antechamber; null for the other trials. */
  private darkMode(maze: Maze): DarkMode | null {
    if (this.run.trial.kind !== 'lights-out') return null;
    const { ambient, exitGlowTiles } = this.run.trial.rules.params;
    return { exit: maze.exit, ambient, exitGlowTiles };
  }

  /** The maze's own sounds and effects, as MazeScene plays them (sounds only when `sound` is on). */
  private handleEvents(events: readonly SimEvent[]): void {
    const sound = this.settings.sound;
    let shoutPlayed = false;
    let burnPlayed = false;
    for (const event of events) {
      switch (event.type) {
        case 'shout':
          if (sound && !shoutPlayed) playSfx(this, alertSfx(this.run.sim.enemyType.spriteKey));
          shoutPlayed = true;
          this.actorView.showShout(event.at);
          break;
        case 'hunterBurned':
          if (sound && !burnPlayed) playSfx(this, SFX.enemyBurn);
          burnPlayed = true;
          this.actorView.showBurn(event.hunterId);
          break;
        case 'lavaStarted':
          if (sound) playSfx(this, SFX.ventsOpen);
          this.addLava(this.lavaTiles());
          break;
        case 'lavaSpread':
          if (sound) playLavaSpread(this);
          this.addLava(event.tiles);
          break;
        case 'cleared':
          // No white flash, unlike the maze: the demo loops, so it would flash every few seconds.
          if (sound) playSfx(this, SFX.mazeClear);
          break;
        default:
          break;
      }
    }
  }

  /** Every lava tile now (the vents, as they open). */
  private lavaTiles(): Point[] {
    const grid = this.run.sim.maze.grid;
    const tiles: Point[] = [];
    this.run.sim.lava.tiles.forEach((isLava, index) => {
      if (isLava) tiles.push(pointAt(grid, index));
    });
    return tiles;
  }

  private addLava(tiles: readonly Point[]): void {
    this.lavaView.addTiles(tiles);
    this.litMaze?.addLava(tiles);
  }
}
