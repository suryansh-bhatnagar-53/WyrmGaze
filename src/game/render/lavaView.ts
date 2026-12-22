import type Phaser from 'phaser';
import { indexOf, isInside, neighbours, tileAt, type Grid, type Point } from '../../core/grid';
import { ATLASES } from '../assets/manifest';
import { TILE_SIZE } from '../display';
import type { MazeLayout } from './mazeView';

/** The lava atlas has 8 frames, lava0 … lava7, played at 8 frames a second. */
const LAVA_FRAMES = 8;
const LAVA_FRAME_MS = 125;
/** A 1 px crust where lava meets open ground (ASSETS.md). */
const CRUST_COLOR = 0x3a1a18;

export interface LavaView {
  /** Tiles that just became lava. */
  addTiles(tiles: readonly Point[]): void;
  /** Steps the animation. Call every frame with the scene's clock (so it stops while paused). */
  update(timeMs: number): void;
}

/**
 * Lava tiles: one image per tile from the lava atlas. Each starts on frame (x + y) % 8, so the
 * repeat doesn't show, and all advance together. Lava glows by itself, so it is drawn over the
 * lit maze unlit (the bloom then picks it up). Where lava meets open ground, a 1 px crust.
 */
export function createLavaView(scene: Phaser.Scene, grid: Grid, layout: MazeLayout): LavaView {
  const tiles: { readonly image: Phaser.GameObjects.Image; readonly firstFrame: number }[] = [];
  const isLava = new Array<boolean>(grid.width * grid.height).fill(false);
  // Images are added as lava spreads, so they go in a layer: anything added later (the crust,
  // the actors) stays on top of them.
  const layer = scene.add.layer();
  const crust = scene.add.graphics();
  let shownStep = -1;

  const frameName = (firstFrame: number, step: number): string => `lava${(firstFrame + step) % LAVA_FRAMES}`;

  function drawCrust(): void {
    crust.clear().fillStyle(CRUST_COLOR);
    isLava.forEach((lava, index) => {
      if (!lava) return;
      const x = index % grid.width;
      const y = Math.floor(index / grid.width);
      const left = layout.left + x * TILE_SIZE;
      const top = layout.top + y * TILE_SIZE;
      for (const next of neighbours(grid, { x, y })) {
        if (isLava[indexOf(grid, next)] || tileAt(grid, next) === 'wall') continue;
        if (next.x > x) crust.fillRect(left + TILE_SIZE - 1, top, 1, TILE_SIZE);
        if (next.x < x) crust.fillRect(left, top, 1, TILE_SIZE);
        if (next.y > y) crust.fillRect(left, top + TILE_SIZE - 1, TILE_SIZE, 1);
        if (next.y < y) crust.fillRect(left, top, TILE_SIZE, 1);
      }
    });
  }

  return {
    addTiles(newTiles: readonly Point[]): void {
      for (const tile of newTiles) {
        if (!isInside(grid, tile)) continue;
        isLava[indexOf(grid, tile)] = true;
        const firstFrame = (tile.x + tile.y) % LAVA_FRAMES;
        const image = scene.add
          .image(layout.left + tile.x * TILE_SIZE, layout.top + tile.y * TILE_SIZE, ATLASES.lava.key, frameName(firstFrame, Math.max(shownStep, 0)))
          .setOrigin(0);
        layer.add(image);
        tiles.push({ image, firstFrame });
      }
      drawCrust();
    },

    update(timeMs: number): void {
      const step = Math.floor(timeMs / LAVA_FRAME_MS) % LAVA_FRAMES;
      if (step === shownStep) return;
      shownStep = step;
      for (const { image, firstFrame } of tiles) image.setFrame(frameName(firstFrame, step));
    },
  };
}
