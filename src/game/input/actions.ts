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
 * Calls `onPress` when a key bound to `action` goes down (OS key repeat
 * ignored), and `onRelease` once no key bound to it is held any more. With
 * two keys per action (arrow + WASD), releasing one while the other is still
 * down doesn't count as a release. Used for movement (input/movementInput.ts).
 */
export function onActionHold(scene: Phaser.Scene, action: Action, onPress: () => void, onRelease: () => void): void {
  const keyboard = scene.input.keyboard;
  if (!keyboard) return;

  const keysDown = new Set<string>();
  for (const keyName of BINDINGS[action]) {
    keyboard.on(`keydown-${keyName}`, (event: KeyboardEvent) => {
      if (event.repeat) return;
      keysDown.add(keyName);
      onPress();
    });
    keyboard.on(`keyup-${keyName}`, () => {
      keysDown.delete(keyName);
      if (keysDown.size === 0) onRelease();
    });
  }
}

/**
 * Returns a function that says whether `action` is held down right now.
 * Used for "hold Space to skip".
 */
export function createHeldCheck(scene: Phaser.Scene, action: Action): () => boolean {
  const keyboard = scene.input.keyboard;
  if (!keyboard) return () => false;

  const keys = BINDINGS[action].map((keyName) => keyboard.addKey(keyName));
  return () => keys.some((key) => key.isDown);
}
