/**
 * The cards' looping demos (Suryansh's D1): each card runs a small 15 × 7 maze from
 * src/data/demos/ under the trial's real rules, with a fixed seed and the autopilot
 * (core/autopilot.ts) walking the hero, so the demo shows its rule the same way every time.
 * CardDemoScene draws a run with the real views; Replay starts it again.
 *
 * No Phaser: tests/game/cardDemos.test.ts runs every demo to its end and checks that it really
 * shows its rule (seen by the eyes, a drake stepping into the torch light, the gate opening, the
 * lava losing the race).
 *
 * Where a demo differs from the trial in the Antechamber, it is said below (DEMO_HUNTER_SIGHT,
 * DEMO_GAZE_SHUT_MS, DEMO_RUNE_PLACEMENT): a 15 × 7 maze is too small for some of the real numbers.
 */
import { autopilotInput, createAutopilot, routeThrough, type Autopilot } from '../core/autopilot';
import { challengeParam, type ChallengeDef } from '../core/challenge';
import type { EnemyType } from '../core/enemy';
import type { Point } from '../core/grid';
import { isOpenTile, type Maze } from '../core/maze';
import { createMazeSim, tick, type MazeSim, type SimEvent } from '../core/mazeSim';
import { NO_INPUT, type MoveInput } from '../core/player';
import type { ChallengeId } from '../core/runShape';
import { challengeTrial, sealedGateParamsOf, type FinalTrial } from '../core/trials/finalTrial';
import { LAVA_RUSH_COUNTDOWN_TICK, createLavaRush } from '../core/trials/lavaRush';
import { createSealedGate, type SealedGate } from '../core/trials/sealedGate';
import { createTheGaze, gazeTiming } from '../core/trials/theGaze';
import { msToTicks } from '../core/tuning';
import type { CardTrial } from './cardText';

export interface CardDemo {
  /** The demo maze: src/data/demos/<mazeId>.json, its art in public/assets/demos/. */
  readonly mazeId: string;
  /** The sim's seed: how the drakes wander (and, in Sealed Gate, which runes it picks). */
  readonly seed: number;
  readonly hunters: number;
  /** True: the drakes doze where they stand (DOZING_STEP_MS) until something sets them chasing. */
  readonly dozing: boolean;
  /** The tick the hero sets off (a moment to look first). */
  readonly startTick: number;
  /** Tiles the hero walks through on the way to the exit (The Gaze: the long way round). */
  readonly via: readonly Point[];
}

/**
 * Nothing may catch the scripted hero, or the demo would stop showing its rule. In a 15 × 7 maze
 * a wandering drake soon walks into it, so each demo keeps its drakes away with the real rules:
 * - The Gaze: they doze in the far corridor until the eyes see the hero move, then charge (the
 *   demo starts again before they arrive).
 * - Lights Out: they wander in a wing that joins the maze only through the entry's safe zone,
 *   which hunters never enter, so they pass in and out of the torch light but can't leave.
 * - Sealed Gate: no drakes; the demo is about the runes.
 * - Lava Rush: they burn at 0.3 s, as in the Antechamber.
 */
export const CARD_DEMOS: Readonly<Record<CardTrial, CardDemo>> = {
  'the-gaze': { mazeId: 'demo-the-gaze', seed: 1, hunters: 2, dozing: true, startTick: 12, via: [{ x: 3, y: 3 }] },
  // The hero stands still in the dark for a moment, so a drake can be seen stepping into its light.
  'lights-out': { mazeId: 'demo-lights-out', seed: 1, hunters: 2, dozing: false, startTick: msToTicks(2500), via: [] },
  'sealed-gate': { mazeId: 'demo-sealed-gate', seed: 1, hunters: 0, dozing: false, startTick: 12, via: [] },
  // The hero sets off a second into the countdown (at "4"), so the lava is seen chasing it out. In
  // the Antechamber the shortest walk is longer than the countdown, so there it is a race anyway.
  lavaRush: {
    mazeId: 'demo-lava-rush',
    seed: 1,
    hunters: 2,
    dozing: false,
    startTick: LAVA_RUSH_COUNTDOWN_TICK + msToTicks(1000),
    via: [],
  },
};

