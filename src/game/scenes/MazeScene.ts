import Phaser from 'phaser';
import { createMazeSim, setTimeLeft, tick, type MazeSim, type SimEvent } from '../../core/mazeSim';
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
import { TICK_MS } from '../../core/tuning';
import { playBeep } from '../audio/beeps';
import { enableMuteKey } from '../audio/mute';
import { caveFor, mazeById } from '../content';
import { TILE_SIZE } from '../display';
import { onAction } from '../input/actions';
import { createDebugReadout, onDebugKey, showDebugHint } from '../input/debugKeys';
import { createMovementInput, type MovementInput } from '../input/movementInput';
import { createActorView, type ActorView } from '../render/actorView';
import { createMazeView, layoutFor, type MazeView } from '../render/mazeView';
import { SceneKey } from '../sceneKeys';
import type { ChapterCompleteSceneData } from './ChapterCompleteScene';
import type { GameOverSceneData } from './GameOverScene';
import type { HudSceneData } from './HudScene';
import type { JudgementSceneData } from './JudgementScene';
import type { VerdictSceneData } from './VerdictScene';

export interface MazeSceneData {
  /** The run so far; the maze to play is the next one in its order. */
  run: RunState;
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
 * Which maze, how many hunters and where a clear leads come from the run
 * (core/run.ts).
 */
export class MazeScene extends Phaser.Scene {
  // Set in init() and create(), which Phaser always runs before update().
  private run!: RunState;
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
    this.run = data.run;
    this.accumulatorMs = 0;
    this.ending = false;
  }

  create(): void {
    const maze = mazeById(currentMazeId(this.run));
    const { environment, enemyType } = caveFor(maze);
    const hunters = huntersFor(maze.baseEnemyCount, this.run.modifier);
    this.sim = createMazeSim(maze, enemyType, currentMazeSeed(this.run), hunters);

    const layout = layoutFor(maze.grid);
    this.mazeView = createMazeView(this, maze, environment, layout);
    this.actorView = createActorView(this, this.sim, layout);
    this.movement = createMovementInput(this);

    const hudData: HudSceneData = { mazeNumber: mazeNumber(this.run), caveName: maze.name, sim: this.sim };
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
    if (import.meta.env.DEV) this.showReadout(mazeReadout(this.sim, this.run));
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
          this.finish(() => this.clearMaze(this.sim.hero.steps));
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

  /**
   * Dev keys 1–3 clear the maze at once as if it took a set number of steps,
   * so a whole run can be tested without pacing exact step counts.
   */
  private setUpDebugKeys(readoutY: number): void {
    const steps = devClearSteps(this.sim.maze.shortestPath);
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

  /** Records the clear in the run and goes where it leads (CLAUDE.md, "Run structure"). */
  private clearMaze(steps: number, viaDevKey = false): void {
    this.ending = true;
    const maze = this.sim.maze;
    const nextId = nextMazeId(this.run);
    const nextBase = nextId === null ? null : mazeById(nextId).baseEnemyCount;
    const cleared = { mazeId: maze.id, name: maze.name, shortestPath: maze.shortestPath, par: maze.par, steps };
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
        shortestPath: maze.shortestPath,
        par: maze.par,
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
