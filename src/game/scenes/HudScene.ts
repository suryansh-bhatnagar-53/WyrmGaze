import Phaser from 'phaser';
import { secondsLeft, type MazeSim } from '../../core/mazeSim';
import { drawnPosition } from '../../core/mover';
import { MAZES_PER_RUN } from '../../core/runShape';
import type { FinalTrial } from '../../core/trials/finalTrial';
import type { TheGaze } from '../../core/trials/theGaze';
import { STARTING_HEARTS } from '../../core/tuning';
import { ATLASES } from '../assets/manifest';
import { isMuted } from '../audio/mute';
import { COLORS, GAME_WIDTH, HUD_HEIGHT } from '../display';
import { gazeEyeFrame } from '../gazeTimeline';
import { RUNE_COLOR } from '../render/sealedGateView';
import { SceneKey } from '../sceneKeys';
import { addText } from '../ui/text';

export interface HudSceneData {
  mazeNumber: number;
  caveName: string;
  /** The maze's rules state. The HUD only reads it, never changes it. */
  sim: MazeSim;
  /** Maze 6's trial: Sealed Gate shows the runes held, The Gaze moves the eyes. Null otherwise. */
  trial: FinalTrial | null;
}

/** The Wyrm's eyes: five frames, from looking far left to far right, drawn at 2× (84 × 16). */
const EYE_LOOKS = ['-2', '-1', '+0', '+1', '+2'] as const;
const EYE_SCALE = 2;
/**
 * The Gaze, until asset pack v1.6 adds the eyes' `shut`, `half` and `wide±n` frames: the usual
 * frame squashed to a slit when shut, half open for the warning, and bigger and red when open.
 */
const PLACEHOLDER_EYES = {
  shut: { scaleY: 0.25, scaleX: 1, tint: 0x8a6a6a },
  half: { scaleY: 0.6, scaleX: 1, tint: 0xffffff },
  wide: { scaleY: 1.25, scaleX: 1.1, tint: 0xff5a5a },
} as const;
/** Hearts (7 × 6 px) sit 9 px apart, as in the art pipeline's HUD. */
const HEART_SPACING = 9;
/** Sealed Gate's runes, under the hearts: 7 × 7 squares until v1.6's hud/runes `empty` / `full`. */
const RUNE_SIZE = 7;
const RUNE_ROW_Y = 21;

/**
 * The HUD strip across the top of a maze. It is its own scene, drawn above
 * MazeScene, so it has its own camera: screen shake, Lights Out darkness and
 * zoom on the maze camera never touch the HUD.
 * Every frame it reads the maze's state and shows hearts, hunters, steps, the
 * timer, and the Wyrm's eyes, which look towards the hero.
 */
export class HudScene extends Phaser.Scene {
  private sim!: MazeSim;
  private trial: FinalTrial | null = null;
  private hearts: Phaser.GameObjects.Image[] = [];
  private runeMarks: Phaser.GameObjects.Rectangle[] = [];
  private eyes!: Phaser.GameObjects.Image;
  private huntersLabel!: Phaser.GameObjects.Text;
  private stepsLabel!: Phaser.GameObjects.Text;
  private timeLabel!: Phaser.GameObjects.Text;

  constructor() {
    super(SceneKey.Hud);
  }

