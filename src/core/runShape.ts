/**
 * The shape of a Chapter 1 run (see CLAUDE.md, "Run structure").
 * Mazes 1–4 are random caves, maze 5 is always the Obsidian Forge,
 * and maze 6 is always the final trial in the Wyrm's Antechamber.
 */
export const MAZES_PER_RUN = 6;
export const FORGE_MAZE_NUMBER = 5;
export const FINAL_TRIAL_MAZE_NUMBER = 6;

/** How the Wyrm sets up the final trial after its judgement. */
export type FinalTrialMode = 'challenge' | 'lavaRush';

/** The two ways a run ends early: lava (instant) or losing the last heart. */
export type DeathCause = 'burned' | 'caught';
