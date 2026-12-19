import Phaser from 'phaser';

/**
 * Everything the player can ask for. Scenes listen for actions, never for raw
 * keys, so key rebinding and touch controls later only change this file.
 * "move" is split into four directions so each key maps to exactly one action.
 */
export type Action =
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight'
  | 'confirm'
  | 'back'
  | 'pause'
  | 'replay'
  | 'mute'
  | 'skip';

/**
 * Which keys trigger each action. The names are Phaser key names
 * (Phaser.Input.Keyboard.KeyCodes). Esc is both "pause" and "back": a scene
 * listens to whichever one makes sense on that screen.
 */
const BINDINGS: Record<Action, readonly string[]> = {
  moveUp: ['UP', 'W'],
  moveDown: ['DOWN', 'S'],
  moveLeft: ['LEFT', 'A'],
  moveRight: ['RIGHT', 'D'],
  confirm: ['ENTER'],
  back: ['ESC'],
  pause: ['ESC'],
  replay: ['R'],
  mute: ['M'],
  skip: ['SPACE'],
};

/**
 * Calls `handler` once each time a key bound to `action` is pressed.
 * Holding the key down does not repeat the call (OS key repeat is ignored).
 * Phaser removes these listeners itself when the scene shuts down.
 */
export function onAction(scene: Phaser.Scene, action: Action, handler: () => void): void {
  const keyboard = scene.input.keyboard;
  if (!keyboard) return;

  for (const keyName of BINDINGS[action]) {
    keyboard.on(`keydown-${keyName}`, (event: KeyboardEvent) => {
      if (!event.repeat) handler();
    });
  }
}

/**
 * Returns a function that says whether `action` is held down right now.
 * Used for "hold Space to skip" now, and for held-key movement in Milestone 1.
 */
export function createHeldCheck(scene: Phaser.Scene, action: Action): () => boolean {
  const keyboard = scene.input.keyboard;
  if (!keyboard) return () => false;

  const keys = BINDINGS[action].map((keyName) => keyboard.addKey(keyName));
  return () => keys.some((key) => key.isDown);
}