  create(data: HudSceneData): void {
    this.sim = data.sim;
    this.add.rectangle(0, 0, GAME_WIDTH, HUD_HEIGHT, COLORS.panel).setOrigin(0);
    this.add.rectangle(0, HUD_HEIGHT - 1, GAME_WIDTH, 1, COLORS.panelEdge).setOrigin(0);

    this.trial = data.trial;
    this.hearts = [];
    for (let i = 0; i < STARTING_HEARTS; i++) {
      this.hearts.push(this.add.image(8 + i * HEART_SPACING, 12, ATLASES.hearts.key, 'full').setOrigin(0));
    }
    this.runeMarks = [];
    if (data.trial?.kind === 'sealed-gate') {
      data.trial.rules.runes.forEach((_rune, i) => {
        const mark = this.add.rectangle(8 + i * HEART_SPACING, RUNE_ROW_Y, RUNE_SIZE, RUNE_SIZE).setOrigin(0);
        this.runeMarks.push(mark.setStrokeStyle(1, RUNE_COLOR));
      });
    }

    addText(this, 48, 4, `MAZE ${data.mazeNumber}/${MAZES_PER_RUN}`, 'small');
    addText(this, 48, 16, data.caveName, 'small', COLORS.dimText);

    // The Wyrm's eyes, in the middle of the strip.
    this.eyes = this.add.image(GAME_WIDTH / 2, 15, ATLASES.wyrmEyes.key, 'look+0').setScale(EYE_SCALE);

    this.huntersLabel = addText(this, 300, 4, '', 'small');
    this.stepsLabel = addText(this, 300, 16, '', 'small');
    this.timeLabel = addText(this, 380, 4, '', 'small');
    const muteLabel = addText(this, 380, 16, '', 'small', COLORS.dimText);

    // Muting is global (the game's sound manager), so the HUD listens for it.
    // The event carries the new value; see audio/mute.ts for why we don't
    // read this.sound.mute here.
    const showMute = (muted: boolean): void => {
      muteLabel.setText(muted ? 'M: MUTED' : 'M: SOUND ON');
    };
    showMute(isMuted());
    const onGlobalMute = (_manager: Phaser.Sound.BaseSoundManager, muted: boolean): void => showMute(muted);
    this.sound.on(Phaser.Sound.Events.GLOBAL_MUTE, onGlobalMute);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.sound.off(Phaser.Sound.Events.GLOBAL_MUTE, onGlobalMute);
    });

    this.refresh();
  }

  override update(): void {
    this.refresh();
  }

  private refresh(): void {
    const sim = this.sim;
    this.hearts.forEach((heart, i) => {
      const frame = i < sim.hero.hearts ? 'full' : 'empty';
      if (heart.frame.name !== frame) heart.setFrame(frame);
    });

    const alive = sim.hunters.filter((hunter) => hunter.alive).length;
    setTextIfChanged(this.huntersLabel, `HUNTERS ${alive}`);
    setTextIfChanged(this.stepsLabel, `STEPS ${sim.hero.steps}`);
    const timeText = sim.lava.started ? 'LAVA!' : `TIME ${formatTime(secondsLeft(sim))}`;
    if (this.timeLabel.text !== timeText) {
      this.timeLabel.setText(timeText);
      this.timeLabel.setColor(sim.lava.started ? COLORS.crimsonText : COLORS.text);
    }

    if (this.trial?.kind === 'sealed-gate') {
      this.trial.rules.runes.forEach((rune, i) => {
        this.runeMarks[i]?.setFillStyle(RUNE_COLOR, rune.taken ? 1 : 0);
      });
    }

    const look = this.lookTowardsHero();
    if (this.trial?.kind === 'the-gaze') this.showGaze(this.trial.rules, look);
    else this.showFrame(`look${look}`);
  }

  /** Which way the eyes look ('-2' … '+2'): by which fifth of the maze's width the hero is in. */
  private lookTowardsHero(): string {
    const share = (drawnPosition(this.sim.hero).x + 0.5) / this.sim.maze.grid.width;
    const index = Math.min(EYE_LOOKS.length - 1, Math.max(0, Math.floor(share * EYE_LOOKS.length)));
    return EYE_LOOKS[index] ?? '+0';
  }

  /**
   * The Gaze: shut, half open (the warning) or wide open. Uses the eyes atlas's own frames once
   * asset pack v1.6 has them; until then, the usual frame squashed or stretched and tinted.
   */
  private showGaze(gaze: TheGaze, look: string): void {
    const frame = gazeEyeFrame(gaze.phase, look);
    if (this.textures.get(ATLASES.wyrmEyes.key).has(frame)) {
      this.showFrame(frame);
      return;
    }
    const stand = gaze.phase === 'open' ? PLACEHOLDER_EYES.wide : gaze.phase === 'warning' ? PLACEHOLDER_EYES.half : PLACEHOLDER_EYES.shut;
    this.showFrame(`look${look}`);
    this.eyes.setScale(EYE_SCALE * stand.scaleX, EYE_SCALE * stand.scaleY).setTint(stand.tint);
  }

  private showFrame(frame: string): void {
    if (this.eyes.frame.name !== frame) this.eyes.setFrame(frame);
  }
}

/** Phaser redraws a text's texture on every setText, so skip it when nothing changed. */
function setTextIfChanged(label: Phaser.GameObjects.Text, text: string): void {
  if (label.text !== text) label.setText(text);
}

/** 75 -> "1:15" */
function formatTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}
