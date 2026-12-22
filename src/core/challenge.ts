/**
 * A challenge the Wyrm can set for the final trial, as written in
 * data/challenges.json (CLAUDE.md, section 7: ChallengeDef). The rules behind
 * each one are code (core/trials/); the file holds its name, its card text and
 * its numbers, so tuning a challenge never means editing code.
 */
import { MVP_CHALLENGES, type ChallengeId } from './runShape';

export interface ChallengeDef {
  readonly id: ChallengeId;
  readonly name: string;
  /** What it does, in a sentence (the card's rule line is written from it). */
  readonly description: string;
  /** Its tunable numbers; each challenge's rules read the ones they need. */
  readonly params: Readonly<Record<string, number>>;
  /** True for the Chapter 1 challenges. */
  readonly inMvp: boolean;
}

/** Checks one entry of challenges.json, so a typo fails at start-up with a clear message. */
export function checkChallengeDef(def: unknown): ChallengeDef {
  if (typeof def !== 'object' || def === null) throw new Error('challenges.json: every entry must be an object');
  const entry = def as Record<string, unknown>;
  const id = entry.id;
  if (typeof id !== 'string' || !isChallengeId(id)) {
    throw new Error(`challenges.json: unknown id '${String(id)}' (known: ${MVP_CHALLENGES.join(', ')})`);
  }
  if (typeof entry.name !== 'string' || typeof entry.description !== 'string' || typeof entry.inMvp !== 'boolean') {
    throw new Error(`challenges.json: '${id}' needs a name, a description and inMvp`);
  }
  const params = entry.params;
  if (typeof params !== 'object' || params === null) throw new Error(`challenges.json: '${id}' needs params`);
  for (const [key, value] of Object.entries(params)) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`challenges.json: '${id}'.params.${key} must be a number`);
  }
  return { id, name: entry.name, description: entry.description, params: params as Record<string, number>, inMvp: entry.inMvp };
}

/** A number from a challenge's params; throws if challenges.json lacks it. */
export function challengeParam(def: ChallengeDef, key: string): number {
  const value = def.params[key];
  if (value === undefined) throw new Error(`challenges.json: '${def.id}' has no params.${key}`);
  return value;
}

function isChallengeId(id: string): id is ChallengeId {
  return (MVP_CHALLENGES as readonly string[]).includes(id);
}
