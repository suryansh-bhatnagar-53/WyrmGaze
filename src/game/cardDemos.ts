/**
 * The cards' looping demos (Suryansh's D1): each card runs a small 15 × 7 maze from
 * src/data/demos/ under the trial's real rules, with a fixed seed and the autopilot
 * (core/autopilot.ts) walking the hero, so the demo shows its rule the same way every time.
 * CardDemoScene draws a run with the real views; Replay starts it again.
 *
 * No Phaser: tests/game/cardDemos.test.ts runs every demo to its end and checks that it really
 * shows its rule (the hatchlings bowing mid-chase and rising, a drake stepping into the torch
 * light, the gate opening, the lava losing the race).
 *
 * Where a demo differs from the trial in the Antechamber, it is said below (DEMO_HUNTER_SIGHT,
 * DEMO_GAZE_SIGHT, the Gaze drakes' wake-up, DEMO_GAZE_SHUT_MS, DEMO_LAVA_RUSH_HESITATE_TICKS,
 * DEMO_RUNE_PLACEMENT): a 15 × 7 maze is too small for some of the real numbers.
 */
import { autopilotInput, createAutopilot, routeThrough, type Autopilot } from '../core/autopilot';
import { challengeParam, type ChallengeDef } from '../core/challenge';
import { riseAndChase, type EnemyType } from '../core/enemy';
import type { Point } from '../core/grid';
import { isOpenTile, type Maze } from '../core/maze';
import { createMazeSim, isInSafeZone, tick, type MazeSim, type SimEvent } from '../core/mazeSim';
import { currentTile } from '../core/mover';
import { NO_INPUT, type MoveInput } from '../core/player';
import type { ChallengeId } from '../core/runShape';
import { challengeTrial, sealedGateParamsOf, type FinalTrial } from '../core/trials/finalTrial';
import { LAVA_RUSH_STUDY_TICK, createLavaRush } from '../core/trials/lavaRush';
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
  /** How far the drakes see (their detect radius): DEMO_HUNTER_SIGHT, or The Gaze's DEMO_GAZE_SIGHT. */
  readonly sight: number;
  /** True: the drakes doze where they stand (DOZING_STEP_MS) until something sets them chasing. */
  readonly dozing: boolean;
  /** True: the dozing drakes wake and chase as the hero walks out of the entry's safe zone (The Gaze). */
  readonly wakeAsHeroLeavesSafeZone: boolean;
  /** The tick the hero sets off (a moment to look first). */
  readonly startTick: number;
  /** Tiles the hero walks through on the way to the exit. */
  readonly via: readonly Point[];
}

/**
 * Demo drakes see nothing (detect radius 0, so they only "see" a hero on their own tile). In a
 * 15 × 7 maze a drake's real 7 steps covers almost every tile, so they would chase at once and the
 * script could never show its rule. In Lava Rush they burn anyway.
 */
export const DEMO_HUNTER_SIGHT = 0;
/**
 * The Gaze's drakes see the whole demo maze once awake, so the chase never ends by the lose rule
 * (more than sight + 3 steps away for 2 s) as the hero pulls away. Dozing, they never look: the
 * demo wakes them as the hero walks out of the safe zone, as if they heard it (it can't be seen
 * inside the safe zone anyway).
 */
export const DEMO_GAZE_SIGHT = 20;
/** A dozing drake's wander step: an hour a tile, so it stays put. Chasing, it runs at its own speed. */
export const DOZING_STEP_MS = 60 * 60 * 1000;

/**
 * Nothing may catch the scripted hero, or the demo would stop showing its rule. In a 15 × 7 maze
 * a wandering drake soon walks into it, so each demo keeps its drakes away with the real rules:
 * - The Gaze: they doze in a side pocket until the hero walks out of the safe zone, then chase it
 *   along a long winding corridor. Slower than the hero, they never catch up, and they bow each
 *   time the eyes open; after the hero's mistake they rise and charge, and the demo starts again
 *   before they arrive.
 * - Lights Out: they wander in a wing that joins the maze only through the entry's safe zone,
 *   which hunters never enter, so they pass in and out of the torch light but can't leave.
 * - Sealed Gate: no drakes; the demo is about the runes.
 * - Lava Rush: they burn at 0.3 s, as in the Antechamber.
 * (Lava Rush's study line, "MOVE WHEN READY 0:15", is the HUD's in the maze; CardDemoScene draws it
 * on the demo maze's top wall row.)
 */
export const CARD_DEMOS: Readonly<Record<CardTrial, CardDemo>> = {
  // The hero waits at the entry a moment, so the chase starts just in time for the first opening.
  'the-gaze': {
    mazeId: 'demo-the-gaze',
    seed: 1,
    hunters: 2,
    sight: DEMO_GAZE_SIGHT,
    dozing: true,
    wakeAsHeroLeavesSafeZone: true,
    startTick: 40,
    via: [],
  },
  // The hero stands still in the dark for a moment, so a drake can be seen stepping into its light.
  'lights-out': {
    mazeId: 'demo-lights-out',
    seed: 1,
    hunters: 2,
    sight: DEMO_HUNTER_SIGHT,
    dozing: false,
    wakeAsHeroLeavesSafeZone: false,
    startTick: msToTicks(2500),
    via: [],
  },
  'sealed-gate': {
    mazeId: 'demo-sealed-gate',
    seed: 1,
    hunters: 0,
    sight: DEMO_HUNTER_SIGHT,
    dozing: false,
    wakeAsHeroLeavesSafeZone: false,
    startTick: 12,
    via: [],
  },
  // The hero studies the cave for 2 s, then its first step starts the countdown; it hesitates a
  // second (DEMO_LAVA_RUSH_HESITATE_TICKS), so the lava is seen chasing it out.
  lavaRush: {
    mazeId: 'demo-lava-rush',
    seed: 1,
    hunters: 2,
    sight: DEMO_HUNTER_SIGHT,
    dozing: false,
    wakeAsHeroLeavesSafeZone: false,
    startTick: LAVA_RUSH_STUDY_TICK + msToTicks(2000),
    via: [],
  },
};

