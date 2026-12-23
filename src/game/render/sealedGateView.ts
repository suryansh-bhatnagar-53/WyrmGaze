import Phaser from 'phaser';
import { samePoint, type Point } from '../../core/grid';
import type { MazeSim, SimEvent } from '../../core/mazeSim';
import { currentTile } from '../../core/mover';
import type { SealedGate } from '../../core/trials/sealedGate';
import { ATLASES, SFX, TRIAL_FRAMES, UNSEAL_FPS } from '../assets/manifest';
import { REDUCED_GLOW } from '../comfort';
import { TILE_SIZE } from '../display';
import { saves } from '../storage/saveStore';
import { spriteTint, type Rgb } from './light';
import type { LitMaze } from './mazeLighting';
import { SOFT_GLOW_KEY, burstRing, makeSoftGlowTexture } from './trialArt';
import type { PlayEffect, TrialView } from './trialView';
import { tileCenter, type MazeLayout } from './mazeView';

/**
 * Sealed Gate on screen (sprites/trial, asset pack v1.6; ASSETS.md, "Final trials"):
 * - a rune stone on each rune's tile (`rune0`, `rune1`: a different glyph each), floating: a 1 px bob;
 * - the seal over the exit (`exit_seal`, see-through in the middle) until both runes are taken;
 *   then it breaks (`exit_unseal0..3`, once, at 10 fps) and nothing is left.
 * Each is lit like the actors (the light where it lies, never below SPRITE_MIN_LIGHT), with its
 * glowing pixels (glyphs, the seal's ring) added on top, as the actors' glow pass does. The HUD
 * shows the runes held (HudScene, hud/runes).
 */

/** The runes' cold cyan: the ring when one is taken. */
const RUNE_COLOR = 0x8fe9ff;
const SEAL_GLOW = 0xa060ff;
const OPEN_GLOW = 0xffd88a;
/** Full light: the maze is drawn from placeholder blocks, or unlit. */
const UNLIT: Rgb = [1, 1, 1];
/** The gate opens a moment after the last rune's own sound, so the two don't land together. */
const UNSEAL_DELAY_MS = 300;
const UNSEAL_FRAME_MS = 1000 / UNSEAL_FPS;

/** A sprite and its glowing pixels, drawn at the same place with the same frame. */
interface LitSprite {
  readonly body: Phaser.GameObjects.Image;
  readonly glow: Phaser.GameObjects.Image;
}

