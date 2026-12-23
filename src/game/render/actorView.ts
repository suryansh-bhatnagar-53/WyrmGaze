import Phaser from 'phaser';
import type { HunterState } from '../../core/enemy';
import { tileAt, type Point } from '../../core/grid';
import type { MazeSim } from '../../core/mazeSim';
import { currentTile, drawnPosition, isMoving, type Mover } from '../../core/mover';
import { ATLASES } from '../assets/manifest';
import { COLORS, TILE_SIZE } from '../display';
import type { BowFrame } from '../gazeTimeline';
import { addText } from '../ui/text';
import { ENEMY_LIGHTS, carriedLightPosition, spriteTint, torchPosition, type PlacedLight, type Rgb } from './light';
import { tileCenter, type MazeLayout } from './mazeView';

/** A small mark above a hunter, so its state can be read at a glance. */
const HUNTER_MARKS: Record<HunterState, string> = { wander: '', shout: '!', chase: '!', search: '?', cooldown: 'z' };
/** Any hunter that can't detect the hero right now (after a catch, or out of stamina) shows this. */
const COOLDOWN_MARK = 'z';

/** The soft shadow under an actor's feet (the art pipeline's): an ellipse 6 × 2.2 px round (7.5, 14), 45% dark. */
const SHADOW_KEY = 'actor-shadow';
const SHADOW_DARKNESS = 0.45;

interface ActorSprite {
  readonly body: Phaser.GameObjects.Image;
  /** The actor's glowing pixels (eyes, flames), added on top at full brightness. */
  readonly glow: Phaser.GameObjects.Image;
  readonly shadow: Phaser.GameObjects.Image | null;
  facingLeft: boolean;
}

export interface ActorView {
  /**
   * Moves every sprite to where the rules say it is, and lights it with `lightAt` (maze pixels in,
   * light out). Call once per frame. `hunterVisibility` (Lights Out) says how much of a hunter
   * standing in a light is drawn, 0 to 1: its body, glow, shadow and mark together. `hunterPose`
   * (The Gaze) says which hunters are bowing.
   */
  update(
    sim: MazeSim,
    lightAt: (at: Point) => Rgb,
    hunterVisibility?: (light: Rgb) => number,
    hunterPose?: (hunterId: string, sim: MazeSim) => BowFrame | null,
  ): void;
  /** Where the hero's torch is, in maze pixels (after the last update). */
  torch(): Point;
  /**
   * The living hunters' lights (ASSETS.md's table, light.ts ENEMY_LIGHTS), where they are after the
   * last update. A hatchling bowed low (`bow1`) has its eyes shut, so it gives none.
   */
  enemyLights(): readonly PlacedLight[];
  /** The noise ring when a hunter shouts. */
  showShout(at: Point): void;
  /** A flash where a hunter burned. */
  showBurn(hunterId: string): void;
}

/**
 * The hero and the hunters, from the actors atlas. Every sprite faces right in the atlas, so a
 * flipX after a move left. A 1 px bob in the first half of each step, a shadow under each one
 * (not under a hunter in water: eels swim), and the glow frame drawn over it with ADD.
 */
