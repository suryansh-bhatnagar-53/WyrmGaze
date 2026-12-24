import Phaser from 'phaser';
import { pointAt, tileAt, type Point } from '../../core/grid';
import type { LayoutKind, Maze } from '../../core/maze';
import { createMazeSim, secondsLeft, setTimeLeft, tick, type MazeSim, type SimEvent } from '../../core/mazeSim';
import { currentTile } from '../../core/mover';
import { attemptReadout, judgementReadout, mazeReadout, verdictReadout } from '../../core/readout';
import {
  afterClear,
  currentMazeId,
  currentMazeSeed,
  huntersFor,
  mazeNumber,
  nextMazeId,
  recordClear,
  type RunState,
} from '../../core/run';
import type { DeathCause } from '../../core/runShape';
import { devClearSteps } from '../../core/scoring';
import { finalTrial, type FinalTrial } from '../../core/trials/finalTrial';
import { TICK_MS } from '../../core/tuning';
import { SFX, alertSfx, ambienceKey, mazeArtId, musicKey } from '../assets/manifest';
import { MAZE_ART_TRIES } from '../assets/mazeArtLedger';
import { enableMuteKey } from '../audio/mute';
import { playLavaSpread, playSfx, playStep, startLoop, type GameSound } from '../audio/sfx';
import { caveFor, challengeById, mazeById, playedMaze } from '../content';
import { COLORS, GAME_HEIGHT, GAME_WIDTH, PLAY_AREA, TILE_SIZE } from '../display';
import { onAction } from '../input/actions';
import { createDebugReadout, onDebugKey, showDebugHint, showFrameTime } from '../input/debugKeys';
import { createMovementInput, type MovementInput } from '../input/movementInput';
import { createActorView, type ActorView } from '../render/actorView';
import { flashCamera, shakeCamera } from '../render/cameraEffects';
import { createLavaView, type LavaView } from '../render/lavaView';
import type { Rgb } from '../render/light';
import { MAZE_BLOOM, addVignette, createLitMaze, type DarkMode, type LitMaze } from '../render/mazeLighting';
import { MAZE_PREP_BUDGET_MS, startMazePrep, type MazePrep, type PreparedMaze } from '../render/mazePrep';
import { drawPlaceholderMaze, layoutFor } from '../render/mazeView';
import { createParticleView, type ParticleView } from '../render/particleView';
import { TRIAL_OVERLAY_DEPTH } from '../render/trialArt';
import { createTrialView, type TrialView } from '../render/trialView';
import { SceneKey } from '../sceneKeys';
import { slicedWork, type SlicedWork } from '../slicedWork';
import { addText } from '../ui/text';
import { OPEN_LAYOUT_CUE } from '../verdictText';
import { assetsOf, type AssetScene } from './AssetScene';
import type { ChapterCompleteSceneData } from './ChapterCompleteScene';
import type { GameOverSceneData } from './GameOverScene';
import type { HudSceneData } from './HudScene';
import type { JudgementSceneData } from './JudgementScene';
import type { VerdictSceneData } from './VerdictScene';

export interface MazeSceneData {
  /** The run so far; the maze to play is the next one in its order. */
  run: RunState;
  /**
   * The maze's lighting and particles, set up by the screen before (the ladder while the hero climbs,
   * the intro while it plays: render/mazePrep.ts). The maze takes it over and frees it when it ends.
   * Without one (or one for other art) the maze makes its own.
   */
  prep?: MazePrep;
}

/**
 * The maze after the run's current one, for the prefetch, in the layout it would have if the current
 * maze's verdict changed nothing: right for most runs; when the verdict moves the Forge across 3
 * hunters, the ladder asks for the other layout and waits for it (it is the loading screen).
 */
export function nextMazeGuess(run: RunState): { readonly mazeId: string; readonly layout: LayoutKind } | null {
  const nextId = nextMazeId(run);
  return nextId === null ? null : { mazeId: nextId, layout: playedMaze(nextId, run.modifier).maze.layout };
}

/** Builds a maze's setup for MazeScene (the ladder and the intro call it with the same run). */
export function startPrepFor(scene: Phaser.Scene, run: RunState): MazePrep {
  const played = playedMaze(currentMazeId(run), run.modifier);
  return startMazePrep(scene, {
    artId: mazeArtId(played.maze.id, played.maze.layout),
    grid: played.maze.grid,
    particles: { environmentId: caveFor(played.maze).environment.id, seed: currentMazeSeed(run) },
  });
}

