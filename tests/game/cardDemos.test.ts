import { describe, expect, it } from 'vitest';
import { distanceAt, UNREACHABLE } from '../../src/core/bfs';
import { isOpenTile } from '../../src/core/maze';
import type { SimEvent } from '../../src/core/mazeSim';
import { currentTile, drawnPosition, isMoving } from '../../src/core/mover';
import { gazeTimingOf } from '../../src/core/trials/finalTrial';
import { LAVA_RUSH_BURN_TICK, LAVA_RUSH_COUNTDOWN_TICKS } from '../../src/core/trials/lavaRush';
import { huntersInEarshot } from '../../src/core/trials/lightsOut';
import type { GazeTiming } from '../../src/core/trials/theGaze';
import { msToTicks } from '../../src/core/tuning';
import {
  CARD_DEMOS,
  DEMO_GAZE_MISTAKE_TICKS,
  DEMO_GAZE_SHUT_MS,
  DEMO_GRID,
  MAX_DEMO_TICKS,
  demoOver,
  demoTick,
  startDemo,
  type DemoRun,
} from '../../src/game/cardDemos';
import type { CardTrial } from '../../src/game/cardText';
import { allDemoMazes, allEnemyTypes, allMazes, challengeById, demoMazeById, mazePool } from '../../src/game/content';
import { hunterVisibility, lightsOutDarkness } from '../../src/game/lightsOutTimeline';
import { TORCH, softLightAt, torchPosition, wallDistanceField, type Rgb } from '../../src/game/render/light';

/** display.ts's TILE_SIZE (display.ts imports Phaser, so a Node test can't). */
const TILE_SIZE = 16;

const CARDS: readonly CardTrial[] = ['the-gaze', 'lights-out', 'sealed-gate', 'lavaRush'];

/** The Antechamber's hunters: the demos use its drakes. */
const drake = (() => {
  const type = allEnemyTypes().find((candidate) => candidate.spriteKey === 'drake');
  if (!type) throw new Error('no drake in enemies.json');
  return type;
})();

interface Recorded {
  readonly run: DemoRun;
  /** Every event, with the demo tick it happened on. */
  readonly events: readonly { readonly tick: number; readonly event: SimEvent }[];
}

/** Runs a card's demo from the start until it would start again; `each` sees it after every tick. */
function playDemo(card: CardTrial, each: (run: DemoRun, events: readonly SimEvent[]) => void = () => undefined): Recorded {
  const run = startDemo(card, demoMazeById(CARD_DEMOS[card].mazeId), drake, challengeById);
  const events: { tick: number; event: SimEvent }[] = [];
  while (!demoOver(run)) {
    const tickEvents = demoTick(run);
    for (const event of tickEvents) events.push({ tick: run.ticks, event });
    each(run, tickEvents);
  }
  return { run, events };
}

const ticksOf = (recorded: Recorded, type: SimEvent['type']): number[] =>
  recorded.events.filter(({ event }) => event.type === type).map(({ tick }) => tick);

describe('card demos: the mazes', () => {
  it('has a 15 × 7 demo maze for every card, kept out of the run pool and the maze list', () => {
    for (const card of CARDS) {
      const maze = demoMazeById(CARD_DEMOS[card].mazeId);
      expect([maze.grid.width, maze.grid.height], maze.id).toEqual([DEMO_GRID.width, DEMO_GRID.height]);
      expect(mazePool().map((entry) => entry.id)).not.toContain(maze.id);
      expect(allMazes().map((entry) => entry.id)).not.toContain(maze.id);
    }
    expect(allDemoMazes().map((maze) => maze.id).sort()).toEqual(CARDS.map((card) => CARD_DEMOS[card].mazeId).sort());
  });
});

describe('card demos: every demo', () => {
  it.each(CARDS)('%s makes its point and starts again well within the limit, the hero never caught or burned', (card) => {
    const recorded = playDemo(card);
    expect(recorded.run.endTick, 'the demo reached its end on its own').not.toBeNull();
    expect(recorded.run.ticks).toBeLessThan(MAX_DEMO_TICKS / 2);
    expect(ticksOf(recorded, 'heartLost')).toEqual([]);
    expect(recorded.run.sim.status === 'burned' || recorded.run.sim.status === 'caught').toBe(false);
  });

  it.each(CARDS)('%s plays exactly the same every time (Replay shows the same demo)', (card) => {
    const first = playDemo(card).events.map(({ tick, event }) => `${tick}:${event.type}`);
    const second = playDemo(card).events.map(({ tick, event }) => `${tick}:${event.type}`);
    expect(second).toEqual(first);
  });
});