export function createActorView(scene: Phaser.Scene, sim: MazeSim, layout: MazeLayout): ActorView {
  makeShadowTexture(scene);
  const spriteKey = sim.enemyType.spriteKey;

  // Made in three passes, so all shadows draw first, then all bodies, then all glows: fewer
  // switches between blend modes. The hero comes last in each, on top of hunters on its tile.
  const shadows = sim.hunters.map(() => makeShadow(scene));
  const heroShadow = makeShadow(scene);
  const bodies = sim.hunters.map(() => scene.add.image(0, 0, ATLASES.actors.key, spriteKey).setOrigin(0));
  const heroBody = scene.add.image(0, 0, ATLASES.actors.key, 'hero').setOrigin(0);
  const glows = sim.hunters.map(() => makeGlow(scene, spriteKey));
  const heroGlow = makeGlow(scene, 'hero');

  const hunters = new Map<string, ActorSprite & { readonly mark: Phaser.GameObjects.BitmapText }>();
  sim.hunters.forEach((hunter, i) => {
    const body = bodies[i];
    const glow = glows[i];
    if (!body || !glow) return;
    const mark = addText(scene, 0, 0, '', 'outline', COLORS.highlight).setOrigin(0.5, 1);
    hunters.set(hunter.id, { body, glow, shadow: shadows[i] ?? null, facingLeft: false, mark });
  });
  const hero: ActorSprite = { body: heroBody, glow: heroGlow, shadow: heroShadow, facingLeft: false };
  let torch: Point = { x: 0, y: 0 };
  const carried = ENEMY_LIGHTS[spriteKey] ?? null;
  let enemyLights: PlacedLight[] = [];

  /**
   * Puts one actor where its mover is drawn; returns its top-left corner in maze pixels and the
   * light where it stands. `shadow`: whether its shadow shows (a hunter swimming has none).
   */
  function place(
    actor: ActorSprite,
    mover: Mover,
    visible: boolean,
    shadow: boolean,
    lightAt: (at: Point) => Rgb,
  ): { corner: Point; light: Rgb } {
    const at = drawnPosition(mover);
    const mazeX = Math.round(at.x * TILE_SIZE);
    const mazeY = Math.round(at.y * TILE_SIZE);
    const x = layout.left + mazeX;
    const y = layout.top + mazeY;
    // The art pipeline's hop: up 1 px during the first half of a step.
    const bob = isMoving(mover) && mover.progress > 0 && mover.progress < 0.5 ? -1 : 0;
    const light = lightAt({ x: mazeX + TILE_SIZE / 2, y: mazeY + TILE_SIZE / 2 });
    const tint = spriteTint(light);
    actor.body
      .setPosition(x, y + bob)
      .setFlipX(actor.facingLeft)
      .setVisible(visible)
      .setTint(Phaser.Display.Color.GetColor(tint[0] * 255, tint[1] * 255, tint[2] * 255));
    actor.glow.setPosition(x, y + bob).setFlipX(actor.facingLeft).setVisible(visible);
    actor.shadow?.setPosition(x, y).setVisible(visible && shadow);
    return { corner: { x: mazeX, y: mazeY }, light };
  }

  /** Draws `alpha` of a hunter (Lights Out): hidden altogether at 0. */
  function fade(sprite: ActorSprite & { readonly mark: Phaser.GameObjects.BitmapText }, alpha: number): void {
    for (const part of [sprite.body, sprite.glow, sprite.shadow, sprite.mark]) {
      if (!part) continue;
      part.setAlpha(alpha);
      if (alpha <= 0) part.setVisible(false);
    }
  }

  /**
   * Draws a bowing hunter with its frame from sprites/hatchling (pack v1.7; only The Gaze gives a
   * pose, and its hunters are drake hatchlings), or puts back its usual actors frame (null). The
   * frames are 16 × 16 and face right like the actors, so place()'s position and flip still hold.
   */
  function showPose(sprite: ActorSprite, pose: BowFrame | null): void {
    if (pose === null) {
      if (sprite.body.texture.key === ATLASES.actors.key) return;
      sprite.body.setTexture(ATLASES.actors.key, spriteKey);
      sprite.glow.setTexture(ATLASES.actorsGlow.key, spriteKey);
      return;
    }
    if (sprite.body.texture.key === ATLASES.hatchling.key && sprite.body.frame.name === pose) return;
    sprite.body.setTexture(ATLASES.hatchling.key, pose);
    sprite.glow.setTexture(ATLASES.hatchlingGlow.key, pose);
  }

  return {
    update(
      current: MazeSim,
      lightAt: (at: Point) => Rgb,
      hunterVisibility?: (light: Rgb) => number,
      hunterPose?: (hunterId: string, sim: MazeSim) => BowFrame | null,
    ): void {
      const heroMover = current.hero;
      // The hero turns as soon as a key says so (even into a wall); up and down keep the last side.
      if (heroMover.facing === 'left') hero.facingLeft = true;
      if (heroMover.facing === 'right') hero.facingLeft = false;
      // Blink while invulnerable after a catch: 4 ticks on, 4 ticks off.
      const visible = heroMover.invulnerableTicks === 0 || Math.floor(heroMover.invulnerableTicks / 4) % 2 === 0;
      const { corner } = place(hero, heroMover, visible, true, lightAt);
      torch = torchPosition(corner.x, corner.y, hero.facingLeft);
      enemyLights = [];

      for (const hunter of current.hunters) {
        const sprite = hunters.get(hunter.id);
        if (!sprite) continue;
        if (hunter.to.x < hunter.from.x) sprite.facingLeft = true;
        if (hunter.to.x > hunter.from.x) sprite.facingLeft = false;
        const swimming = tileAt(current.maze.grid, currentTile(hunter)) === 'water';
        const { corner: hunterCorner, light } = place(sprite, hunter, hunter.alive, !swimming, lightAt);
        const pose = hunter.alive ? (hunterPose?.(hunter.id, current) ?? null) : null;
        // A bowing (or rising) hunter shows no mark: whatever it was doing waits until it is up.
        sprite.mark.setVisible(hunter.alive && pose === null);
        if (!hunter.alive) continue;
        if (carried && pose !== 'bow1') {
          const at = carriedLightPosition(carried, hunterCorner.x, hunterCorner.y, sprite.facingLeft);
          enemyLights.push({ at, light: carried.light });
        }
        sprite.mark.setPosition(sprite.body.x + TILE_SIZE / 2, sprite.body.y);
        showPose(sprite, pose);
        const mark = hunter.cooldownTicks > 0 ? COOLDOWN_MARK : HUNTER_MARKS[hunter.state];
        if (sprite.mark.text !== mark) sprite.mark.setText(mark);
        if (hunterVisibility) fade(sprite, hunterVisibility(light));
      }
    },

    torch(): Point {
      return torch;
    },

    enemyLights(): readonly PlacedLight[] {
      return enemyLights;
    },

    showShout(at: Point): void {
      const centre = tileCenter(layout, at);
      const ring = scene.add.circle(centre.x, centre.y, 3 * TILE_SIZE).setStrokeStyle(1, 0xffd36e).setScale(0.1);
      scene.tweens.add({
        targets: ring,
        scale: 1,
        alpha: 0,
        duration: 450,
        onComplete: () => ring.destroy(),
      });
    },

    showBurn(hunterId: string): void {
      const body = hunters.get(hunterId)?.body;
      if (!body) return;
      const flash = scene.add.rectangle(body.x + TILE_SIZE / 2, body.y + TILE_SIZE / 2, 12, 12, 0xff8a2a);
      scene.tweens.add({
        targets: flash,
        scale: 2,
        alpha: 0,
        duration: 300,
        onComplete: () => flash.destroy(),
      });
    },
  };
}

function makeShadow(scene: Phaser.Scene): Phaser.GameObjects.Image {
  return scene.add.image(0, 0, SHADOW_KEY).setOrigin(0);
}

function makeGlow(scene: Phaser.Scene, frame: string): Phaser.GameObjects.Image {
  return scene.add.image(0, 0, ATLASES.actorsGlow.key, frame).setOrigin(0).setBlendMode(Phaser.BlendModes.ADD);
}

/** The shadow, pixel for pixel as the art pipeline makes it (tools/art/demo_core.py, SHADOW). Made once per game. */
function makeShadowTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(SHADOW_KEY)) return;
  const texture = scene.textures.createCanvas(SHADOW_KEY, TILE_SIZE, TILE_SIZE);
  if (!texture) return;
  const context = texture.getContext();
  context.fillStyle = `rgba(0, 0, 0, ${SHADOW_DARKNESS})`;
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      if (((x - 7.5) / 6) ** 2 + ((y - 14) / 2.2) ** 2 <= 1) context.fillRect(x, y, 1, 1);
    }
  }
  texture.refresh();
}
