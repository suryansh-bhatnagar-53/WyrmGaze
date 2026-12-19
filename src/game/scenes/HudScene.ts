import Phaser from 'phaser';
import { MAZES_PER_RUN } from '../../core/runShape';
import { isMuted } from '../audio/mute';
import { COLORS, GAME_WIDTH, HUD_HEIGHT } from '../display';
import { SceneKey } from '../sceneKeys';
import { addText } from '../ui/text';

export interface HudSceneData {
  mazeNumber: number;
  caveName: string;
}

const STARTING_HEARTS = 3;

/**
 * The HUD strip across the top of a maze. It is its own scene, drawn above
 * MazeScene, so it has its own camera: screen shake, Lights Out darkness and
 * zoom on the maze camera never touch the HUD.
 * Milestone 0 shows placeholder values; Milestone 1 makes them live.
 */
export class HudScene extends Phaser.Scene {
  constructor() {
    super(SceneKey.Hud);
  }

  create(data: HudSceneData): void {
    this.add.rectangle(0, 0, GAME_WIDTH, HUD_HEIGHT, COLORS.panel).setOrigin(0);
    this.add.rectangle(0, HUD_HEIGHT - 1, GAME_WIDTH, 1, COLORS.panelEdge).setOrigin(0);

    // Hearts (placeholder boxes).
    for (let i = 0; i < STARTING_HEARTS; i++) {
      this.add.rectangle(8 + i * 12, 11, 8, 8, COLORS.crimson).setOrigin(0);
    }

    addText(this, 48, 4, `MAZE ${data.mazeNumber}/${MAZES_PER_RUN}`, 'small');
    addText(this, 48, 16, data.caveName, 'small', COLORS.dimText);

    // The Wyrm's eyes (placeholder boxes; they track the hero from Milestone 1).
    this.add.rectangle(GAME_WIDTH / 2 - 14, 12, 10, 5, COLORS.crimson).setOrigin(0);
    this.add.rectangle(GAME_WIDTH / 2 + 4, 12, 10, 5, COLORS.crimson).setOrigin(0);

    addText(this, 300, 4, 'HUNTERS -', 'small');
    addText(this, 300, 16, 'STEPS 0', 'small');
    addText(this, 380, 4, 'TIME --:--', 'small');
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
  }
}