/**
 * Demo drakes see nothing (detect radius 0, so they only "see" a hero on their own tile). In a
 * 15 × 7 maze a drake's real 7 steps covers almost every tile, so they would chase at once and the
 * script could never show its rule. The Gaze still recruits them all, and in Lava Rush they burn.
 */
export const DEMO_HUNTER_SIGHT = 0;
/** A dozing drake's wander step: an hour a tile, so it stays put. Chasing, it runs at its own speed. */
export const DOZING_STEP_MS = 60 * 60 * 1000;

/**
 * The Gaze's demo takes the real warning (1 s) and opening (2 s) from challenges.json and shortens
 * only the time the eyes stay shut: 1.5 s instead of 7 s, before the first warning and between
 * openings alike. So the card shows the real rhythm: walk while they are shut, stop at the
 * warning, stand still while they are open. Why 1.5 s: the hero walks 1.3 s, then 1.5 s, about
 * 20 of the route's 24 steps, before its mistake in the second opening. At 2 s it would reach the
 * exit before the second opening.
 */
export const DEMO_GAZE_SHUT_MS = 1500;
/** How long into the second opening The Gaze's hero stands still before its mistake. */
export const DEMO_GAZE_MISTAKE_TICKS = msToTicks(500);

/**
 * Sealed Gate's demo places its runes with the real code, but 12 steps from S, X and each other
 * doesn't fit a 15 × 7 maze: here 4 steps apart, adding 6 to 40 steps to the walk.
 */
export const DEMO_RUNE_PLACEMENT = { minRuneDistance: 4, minDetour: 6, maxDetour: 40 } as const;

/** Every demo maze is 15 × 7 tiles (240 × 112 px), the box the card leaves for it. */
export const DEMO_GRID = { width: 15, height: 7 } as const;

/** Once the maze ends (cleared), the demo holds the last moment for 1 s, then starts again. */
export const HOLD_AFTER_END_TICKS = msToTicks(1000);
/** The Gaze: after the hero is seen, 1.5 s of the drakes coming, then it starts again. */
export const HOLD_AFTER_SPOTTED_TICKS = msToTicks(1500);
/** A demo that never makes its point (it can't: the tests run them all) still starts again after 30 s. */
export const MAX_DEMO_TICKS = msToTicks(30_000);

export interface DemoRun {
  readonly trial: FinalTrial;
  readonly demo: CardDemo;
  readonly sim: MazeSim;
  readonly pilot: Autopilot;
  /** Ticks run so far. The sim stops counting when the maze ends; this keeps going. */
  ticks: number;
  /** The tick (of `ticks`) the demo is over, once it has made its point; null until then. */
  endTick: number | null;
}

/** A fresh run of a card's demo. `maze` is the demo maze, `drake` the Antechamber's hunter type. */
export function startDemo(
  card: CardTrial,
  maze: Maze,
  drake: EnemyType,
  challengeById: (id: ChallengeId) => ChallengeDef,
): DemoRun {
  const demo = CARD_DEMOS[card];
  const trial = demoTrial(card, challengeById);
  const hunterType: EnemyType = {
    ...drake,
    detectRadius: DEMO_HUNTER_SIGHT,
    wanderStepMs: demo.dozing ? DOZING_STEP_MS : drake.wanderStepMs,
  };
  const sim = createMazeSim(maze, hunterType, demo.seed, demo.hunters, trial.rules);
  const stops = trial.kind === 'sealed-gate' ? runeStops(sim, trial.rules) : demo.via;
  const route = routeThrough(maze.grid, [maze.start, ...stops, maze.exit], (point) => isOpenTile(maze.grid, point));
  return { trial, demo, sim, pilot: createAutopilot(route), ticks: 0, endTick: null };
}

