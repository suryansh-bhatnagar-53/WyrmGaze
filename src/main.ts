import Phaser from 'phaser';
import { COLORS, currentPixelZoom, GAME_HEIGHT, GAME_WIDTH, keepDisplaySettings } from './game/display';
import { AssetScene } from './game/scenes/AssetScene';
import { BootScene } from './game/scenes/BootScene';
import { CardDemoScene } from './game/scenes/CardDemoScene';
import { ChallengeCardScene } from './game/scenes/ChallengeCardScene';
import { ChapterCompleteScene } from './game/scenes/ChapterCompleteScene';
import { CoinTossScene } from './game/scenes/CoinTossScene';
import { DisclaimerScene } from './game/scenes/DisclaimerScene';
import { GameOverScene } from './game/scenes/GameOverScene';
import { HudScene } from './game/scenes/HudScene';
import { IntroScene } from './game/scenes/IntroScene';
import { JudgementScene } from './game/scenes/JudgementScene';
import { LadderScene } from './game/scenes/LadderScene';
import { LavaRushCardScene } from './game/scenes/LavaRushCardScene';
import { LogoScene } from './game/scenes/LogoScene';
import { MazeScene } from './game/scenes/MazeScene';
import { OptionsScene } from './game/scenes/OptionsScene';
import { PauseScene } from './game/scenes/PauseScene';
import { ThanksScene } from './game/scenes/ThanksScene';
import { TitleScene } from './game/scenes/TitleScene';
import { VerdictScene } from './game/scenes/VerdictScene';
import { browserSaveStorage } from './game/storage/saveStorage';
import { initSaves } from './game/storage/saveStore';

// The save (progress and settings) is read once, before any scene needs it.
const store = initSaves(browserSaveStorage());
if (import.meta.env.DEV && store.problems.length > 0) console.warn('[WyrmGaze dev] the save:', store.problems.join('; '));

const game = new Phaser.Game({
  type: Phaser.AUTO,
  backgroundColor: COLORS.background,
  // Turns off smoothing so scaled-up pixels stay sharp squares.
  pixelArt: true,
  // Shaders compile in parallel, off the main thread, instead of stalling the frame that first needs
  // one; BootScene asks for them all behind "Press any key" (render/shaderWarmUp.ts), so nothing
  // pops in later.
  render: { skipUnreadyShaders: true },
  scale: {
    parent: 'game',
    // NONE + our own zoom: draw at 480×270, then scale so each game pixel is a
    // whole number of real screen pixels. (FIT would allow 2.7× and make
    // pixels uneven; see src/game/pixelZoom.ts.) Options → Display can pick
    // "fill" instead, which allows it on purpose.
    mode: Phaser.Scale.NONE,
    zoom: currentPixelZoom(),
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
  },
  // The first scene listed starts first. Scenes are drawn in this order, so
  // Hud comes after Maze, and the overlays (Pause, Options) come last, on top.
  scene: [
    BootScene,
    LogoScene,
    DisclaimerScene,
    TitleScene,
    IntroScene,
    LadderScene,
    MazeScene,
    HudScene,
    VerdictScene,
    JudgementScene,
    CoinTossScene,
    ChallengeCardScene,
    LavaRushCardScene,
    // Beside a card, drawn over it (in its box).
    CardDemoScene,
    GameOverScene,
    ChapterCompleteScene,
    ThanksScene,
    PauseScene,
    OptionsScene,
    // Invisible: loading and music for the whole game (BootScene launches it).
    AssetScene,
  ],
});

// The zoom, the brightness and the full screen setting follow the window and Options → Display.
keepDisplaySettings(game);
