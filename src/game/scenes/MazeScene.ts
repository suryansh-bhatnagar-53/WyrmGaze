import Phaser from 'phaser';
import enemies from '../../data/enemies.json';
import environments from '../../data/environments.json';
import mossyEntrance from '../../data/mazes/mossy-entrance.json';
import { findById, loadMaze } from '../../core/maze';
import { createMazeSim, setTimeLeft, tick, type MazeSim, type SimEvent } from '../../core/mazeSim';
import { attemptReadout, mazeReadout, type AttemptResult } from '../../core/readout';
import { FORGE_MAZE_NUMBER, type DeathCause, type FinalTrialMode } from '../../core/runShape';
import { TICK_MS } from '../../core/tuning';
import { playBeep } from '../audio/beeps';
import { enableMuteKey } from '../audio/mute';
import { TILE_SIZE } from '../display';
import { onAction } from '../input/actions';
import { createDebugReadout, onDebugKey, showDebugHint, type DevLineData } from '../input/debugKeys';
import { createMovementInput, type MovementInput } from '../input/movementInput';
import { createActorView, type ActorView } from '../render/actorView';
import { createMazeView, layoutFor, type MazeView } from '../render/mazeView';
import { SceneKey } from '../sceneKeys';
import type { GameOverSceneData } from './GameOverScene';
import type { HudSceneData } from './HudScene';
import type { VerdictSceneData } from './VerdictScene';

export interface MazeSceneData {
  /** 1–6 within the run. */
  mazeNumber: number;
  /** Only for maze 6: how the Wyrm set up the final trial. */
  finalTrial?: FinalTrialMode;
}

/**
 * Never run more than this much game time in one frame. After a long stall
 * (a slow frame, a debugger pause) the maze slows down for a moment instead of
 * jumping ahead several steps the player never saw.
 */
const MAX_CATCH_UP_MS = 100;
/** How long the result stays on screen before the next one. */
const END_DELAY_MS = 900;

/**
 * One maze. The rules live in core/mazeSim.ts; this scene only feeds them
 * input, runs them at a fixed 60 ticks a second, draws the result and plays
 * beeps for the events they report. The HUD is a separate scene on top.
 */
export class MazeScene extends Phaser.Scene {
  private mazeNumber = 1;
  private finalTrial: FinalTrialMode | undefined;
  // Set in create(), which Phaser always runs before update().
  private sim!: MazeSim;
  private movement!: MovementInput;
  private mazeView!: MazeView;
  private actorView!: ActorView;
  private showReadout: (text: string) => void = () => undefined;
  /** Real time not yet turned into ticks. */
  private accumulatorMs = 0;
  /** True once the maze is decided and the next screen is on its way. */
  private ending = false;

  constructor() {
    super(SceneKey.Maze);
  }

  init(data: MazeSceneData): void {
    this.mazeNumber = data.mazeNumber;
    this.finalTrial = data.finalTrial;
    this.accumulatorMs = 0;
    this.ending = false;
  }

  create(): void {
    // Milestone 1: every maze number plays Mossy Entrance. The run picks real caves in Milestone 2.
    const maze = loadMaze(mossyEntrance);
    const environment = findById(environments, maze.environmentId, 'environment');
    const enemyType = findById(enemies, environment.enemyTypeId, 'enemy type');
    this.sim = createMazeSim(maze, enemyType, chooseSeed(), maze.baseEnemyCount);

    const layout = layoutFor(maze.grid);
    this.mazeView = createMazeView(this, maze, environment, layout);
    this.actorView = createActorView(this, this.sim, layout);
    this.movement = createMovementInput(this);

    const hudData: HudSceneData = { mazeNumber: this.mazeNumber, caveName: maze.name, sim: this.sim };
    this.scene.launch(SceneKey.Hud, hudData);

    onAction(this, 'pause', () => this.openPause());
    enableMuteKey(this);
    // The dev readout sits on the maze's bottom wall row.
    this.setUpDebugKeys(layout.top + (maze.grid.height - 1) * TILE_SIZE + 4);
    this.listenToTheGame();
  }

  override update(_time: number, delta: number): void {
    if (!this.ending) {
      // The fixed time step: however fast the screen refreshes, the rules
      // always advance in steps of exactly 1/60 s.
      this.accumulatorMs += Math.min(delta, MAX_CATCH_UP_MS);
      while (this.accumulatorMs >= TICK_MS && !this.ending) {
        this.accumulatorMs -= TICK_MS;
        this.handleEvents(tick(this.sim, this.movement.next()));
      }
    }
    this.actorView.update(this.sim);
    // Inside the DEV check so a production build doesn't build the text every frame (or contain it).
    if (import.meta.env.DEV) this.showReadout(mazeReadout(this.sim, this.finalTrial));
  }

