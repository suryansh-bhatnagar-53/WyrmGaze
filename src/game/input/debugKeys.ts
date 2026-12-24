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

  addText(scene, GAME_WIDTH / 2, y, `[DEV] ${hint}`, 'ui', DEV_COLOR).setOrigin(0.5);
}

/**
 * A line of dev-only text that can be changed every frame (seed, par, lava...).
 * Returns a function that sets the text; in a production build it does nothing.
 */
export function createDebugReadout(scene: Phaser.Scene, x: number, y: number): (text: string) => void {
  if (!import.meta.env.DEV) return () => undefined;

  const label = addText(scene, x, y, '', 'ui', DEV_COLOR);
  let shown = '';
  return (text: string): void => {
    // setText measures the line again, so skip it when nothing changed.
    if (text === shown) return;
    shown = text;
    label.setText(`[DEV] ${text}`);
  };
}

/** How often the frame-time readout starts a new window. */
const FRAME_WINDOW_MS = 2000;
/** A frame whose work takes longer than one frame at 60 fps misses it on its own (phase 7). */
const LONG_FRAME_MS = 1000 / 60;
/** Frames starting further apart than 1.5 frames at 60 fps: at least one frame wasn't shown. */
const DROPPED_GAP_MS = 1.5 * (1000 / 60);

/**
 * Dev builds only, right-aligned at (x, y): the longest a frame's work took in the last 2 s, in ms;
 * then, since the maze started, how many frames' work went over 16.7 ms ("long") and how many
 * times two frames started more than 25 ms apart ("drops": a frame missed at 60 fps, whatever the
 * cause: our work, the GPU, the browser, garbage collection). "Work" is the game step plus drawing
 * on the CPU (Phaser's PRE_STEP to POST_RENDER); the GPU runs the shaders afterwards and isn't in
 * it. The budget: at most 8 ms of work (3B), no long frames or drops (phase 7: 60 fps).
 */
export function showFrameTime(scene: Phaser.Scene, x: number, y: number): void {
  if (!import.meta.env.DEV) return;

  // Two lines, right-aligned: on one, it ran into the dev keys' hint on the same wall row.
  const label = addText(scene, x, y, '', 'ui', DEV_COLOR).setOrigin(1, 0).setRightAlign();
  // Null until the first PRE_STEP: this runs in the middle of a step (scene create), so that
  // step's POST_RENDER comes with no start time and must be skipped.
  let stepStart: number | null = null;
  // The last step's start, for the gap; null again while the tab is hidden (the game stops then).
  let lastStart: number | null = null;
  let worst = 0;
  let longFrames = 0;
  let drops = 0;
  let windowStart = performance.now();
  const onPreStep = (): void => {
    const now = performance.now();
    if (lastStart !== null && now - lastStart > DROPPED_GAP_MS) drops += 1;
    lastStart = now;
    stepStart = now;
  };
  const onPostRender = (): void => {
    if (stepStart === null) return;
    const now = performance.now();
    const work = now - stepStart;
    worst = Math.max(worst, work);
    if (work > LONG_FRAME_MS) longFrames += 1;
    if (now - windowStart < FRAME_WINDOW_MS) return;
    label.setText(`[DEV] worst ${worst.toFixed(1)} ms\nlong ${longFrames} · drops ${drops}`);
    worst = 0;
    windowStart = now;
  };
  const onHidden = (): void => {
    lastStart = null;
  };
  scene.game.events.on(Phaser.Core.Events.PRE_STEP, onPreStep);
  scene.game.events.on(Phaser.Core.Events.POST_RENDER, onPostRender);
  scene.game.events.on(Phaser.Core.Events.HIDDEN, onHidden);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    scene.game.events.off(Phaser.Core.Events.PRE_STEP, onPreStep);
    scene.game.events.off(Phaser.Core.Events.POST_RENDER, onPostRender);
    scene.game.events.off(Phaser.Core.Events.HIDDEN, onHidden);
  });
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

  const text = addText(scene, GAME_WIDTH / 2, y, `[DEV] ${line}`, 'ui', DEV_COLOR)
    .setOrigin(0.5, 0)
    .setCenterAlign()
    .setMaxWidth(GAME_WIDTH - 24);
  const status = addText(scene, GAME_WIDTH / 2, y + text.height + 2, COPY_HINT, 'ui', DEV_COLOR).setOrigin(0.5, 0);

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
