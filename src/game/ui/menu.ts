import Phaser from 'phaser';
import { SFX } from '../assets/manifest';
import { playSfx } from '../audio/sfx';
import { COLORS } from '../display';
import { onAction } from '../input/actions';
import { addText, setTextColor, type TextFont } from './text';

/** Enter (the confirm action) with the menu's select sound. */
export function onConfirm(scene: Phaser.Scene, handler: () => void): void {
  onAction(scene, 'confirm', () => {
    playSfx(scene, SFX.uiSelect);
    handler();
  });
}

/** Esc (the back action) with the menu's back sound. */
export function onBack(scene: Phaser.Scene, handler: () => void): void {
  onAction(scene, 'back', () => {
    playSfx(scene, SFX.uiBack);
    handler();
  });
}

/**
 * A text button for the mouse. Keyboard shortcuts for it are added by the
 * scene with onConfirm or onBack, so the label should name the key, e.g. "Ready (Enter)".
 */
export function createTextButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  onClick: () => void,
): Phaser.GameObjects.BitmapText {
  const button = addText(scene, x, y, label).setOrigin(0.5);
  button.setInteractive({ useHandCursor: true });
  button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => setTextColor(button, COLORS.highlight));
  button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => setTextColor(button, COLORS.text));
  // Pointer *up*, not down: on touch screens the browser only allows full
  // screen (an Options setting) from pointer up, so every button uses it.
  button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
    playSfx(scene, SFX.uiSelect);
    onClick();
  });
  return button;
}

export interface MenuItem {
  label: string;
  onSelect: () => void;
  /**
   * false draws the item greyed out and skips it (e.g. Continue with no save). A function is asked
   * again whenever the menu is drawn, so it can change (Options' Reset progress greys out Continue).
   */
  enabled?: boolean | (() => boolean);
}

/**
 * A vertical menu. Up/Down (or W/S) move the cursor, Enter picks, and the
 * mouse can hover and click. Moving and picking play the menu sounds.
 * Returns the text objects so a scene can hide them. `font`: `ui`, or `menu` on the title screen.
 * `isActive`: for a screen with two menus (the title's, and its New Game question), the menu
 * ignores keys and the mouse while it returns false. (Its keys can't be removed: Phaser drops them
 * when the scene shuts down.) The menu draws itself again when its scene resumes (after Options).
 */
export function createMenu(
  scene: Phaser.Scene,
  centerX: number,
  topY: number,
  items: readonly MenuItem[],
  spacing = 16,
  font: TextFont = 'ui',
  isActive: () => boolean = () => true,
): Phaser.GameObjects.BitmapText[] {
  const isEnabled = (index: number): boolean => {
    const enabled = items[index]?.enabled;
    return typeof enabled === 'function' ? enabled() : enabled !== false;
  };

  // Start on the first item that can be picked.
  let selected = items.findIndex((_, index) => isEnabled(index));

  const texts = items.map((item, index) => {
    const text = addText(scene, centerX, topY + index * spacing, item.label, font).setOrigin(0.5);
    text.setInteractive({ useHandCursor: true });
    text.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OVER, () => {
      if (!isActive() || !isEnabled(index)) return;
      if (selected !== index) playSfx(scene, SFX.uiMove);
      selected = index;
      redraw();
    });
    text.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
      if (!isActive() || !isEnabled(index)) return;
      playSfx(scene, SFX.uiSelect);
      item.onSelect();
    });
    return text;
  });

  function redraw(): void {
    // An item can be greyed out while it is selected (Continue, after Options' Reset progress): move on.
    if (!isEnabled(selected)) selected = items.findIndex((_, index) => isEnabled(index));
    texts.forEach((text, index) => {
      const label = items[index]?.label ?? '';
      if (!isEnabled(index)) {
        setTextColor(text.setText(label), COLORS.disabledText);
      } else if (index === selected) {
        setTextColor(text.setText(`> ${label} <`), COLORS.highlight);
      } else {
        setTextColor(text.setText(label), COLORS.text);
      }
    });
  }

  // Move to the next enabled item in `direction`, wrapping round the ends.
  function step(direction: 1 | -1): void {
    for (let distance = 1; distance <= items.length; distance++) {
      const index = (selected + direction * distance + items.length) % items.length;
      if (isEnabled(index)) {
        if (index !== selected) playSfx(scene, SFX.uiMove);
        selected = index;
        break;
      }
    }
    redraw();
  }

  onAction(scene, 'moveUp', () => {
    if (isActive()) step(-1);
  });
  onAction(scene, 'moveDown', () => {
    if (isActive()) step(1);
  });
  onAction(scene, 'confirm', () => {
    if (!isActive() || !isEnabled(selected)) return;
    playSfx(scene, SFX.uiSelect);
    items[selected]?.onSelect();
  });

  // Back from Options: an item may have changed (scene events outlive the scene: removed on shutdown).
  scene.events.on(Phaser.Scenes.Events.RESUME, redraw);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.RESUME, redraw));

  redraw();
  return texts;
}
