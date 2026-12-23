import Phaser from 'phaser';
import { saves } from '../storage/saveStore';
import { bindingsFromSave, type Action, type Bindings } from './bindings';

export type { Action } from './bindings';

/**
 * Scenes listen for actions, never for raw keys (architecture rule 7). Which keys trigger an action
 * is looked up at every key press, from the saved bindings (input/bindings.ts): a key changed in
 * Options works at once, even in the maze paused under it, with no listener to re-attach.
 */

const KEY_CODES = Phaser.Input.Keyboard.KeyCodes as unknown as Readonly<Record<string, number>>;

/** True for a key name Phaser knows ('UP', 'W', 'ENTER', …). */
export function isKeyName(name: string): boolean {
  return Object.hasOwn(KEY_CODES, name);
}

/** Phaser's name for a key code (the first, where it has two), or null for a key it doesn't name. */
export function keyNameFor(code: number): string | null {
  for (const [name, value] of Object.entries(KEY_CODES)) if (value === code) return name;
  return null;
}

let cached: { readonly saved: object; readonly bindings: Bindings } | null = null;

/** The keys in use: the defaults with the player's saved changes (worked out again after a change). */
export function currentBindings(): Bindings {
  const saved = saves().settings.bindings;
  if (cached?.saved !== saved) cached = { saved, bindings: bindingsFromSave(saved, isKeyName) };
  return cached.bindings;
}

/** Whether `code` is one of `action`'s keys right now. */
export function isActionKey(action: Action, code: number): boolean {
  return currentBindings()[action].some((name) => KEY_CODES[name] === code);
}

/**
 * Calls `handler` once each time a key bound to `action` is pressed. Holding the key down does not
 * repeat the call (OS key repeat is ignored). Phaser removes the listener when the scene shuts down.
 */
export function onAction(scene: Phaser.Scene, action: Action, handler: () => void): void {
  scene.input.keyboard?.on(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, (event: KeyboardEvent) => {
    if (!event.repeat && isActionKey(action, event.keyCode)) handler();
  });
}

/**
 * Calls `onPress` when a key bound to `action` goes down (OS key repeat ignored), and `onRelease`
 * once no key bound to it is held any more: with two keys per action (arrow + WASD), releasing one
 * while the other is still down doesn't count. Used for movement (input/movementInput.ts).
 * Returns a function that forgets the held keys: a key let go while the scene was paused, or while
 * the window had no focus, never sends its key-up here.
 */
export function onActionHold(scene: Phaser.Scene, action: Action, onPress: () => void, onRelease: () => void): () => void {
  const held = new Set<number>();
  const keyboard = scene.input.keyboard;
  keyboard?.on(Phaser.Input.Keyboard.Events.ANY_KEY_DOWN, (event: KeyboardEvent) => {
    if (event.repeat || !isActionKey(action, event.keyCode)) return;
    held.add(event.keyCode);
    onPress();
  });
  keyboard?.on(Phaser.Input.Keyboard.Events.ANY_KEY_UP, (event: KeyboardEvent) => {
    if (held.delete(event.keyCode) && held.size === 0) onRelease();
  });
  return () => held.clear();
}

/**
 * Returns a function that says whether `action` is held down right now. Used for "hold Space to
 * skip". Its keys are the ones bound when the scene starts (no one can rebind during the intro).
 */
export function createHeldCheck(scene: Phaser.Scene, action: Action): () => boolean {
  const keyboard = scene.input.keyboard;
  if (!keyboard) return () => false;
  const keys = currentBindings()[action].flatMap((name) => (isKeyName(name) ? [keyboard.addKey(name)] : []));
  return () => keys.some((key) => key.isDown);
}