export function createSealedGateView(
  scene: Phaser.Scene,
  gate: SealedGate,
  layout: MazeLayout,
  exit: Point,
  litMaze: LitMaze | null,
  play: PlayEffect,
): TrialView {
  makeSoftGlowTexture(scene);

  // Made before the actors (the runes are placed when the sim is made, which is before this view),
  // so the hero and the hunters walk over them.
  const runes = gate.runes.map((rune, i) => {
    const frame = TRIAL_FRAMES.runes[i % TRIAL_FRAMES.runes.length] ?? TRIAL_FRAMES.runes[0];
    return { at: rune.at, sprite: litSprite(scene, tileCenter(layout, rune.at), frame) };
  });

  // The seal: a soft violet glow under it flares while the hero stands on the sealed exit.
  const exitCentre = tileCenter(layout, exit);
  const sealGlow = scene.add
    .image(exitCentre.x, exitCentre.y, SOFT_GLOW_KEY)
    .setDisplaySize(3 * TILE_SIZE, 3 * TILE_SIZE)
    .setTint(SEAL_GLOW)
    .setBlendMode(Phaser.BlendModes.ADD);
  const seal = litSprite(scene, exitCentre, TRIAL_FRAMES.seal);
  let sealed = true;
  /** When the seal started breaking (the scene's clock), or null: still whole. */
  let unsealStartMs: number | null = null;

  /** The light where a tile is, for a sprite on it. */
  const lightOn = (tile: Point): Rgb =>
    litMaze ? litMaze.lightAt({ x: tile.x * TILE_SIZE + TILE_SIZE / 2, y: tile.y * TILE_SIZE + TILE_SIZE / 2 }) : UNLIT;

  function unseal(): void {
    play(SFX.gateUnseal);
    unsealStartMs = scene.time.now;
    sealGlow.setTint(OPEN_GLOW);
  }

  return {
    afterTick(_sim: MazeSim, events: readonly SimEvent[]): void {
      for (const event of events) {
        if (event.type === 'runeTaken') {
          const rune = runes.find((candidate) => samePoint(candidate.at, event.at));
          rune?.sprite.body.setVisible(false);
          rune?.sprite.glow.setVisible(false);
          const centre = tileCenter(layout, event.at);
          burstRing(scene, centre.x, centre.y, 2 * TILE_SIZE, RUNE_COLOR, 0, glowStrength());
          play(SFX.runePickup);
        } else if (event.type === 'gateUnsealed') {
          sealed = false;
          scene.time.delayedCall(UNSEAL_DELAY_MS, unseal);
        }
      }
    },

    update(sim: MazeSim): void {
      // Presentation only, so real time is fine: each rune floats on its own beat, its glow
      // shimmering slowly with it.
      const seconds = scene.time.now / 1000;
      runes.forEach((rune, i) => {
        const beat = Math.sin(seconds * 2.4 + i * 1.6);
        const centre = tileCenter(layout, rune.at);
        placeLitSprite(rune.sprite, centre.x, centre.y + (beat > 0 ? -1 : 0), lightOn(rune.at));
        rune.sprite.glow.setAlpha(0.85 + 0.15 * beat);
      });

      if (sealed) {
        // Standing on the sealed exit: the seal flares, so it is clear why nothing happens.
        const blocked = samePoint(currentTile(sim.hero), exit);
        sealGlow.setAlpha(blocked ? 0.8 : 0.2 + 0.05 * Math.sin(seconds * 2));
        placeLitSprite(seal, exitCentre.x, exitCentre.y, lightOn(exit));
        return;
      }
      if (unsealStartMs === null) return; // the 0.3 s before it breaks
      // The seal breaks: four frames once, then nothing (and its glow fades with them).
      const index = Math.floor((scene.time.now - unsealStartMs) / UNSEAL_FRAME_MS);
      const frame = TRIAL_FRAMES.unseal[index];
      if (frame === undefined) {
        seal.body.setVisible(false);
        seal.glow.setVisible(false);
        sealGlow.setVisible(false);
        return;
      }
      if (seal.body.frame.name !== frame) {
        seal.body.setFrame(frame);
        seal.glow.setFrame(frame).setAlpha(glowStrength());
      }
      sealGlow.setAlpha(0.5 * (1 - index / TRIAL_FRAMES.unseal.length) * glowStrength());
      placeLitSprite(seal, exitCentre.x, exitCentre.y, lightOn(exit));
    },
  };
}

/** The seal breaking and a rune's ring at half strength with Reduce flashes on (D9). */
function glowStrength(): number {
  return saves().settings.reduceFlashes ? REDUCED_GLOW : 1;
}

/** A sprites/trial frame and its glowing pixels (ADD), centred on `at`. */
function litSprite(scene: Phaser.Scene, at: Point, frame: string): LitSprite {
  const body = scene.add.image(at.x, at.y, ATLASES.trial.key, frame);
  const glow = scene.add.image(at.x, at.y, ATLASES.trialGlow.key, frame).setBlendMode(Phaser.BlendModes.ADD);
  return { body, glow };
}

/** Moves a sprite and lights its body with `light`, as actorView does for the actors. */
function placeLitSprite(sprite: LitSprite, x: number, y: number, light: Rgb): void {
  const tint = spriteTint(light);
  sprite.body.setPosition(x, y).setTint(Phaser.Display.Color.GetColor(tint[0] * 255, tint[1] * 255, tint[2] * 255));
  sprite.glow.setPosition(x, y);
}
