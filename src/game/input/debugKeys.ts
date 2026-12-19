import Phaser from 'phaser';
import { addText } from '../ui/text';
import { GAME_WIDTH } from '../display';

/** The number keys used to fake outcomes while the real rules are being built. */
export type DebugKey = 'ONE' | 'TWO' | 'THREE';

/**
 * Developer-only shortcuts (listed in CLAUDE.md under "Debug keys").
 *
 * `import.meta.env.DEV` is true under `npm run dev` and false in a production
 * build. Vite replaces it with the literal `false` when building, so in the
 * GitHub Pages build this function returns at once and no player can skip a
 * maze. These are not actions on purpose: players can never rebind them.
 */
export function onDebugKey(scene: Phaser.Scene, key: DebugKey, handler: () => void): void {
  if (!import.meta.env.DEV) return;

  scene.input.keyboard?.on(`keydown-${key}`, (event: KeyboardEvent) => {
    if (!event.repeat) handler();
  });
}

/** Shows which debug keys a screen has, in dev builds only. */
export function showDebugHint(scene: Phaser.Scene, y: number, hint: string): void {
  if (!import.meta.env.DEV) return;

  addText(scene, GAME_WIDTH / 2, y, `[DEV] ${hint}`, 'small', '#6fd08c').setOrigin(0.5);
}
