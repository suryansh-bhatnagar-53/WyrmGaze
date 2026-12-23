import Phaser from 'phaser';
import { pixelPerfectZoom } from './pixelZoom';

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

/** The zoom for the current window (see pixelZoom.ts for why it counts device pixels). */
export function currentPixelZoom(): number {
  return pixelPerfectZoom(window.innerWidth, window.innerHeight, window.devicePixelRatio, GAME_WIDTH, GAME_HEIGHT);
}

/**
 * Keeps the zoom pixel-perfect as the window changes size. Browser zoom
 * (Ctrl +/-) and moving to another monitor also fire a resize.
 */
export function keepPixelPerfectZoom(game: Phaser.Game): void {
  game.scale.on(Phaser.Scale.Events.RESIZE, () => {
    const zoom = currentPixelZoom();
    // setZoom() emits RESIZE itself, so only call it when the zoom must
    // change. Without this check the handler would call itself forever.
    if (zoom !== game.scale.zoom) {
      game.scale.setZoom(zoom);
    }
  });
}