/**
 * Never run more than this much game time in one frame. After a long stall
 * (a slow frame, a debugger pause) the maze slows down for a moment instead of
 * jumping ahead several steps the player never saw.
 */
const MAX_CATCH_UP_MS = 100;
/** How long the result stays on screen before the next one. */
const END_DELAY_MS = 900;
/** The respawn sound follows the heart-lost sound by this much. */
const RESPAWN_SOUND_DELAY_MS = 300;
/** The timer ticks once a second for the last 10 seconds. */
const TICKING_FROM_SECONDS = 10;
/** When the lava comes: the music speeds up and the ambience drops to half (tools/audio/audio_notes.json). */
const PANIC_MUSIC_RATE = 1.12;
const PANIC_AMBIENCE_LEVEL = 0.5;

/** Full light: sprites in a maze drawn without lighting (Canvas, or placeholder art). */
const UNLIT = (): Rgb => [1, 1, 1];

/** The black cover while the maze is set up (startSetUp()): above everything, the trials' overlays too. */
const COVER_DEPTH = 10_000;

/** The open-layout cue: 0.25 s in, 1.5 s held, 0.25 s out (about 2 s). */
const OPEN_LAYOUT_CUE_FADE_MS = 250;
const OPEN_LAYOUT_CUE_HOLD_MS = 1500;

/**
 * One maze. The rules live in core/mazeSim.ts; this scene only feeds them
 * input, runs them at a fixed 60 ticks a second, draws the result and plays
 * sounds for the events they report. The HUD is a separate scene on top.
 * Which maze, how many hunters and where a clear leads come from the run
 * (core/run.ts).
 *
 * In normal play the art is already here: LadderScene (before mazes 2–6, and
 * before maze 1 when the intro didn't just play) only lands once it is, and
 * the intro gives maze 1 five seconds. If it is still downloading anyway, this
 * scene shows "Loading…" and starts once the art is there; the timer doesn't
 * run meanwhile. A try gives up after 10 s, and after two failed tries in a
 * row the maze starts with placeholder blocks, so the wait always ends.
 *
 * The lit maze's slow setup (render/mazePrep.ts) comes ready-made from the
 * ladder or the intro. Without it (no ladder, or the intro skipped early) the
 * scene runs it itself, a few milliseconds a frame, before the maze appears.
 * Then the scene makes its own objects behind a black cover, also a few
 * milliseconds a frame (startSetUp()), so the first frame seen is an ordinary one.
 */
export class MazeScene extends Phaser.Scene {
  // Set in init(), create() and startSetUp()'s jobs, which run before the maze is played.
  private run!: RunState;
  /** The maze in the layout being played (the Forge's 'open' one with 4–6 hunters). */
  private maze!: Maze;
  /** Its active hunters: base + the Wyrm's modifier, clamped (core/run.ts huntersFor()). */
  private hunters = 0;
  private assets!: AssetScene;
  private sim!: MazeSim;
  /** Maze 6's trial (what to draw and play for it), or null for mazes 1–5. */
  private trial: FinalTrial | null = null;
  private movement!: MovementInput;
  private actorView!: ActorView;
  private lavaView!: LavaView;
  /** The lit maze, or null when it is drawn unlit from placeholder blocks. */
  private litMaze: LitMaze | null = null;
  /** What the final trial draws and plays (render/trialView.ts); null for mazes 1–5. */
  private trialView: TrialView | null = null;
  /** The cave's particles; null when the maze is drawn unlit (placeholder blocks, or Canvas). */
  private particleView: ParticleView | null = null;
  /** The lit maze's setup (render/mazePrep.ts): handed over by the ladder or the intro, or made here. */
  private prep: MazePrep | null = null;
  /** The scene's own setup (game objects, sound, the HUD), a few jobs a frame: startSetUp(). */
  private setUp: SlicedWork | null = null;
  /** Black over the maze while it is set up. */
  private cover: Phaser.GameObjects.Rectangle | null = null;
  private loadingText: Phaser.GameObjects.BitmapText | null = null;
  private lavaLoop: GameSound | null = null;
  private footsteps: { readonly land: string; readonly water: string } | null = null;
  private showReadout: (text: string) => void = () => undefined;
  /** Real time not yet turned into ticks. */
  private accumulatorMs = 0;
  /** False while waiting for the art. */
  private started = false;
  /** True once the maze is decided and the next screen is on its way. */
  private ending = false;
  /** For the sounds that follow the rules' state: footsteps and the timer's last ten seconds. */
  private lastSteps = 0;
  private lastSecondsShown = 0;

