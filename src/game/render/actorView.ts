import type Phaser from 'phaser';
import type { HunterState } from '../../core/enemy';
import type { Direction, Point } from '../../core/grid';
import type { MazeSim } from '../../core/mazeSim';
import { drawnPosition } from '../../core/mover';
import { COLORS, TILE_SIZE } from '../display';
import { addText } from '../ui/text';
import { tileCenter, type MazeLayout } from './mazeView';

const ACTOR_SIZE = 12;
const HERO_COLOR = 0xe8e0d0;
const HUNTER_COLORS: Record<HunterState, number> = {
  wander: 0x8d6cc8,
  shout: 0xffd36e,
  chase: 0xd23c50,
  search: 0xe0a030,
  cooldown: 0x56607a,
};
/** A small mark above a hunter, so its state can be read at a glance. */
const HUNTER_MARKS: Record<HunterState, string> = { wander: '', shout: '!', chase: '!', search: '?', cooldown: 'z' };
/** Any hunter that can't detect the hero right now (after a catch, or out of stamina) shows this. */
const COOLDOWN_MARK = 'z';
const FACING_OFFSET: Record<Direction, Point> = {
  up: { x: 0, y: -4 },
  right: { x: 4, y: 0 },
  down: { x: 0, y: 4 },
  left: { x: -4, y: 0 },
};

interface HunterSprite {
  readonly body: Phaser.GameObjects.Rectangle;
  readonly mark: Phaser.GameObjects.Text;
}

export interface ActorView {
  /** Moves every box to where the rules say it is. Call once per frame. */
  update(sim: MazeSim): void;
  /** The noise ring when a hunter shouts. */
  showShout(at: Point): void;
  /** A flash where a hunter burned. */
  showBurn(hunterId: string): void;
}

/** Placeholder boxes for the hero and the hunters (real sprites in Milestone 3). */
export function createActorView(scene: Phaser.Scene, sim: MazeSim, layout: MazeLayout): ActorView {
  const hunters = new Map<string, HunterSprite>();
  for (const hunter of sim.hunters) {
    hunters.set(hunter.id, {
      body: scene.add.rectangle(0, 0, ACTOR_SIZE, ACTOR_SIZE, HUNTER_COLORS.wander),
      mark: addText(scene, 0, 0, '', 'body', COLORS.highlight).setOrigin(0.5, 1),
    });
  }
  // The hero is added last so it is drawn on top of hunters on the same tile.
  const hero = scene.add.rectangle(0, 0, ACTOR_SIZE, ACTOR_SIZE, HERO_COLOR);
  const heroFacing = scene.add.rectangle(0, 0, 4, 4, COLORS.background);

  const centreOf = (position: Point): Point => tileCenter(layout, position);

  return {
    update(current: MazeSim): void {
      const heroAt = centreOf(drawnPosition(current.hero));
      hero.setPosition(heroAt.x, heroAt.y);
      const offset = FACING_OFFSET[current.hero.facing];
      heroFacing.setPosition(heroAt.x + offset.x, heroAt.y + offset.y);
      // Blink while invulnerable after a catch: 4 ticks on, 4 ticks off.
      const visible = current.hero.invulnerableTicks === 0 || Math.floor(current.hero.invulnerableTicks / 4) % 2 === 0;
      hero.setVisible(visible);
      heroFacing.setVisible(visible);

      for (const hunter of current.hunters) {
        const sprite = hunters.get(hunter.id);
        if (!sprite) continue;
        sprite.body.setVisible(hunter.alive);
        sprite.mark.setVisible(hunter.alive);
        if (!hunter.alive) continue;
        const at = centreOf(drawnPosition(hunter));
        sprite.body.setPosition(at.x, at.y);
        sprite.body.setFillStyle(HUNTER_COLORS[hunter.state]);
        sprite.mark.setPosition(at.x, at.y - ACTOR_SIZE / 2);
        const mark = hunter.cooldownTicks > 0 ? COOLDOWN_MARK : HUNTER_MARKS[hunter.state];
        if (sprite.mark.text !== mark) sprite.mark.setText(mark);
      }
    },

    showShout(at: Point): void {
      const centre = centreOf(at);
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
      const flash = scene.add.rectangle(body.x, body.y, ACTOR_SIZE, ACTOR_SIZE, 0xff8a2a);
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
