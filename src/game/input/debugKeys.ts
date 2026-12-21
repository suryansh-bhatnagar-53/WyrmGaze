import Phaser from 'phaser';
import { addText } from '../ui/text';
import { GAME_WIDTH } from '../display';

/**
 * The keys used by dev tools: number keys fake outcomes while the real rules
 * are being built; C copies the end-screen playtest line.
 */
export type DebugKey = 'ONE' | 'TWO' | 'THREE' | 'FOUR' | 'C';

/** Scene data that can carry the end-screen playtest line from the maze. */
export interface DevLineData {
  /** Dev builds only: the whole attempt on one line (core/readout.ts). */
  devLine?: string;
}

/** Green, so dev-only text can never be mistaken for the real HUD. */
const DEV_COLOR = '#6fd08c';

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

  addText(scene, GAME_WIDTH / 2, y, `[DEV] ${hint}`, 'small', DEV_COLOR).setOrigin(0.5);
}

/**
 * A line of dev-only text that can be changed every frame (seed, par, lava...).
 * Returns a function that sets the text; in a production build it does nothing.
 */
export function createDebugReadout(scene: Phaser.Scene, x: number, y: number): (text: string) => void {
  if (!import.meta.env.DEV) return () => undefined;

  const label = addText(scene, x, y, '', 'small', DEV_COLOR);
  let shown = '';
  return (text: string): void => {
    // setText re-renders the text texture, so skip it when nothing changed.
    if (text === shown) return;
    shown = text;
    label.setText(`[DEV] ${text}`);
  };
}

const COPY_HINT = '[DEV] C: copy this line';
const COPIED_SHOWN_MS = 1000;

/**
 * The end-screen playtest line, in dev builds only: the whole attempt on one
 * line (wrapped on screen to fit). C copies it to the clipboard and shows
 * "copied" for 1 s; if copying fails it says so, and the line stays on screen.
 */
export function showDevLine(scene: Phaser.Scene, y: number, line: string | undefined): void {
  if (!import.meta.env.DEV || line === undefined) return;

  const text = addText(scene, GAME_WIDTH / 2, y, `[DEV] ${line}`, 'small', DEV_COLOR)
    .setOrigin(0.5, 0)
    .setAlign('center')
    .setWordWrapWidth(GAME_WIDTH - 24);
  const status = addText(scene, GAME_WIDTH / 2, y + text.height + 2, COPY_HINT, 'small', DEV_COLOR).setOrigin(0.5, 0);

  // The copy finishes later; by then the player may have left the screen.
  let onScreen = true;
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    onScreen = false;
  });
  let backToHint: Phaser.Time.TimerEvent | undefined;

  onDebugKey(scene, 'C', () => {
    backToHint?.remove();
    void copyToClipboard(line).then((copied) => {
      if (!onScreen) return;
      if (copied) {
        status.setText('[DEV] copied');
        backToHint = scene.time.delayedCall(COPIED_SHOWN_MS, () => status.setText(COPY_HINT));
      } else {
        status.setText('[DEV] copy failed (no clipboard access): copy the line by hand');
      }
    });
  });
}

/** True if the text reached the clipboard. The browser may refuse (no focus, no permission, not https). */
async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
