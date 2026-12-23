import type Phaser from 'phaser';
import { DIRECTIONS, type Direction } from '../../core/grid';
import type { MoveInput } from '../../core/player';
import { onActionHold, type Action } from './actions';

const MOVE_ACTION: Record<Direction, Action> = {
  up: 'moveUp',
  right: 'moveRight',
  down: 'moveDown',
  left: 'moveLeft',
};

export interface MovementInput {
  /** The input for the next rules tick. Presses are handed out once, then forgotten. */
  next(): MoveInput;
  /** Forgets every key, e.g. after a pause or when the window loses focus. */
  clear(): void;
}

/**
 * Turns the four move actions into one MoveInput per tick (see core/player.ts).
 *
 * Key events arrive whenever the browser sends them, between ticks. Presses
 * are collected until the next tick asks for them, so a quick tap between two
 * ticks is never lost. Held keys are kept newest first, which is what lets the
 * hero turn at the next opening while the old direction is still held.
 */
export function createMovementInput(scene: Phaser.Scene): MovementInput {
  let pressed: Direction[] = [];
  let held: Direction[] = [];

  const forgetKeys = DIRECTIONS.map((direction) =>
    onActionHold(
      scene,
      MOVE_ACTION[direction],
      () => {
        pressed.push(direction);
        held = [direction, ...held.filter((d) => d !== direction)];
      },
      () => {
        held = held.filter((d) => d !== direction);
      },
    ),
  );

  return {
    next(): MoveInput {
      const input: MoveInput = { pressed, held: [...held] };
      pressed = [];
      return input;
    },
    clear(): void {
      pressed = [];
      held = [];
      // The keys' own record too, or a key let go during the pause would still count as held.
      for (const forget of forgetKeys) forget();
    },
  };
}
