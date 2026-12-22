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
import { createLightsOut, type LightsOut } from './lightsOut';
import { createSealedGate, type SealedGate } from './sealedGate';
import { createTheGaze, gazeTiming, type TheGaze } from './theGaze';

export type FinalTrial =
  | { readonly kind: 'lavaRush'; readonly rules: TrialRules }
  | { readonly kind: 'the-gaze'; readonly rules: TheGaze }
  | { readonly kind: 'lights-out'; readonly rules: LightsOut }
  | { readonly kind: 'sealed-gate'; readonly rules: SealedGate };

export function finalTrial(run: RunState, challengeById: (id: ChallengeId) => ChallengeDef): FinalTrial | null {
  if (mazeNumber(run) !== FINAL_TRIAL_MAZE_NUMBER || run.trial === null) return null;
  if (run.trial === 'lavaRush') return { kind: 'lavaRush', rules: createLavaRush() };

  const def = challengeById(run.challenge);
  const param = (key: string): number => challengeParam(def, key);
  switch (run.challenge) {
    case 'the-gaze':
      return {
        kind: 'the-gaze',
        rules: createTheGaze(
          gazeTiming({
            firstWarningMs: param('firstWarningMs'),
            warningMs: param('warningMs'),
            openMs: param('openMs'),
            cycleMs: param('cycleMs'),
          }),
        ),
      };
    case 'lights-out':
      return {
        kind: 'lights-out',
        rules: createLightsOut({
          ambient: param('ambient'),
          exitGlowTiles: param('exitGlowTiles'),
          hearSteps: param('hearSteps'),
          hearNearest: param('hearNearest'),
        }),
      };
    case 'sealed-gate':
      return {
        kind: 'sealed-gate',
        rules: createSealedGate({ runes: param('runes'), minRuneDistance: param('minRuneDistance') }),
      };
  }
}
