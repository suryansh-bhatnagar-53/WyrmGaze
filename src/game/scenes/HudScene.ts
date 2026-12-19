import Phaser from 'phaser';
import { secondsLeft, type MazeSim } from '../../core/mazeSim';
import { drawnPosition } from '../../core/mover';
import { MAZES_PER_RUN } from '../../core/runShape';
import { STARTING_HEARTS } from '../../core/tuning';
import { isMuted } from '../audio/mute';
import { COLORS, GAME_WIDTH, HUD_HEIGHT } from '../display';
import { layoutFor, tileCenter } from '../render/mazeView';
import { SceneKey } from '../sceneKeys';
import { addText } from '../ui/text';

export interface HudSceneData {
  mazeNumber: number;
  caveName: string;
  /** The maze's rules state. The HUD only reads it, never changes it. */
  sim: MazeSim;
}

/** How far a pupil can move inside an eye, in pixels. */
const PUPIL_REACH = 2;
const EYE_WIDTH = 12;
const EYE_HEIGHT = 6;

/**
 * The HUD strip across the top of a maze. It is its own scene, drawn above
 * MazeScene, so it has its own camera: screen shake, Lights Out darkness and
 * zoom on the maze camera never touch the HUD.
 * Every frame it reads the maze's state and shows hearts, hunters, steps, the
 * timer, and the Wyrm's eyes, whose pupils follow the hero.
 */
export class HudScene extends Phaser.Scene {
  private sim!: MazeSim;
  private hearts: Phaser.GameObjects.Rectangle[] = [];
  private pupils: { readonly pupil: Phaser.GameObjects.Rectangle; readonly x: number; readonly y: number }[] = [];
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

    this.hearts = [];
    for (let i = 0; i < STARTING_HEARTS; i++) {
      this.hearts.push(this.add.rectangle(8 + i * 12, 11, 8, 8, COLORS.crimson).setOrigin(0));
    }

    addText(this, 48, 4, `MAZE ${data.mazeNumber}/${MAZES_PER_RUN}`, 'small');
    addText(this, 48, 16, data.caveName, 'small', COLORS.dimText);

    // The Wyrm's eyes: two crimson slits whose dark pupils turn towards the hero.
    this.pupils = [];
    for (const eyeX of [GAME_WIDTH / 2 - 10, GAME_WIDTH / 2 + 10]) {
      const eyeY = 15;
      this.add.rectangle(eyeX, eyeY, EYE_WIDTH, EYE_HEIGHT, COLORS.crimson);
      this.pupils.push({ pupil: this.add.rectangle(eyeX, eyeY, 2, 4, COLORS.background), x: eyeX, y: eyeY });
    }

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
      const full = i < sim.hero.hearts;
      heart.setFillStyle(full ? COLORS.crimson : COLORS.panel);
      heart.setStrokeStyle(1, full ? COLORS.crimson : COLORS.panelEdge);
    });

    const alive = sim.hunters.filter((hunter) => hunter.alive).length;
    setTextIfChanged(this.huntersLabel, `HUNTERS ${alive}`);
    setTextIfChanged(this.stepsLabel, `STEPS ${sim.hero.steps}`);
    const timeText = sim.lava.started ? 'LAVA!' : `TIME ${formatTime(secondsLeft(sim))}`;
    if (this.timeLabel.text !== timeText) {
      this.timeLabel.setText(timeText);
      this.timeLabel.setColor(sim.lava.started ? COLORS.crimsonText : COLORS.text);
    }

    this.lookAtHero();
  }

  /** Points each pupil at the hero's position on screen, at most PUPIL_REACH pixels off centre. */
  private lookAtHero(): void {
    const hero = tileCenter(layoutFor(this.sim.maze.grid), drawnPosition(this.sim.hero));
    for (const { pupil, x, y } of this.pupils) {
      const dx = hero.x - x;
      const dy = hero.y - y;
      const length = Math.hypot(dx, dy) || 1;
      pupil.setPosition(x + Math.round((dx / length) * PUPIL_REACH), y + Math.round((dy / length) * (PUPIL_REACH - 1)));
    }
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