describe('card demos: each shows its rule', () => {
  it("The Gaze's demo has the real warning and opening; only the shut time is shorter, the same every time round", () => {
    const run = startDemo('the-gaze', demoMazeById(CARD_DEMOS['the-gaze'].mazeId), drake, challengeById);
    if (run.trial.kind !== 'the-gaze') throw new Error('not The Gaze');
    const real = gazeTimingOf(challengeById('the-gaze'));
    const demo = run.trial.rules.timing;
    expect(demo.warningTicks).toBe(real.warningTicks);
    expect(demo.openTicks).toBe(real.openTicks);
    const shutBetween = (timing: GazeTiming): number => timing.cycleTicks - timing.warningTicks - timing.openTicks;
    expect(demo.firstWarningTicks).toBe(msToTicks(DEMO_GAZE_SHUT_MS));
    expect(shutBetween(demo)).toBe(demo.firstWarningTicks);
    expect(shutBetween(real), 'the maze does the same: shut as long before the first warning as between').toBe(real.firstWarningTicks);
    expect(demo.firstWarningTicks).toBeLessThan(real.firstWarningTicks);
  });

  it('The Gaze: the drakes bow mid-chase while the hero stands; it moves in the second opening and they rise and come', () => {
    const run = startDemo('the-gaze', demoMazeById(CARD_DEMOS['the-gaze'].mazeId), drake, challengeById);
    if (run.trial.kind !== 'the-gaze') throw new Error('not The Gaze');
    const gaze = run.trial.rules;
    const { firstWarningTicks, warningTicks, cycleTicks } = gaze.timing;
    const secondOpening = firstWarningTicks + cycleTicks + warningTicks;
    const distances = (): number[] =>
      run.sim.hunters.map((hunter) => distanceAt(run.sim.maze.grid, run.sim.heroDistance, currentTile(hunter)));

    let opening = 0;
    let chasingAsEyesOpened = false;
    /** How things stood on the last tick of the first opening. */
    let endOfFirstOpening = { bowedAndStill: false, heroStill: false };
    const bowedIn = new Set<number>();
    let bowedBeforeTheMistake = false;
    let spotted: Extract<SimEvent, { type: 'gazeSpotted' }> | null = null;
    let distancesWhenSeen: number[] = [];
    let stepStartedWhileOpen = 0;
    while (!demoOver(run)) {
      const before = run.sim.hero.steps;
      const phaseBefore = gaze.phase;
      const events = demoTick(run);
      if (phaseBefore !== 'open' && gaze.phase === 'open') {
        opening += 1;
        if (opening === 1) chasingAsEyesOpened = run.sim.hunters.every((hunter) => hunter.state === 'chase');
      }
      for (const event of events) {
        if (event.type === 'huntersBowed') {
          bowedIn.add(opening);
          if (opening === 2 && gaze.spottedTick === null) bowedBeforeTheMistake = true;
        }
        if (event.type === 'gazeSpotted') {
          spotted = event;
          distancesWhenSeen = distances();
        }
      }
      if (opening === 1 && gaze.phase === 'open') {
        endOfFirstOpening = {
          bowedAndStill: run.sim.hunters.every((hunter) => hunter.held && !isMoving(hunter)),
          heroStill: !isMoving(run.sim.hero),
        };
      }
      if (run.sim.hero.steps > before && phaseBefore === 'open') stepStartedWhileOpen += 1;
    }

    // The drakes were chasing the hero as the eyes first opened, and by the end of that opening
    // both had bowed and stood still while the hero stood still too.
    expect(chasingAsEyesOpened).toBe(true);
    expect(endOfFirstOpening).toEqual({ bowedAndStill: true, heroStill: true });
    // They bowed again as the second opening came, before the hero's mistake.
    expect([...bowedIn].sort()).toEqual([1, 2]);
    expect(bowedBeforeTheMistake).toBe(true);
    // Seen once, by its one step in an opening: the second, after standing still for a moment.
    expect(spotted).not.toBeNull();
    expect(stepStartedWhileOpen).toBe(1);
    expect(gaze.spottedTick).toBeGreaterThanOrEqual(secondOpening + DEMO_GAZE_MISTAKE_TICKS);
    // Both drakes rose and came closer, the eyes still open (without reaching the hero: no catch above).
    expect(spotted?.recruited).toHaveLength(run.sim.hunters.length);
    expect(run.sim.hunters.every((hunter) => hunter.state === 'chase' && !hunter.held)).toBe(true);
    distances().forEach((distance, i) => {
      expect(distance).not.toBe(UNREACHABLE);
      expect(distance).toBeLessThanOrEqual((distancesWhenSeen[i] ?? 0) - 3);
    });
  });

  it('Lights Out: a drake hidden in the dark is drawn when it stands in the torch light, its steps are heard, and the hero gets out', () => {
    const maze = demoMazeById(CARD_DEMOS['lights-out'].mazeId);
    const isWall = (x: number, y: number): boolean => !isOpenTile(maze.grid, { x, y });
    const wallDistances = wallDistanceField(maze.grid.width, maze.grid.height, isWall);
    let facingLeft = false;
    let hiddenInTheDark = false;
    let drawnAfterHidden = false;
    let heardSteps = 0;

    const recorded = playDemo('lights-out', (run) => {
      if (run.trial.kind !== 'lights-out' || run.sim.status !== 'playing') return;
      const darkness = lightsOutDarkness(run.sim.elapsedTicks);
      // The light at a drake, as the lit maze works it out in the dark (mazeLighting.ts lightAt):
      // the flat ambient plus the torch, with its soft shadow (the drakes' own lights are out in the
      // dark). The hero faces the way it last went left or right.
      if (run.sim.hero.facing === 'left') facingLeft = true;
      if (run.sim.hero.facing === 'right') facingLeft = false;
      const hero = drawnPosition(run.sim.hero);
      const torch = torchPosition(Math.round(hero.x * TILE_SIZE), Math.round(hero.y * TILE_SIZE), facingLeft);
      const ambient = run.trial.rules.params.ambient;
      for (const hunter of run.sim.hunters) {
        const at = drawnPosition(hunter);
        const centre = { x: Math.round(at.x * TILE_SIZE) + TILE_SIZE / 2, y: Math.round(at.y * TILE_SIZE) + TILE_SIZE / 2 };
        const torchLight = softLightAt(TORCH, torch, centre, wallDistances);
        const light: Rgb = [0, 1, 2].map((c) => ambient + torchLight * (TORCH.color[c] ?? 0)) as unknown as Rgb;
        const shown = hunterVisibility(light, darkness);
        if (darkness === 1 && shown === 0) hiddenInTheDark = true;
        if (hiddenInTheDark && shown === 1) drawnAfterHidden = true;
      }
      const { hearSteps, hearNearest } = run.trial.rules.params;
      for (const heard of huntersInEarshot(run.sim, hearSteps, hearNearest)) {
        const hunter = run.sim.hunters.find((candidate) => candidate.id === heard.hunterId);
        if (hunter && isMoving(hunter)) heardSteps += 1;
      }
    });

    expect(hiddenInTheDark).toBe(true);
    expect(drawnAfterHidden).toBe(true);
    expect(heardSteps).toBeGreaterThan(0);
    expect(recorded.run.sim.status).toBe('cleared');
  });

  it('Sealed Gate: the hero takes both runes, the seal breaks, and only then does it get out', () => {
    const recorded = playDemo('sealed-gate');
    const runes = ticksOf(recorded, 'runeTaken');
    const unsealed = ticksOf(recorded, 'gateUnsealed');
    const cleared = ticksOf(recorded, 'cleared');
    expect(runes).toHaveLength(2);
    expect(unsealed).toEqual([runes[1]]);
    expect(cleared).toHaveLength(1);
    expect(cleared[0]).toBeGreaterThan(unsealed[0] ?? Infinity);
    // The runes are a detour: the walk is longer than the maze's own shortest path.
    expect(recorded.run.sim.scoring.shortestPath).toBeGreaterThan(recorded.run.sim.maze.shortestPath);
  });

  it('Lava Rush: the drakes burn, the hero studies, its first step starts the countdown, the vents open while it is still walking, and it gets out ahead of the lava', () => {
    let stepsWhileStudying = 0;
    const recorded = playDemo('lavaRush', (run) => {
      if (run.trial.kind === 'lavaRush' && run.trial.rules.countdownStartTick === null) stepsWhileStudying = run.sim.hero.steps;
    });
    if (recorded.run.trial.kind !== 'lavaRush') throw new Error('not Lava Rush');
    const rush = recorded.run.trial.rules;
    const burned = ticksOf(recorded, 'hunterBurned');
    expect(burned).toHaveLength(recorded.run.sim.hunters.length);
    expect(new Set(burned)).toEqual(new Set([LAVA_RUSH_BURN_TICK]));
    // It stood through 2 s of the study time; its first step started the countdown.
    expect(stepsWhileStudying).toBe(0);
    expect(rush.firstStepTick).toBe(CARD_DEMOS.lavaRush.startTick + 1);
    expect(rush.countdownStartTick).toBe(rush.firstStepTick);
    const ventsAt = (rush.countdownStartTick ?? 0) + LAVA_RUSH_COUNTDOWN_TICKS;
    expect(ticksOf(recorded, 'lavaStarted')).toEqual([ventsAt]);
    const cleared = ticksOf(recorded, 'cleared');
    expect(cleared[0]).toBeGreaterThan(ventsAt + 30);
    // The lava came close behind: within 4 steps.
    expect(recorded.run.sim.closestLava).not.toBeNull();
    expect(recorded.run.sim.closestLava ?? Infinity).toBeLessThanOrEqual(4);
  });
});