/** One tick of the demo: the script's keys, then the rules. Returns the tick's events. */
export function demoTick(run: DemoRun): SimEvent[] {
  run.ticks += 1;
  const events = run.sim.status === 'playing' ? tick(run.sim, demoInput(run)) : [];
  if (run.endTick === null) {
    const seen = run.trial.kind === 'the-gaze' && run.trial.rules.spottedTick !== null;
    // A catch never happens in a demo (the tests check), but if it did the script would be off
    // its route, so the demo would end there too.
    const caught = events.some((event) => event.type === 'heartLost');
    if (run.sim.status !== 'playing' || caught) run.endTick = run.ticks + HOLD_AFTER_END_TICKS;
    else if (seen) run.endTick = run.ticks + HOLD_AFTER_SPOTTED_TICKS;
  }
  return events;
}

/** True when the demo should start again. */
export function demoOver(run: DemoRun): boolean {
  return run.ticks >= (run.endTick ?? MAX_DEMO_TICKS);
}

/** The keys the script presses this tick: none before it sets off, or once it has made its point. */
function demoInput(run: DemoRun): MoveInput {
  if (run.sim.elapsedTicks < run.demo.startTick || run.endTick !== null) return NO_INPUT;
  return autopilotInput(run.pilot, run.sim.hero, mayStartStep(run));
}

/**
 * The Gaze's script: the hero walks while the eyes are shut and stands still from each warning
 * (as a player should), so the first opening passes safely. Half a second into the second
 * opening it takes a step: seen, every drake comes, and the hero stands where it was caught out.
 * Every other demo just walks.
 */
function mayStartStep(run: DemoRun): boolean {
  if (run.trial.kind !== 'the-gaze') return true;
  const gaze = run.trial.rules;
  if (gaze.phase === 'shut') return true;
  const { firstWarningTicks, warningTicks, cycleTicks } = gaze.timing;
  const secondOpeningTick = firstWarningTicks + cycleTicks + warningTicks;
  return run.sim.elapsedTicks >= secondOpeningTick + DEMO_GAZE_MISTAKE_TICKS;
}

/** The demo's rules: the real trial, with the demo's own numbers where it says so above. */
function demoTrial(card: CardTrial, challengeById: (id: ChallengeId) => ChallengeDef): FinalTrial {
  switch (card) {
    case 'lavaRush':
      return { kind: 'lavaRush', rules: createLavaRush() };
    case 'lights-out':
      return challengeTrial('lights-out', challengeById('lights-out'));
    case 'the-gaze': {
      const def = challengeById('the-gaze');
      const warningMs = challengeParam(def, 'warningMs');
      const openMs = challengeParam(def, 'openMs');
      // As in the maze: shut, warning, open, then round again; only "shut" is the demo's own.
      const timing = gazeTiming({
        firstWarningMs: DEMO_GAZE_SHUT_MS,
        warningMs,
        openMs,
        cycleMs: DEMO_GAZE_SHUT_MS + warningMs + openMs,
      });
      return { kind: 'the-gaze', rules: createTheGaze(timing) };
    }
    case 'sealed-gate': {
      const params = { ...sealedGateParamsOf(challengeById('sealed-gate')), ...DEMO_RUNE_PLACEMENT };
      return { kind: 'sealed-gate', rules: createSealedGate(params) };
    }
  }
}

/** Sealed Gate: the runes it placed, in the order that makes the shorter walk. */
function runeStops(sim: MazeSim, gate: SealedGate): Point[] {
  const runes = gate.runes.map((rune) => rune.at);
  const [first, second] = runes;
  if (!first || !second) return runes;
  const grid = sim.maze.grid;
  const open = (point: Point): boolean => isOpenTile(grid, point);
  const length = (stops: readonly Point[]): number => routeThrough(grid, [sim.maze.start, ...stops, sim.maze.exit], open).length;
  return length([first, second]) <= length([second, first]) ? [first, second] : [second, first];
}