/**
 * The Gaze's demo takes the real warning (1 s) and opening (2 s) from challenges.json and shortens
 * only the time the eyes stay shut: 1.5 s instead of 7 s, before the first warning and between
 * openings alike. So the card shows the real rhythm. The hero walks while the eyes are shut or
 * warning (the drakes are chasing it: stopping would let them close in) and stands still while
 * they are open, then makes its mistake half a second into the second opening, 3 steps short of
 * the exit (the route is 34 steps).
 */
export const DEMO_GAZE_SHUT_MS = 1500;
/** How long into the second opening The Gaze's hero stands still before its mistake. */
export const DEMO_GAZE_MISTAKE_TICKS = msToTicks(500);

/**
 * Lava Rush's hero stops this long after its first step (which starts the countdown) before it
 * runs. The demo maze's walk (36 steps, about 5 s) is as long as the countdown, so a hero running
 * from its first step would reach the exit just as the vents open, and the lava would never be
 * seen chasing it. In the Antechamber the shortest walk is longer, so there it is a race anyway.
 */
export const DEMO_LAVA_RUSH_HESITATE_TICKS = msToTicks(1200);

/**
 * Sealed Gate's demo places its runes with the real code, but 12 steps from S, X and each other
 * doesn't fit a 15 × 7 maze: here 4 steps apart, adding 6 to 40 steps to the walk.
 */
export const DEMO_RUNE_PLACEMENT = { minRuneDistance: 4, minDetour: 6, maxDetour: 40 } as const;

/** Every demo maze is 15 × 7 tiles (240 × 112 px), the box the card leaves for it. */
export const DEMO_GRID = { width: 15, height: 7 } as const;

/** Once the maze ends (cleared), the demo holds the last moment for 1 s, then starts again. */
export const HOLD_AFTER_END_TICKS = msToTicks(1000);
/**
 * The Gaze: after the hero is seen, 1 s of the drakes charging (as long as the red edge's pulse),
 * then it starts again. The chase leaves them only about 8 steps behind, and they cover that in
 * about 1.4 s, so 1.5 s would let them catch the hero.
 */
export const HOLD_AFTER_SPOTTED_TICKS = msToTicks(1000);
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
  /** The Gaze: the dozing drakes have been woken (the hero left the safe zone). */
  woken: boolean;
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
    detectRadius: demo.sight,
    wanderStepMs: demo.dozing ? DOZING_STEP_MS : drake.wanderStepMs,
  };
  const sim = createMazeSim(maze, hunterType, demo.seed, demo.hunters, trial.rules);
  const stops = trial.kind === 'sealed-gate' ? runeStops(sim, trial.rules) : demo.via;
  const route = routeThrough(maze.grid, [maze.start, ...stops, maze.exit], (point) => isOpenTile(maze.grid, point));
  return { trial, demo, sim, pilot: createAutopilot(route), ticks: 0, endTick: null, woken: false };
}

/** One tick of the demo: the script's keys, then the rules. Returns the tick's events. */
export function demoTick(run: DemoRun): SimEvent[] {
  run.ticks += 1;
  const events = run.sim.status === 'playing' ? tick(run.sim, demoInput(run)) : [];
  wakeDrakes(run);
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
 * The Gaze's cue: the dozing drakes wake as the hero walks out of the entry's safe zone, and all
 * chase it (enemy.ts riseAndChase(), the same call The Gaze makes when it sees the hero move). A
 * demo's own step, not a rule: dozing drakes never look for the hero (DEMO_GAZE_SIGHT).
 */
function wakeDrakes(run: DemoRun): void {
  if (!run.demo.wakeAsHeroLeavesSafeZone || run.woken) return;
  const heroTile = currentTile(run.sim.hero);
  if (isInSafeZone(run.sim.maze, heroTile)) return;
  riseAndChase(run.sim.hunters, heroTile);
  run.woken = true;
}

/**
 * The Gaze's script: the hero walks while the eyes are shut or warning (the drakes are chasing it)
 * and starts no step while they are open, so the drakes bow mid-chase while it stands. Half a
 * second into the second opening it takes a step: seen, the drakes rise and charge, and the hero
 * stands where it was caught out. (`gaze.phase` is still the last tick's when this tick's step
 * would start: exactly what The Gaze checks.) Lava Rush's hero stops for a second after the first
 * step that starts the countdown (DEMO_LAVA_RUSH_HESITATE_TICKS). Every other demo just walks.
 */
function mayStartStep(run: DemoRun): boolean {
  if (run.trial.kind === 'lavaRush') {
    const { countdownStartTick } = run.trial.rules;
    return countdownStartTick === null || run.sim.elapsedTicks >= countdownStartTick + DEMO_LAVA_RUSH_HESITATE_TICKS;
  }
  if (run.trial.kind !== 'the-gaze') return true;
  const gaze = run.trial.rules;
  if (gaze.phase !== 'open') return true;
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
