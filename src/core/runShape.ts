/**
 * The shape of a Chapter 1 run (see CLAUDE.md, "Run structure").
 * Mazes 1–4 are random caves, maze 5 is always the Obsidian Forge,
 * and maze 6 is always the final trial in the Wyrm's Antechamber.
 */
/** The chapter this game plays (the save records chapters: core/save.ts). */
export const CHAPTER = 1;

export const MAZES_PER_RUN = 6;
export const FORGE_MAZE_NUMBER = 5;
export const FINAL_TRIAL_MAZE_NUMBER = 6;

/** How the Wyrm sets up the final trial after its judgement. */
export type FinalTrialMode = 'challenge' | 'lavaRush';

/**
 * The Chapter 1 challenges (CLAUDE.md, "MVP challenges"). Their rules are code in core/, so their
 * ids live here; data/challenges.json holds their names and numbers (a content test checks both
 * agree). A run draws one of these when it starts (run.ts, startRun).
 */
export const MVP_CHALLENGES = ['the-gaze', 'lights-out', 'sealed-gate'] as const;
export type ChallengeId = (typeof MVP_CHALLENGES)[number];

/** The two ways a run ends early: lava (instant) or losing the last heart. */
export type DeathCause = 'burned' | 'caught';
