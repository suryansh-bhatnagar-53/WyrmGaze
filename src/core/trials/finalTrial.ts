/**
 * Which rules a maze is played under. Only maze 6, the final trial, has any: Lava Rush or the
 * challenge the Wyrm set. Mazes 1–5 get null and play as they always did
 * (tests/core/noTrial.test.ts).
 *
 * `kind` tells the game layer what to draw and play; `rules` go to createMazeSim(). The
 * challenges' numbers come from data/challenges.json, which core/ can't import (the game loads
 * the data), so the caller passes a lookup.
 */
import { challengeParam, type ChallengeDef } from '../challenge';
import { mazeNumber, type RunState } from '../run';
import { FINAL_TRIAL_MAZE_NUMBER, type ChallengeId } from '../runShape';
import type { TrialRules } from '../trial';
import { createLavaRush } from './lavaRush';
import { createLightsOut, type LightsOut, type LightsOutParams } from './lightsOut';
import { createSealedGate, type SealedGate, type SealedGateParams } from './sealedGate';
import { createTheGaze, gazeTiming, type GazeTiming, type TheGaze } from './theGaze';

export type FinalTrial =
  | { readonly kind: 'lavaRush'; readonly rules: TrialRules }
  | { readonly kind: 'the-gaze'; readonly rules: TheGaze }
  | { readonly kind: 'lights-out'; readonly rules: LightsOut }
  | { readonly kind: 'sealed-gate'; readonly rules: SealedGate };

export function finalTrial(run: RunState, challengeById: (id: ChallengeId) => ChallengeDef): FinalTrial | null {
  if (mazeNumber(run) !== FINAL_TRIAL_MAZE_NUMBER || run.trial === null) return null;
  if (run.trial === 'lavaRush') return { kind: 'lavaRush', rules: createLavaRush() };
  return challengeTrial(run.challenge, challengeById(run.challenge));
}

/** A challenge's rules from its numbers. Fresh every call: the rules keep the maze's own state. */
export function challengeTrial(id: ChallengeId, def: ChallengeDef): FinalTrial {
  switch (id) {
    case 'the-gaze':
      return { kind: 'the-gaze', rules: createTheGaze(gazeTimingOf(def)) };
    case 'lights-out':
      return { kind: 'lights-out', rules: createLightsOut(lightsOutParamsOf(def)) };
    case 'sealed-gate':
      return { kind: 'sealed-gate', rules: createSealedGate(sealedGateParamsOf(def)) };
  }
}

// Each challenge's numbers from challenges.json (the trial validator reads them through these too).

export function gazeTimingOf(def: ChallengeDef): GazeTiming {
  const param = (key: string): number => challengeParam(def, key);
  return gazeTiming({
    firstWarningMs: param('firstWarningMs'),
    warningMs: param('warningMs'),
    openMs: param('openMs'),
    cycleMs: param('cycleMs'),
  });
}

export function lightsOutParamsOf(def: ChallengeDef): LightsOutParams {
  const param = (key: string): number => challengeParam(def, key);
  return {
    ambient: param('ambient'),
    exitGlowTiles: param('exitGlowTiles'),
    hearSteps: param('hearSteps'),
    hearNearest: param('hearNearest'),
  };
}

export function sealedGateParamsOf(def: ChallengeDef): SealedGateParams {
  const param = (key: string): number => challengeParam(def, key);
  return {
    runes: param('runes'),
    minRuneDistance: param('minRuneDistance'),
    minDetour: param('minDetour'),
    maxDetour: param('maxDetour'),
  };
}
