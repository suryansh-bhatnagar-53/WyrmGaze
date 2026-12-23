/**
 * Every scene's name, in one place. Scenes start each other with these
 * constants instead of typing strings, so a typo is a type error, not a
 * silent "scene not found" at runtime.
 */
export const SceneKey = {
  Boot: 'Boot',
  /** Invisible: loading and music, for the whole game. */
  Asset: 'Asset',
  Logo: 'Logo',
  Disclaimer: 'Disclaimer',
  Title: 'Title',
  Intro: 'Intro',
  /** Between screens and the next maze: the climb down (and the loading screen). */
  Ladder: 'Ladder',
  Maze: 'Maze',
  Hud: 'Hud',
  Verdict: 'Verdict',
  Judgement: 'Judgement',
  CoinToss: 'CoinToss',
  ChallengeCard: 'ChallengeCard',
  LavaRushCard: 'LavaRushCard',
  /** Beside a card, like the HUD beside a maze: the card's looping demo. */
  CardDemo: 'CardDemo',
  GameOver: 'GameOver',
  ChapterComplete: 'ChapterComplete',
  Thanks: 'Thanks',
  Pause: 'Pause',
  Options: 'Options',
} as const;

export type SceneKey = (typeof SceneKey)[keyof typeof SceneKey];
