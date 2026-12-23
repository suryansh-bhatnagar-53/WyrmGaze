/**
 * Is the final maze winnable under every final trial? (Milestone 4, step 12; Suryansh's D8.)
 *
 * "Winnable" is judged on the rules alone, with no hunters (a hero who walks the shortest route
 * clears before the lava), plus the fairness rule adjusted for the time a trial takes away from
 * walking. There is no bot that dodges hunters: their share is the fairness rule's 3 s per hunter
 * at the most hunters the Wyrm can send, as in every maze. content.test.ts runs this on the
 * final maze; trialValidator.test.ts breaks each rule on purpose, to prove it fires.
 *
 * - **Lava Rush:** a hero who walks the shortest route from its first step (which starts the
 *   countdown) clears (D6's measure; the 10% spare itself is tuned and tested in lavaRush.test.ts).
 *   Its hunters all burn, so the fairness rule has no hunters to allow for.
 * - **Sealed Gate:** at least one rune pair meets the placement rules and the detour band, or the
 *   maze couldn't start. Whichever pair is picked, the timer follows the 2.4 rule on that pair's
 *   own par, so it passes the fairness rule by construction (sealedGate.test.ts checks every pair).
 * - **The Gaze:** the timer passes the fairness rule on the walking time alone (the eyes are open
 *   for 2 s of every 10, so 80% of it), and a hero who stands still while the eyes are open
 *   clears without ever being seen.
 * - **Lights Out:** the rules don't change, so the maze's own validator covers the walk. The exit
 *   must keep its glow (or nobody can find it in the dark), and the hunters outside the light
 *   must be heard (D3).
 */
import { createAutopilot, autopilotInput, routeThrough } from '../autopilot';
import type { ChallengeDef } from '../challenge';
import type { EnemyType } from '../enemy';
import { isOpenTile, minimumFairTimeSec, type Maze } from '../maze';
import { createMazeSim, tick, type MazeSim, type SimEvent } from '../mazeSim';
import type { ChallengeId } from '../runShape';
import { TICKS_PER_SECOND } from '../tuning';
import { gazeTimingOf, lightsOutParamsOf, sealedGateParamsOf } from './finalTrial';
import { createLavaRush, LAVA_RUSH_STUDY_TICK } from './lavaRush';
import { runePairs } from './sealedGate';
import { createTheGaze } from './theGaze';

/** Any walk is over long before this: the longest timer is 115 s, and the lava fills a maze in under a minute. */
const GIVE_UP_TICKS = 5 * 60 * TICKS_PER_SECOND;
/** The validator's runs have no hunters, so the seed only names the run. */
const SEED = 1;

export function finalTrialProblems(maze: Maze, enemyType: EnemyType, challengeById: (id: ChallengeId) => ChallengeDef): string[] {
  return [
    ...lavaRushProblems(maze, enemyType),
    ...sealedGateProblems(maze, challengeById('sealed-gate')),
    ...theGazeProblems(maze, enemyType, challengeById('the-gaze')),
    ...lightsOutProblems(challengeById('lights-out')),
  ];
}

function lavaRushProblems(maze: Maze, enemyType: EnemyType): string[] {
  const sim = createMazeSim(maze, enemyType, SEED, 0, createLavaRush());
  // It sets off as the study time starts; its first step starts the countdown. (Setting off later
  // changes nothing: the countdown starts with the first step whenever it comes.)
  walkShortestRoute(sim, (now) => now.elapsedTicks >= LAVA_RUSH_STUDY_TICK);
  if (sim.status === 'cleared') return [];
  return [`Lava Rush: a hero who walks the shortest route from its first step ends ${sim.status}, not cleared`];
}

function sealedGateProblems(maze: Maze, def: ChallengeDef): string[] {
  const params = sealedGateParamsOf(def);
  if (runePairs(maze, params).length > 0) return [];
  return [
    `Sealed Gate: no pair of rune tiles is ${params.minRuneDistance}+ steps from S, X and each other with a walk through ` +
      `both of shortest + ${params.minDetour} to + ${params.maxDetour} steps`,
  ];
}

function theGazeProblems(maze: Maze, enemyType: EnemyType, def: ChallengeDef): string[] {
  const problems: string[] = [];
  const timing = gazeTimingOf(def);
  const walkingShare = 1 - timing.openTicks / timing.cycleTicks;
  const walkingSec = maze.timeLimitSec * walkingShare;
  const fairSec = minimumFairTimeSec(maze.par, 2 * maze.baseEnemyCount);
  if (walkingSec < fairSec) {
    problems.push(
      `The Gaze: the eyes leave ${Math.round(walkingShare * 100)}% of the time for walking: ${walkingSec.toFixed(1)} s ` +
        `of the ${maze.timeLimitSec} s timer, below the fairness rule's ${fairSec.toFixed(1)} s`,
    );
  }

  const gaze = createTheGaze(timing);
  const sim = createMazeSim(maze, enemyType, SEED, 0, gaze);
  // gaze.phase is still last tick's when this tick's step starts: exactly what onPlayerStep checks.
  const events = walkShortestRoute(sim, () => gaze.phase !== 'open');
  const seen = events.some((event) => event.type === 'gazeSpotted');
  if (sim.status !== 'cleared' || seen) {
    problems.push(`The Gaze: a hero who stands still while the eyes are open ${seen ? 'is seen' : `ends ${sim.status}`}, not cleared unseen`);
  }
  return problems;
}

function lightsOutProblems(def: ChallengeDef): string[] {
  const params = lightsOutParamsOf(def);
  const problems: string[] = [];
  if (params.exitGlowTiles < 1) {
    problems.push(`Lights Out: the exit must keep its glow (exitGlowTiles at least 1), or it can't be found in the dark`);
  }
  if (params.hearNearest < 1 || params.hearSteps < 1) {
    problems.push(`Lights Out: the hunters outside the light must be heard (hearNearest and hearSteps at least 1)`);
  }
  return problems;
}

/** Walks S → X by a shortest route (BFS's own), starting steps only while `mayStart` says so. */
function walkShortestRoute(sim: MazeSim, mayStart: (sim: MazeSim) => boolean): SimEvent[] {
  const grid = sim.maze.grid;
  const pilot = createAutopilot(routeThrough(grid, [sim.maze.start, sim.maze.exit], (point) => isOpenTile(grid, point)));
  const events: SimEvent[] = [];
  while (sim.status === 'playing' && sim.elapsedTicks < GIVE_UP_TICKS) {
    events.push(...tick(sim, autopilotInput(pilot, sim.hero, mayStart(sim))));
  }
  return events;
}
