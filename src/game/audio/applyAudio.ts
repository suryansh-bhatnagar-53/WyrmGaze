import type Phaser from 'phaser';
import type { Settings } from '../../core/save';
import { mixFor } from './mix';
import type { LoopChannel } from './music';
import { refreshLoopVolumes } from './sfx';

/**
 * Puts the player's volume settings into effect (audio/mix.ts): the master volume and mute on
 * Phaser's sound manager (every sound, at once), and the music and ambience channels' volumes.
 * Effects read their share as they start, and playing loops are given it here (audio/sfx.ts).
 * AssetScene calls this at start and after every change to the save.
 */
export function applyAudio(
  sound: Phaser.Sound.BaseSoundManager,
  channels: { readonly music: LoopChannel; readonly ambience: LoopChannel },
  settings: Settings,
): void {
  const mix = mixFor(settings);
  sound.volume = mix.master;
  // Only when it changes (setting it again would emit GLOBAL_MUTE again). Compared with what was
  // applied last, not Phaser's getter, which can lag (audio/mute.ts).
  if (appliedMute !== mix.muted) {
    sound.mute = mix.muted;
    appliedMute = mix.muted;
  }
  channels.music.setVolume(mix.music);
  channels.ambience.setVolume(mix.ambience);
  // Loops already playing follow the effects slider too (since Milestone 5, phase 4).
  refreshLoopVolumes();
}

/** The mute last applied to Phaser's sound manager (null: not yet). */
let appliedMute: boolean | null = null;