  constructor() {
    super(SceneKey.Maze);
  }

  init(data: MazeSceneData): void {
    this.run = data.run;
    this.accumulatorMs = 0;
    this.started = false;
    this.ending = false;
    this.litMaze = null;
    this.trial = null;
    this.trialView = null;
    this.particleView = null;
    this.lavaLoop = null;
    this.loadingText = null;
    this.prep = data.prep ?? null;
    this.setUp = null;
    this.cover = null;
  }

  create(): void {
    // The layout is chosen now, from the active hunters, and kept for the whole maze: the Forge
    // opens its five cooled pits when the Wyrm sends more than its 3 (core/maze.ts layoutForHunters()).
    const played = playedMaze(currentMazeId(this.run), this.run.modifier);
    this.maze = played.maze;
    this.hunters = played.hunters;
    this.assets = assetsOf(this);
    // The setup is ours from now on, even if the maze ends before it starts. The lit maze uses the
    // setup's texture, so it goes first.
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.litMaze?.destroy();
      this.prep?.destroy();
      this.prep = null;
    });
    // This maze's files first (usually already here: they were fetched during the last maze),
    // then the next maze's in the background. (The ladder already asked, as its setup finished:
    // asked again, AssetScene does nothing.)
    this.assets.enterMaze(this.maze.id, this.maze.layout, nextMazeGuess(this.run));
    if (this.readyToBegin()) {
      this.startSetUp();
    } else if (!this.assets.mazeArtSettled(this.maze.id, this.maze.layout)) {
      this.loadingText = addText(this, GAME_WIDTH / 2, GAME_HEIGHT / 2, 'Loading…', 'ui', COLORS.dimText).setOrigin(0.5);
    }
  }

  /**
   * Can the maze appear? Once its art has settled (ready, or failed: then placeholder blocks) and, for
   * art that is ready, its setup is done. Starts the setup here if nobody handed one over.
   */
  private readyToBegin(): boolean {
    const { id, layout } = this.maze;
    if (!this.assets.mazeArtSettled(id, layout)) return false;
    if (this.assets.mazeArtState(id, layout) !== 'ready') return true;
    if (this.prep?.artId !== mazeArtId(id, layout)) {
      this.prep?.destroy();
      this.prep = startPrepFor(this, this.run);
    }
    return this.prep.done;
  }

  override update(_time: number, delta: number): void {
    if (!this.started && !this.stepTowardsStart()) return;
    if (!this.ending) {
      // The fixed time step: however fast the screen refreshes, the rules
      // always advance in steps of exactly 1/60 s.
      this.accumulatorMs += Math.min(delta, MAX_CATCH_UP_MS);
      while (this.accumulatorMs >= TICK_MS && !this.ending) {
        this.accumulatorMs -= TICK_MS;
        const events = tick(this.sim, this.movement.next());
        this.handleEvents(events);
        this.playStateSounds();
        this.trialView?.afterTick(this.sim, events);
      }
    }
    // The trial first: Lights Out darkens the maze before the actors read its light.
    this.trialView?.update(this.sim);
    const litMaze = this.litMaze;
    this.actorView.update(
      this.sim,
      litMaze ? (at) => litMaze.lightAt(at) : UNLIT,
      this.trialView?.hunterVisibility,
      this.trialView?.hunterPose,
    );
    litMaze?.setTorch(this.actorView.torch());
    litMaze?.setEnemyLights(this.actorView.enemyLights());
    litMaze?.update();
    if (litMaze) {
      this.particleView?.update(
        delta,
        (at) => litMaze.lightAt(at),
        (at) => litMaze.glowAt(at),
      );
    }
    this.lavaView.update(this.time.now);
    // Inside the DEV check so a production build doesn't build the text every frame (or contain it).
    if (import.meta.env.DEV) this.showReadout(mazeReadout(this.sim, this.run));
  }

  /**
   * Before the maze shows: waits for its art and setup (working on the setup if it is this scene's
   * own), then builds the scene behind the cover a few jobs a frame (startSetUp()), then takes the
   * cover away. True from the frame the maze shows, which then runs as any other.
   */
  private stepTowardsStart(): boolean {
    if (this.setUp) {
      // Done is checked before running more, so the HUD launched by the last job has been made (at
      // the start of this frame) by the time the cover goes: the maze and the HUD appear together.
      if (!this.setUp.done) {
        this.setUp.runFor(MAZE_PREP_BUDGET_MS);
        return false;
      }
      this.reveal();
      return true;
    }
    if (this.readyToBegin()) {
      this.loadingText?.destroy();
      this.startSetUp();
    } else {
      // The art is here: work on the setup until it is done (the screen stays as it is).
      if (this.assets.mazeArtSettled(this.maze.id, this.maze.layout)) this.loadingText?.destroy();
      this.prep?.step(MAZE_PREP_BUDGET_MS);
    }
    return false;
  }

  /**
   * Builds the maze (the art is ready, or has failed: then placeholder blocks) behind a black cover, a
   * few jobs a frame (phase 7). Made in one frame, the game objects, the particles' first images, the
   * HUD and the music made the maze's first frame 13–22 ms long (measured on a visible tab), a
   * dropped frame as the maze appeared. The ladder and the intro end on black, so the cover only
   * holds that black for a few more frames, and the first frame the player sees is an ordinary one.
   * The rules' clock starts when the cover goes (reveal()).
   */
  private startSetUp(): void {
    this.cover = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000).setOrigin(0).setDepth(COVER_DEPTH);
    const maze = this.maze;
    const { environment, enemyType } = caveFor(maze);
    const layout = layoutFor(maze.grid);
    let prepared: PreparedMaze | null = null;
    this.setUp = slicedWork([
      () => {
        // Maze 6 brings the final trial's rules (Lava Rush or a challenge); mazes 1–5 have none.
        this.trial = finalTrial(this.run, challengeById);
        // The played layout's grid: its shortest path and par are the ones the clear is judged on.
        this.sim = createMazeSim(maze, enemyType, currentMazeSeed(this.run), this.hunters, this.trial?.rules ?? null);
        this.lastSteps = 0;
        this.lastSecondsShown = secondsLeft(this.sim);
      },
      () => {
        // The setup is done by now (readyToBegin()); finish() only hands over what it made.
        prepared = this.prep && this.assets.mazeArtState(maze.id, maze.layout) === 'ready' ? this.prep.finish() : null;
        if (prepared) {
          this.litMaze = createLitMaze(this, maze.grid, layout, prepared, this.darkMode());
          return;
        }
        // The fallback looks like an art bug, so say why (dev only: inside the check, so a
        // production build doesn't contain the message).
        if (import.meta.env.DEV) {
          const files = this.assets.failedMazeFiles(maze.id, maze.layout);
          console.warn(
            `[WyrmGaze dev] ${maze.id}: maze art failed to load ${MAZE_ART_TRIES} times in a row ` +
              `(last try: ${files.length > 0 ? files.join(', ') : 'no file named'}), ` +
              'so it is drawn with the placeholder blocks. Is the dev server running?',
          );
        }
        drawPlaceholderMaze(this, maze, environment, layout);
      },
      () => {
        this.lavaView = createLavaView(this, maze.grid, layout);
        // Before the actors, so they walk over the runes and the seal; the trial's overlays (the
        // beam, the digits, the red edge) have their own depth, above them.
        if (this.trial) {
          this.trialView = createTrialView(this, this.trial, this.sim, layout, this.litMaze, { frame: PLAY_AREA, sound: true });
        }
      },
      () => {
        this.actorView = createActorView(this, this.sim, layout);
      },
      () => {
        // Lit like the maze, so only with the lit maze (not over placeholder blocks or on Canvas). The
        // particles were made and prewarmed with the setup; drawn once now, so their images are made
        // behind the cover too.
        const litMaze = this.litMaze;
        if (litMaze?.lit && prepared?.particles) {
          this.particleView = createParticleView(this, { system: prepared.particles, layout });
          this.particleView.update(
            0,
            (at) => litMaze.lightAt(at),
            (at) => litMaze.glowAt(at),
          );
        }
        // Above the actors and particles (and anything later at depth 0), below the trials' overlays.
        addVignette(this, PLAY_AREA, TRIAL_OVERLAY_DEPTH - 1);
      },
      () => {
        this.movement = createMovementInput(this);
        // Filters (bloom) need WebGL.
        if (this.renderer.type === Phaser.WEBGL) Phaser.Actions.AddEffectBloom(this.cameras.main, MAZE_BLOOM);
        // The cave's music (it carries on through the Verdict screen) and its ambience (only in here).
        this.assets.music.play(musicKey(environment.audioKey));
        this.assets.ambience.play(ambienceKey(environment.audioKey));
        this.footsteps = this.assets.footstepSurfaces(environment.audioKey);
        enableMuteKey(this);
        // The dev readout sits on the maze's bottom wall row (the frame time on the top one: reveal()).
        this.setUpDebugKeys(layout.top + (maze.grid.height - 1) * TILE_SIZE + 4);
        this.listenToTheGame();
      },
      () => {
        const hudData: HudSceneData = { mazeNumber: mazeNumber(this.run), caveName: maze.name, sim: this.sim, trial: this.trial };
        this.scene.launch(SceneKey.Hud, hudData);
      },
    ]);
  }

  /** The maze shows and its clock starts (startSetUp() has run every job). */
  private reveal(): void {
    this.cover?.destroy();
    this.cover = null;
    this.started = true;
    // Only now, so the pause menu never opens over the cover.
    onAction(this, 'pause', () => this.openPause());
    if (this.maze.layout === 'open') this.showOpenLayoutCue();
    // Dev only: its counts start with the maze shown, not with the frames behind the cover.
    showFrameTime(this, GAME_WIDTH - 4, layoutFor(this.maze.grid).top + 1);
  }

  /**
   * The open Forge: "The pits have cooled. New paths are open." in the middle of the play area for
   * about 2 s (fade in, hold, fade out), over the actors. On the scene's clock, so a pause holds it.
   */
  private showOpenLayoutCue(): void {
    const cue = addText(this, PLAY_AREA.x + PLAY_AREA.width / 2, PLAY_AREA.y + PLAY_AREA.height / 2, OPEN_LAYOUT_CUE, 'outline', COLORS.highlight)
      .setOrigin(0.5)
      .setDepth(TRIAL_OVERLAY_DEPTH)
      .setAlpha(0);
    this.tweens.add({
      targets: cue,
      alpha: 1,
      duration: OPEN_LAYOUT_CUE_FADE_MS,
      hold: OPEN_LAYOUT_CUE_HOLD_MS,
      yoyo: true,
      onComplete: () => cue.destroy(),
    });
  }

  /** Lights Out's darkness settings for the lit maze; null for every other maze. */
  private darkMode(): DarkMode | null {
    if (this.trial?.kind !== 'lights-out') return null;
    const { ambient, exitGlowTiles } = this.trial.rules.params;
    return { exit: this.maze.exit, ambient, exitGlowTiles };
  }

  private handleEvents(events: readonly SimEvent[]): void {
    // Several hunters can shout, or burn, in the same tick: one sound is enough
    // (Lava Rush burns every hunter at once).
    let shoutPlayed = false;
    let burnPlayed = false;
    for (const event of events) {
      switch (event.type) {
        case 'bumped':
          playSfx(this, SFX.wallBump);
          break;
        case 'shout':
          if (!shoutPlayed) playSfx(this, alertSfx(this.sim.enemyType.spriteKey));
          shoutPlayed = true;
          this.actorView.showShout(event.at);
          break;
        case 'lavaStarted':
          this.lavaStarted();
          break;
        case 'lavaSpread':
          // One sound per ring, not per tile.
          playLavaSpread(this);
          this.addLava(event.tiles);
          break;
        case 'hunterBurned':
          if (!burnPlayed) playSfx(this, SFX.enemyBurn);
          burnPlayed = true;
          this.actorView.showBurn(event.hunterId);
          this.burnParticles(event.hunterId);
          break;
        case 'heartLost':
          playSfx(this, SFX.heartLost);
          shakeCamera(this, 150, 0.01);
          // Back at the entry (unless that was the last heart, or the respawn found only lava).
          if (event.heartsLeft > 0) {
            this.time.delayedCall(RESPAWN_SOUND_DELAY_MS, () => {
              if (!this.ending) playSfx(this, SFX.respawn);
            });
          }
          break;
        case 'cleared':
          playSfx(this, SFX.mazeClear);
          flashCamera(this, 250, 0xffffff);
          this.finish(() => this.clearMaze(this.sim.hero.steps));
          break;
        case 'burned':
          playSfx(this, SFX.deathLava);
          flashCamera(this, 400, 0xff781e);
          this.finish(() => this.endRun('burned'));
          break;
        case 'caught':
          // The last heart's sound has just played (heartLost comes first).
          flashCamera(this, 400, 0xc81e32);
          this.finish(() => this.endRun('caught'));
          break;
      }
    }
  }

  /** The timer ran out: the roar, the vents, the panic (faster music, quieter ambience), the flow loop. */
  private lavaStarted(): void {
    playSfx(this, SFX.timeUp);
    playSfx(this, SFX.ventsOpen);
    this.assets.music.setRate(PANIC_MUSIC_RATE);
    this.assets.ambience.setLevel(PANIC_AMBIENCE_LEVEL);
    this.lavaLoop = startLoop(this, SFX.lavaFlow);
    shakeCamera(this, 300, 0.004);
    const grid = this.sim.maze.grid;
    const vents: Point[] = [];
    this.sim.lava.tiles.forEach((isLava, index) => {
      if (isLava) vents.push(pointAt(grid, index));
    });
    this.addLava(vents);
  }

  private addLava(tiles: readonly Point[]): void {
    this.lavaView.addTiles(tiles);
    this.litMaze?.addLava(tiles);
    this.particleView?.addLava(tiles);
  }

  /** A burning hunter's sparks and smoke, from the tile it stood on. */
  private burnParticles(hunterId: string): void {
    const hunter = this.sim.hunters.find((candidate) => candidate.id === hunterId);
    if (hunter) this.particleView?.burn(currentTile(hunter));
  }

  /**
   * Sounds that follow the rules' state rather than an event: a footstep for each step counted
   * (water tiles splash), and a tick each second for the timer's last ten. (In Lava Rush the
   * countdown view ticks its own 5-4-3-2-1, in the maze and in the card's demo alike: there the
   * timer stands at 5 s while the hero studies, so it never ticks over into "5".)
   */
  private playStateSounds(): void {
    const hero = this.sim.hero;
    if (hero.steps > this.lastSteps && this.footsteps) {
      // A step is counted as it starts, so `to` is the tile being stepped onto.
      const onWater = tileAt(this.sim.maze.grid, hero.to) === 'water';
      playStep(this, onWater ? this.footsteps.water : this.footsteps.land);
    }
    this.lastSteps = hero.steps;

    const shown = secondsLeft(this.sim);
    const ticking = shown >= 1 && shown <= TICKING_FROM_SECONDS && !this.sim.lava.started && this.trial?.kind !== 'lavaRush';
    if (shown !== this.lastSecondsShown && ticking) playSfx(this, SFX.timerTick);
    this.lastSecondsShown = shown;
  }

  /** Stops the rules and shows the next screen after a short pause. */
  private finish(next: () => void): void {
    this.ending = true;
    this.time.delayedCall(END_DELAY_MS, next);
  }

  /**
   * Dev keys 1–3 clear the maze at once as if it took a set number of steps,
   * so a whole run can be tested without pacing exact step counts.
   */
  private setUpDebugKeys(readoutY: number): void {
    const steps = devClearSteps(this.sim.scoring.shortestPath);
    showDebugHint(this, 38, '1 clear +3  2 clear 0  3 clear -1  4 lava in 5 s');
    this.showReadout = createDebugReadout(this, 12, readoutY);
    const unlessEnding = (action: () => void) => (): void => {
      if (!this.ending) action();
    };
    onDebugKey(this, 'ONE', unlessEnding(() => this.clearMaze(steps.perfect, true)));
    onDebugKey(this, 'TWO', unlessEnding(() => this.clearMaze(steps.atPar, true)));
    onDebugKey(this, 'THREE', unlessEnding(() => this.clearMaze(steps.tooMany, true)));
    onDebugKey(this, 'FOUR', () => setTimeLeft(this.sim, 5));
  }

  /**
   * Game-wide events. Their emitters outlive this scene, so every listener is
   * removed when the scene shuts down. Sounds belong to the game too, so the
   * maze's own (the lava loop, the ambience, the panic) end here as well.
   */
  private listenToTheGame(): void {
    // Hiding the browser tab pauses the game.
    const onHidden = (): void => this.openPause();
    // Keys released while the window has no focus, or while paused, never send
    // a "key up" here, so forget every held key rather than walk on forever.
    const forgetKeys = (): void => this.movement.clear();
    // Paused: the lava and the cave's ambience stop; the music plays on.
    const onPause = (): void => {
      this.lavaLoop?.pause();
      this.assets.ambience.pause();
    };
    const onResume = (): void => {
      forgetKeys();
      this.lavaLoop?.resume();
      this.assets.ambience.resume();
    };

    this.game.events.on(Phaser.Core.Events.HIDDEN, onHidden);
    this.game.events.on(Phaser.Core.Events.BLUR, forgetKeys);
    this.events.on(Phaser.Scenes.Events.PAUSE, onPause);
    this.events.on(Phaser.Scenes.Events.RESUME, onResume);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(Phaser.Core.Events.HIDDEN, onHidden);
      this.game.events.off(Phaser.Core.Events.BLUR, forgetKeys);
      this.events.off(Phaser.Scenes.Events.PAUSE, onPause);
      this.events.off(Phaser.Scenes.Events.RESUME, onResume);
      this.lavaLoop?.stop();
      this.lavaLoop?.destroy();
      this.lavaLoop = null;
      this.assets.ambience.stop();
      this.assets.ambience.setLevel(1);
      this.assets.music.setRate(1);
      // (The lit maze is freed with its setup: create().)
      // The HUD belongs to the maze, so it closes with it.
      this.scene.stop(SceneKey.Hud);
    });
  }

  private openPause(): void {
    // Already paused (e.g. the tab is hidden while the pause menu is open).
    if (this.scene.isPaused()) return;
    this.scene.pause();
    this.scene.launch(SceneKey.Pause);
  }

  /** Records the clear in the run and goes where it leads (CLAUDE.md, "Run structure"). */
  private clearMaze(steps: number, viaDevKey = false): void {
    this.ending = true;
    const maze = this.sim.maze;
    const nextId = nextMazeId(this.run);
    const nextBase = nextId === null ? null : mazeById(nextId).baseEnemyCount;
    // sim.scoring: the maze's shortest and par, or Sealed Gate's through its runes.
    const { shortestPath, par } = this.sim.scoring;
    const cleared = { mazeId: maze.id, name: maze.name, shortestPath, par, steps, layout: maze.layout };
    const { run, verdict, modifierChange } = recordClear(this.run, cleared, nextBase);

    // Each dev line is built inside an `import.meta.env.DEV` check, so production builds
    // contain neither the text nor the readout functions.
    switch (afterClear(run)) {
      case 'verdict': {
        if (verdict === null || nextBase === null) throw new Error('mazes 1–4 always get a verdict');
        const data: VerdictSceneData = { run, verdict, modifierChange };
        if (import.meta.env.DEV) {
          const after = verdictReadout(verdict, run.modifier, huntersFor(nextBase, run.modifier));
          data.devLine = clearDevLine(this.sim, this.run, steps, viaDevKey, after);
        }
        this.scene.start(SceneKey.Verdict, data);
        break;
      }
      case 'judgement': {
        const data: JudgementSceneData = { run };
        if (import.meta.env.DEV) data.devLine = clearDevLine(this.sim, this.run, steps, viaDevKey, judgementReadout(run));
        this.scene.start(SceneKey.Judgement, data);
        break;
      }
      case 'chapterComplete': {
        const data: ChapterCompleteSceneData = { run };
        if (import.meta.env.DEV) data.devLine = clearDevLine(this.sim, this.run, steps, viaDevKey, '');
        this.scene.start(SceneKey.ChapterComplete, data);
        break;
      }
    }
  }

  private endRun(cause: DeathCause): void {
    const maze = this.sim.maze;
    const data: GameOverSceneData = {
      run: this.run,
      death: {
        mazeNumber: mazeNumber(this.run),
        name: maze.name,
        shortestPath: this.sim.scoring.shortestPath,
        par: this.sim.scoring.par,
        steps: this.sim.hero.steps,
        cause,
      },
      devLine: import.meta.env.DEV ? attemptReadout(cause, this.sim, this.run) : undefined,
    };
    this.scene.start(SceneKey.GameOver, data);
  }
}

/**
 * The dev playtest line after a clear: this attempt (with `run` as it was
 * while the maze was played), then what it led to. Only called in dev builds;
 * a plain function, not a method, so a production build drops it entirely.
 */
function clearDevLine(sim: MazeSim, run: RunState, steps: number, viaDevKey: boolean, after: string): string {
  const parts = [attemptReadout('cleared', sim, run, steps), after, viaDevKey ? '(dev key)' : ''];
  return parts.filter((part) => part !== '').join('  ');
}
