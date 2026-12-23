import Phaser from 'phaser';
import type { HunterState } from '../../core/enemy';
import { tileAt, type Point } from '../../core/grid';
import type { MazeSim } from '../../core/mazeSim';
import { currentTile, drawnPosition, isMoving, type Mover } from '../../core/mover';
import { ATLASES } from '../assets/manifest';
import { COLORS, TILE_SIZE } from '../display';
import type { BowFrame } from '../gazeTimeline';
import { addText } from '../ui/text';
import { spriteTint, torchPosition, type Rgb } from './light';
import { tileCenter, type MazeLayout } from './mazeView';

/** A small mark above a hunter, so its state can be read at a glance. */
const HUNTER_MARKS: Record<HunterState, string> = { wander: '', shout: '!', chase: '!', search: '?', cooldown: 'z' };
/** Any hunter that can't detect the hero right now (after a catch, or out of stamina) shows this. */
const COOLDOWN_MARK = 'z';

/**
 * The stand-in bow, until asset pack v1.7 brings sprites/hatchling (bow0, bow1): the usual frame
 * tipped forward round the middle of its feet (head first), and a little squashed.
 */
const STAND_IN_BOW: Readonly<Record<BowFrame, { angle: number; squash: number }>> = {
  bow0: { angle: 20, squash: 0.92 },
  bow1: { angle: 40, squash: 0.82 },
};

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

  const hunters = new Map<string, ActorSprite & { readonly mark: Phaser.GameObjects.Text }>();
  sim.hunters.forEach((hunter, i) => {
    const body = bodies[i];
    const glow = glows[i];
    if (!body || !glow) return;
    const mark = addText(scene, 0, 0, '', 'body', COLORS.highlight).setOrigin(0.5, 1);
    hunters.set(hunter.id, { body, glow, shadow: shadows[i] ?? null, facingLeft: false, mark });
  });
  const hero: ActorSprite = { body: heroBody, glow: heroGlow, shadow: heroShadow, facingLeft: false };
  let torch: Point = { x: 0, y: 0 };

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
  function fade(sprite: ActorSprite & { readonly mark: Phaser.GameObjects.Text }, alpha: number): void {
    for (const part of [sprite.body, sprite.glow, sprite.shadow, sprite.mark]) {
      if (!part) continue;
      part.setAlpha(alpha);
      if (alpha <= 0) part.setVisible(false);
    }
  }

  /**
   * Draws a bowing hunter (the stand-in, STAND_IN_BOW), or puts it back to its usual sprite (null).
   * Called after place(), which has put the sprite's top-left corner where it stands.
   */
  function standInBow(sprite: ActorSprite, pose: BowFrame | null): void {
    for (const part of [sprite.body, sprite.glow]) {
      if (pose === null) {
        if (part.angle !== 0) part.setOrigin(0).setAngle(0).setScale(1);
        continue;
      }
      const { angle, squash } = STAND_IN_BOW[pose];
      // Turn round the middle of its feet; the head is on the side it faces.
      part
        .setOrigin(0.5, 1)
        .setPosition(part.x + TILE_SIZE / 2, part.y + TILE_SIZE)
        .setAngle(sprite.facingLeft ? -angle : angle)
        .setScale(1, squash);
    }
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

      for (const hunter of current.hunters) {
        const sprite = hunters.get(hunter.id);
        if (!sprite) continue;
        if (hunter.to.x < hunter.from.x) sprite.facingLeft = true;
        if (hunter.to.x > hunter.from.x) sprite.facingLeft = false;
        const swimming = tileAt(current.maze.grid, currentTile(hunter)) === 'water';
        const { light } = place(sprite, hunter, hunter.alive, !swimming, lightAt);
        const pose = hunter.alive ? (hunterPose?.(hunter.id, current) ?? null) : null;
        // A bowing hunter shows no mark: whatever it was doing waits until it rises.
        sprite.mark.setVisible(hunter.alive && pose === null);
        if (!hunter.alive) continue;
        sprite.mark.setPosition(sprite.body.x + TILE_SIZE / 2, sprite.body.y);
        standInBow(sprite, pose);
        const mark = hunter.cooldownTicks > 0 ? COOLDOWN_MARK : HUNTER_MARKS[hunter.state];
        if (sprite.mark.text !== mark) sprite.mark.setText(mark);
        if (hunterVisibility) fade(sprite, hunterVisibility(light));
      }
    },

    torch(): Point {
      return torch;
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