  private handleEvents(events: readonly SimEvent[]): void {
    for (const event of events) {
      switch (event.type) {
        case 'shout':
          playBeep(this, 'alert');
          this.actorView.showShout(event.at);
          break;
        case 'lavaStarted':
          playBeep(this, 'lava');
          this.cameras.main.shake(300, 0.004);
          this.mazeView.drawLava(this.sim.lava);
          break;
        case 'lavaSpread':
          this.mazeView.drawLava(this.sim.lava);
          break;
        case 'hunterBurned':
          playBeep(this, 'hunterBurned');
          this.actorView.showBurn(event.hunterId);
          break;
        case 'heartLost':
          // The last heart gets the death sound instead (the 'caught' event follows).
          if (event.heartsLeft > 0) playBeep(this, 'heartLost');
          this.cameras.main.shake(150, 0.01);
          break;
        case 'cleared':
          playBeep(this, 'cleared');
          this.cameras.main.flash(250, 255, 255, 255);
          this.finish(() => this.clearMaze());
          break;
        case 'burned':
          playBeep(this, 'death');
          this.cameras.main.flash(400, 255, 120, 30);
          this.finish(() => this.endRun('burned'));
          break;
        case 'caught':
          playBeep(this, 'death');
          this.cameras.main.flash(400, 200, 30, 50);
          this.finish(() => this.endRun('caught'));
          break;
      }
    }
  }

  /** Stops the rules and shows the next screen after a short pause. */
  private finish(next: () => void): void {
    this.ending = true;
    this.time.delayedCall(END_DELAY_MS, next);
  }

  private setUpDebugKeys(readoutY: number): void {
    showDebugHint(this, 38, '1 clear  2 burned  3 caught  4 lava in 5 s');
    this.showReadout = createDebugReadout(this, 12, readoutY);
    const unlessEnding = (action: () => void) => (): void => {
      if (!this.ending) action();
    };
    onDebugKey(this, 'ONE', unlessEnding(() => this.clearMaze()));
    onDebugKey(this, 'TWO', unlessEnding(() => this.endRun('burned')));
    onDebugKey(this, 'THREE', unlessEnding(() => this.endRun('caught')));
    onDebugKey(this, 'FOUR', () => setTimeLeft(this.sim, 5));
  }

  /** The end-screen playtest line, in dev builds only (undefined in production). */
  private devLine(result: AttemptResult): string | undefined {
    return import.meta.env.DEV ? attemptReadout(result, this.sim, this.finalTrial) : undefined;
  }

  /**
   * Game-wide events. Their emitters outlive this scene, so every listener is
   * removed when the scene shuts down.
   */
  private listenToTheGame(): void {
    // Hiding the browser tab pauses the game.
    const onHidden = (): void => this.openPause();
    // Keys released while the window has no focus, or while paused, never send
    // a "key up" here, so forget every held key rather than walk on forever.
    const forgetKeys = (): void => this.movement.clear();

    this.game.events.on(Phaser.Core.Events.HIDDEN, onHidden);
    this.game.events.on(Phaser.Core.Events.BLUR, forgetKeys);
    this.events.on(Phaser.Scenes.Events.RESUME, forgetKeys);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(Phaser.Core.Events.HIDDEN, onHidden);
      this.game.events.off(Phaser.Core.Events.BLUR, forgetKeys);
      this.events.off(Phaser.Scenes.Events.RESUME, forgetKeys);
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

  /**
   * Where a cleared maze leads (CLAUDE.md, "Run structure").
   * Milestone 2 moves this decision into core/ along with the real run state.
   */
  private clearMaze(): void {
    const devLine: DevLineData = { devLine: this.devLine('cleared') };
    if (this.mazeNumber < FORGE_MAZE_NUMBER) {
      const data: VerdictSceneData = { mazeNumber: this.mazeNumber, ...devLine };
      this.scene.start(SceneKey.Verdict, data);
    } else if (this.mazeNumber === FORGE_MAZE_NUMBER) {
      this.scene.start(SceneKey.Judgement, devLine);
    } else {
      this.scene.start(SceneKey.ChapterComplete, devLine);
    }
  }

  private endRun(cause: DeathCause): void {
    const data: GameOverSceneData = { cause, devLine: this.devLine(cause) };
    this.scene.start(SceneKey.GameOver, data);
  }
}

/**
 * The seed for this maze's randomness. Math.random() is fine here: only core/
 * must be repeatable, and the seed is its input. In dev builds `?seed=123` in
 * the address bar replays a seed: the hunters wander the same way until they
 * first spot the hero (after that, the hero's own moves change what they do).
 */
function chooseSeed(): number {
  if (import.meta.env.DEV) {
    const fromUrl = Number(new URLSearchParams(window.location.search).get('seed'));
    if (Number.isInteger(fromUrl) && fromUrl > 0) return fromUrl;
  }
  return Math.floor(Math.random() * 0xfffffffe) + 1;
}
