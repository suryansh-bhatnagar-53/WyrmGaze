/**
 * The fixed words of the boot screens, the title screen and the Thanks screen. No Phaser, so the
 * tests can pin the approved wording and measure every line in the font it is drawn in.
 *
 * Only characters the fonts have: printable ASCII and · – … × — ’ “ ” (ASSETS.md, "Fonts"). So the
 * disclaimer says "Options > Accessibility", not "→". onScreenGlyphs.test.ts checks every string in
 * src/game, not only these.
 */

export const DISCLAIMER_TITLE = 'DISCLAIMER';

/** The widest a disclaimer line may be in Wyrm 6, leaving 50 px each side of the 480 px screen. */
export const DISCLAIMER_LINE_MAX_PX = 380;

/**
 * Suryansh's final disclaimer (2026-12-23), one paragraph per entry, already broken into lines (at
 * the sentences where they fit), so what the tests measure is exactly what the screen shows. Each
 * paragraph's lines, joined with spaces, are the approved text word for word (screenText.test.ts).
 */
export const DISCLAIMER_PARAGRAPHS: readonly (readonly string[])[] = [
  [
    'WyrmGaze: Rise of the Slayer is a work of fiction.',
    'All characters, names, ages, kingdoms, places, creatures and events in it are invented.',
    'Any resemblance to real persons, living or dead, or to real places or events',
    'is purely coincidental. No dragons were harmed in the making of this game.',
  ],
  ['Photosensitivity: this game contains flashing lights and screen shake.', 'You can soften both in Options > Accessibility.'],
  ['Best played with headphones.'],
  ['A student project by SURYABIT GAMES.'],
];

/** The photosensitivity warning: drawn in the highlight colour so it isn't missed. */
export const DISCLAIMER_WARNING_PARAGRAPH = 1;

/** The title menu (the `menu` font, Cinzel). */
export const TITLE_MENU_LABELS = {
  newGame: 'New Game',
  continueGame: 'Continue',
  options: 'Options',
  exit: 'Exit',
} as const;

/** Under the title menu (Wyrm 6). */
export const TITLE_HINT = 'Arrows/WASD + Enter, or click';

/** The title's hint with the menu keys in use (input/bindings.ts menuMoveHint: "Arrows/WASD" by default). */
export function titleHint(moveHint: string): string {
  return `${moveHint} + Enter, or click`;
}

/** The intro's own skip hint (the video has none baked in), with the skip key in use: "Hold Space to skip". */
export function introSkipHint(skipKey: string): string {
  return `Hold ${skipKey} to skip`;
}

/** Over the intro's poster until the video can play through. */
export const INTRO_LOADING = 'Loading…';

/** Shown in the hint's place when Continue is picked after Chapter 1 is finished. */
export const CHAPTER_2_COMING = 'Chapter 2 is coming.';

/** New Game with a save: asked first, because it starts the progress again (Wyrm 6, then the menu font). */
export const NEW_GAME_QUESTION = ['Start a new game?', 'This replaces your saved progress.'] as const;
export const NEW_GAME_ANSWERS = { keep: 'No, keep it', replace: 'Yes, start again' } as const;

/**
 * The credits, on the Thanks screen (Exit) and on the Options' Credits page: who made the game
 * (Suryansh's line, 2026-12-23), and what a licence or the pack asks for: the fonts' authors and
 * licence (ASSETS.md, "Title screen" and "Fonts"). New Rocker is in the title's wordmark, Cinzel in
 * the wordmark's subtitle and the game's heading and menu fonts.
 */
export const THANKS_TITLE = 'THANKS FOR PLAYING';
export const GAME_NAME_LINE = 'WyrmGaze: Rise of the Slayer';
export const MADE_BY_LINE = 'Made by Suryansh Bhatnagar';
export const STUDIO_LINE = 'A student project by SURYABIT GAMES';
/** Under the Thanks screen's title: the game (highlighted), its maker, the studio. */
export const THANKS_LINES = [GAME_NAME_LINE, MADE_BY_LINE, STUDIO_LINE] as const;
export const CREDITS_HEADING = 'FONTS';
export const CREDITS_LINES = [
  'Cinzel, by The Cinzel Project Authors',
  'New Rocker, by Pablo Impallari, Brenda Gallo and Rodrigo Fuenzalida',
  'Both under the SIL Open Font License 1.1',
] as const;
export const MADE_WITH_LINE = 'Made with Phaser';
export const THANKS_CLOSE_LINE = 'You can close this tab now.';
