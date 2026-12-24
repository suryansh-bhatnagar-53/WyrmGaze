import Phaser from 'phaser';
import { MAZE_BLOOM, addMazeShaderStub } from './mazeLighting';

/** Tiny blank textures for the warm-up, one per texture slot a batch can use. */
const WARM_UP_KEY = 'shader-warm-up';

/**
 * Frames a stage may wait for its programs before the warm-up moves on anyway (a program asked for
 * once and never drawn again would otherwise keep it waiting for ever).
 */
const MAX_FRAMES_PER_STAGE = 90;

/** True once a warm-up has drawn every stage: a game needs only one. */
let finishedOnce = false;
/**
 * Each warm-up's textures get their own keys: BootScene's removes its own as it shuts down, in the
 * same step as AssetScene's starts.
 */
let warmUpsStarted = 0;

export interface ShaderWarmUp {
  /** True once every stage has been drawn and its programs are ready (at once on Canvas). */
  readonly done: boolean;
  /** Call every frame (BootScene.update()). */
  update(): void;
  /** Removes whatever is left, done or not (BootScene ends when a key is pressed). */
  destroy(): void;
}

/**
 * Asks for every WebGL shader program the game draws with, behind "PRESS ANY KEY", so none is
 * compiled in the middle of play (Milestone 5, phase 7).
 *
 * Why: WebGL compiles a program the first time something is drawn with it, and that frame stalled.
 * Measured in a visible tab over a run (seed 4, the intro, mazes 1–5): the maze's shader 59 ms, its
 * bloom 8–11 ms per pass, and Phaser's sprite batch once for each number of textures a batch
 * happened to use (2 on the Disclaimer, 4 and 5 on the Title, 3 on maze 1's first frame), 23–37 ms
 * each, plus the ladder's TileSprite (30 ms), filled shapes (14 ms) and outlined ones (the cards' box,
 * the shout's ring).
 *
 * How: main.ts turns on Phaser's `skipUnreadyShaders` (programs compile in parallel where the
 * browser supports it; an object whose program isn't ready is skipped for those frames), and this
 * draws 1 × 1 objects that need each program, seen only by a 1 × 1 camera with the maze's bloom.
 *
 * In stages, after the prompt: all at once, on the prompt's first frame, the 23 programs made that
 * one frame 400 ms long, because every call that has to wait for the GPU (a program's status, a new
 * framebuffer's) waited behind all of them; "PRESS ANY KEY" appeared up to 0.4 s later on a first
 * visit (production build, Fast 4G). So it waits until the prompt's own program is ready (the prompt
 * is on screen), then adds one small group, keeps it until its new programs are ready, removes it,
 * and adds the next. It takes about 0.7 s. A key pressed before the end ends BootScene, so AssetScene
 * (started by that key, running all game) starts it again; groups whose programs are made already
 * pass in a frame or two, and the rest compile behind the logo.
 *
 * The sprite batch's programs: one per number of textures in a batch, 1 up to the GPU's limit
 * (renderer.maxTextures, 16 here): groups of 1, 2, 3 … different textures, each ended by an image in
 * another blend mode (a change of blend mode ends a batch). The small camera ignores everything else
 * in the scene, or the prompt's own texture joins the batch and every count comes out one higher.
 */
export function startShaderWarmUp(scene: Phaser.Scene): ShaderWarmUp {
  const renderer = scene.renderer;
  if (!(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) || finishedOnce) {
    return { done: true, update: () => undefined, destroy: () => undefined };
  }
  // Phaser types the list loosely (`object`); each entry is a program wrapper.
  const programs = (): Record<string, Phaser.Renderer.WebGL.Wrappers.WebGLProgramWrapper> =>
    renderer.shaderProgramFactory.programs as Record<string, Phaser.Renderer.WebGL.Wrappers.WebGLProgramWrapper>;

  warmUpsStarted += 1;
  const keys: string[] = [];
  for (let i = 0; i < renderer.maxTextures; i++) {
    const key = `${WARM_UP_KEY}-${warmUpsStarted}-${i}`;
    scene.textures.createCanvas(key, 1, 1);
    keys.push(key);
  }
  const camera = scene.cameras.add(0, 0, 1, 1);
  const batchOf = (count: number): Phaser.GameObjects.GameObject[] => [
    ...keys.slice(0, count).map((key) => scene.add.image(0, 0, key).setOrigin(0)),
    scene.add.image(0, 0, keys[0] ?? '__DEFAULT').setOrigin(0).setBlendMode(Phaser.BlendModes.ADD),
  ];
  const stages: (() => Phaser.GameObjects.GameObject[])[] = [
    () => [addMazeShaderStub(scene)],
    () => {
      Phaser.Actions.AddEffectBloom(camera, MAZE_BLOOM);
      return [
        // A filled rectangle (FLAT), and an outlined circle (SHAPE: outlines, circles and ellipses,
        // e.g. the shout's ring and the cards' boxes).
        scene.add.rectangle(0, 0, 1, 1, 0x000000).setOrigin(0),
        // Black, like everything here: the 1 × 1 camera draws one pixel in the screen's corner.
        scene.add.circle(0, 0, 1).setStrokeStyle(1, 0x000000).setOrigin(0),
      ];
    },
  ];
  for (let count = 1; count <= keys.length; count += 2) {
    stages.push(() => [...batchOf(count), ...(count + 1 <= keys.length ? batchOf(count + 1) : [])]);
  }
  stages.push(() => [scene.add.tileSprite(0, 0, 1, 1, keys[0] ?? '__DEFAULT').setOrigin(0)]);

  let next = 0;
  let current: Phaser.GameObjects.GameObject[] = [];
  let before = new Set<string>();
  let framesWaited = 0;
  let framesSeen = 0;
  let done = false;

  const clear = (): void => {
    for (const object of current) object.destroy();
    current = [];
  };
  const finish = (): void => {
    clear();
    scene.cameras.remove(camera);
    for (const key of keys) scene.textures.remove(key);
    done = true;
  };

  return {
    get done(): boolean {
      return done;
    },

    update(): void {
      if (done) return;
      // The prompt is drawn for the first time after the first update: let it ask for its program.
      framesSeen += 1;
      if (framesSeen < 2) return;
      const all = programs();
      framesWaited += 1;
      if (current.length > 0) {
        // This stage has been drawn; wait for the programs it brought.
        const waiting = Object.keys(all).some((key) => !before.has(key) && all[key]?.compiling);
        if (waiting && framesWaited < MAX_FRAMES_PER_STAGE) return;
        clear();
      }
      // Anything else still compiling (at first, the prompt's own program) goes first.
      if (Object.values(all).some((program) => program.compiling) && framesWaited < MAX_FRAMES_PER_STAGE) return;
      const stage = stages[next];
      if (!stage) {
        finishedOnce = true;
        finish();
        return;
      }
      next += 1;
      before = new Set(Object.keys(all));
      current = stage();
      scene.cameras.main.ignore(current);
      // The 1 × 1 camera sees only this stage: the prompt's font in the same batch would add a
      // texture, and each batch would ask for the next count up (so 1, 3, 5 … were never compiled).
      const stageObjects = new Set(current);
      camera.ignore(scene.children.list.filter((object) => !stageObjects.has(object)));
      framesWaited = 0;
    },

    destroy(): void {
      if (!done) finish();
    },
  };
}
