import Phaser from 'phaser';
import { MAZE_BLOOM, addMazeShaderStub } from './mazeLighting';

/** Tiny blank textures for the warm-up, one per texture slot a batch can use. */
const WARM_UP_KEY = 'shader-warm-up';

/**
 * Asks for every WebGL shader program the game draws with, once, as the game starts (BootScene's
 * first frame), so none is compiled in the middle of play (Milestone 5, phase 7).
 *
 * Why: WebGL compiles a program the first time something is drawn with it, and Phaser waited for
 * it, so that frame stalled. Measured in a visible tab over a run (seed 4, the intro, mazes 1–5):
 * the maze's shader 59 ms, its bloom 8–11 ms per pass, and Phaser's sprite batch once for each number
 * of textures a batch happened to use (2 on the Disclaimer, 4 and 5 on the Title, 3 on maze 1's first
 * frame), 23–37 ms each, plus the ladder's TileSprite (30 ms) and the shapes' (14 ms).
 *
 * How: main.ts turns on Phaser's `skipUnreadyShaders`: programs compile in parallel, off the main
 * thread (where the browser supports it), and anything whose program isn't ready yet is skipped for
 * those frames ("pop-in", Phaser's docs say, "unless you use a pre-touch strategy"). This is the
 * pre-touch: one frame of 1 × 1 objects that need each program, seen only by a 1 × 1 camera with the
 * maze's bloom, removed once drawn. By the time a screen needs a program, it has long been ready.
 * (Where parallel compiling isn't supported, Phaser compiles them all on this one frame instead,
 * behind the still "Press any key" screen.)
 *
 * The sprite batch's programs: one per number of textures in a batch, 1 up to the GPU's limit
 * (renderer.maxTextures, 16 here). Groups of 1, 2, 3 … different textures, each group ended by an
 * image in another blend mode (a change of blend mode ends a batch).
 */
export function warmUpShaders(scene: Phaser.Scene): void {
  const renderer = scene.renderer;
  if (!(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer)) return;
  const textureCount = renderer.maxTextures;
  const keys: string[] = [];
  for (let i = 0; i < textureCount; i++) {
    const key = `${WARM_UP_KEY}-${i}`;
    if (!scene.textures.exists(key)) scene.textures.createCanvas(key, 1, 1);
    keys.push(key);
  }

  const objects: Phaser.GameObjects.GameObject[] = [];
  for (let count = 1; count <= textureCount; count++) {
    for (const key of keys.slice(0, count)) objects.push(scene.add.image(0, 0, key).setOrigin(0));
    objects.push(scene.add.image(0, 0, keys[0] ?? '__DEFAULT').setOrigin(0).setBlendMode(Phaser.BlendModes.ADD));
  }
  objects.push(scene.add.tileSprite(0, 0, 1, 1, keys[0] ?? '__DEFAULT').setOrigin(0));
  objects.push(scene.add.rectangle(0, 0, 1, 1, 0x000000).setOrigin(0));
  objects.push(addMazeShaderStub(scene));

  // Only the 1 × 1 camera draws them (with the bloom, so its passes are asked for too).
  scene.cameras.main.ignore(objects);
  const camera = scene.cameras.add(0, 0, 1, 1);
  Phaser.Actions.AddEffectBloom(camera, MAZE_BLOOM);
  scene.game.events.once(Phaser.Core.Events.POST_RENDER, () => {
    for (const object of objects) object.destroy();
    scene.cameras.remove(camera);
    for (const key of keys) scene.textures.remove(key);
  });
}
