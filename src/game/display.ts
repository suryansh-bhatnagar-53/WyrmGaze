import Phaser from 'phaser';
import { BRIGHTNESS_RANGE } from '../core/save';
import { brightnessFilter, fillZoom, pixelPerfectZoom } from './pixelZoom';
import { saves } from './storage/saveStore';

/**
 * The native resolution. Everything is drawn at 480×270 and then scaled up by a
 * whole number, so every game pixel becomes a square block of screen pixels.
 * 480×270 is 16:9 and scales to exactly 1920×1080 at 4×.
 */
export const GAME_WIDTH = 480;
export const GAME_HEIGHT = 270;

/** Tiles and sprites are 16×16 px. */
export const TILE_SIZE = 16;

/**
 * The HUD strip across the top. The 240 px left below it fits 15 rows of tiles,
 * and the 480 px width fits 30 columns, so the largest maze (29×15) always fits.
 */
export const HUD_HEIGHT = 30;

/** A rectangle on screen, in game pixels. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Everything below the HUD: where a maze is played. */
export const PLAY_AREA: Rect = { x: 0, y: HUD_HEIGHT, width: GAME_WIDTH, height: GAME_HEIGHT - HUD_HEIGHT };

/** Placeholder colours for Milestones 0–2, until the real art arrives. */
export const COLORS = {
  background: 0x0b0b10,
  panel: 0x16161f,
  panelEdge: 0x3a3a4a,
  text: '#e8e0d0',
  dimText: '#8a8496',
  disabledText: '#4a4656',
  highlight: '#ffd36e',
  /** The highlight colour as a number, for shapes (text takes the string). */
  highlightFill: 0xffd36e,
  crimson: 0xc0283a,
  crimsonText: '#e0485a',
} as const;

/**
 * The zoom for the current window and the Scaling setting: whole device pixels ("sharp", see
 * pixelZoom.ts for why it counts device pixels) or the biggest fit ("fill").
 */
export function currentPixelZoom(): number {
  const zoom = saves().settings.scaling === 'fill' ? fillZoom : pixelPerfectZoom;
  return zoom(window.innerWidth, window.innerHeight, window.devicePixelRatio, GAME_WIDTH, GAME_HEIGHT);
}

/**
 * Keeps the picture matching the window and the Display settings (Options → Display):
 * - the zoom, when the window changes size (browser zoom, Ctrl +/-, another monitor and full screen
 *   all fire a resize) or the Scaling setting changes;
 * - the brightness, a CSS filter on the canvas, so it covers every scene with either renderer;
 * - the Full screen setting follows the browser: leaving full screen (Esc) turns it off.
 */
export function keepDisplaySettings(game: Phaser.Game): void {
  const fitZoom = (): void => {
    const zoom = currentPixelZoom();
    // setZoom() emits RESIZE itself, so only call it when the zoom must
    // change. Without this check the handler would call itself forever.
    if (zoom !== game.scale.zoom) game.scale.setZoom(zoom);
  };
  const showBrightness = (): void => {
    game.canvas.style.filter = brightnessFilter(saves().settings.brightness, BRIGHTNESS_RANGE);
  };
  game.scale.on(Phaser.Scale.Events.RESIZE, fitZoom);
  game.scale.on(Phaser.Scale.Events.LEAVE_FULLSCREEN, () => {
    if (saves().settings.fullScreen) saves().updateSettings({ fullScreen: false });
  });
  saves().onChange((save, before) => {
    if (save.settings.scaling !== before.settings.scaling) fitZoom();
    if (save.settings.brightness !== before.settings.brightness) showBrightness();
  });
  // The canvas exists once the game has booted.
  if (game.isBooted) showBrightness();
  else game.events.once(Phaser.Core.Events.BOOT, showBrightness);
}

/** Whether this browser lets the game go full screen (some phones and embedded frames don't). */
export function fullScreenAvailable(game: Phaser.Game): boolean {
  return game.device.fullscreen.available;
}

/**
 * Goes full screen or back, and saves the choice. Must be called from a key press or a click: a
 * browser only allows full screen then.
 */
export function setFullScreen(game: Phaser.Game, on: boolean): void {
  if (!fullScreenAvailable(game)) return;
  if (on && !game.scale.isFullscreen) game.scale.startFullscreen();
  else if (!on && game.scale.isFullscreen) game.scale.stopFullscreen();
  saves().updateSettings({ fullScreen: on });
}
