import Phaser from 'phaser';
import type { TextSpeed } from '../../core/save';
import { saves } from '../storage/saveStore';
import { typedLines } from '../typewriter';

/** Lines being typed on screen. */
export interface Typing {
  /** True once every letter shows. */
  done(): boolean;
  /** Shows every letter now (Enter while the Wyrm is speaking). */
  finish(): void;
}

/**
 * Types texts that are already on screen, one after the other, at the player's text speed
 * (typewriter.ts). Each text is placed with its whole line first, so a centred line starts where the
 * whole line will start and its letters never shift as more appear.
 */
export function typeTexts(
  scene: Phaser.Scene,
  texts: readonly Phaser.GameObjects.BitmapText[],
  speed: TextSpeed = saves().settings.textSpeed,
): Typing {
  const lines = texts.map((text) => text.text);
  for (const text of texts) {
    // Pin the left edge where the whole line starts.
    text.setX(text.x - text.width * text.originX).setOrigin(0, text.originY);
  }
  let startedAt = scene.time.now;
  let finished = false;

  const draw = (): void => {
    const shown = typedLines(lines, scene.time.now - startedAt, speed);
    texts.forEach((text, i) => text.setText(shown[i] ?? ''));
    finished = shown.every((line, i) => line.length === (lines[i] ?? '').length);
    if (finished) scene.events.off(Phaser.Scenes.Events.UPDATE, draw);
  };
  scene.events.on(Phaser.Scenes.Events.UPDATE, draw);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.UPDATE, draw));
  draw();

  return {
    done: () => finished,
    finish: () => {
      startedAt = Number.NEGATIVE_INFINITY;
      draw();
    },
  };
}
