import Phaser from 'phaser';
import { samePoint, type Point } from '../../core/grid';
import type { MazeSim, SimEvent } from '../../core/mazeSim';
import { currentTile } from '../../core/mover';
import type { SealedGate } from '../../core/trials/sealedGate';
import { SFX } from '../assets/manifest';
import { playSfx } from '../audio/sfx';
import { TILE_SIZE } from '../display';
import { SOFT_GLOW_KEY, burstRing, makePixelTexture, makeSoftGlowTexture } from './trialArt';
import type { TrialView } from './trialView';
import { tileCenter, type MazeLayout } from './mazeView';

/**
 * Sealed Gate on screen: the rune keys, glowing where they lie, and the seal over the exit until
 * both are picked up. Drawn in code until asset pack v1.6 (its names are kept for then:
 * sprites/trial `rune0..2`, `exit_seal`, `exit_unseal0..3`). The HUD shows the runes held
 * (HudScene, RUNE_COLOR).
 */

/** The runes' cold blue-white, unlike anything else in the Antechamber's warm light. */
export const RUNE_COLOR = 0x8fe9ff;
const RUNE_CSS = '#8fe9ff';
const SEAL_EDGE_CSS = '#c08aff';
const SEAL_FILL_CSS = '#2a1838';
const SEAL_GLOW = 0xa060ff;
const OPEN_GLOW = 0xffd88a;
const RUNE_KEY = 'sealed-gate-rune';
const SEAL_KEY = 'sealed-gate-seal';
/** The gate opens a moment after the last rune's own sound, so the two don't land together. */
const UNSEAL_DELAY_MS = 300;

interface RuneSprite {
  readonly at: Point;
  readonly body: Phaser.GameObjects.Image;
  readonly glow: Phaser.GameObjects.Image;
}

export function createSealedGateView(scene: Phaser.Scene, gate: SealedGate, layout: MazeLayout, exit: Point): TrialView {
  makeSoftGlowTexture(scene);
  makeRuneTextures(scene);

  // The runes are placed when the sim is made (onMazeStart), which is before this view.
  const runes: RuneSprite[] = gate.runes.map((rune) => {
    const centre = tileCenter(layout, rune.at);
    const glow = scene.add
      .image(centre.x, centre.y, SOFT_GLOW_KEY)
      .setDisplaySize(3 * TILE_SIZE, 3 * TILE_SIZE)
      .setTint(RUNE_COLOR)
      .setBlendMode(Phaser.BlendModes.ADD);
    const body = scene.add.image(centre.x, centre.y, RUNE_KEY).setBlendMode(Phaser.BlendModes.ADD);
    return { at: rune.at, body, glow };
  });

  const exitCentre = tileCenter(layout, exit);
  const sealGlow = scene.add
    .image(exitCentre.x, exitCentre.y, SOFT_GLOW_KEY)
    .setDisplaySize(3 * TILE_SIZE, 3 * TILE_SIZE)
    .setTint(SEAL_GLOW)
    .setBlendMode(Phaser.BlendModes.ADD);
  const seal = scene.add.image(exitCentre.x, exitCentre.y, SEAL_KEY);
  let sealed = true;

  function unseal(): void {
    playSfx(scene, SFX.gateUnseal);
    burstRing(scene, exitCentre.x, exitCentre.y, 3 * TILE_SIZE, OPEN_GLOW);
    sealGlow.setTint(OPEN_GLOW);
    scene.tweens.add({ targets: seal, scale: 1.8, alpha: 0, duration: 450, ease: 'Quad.Out' });
  }

  return {
    afterTick(_sim: MazeSim, events: readonly SimEvent[]): void {
      for (const event of events) {
        if (event.type === 'runeTaken') {
          const rune = runes.find((candidate) => samePoint(candidate.at, event.at));
          rune?.body.setVisible(false);
          rune?.glow.setVisible(false);
          const centre = tileCenter(layout, event.at);
          burstRing(scene, centre.x, centre.y, 2 * TILE_SIZE, RUNE_COLOR);
          playSfx(scene, SFX.runePickup);
        } else if (event.type === 'gateUnsealed') {
          sealed = false;
          scene.time.delayedCall(UNSEAL_DELAY_MS, unseal);
        }
      }
    },

    update(sim: MazeSim): void {
      // A slow shimmer, the runes a quarter-beat apart (presentation only, so real time is fine).
      const seconds = scene.time.now / 1000;
      runes.forEach((rune, i) => {
        const beat = Math.sin(seconds * 3 + i * 1.6);
        rune.body.setAlpha(0.8 + 0.2 * beat);
        rune.glow.setAlpha(0.45 + 0.15 * beat);
      });
      if (sealed) {
        // Standing on the sealed exit: the seal flares, so it is clear why nothing happens.
        const blocked = samePoint(currentTile(sim.hero), exit);
        sealGlow.setAlpha(blocked ? 0.9 : 0.35 + 0.1 * Math.sin(seconds * 2));
      } else {
        sealGlow.setAlpha(0.4);
      }
    },
  };
}

/**
 * The rune: a hollow diamond with a dot in the middle. The seal: a dark slab with a violet rim
 * and a cross, over the exit tile.
 */
function makeRuneTextures(scene: Phaser.Scene): void {
  makePixelTexture(scene, RUNE_KEY, TILE_SIZE, (x, y) => {
    const fromCentre = Math.abs(x - 7.5) + Math.abs(y - 7.5);
    if ((fromCentre >= 4.5 && fromCentre <= 6) || fromCentre <= 1) return RUNE_CSS;
    return null;
  });
  makePixelTexture(scene, SEAL_KEY, TILE_SIZE, (x, y) => {
    if (x < 1 || y < 1 || x > 14 || y > 14) return null;
    if (x === 1 || y === 1 || x === 14 || y === 14) return SEAL_EDGE_CSS;
    if ((x === y || x === 15 - y) && x > 3 && x < 12) return SEAL_EDGE_CSS;
    return SEAL_FILL_CSS;
  });
}
