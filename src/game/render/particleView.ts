import Phaser from 'phaser';
import type { Grid, Point } from '../../core/grid';
import { ATLASES } from '../assets/manifest';
import {
  PARTICLE_KINDS,
  addLava,
  burnBurst,
  caveEmitters,
  createParticles,
  dustAppearance,
  glowingWallTiles,
  particleFade,
  particleFrame,
  particleRotation,
  stepParticles,
  type ParticleKind,
  type PixelData,
} from '../particles';
import { spriteTint, type Rgb } from './light';
import type { MazeLayout } from './mazeView';

/** After a stall (a slow frame, a debugger pause), particles move on at most this much at once. */
const MAX_STEP_SECONDS = 0.1;

export interface ParticleView {
  /**
   * Moves the particles on by the frame's time and draws them. `lightAt` lights the dust and smoke;
   * `glowAt` says how much of a glowing one shows (Lights Out puts the glow out away from the exit).
   */
  update(deltaMs: number, lightAt: (at: Point) => Rgb, glowAt: (at: Point) => number): void;
  /** Tiles that just became lava: their sparks, embers and smoke start. */
  addLava(tiles: readonly Point[]): void;
  /** A hunter burned on this tile: a burst of sparks and a puff of smoke. */
  burn(tile: Point): void;
}

export interface ParticleViewOptions {
  /** The cave (its environment id): which particles it has (particles.ts CAVE_PARTICLES). */
  readonly environmentId: string;
  readonly grid: Grid;
  readonly layout: MazeLayout;
  /**
   * The maze art's emissive layer, read only for a cave whose particles rise from its lava pits (the
   * Forge: particles.ts glowingWallTiles() finds them there; about 2 ms, once).
   */
  readonly readEmissive: () => PixelData;
  readonly seed: number;
}

/**
 * Draws a maze's particles (particles.ts decides everything; this only shows it). Two pools of
 * images, made as they are needed and reused frame after frame: the glowing kinds from the
 * particles' emissive layer, added; dust and smoke from the base layer, lit. Made after the actors,
 * so particles float over them (both layers sit where the view is made in the scene's list).
 */
export function createParticleView(scene: Phaser.Scene, options: ParticleViewOptions): ParticleView {
  const emitters = caveEmitters(options.environmentId);
  const fromPits = emitters.some((emitter) => emitter.from.some(([area]) => area === 'glowingWalls'));
  const system = createParticles({
    grid: options.grid,
    emitters,
    glowingWalls: fromPits ? glowingWallTiles(options.readEmissive(), options.grid) : [],
    seed: options.seed,
  });
  const { layout } = options;
  const glowing: Phaser.GameObjects.Image[] = [];
  const lit: Phaser.GameObjects.Image[] = [];
  // One layer per pool, lit under glowing: the images are made as they are needed, so on the scene's
  // own list the two kinds would mix, and every change between normal and added drawing starts a
  // new batch on the GPU. In two layers there is one change a frame, however many particles.
  const litLayer = scene.add.layer();
  const glowLayer = scene.add.layer();

  /** The pool's image number `index`, made if the pool is that short. */
  function imageFrom(pool: Phaser.GameObjects.Image[], index: number, glow: boolean): Phaser.GameObjects.Image {
    const existing = pool[index];
    if (existing) return existing;
    const image = scene.add.image(0, 0, glow ? ATLASES.particlesGlow.key : ATLASES.particles.key, 'dust0');
    if (glow) image.setBlendMode(Phaser.BlendModes.ADD);
    (glow ? glowLayer : litLayer).add(image);
    pool.push(image);
    return image;
  }

  return {
    update(deltaMs: number, lightAt: (at: Point) => Rgb, glowAt: (at: Point) => number): void {
      stepParticles(system, Math.min(deltaMs / 1000, MAX_STEP_SECONDS));
      let glowingUsed = 0;
      let litUsed = 0;
      for (const particle of system.particles) {
        const kind: ParticleKind = PARTICLE_KINDS[particle.kind];
        const at = { x: particle.x, y: particle.y };
        let alpha = particleFade(particle);
        let image: Phaser.GameObjects.Image;
        if (kind.look === 'glow') {
          alpha *= glowAt(at);
          if (alpha <= 0) continue;
          image = imageFrom(glowing, glowingUsed++, true);
        } else {
          const light = lightAt(at);
          let tint: Rgb;
          if (kind.look === 'dust') {
            const look = dustAppearance(light);
            alpha *= look.alpha;
            tint = look.tint;
          } else {
            tint = spriteTint(light);
          }
          if (alpha <= 0) continue;
          image = imageFrom(lit, litUsed++, false);
          image.setTint(Phaser.Display.Color.GetColor(tint[0] * 255, tint[1] * 255, tint[2] * 255));
        }
        const frame = particleFrame(particle);
        if (image.frame.name !== frame) image.setFrame(frame);
        image
          .setPosition(layout.left + particle.x, layout.top + particle.y)
          .setRotation(kind.turns ? particleRotation(particle) : 0)
          .setAlpha(alpha)
          .setVisible(true);
      }
      for (let i = glowingUsed; i < glowing.length; i++) glowing[i]?.setVisible(false);
      for (let i = litUsed; i < lit.length; i++) lit[i]?.setVisible(false);
    },

    addLava(tiles: readonly Point[]): void {
      addLava(system, tiles);
    },

    burn(tile: Point): void {
      burnBurst(system, tile);
    },
  };
}
