/**
 * The mix with the player's volume settings (game/audio/mix.ts): 100% everywhere keeps the mix the
 * game always had; each slider is a share of its channel's level.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/core/save';
import { AMBIENCE_LEVEL, EFFECTS_LEVEL, FOOTSTEPS_LEVEL, MUSIC_LEVEL, mixFor } from '../../src/game/audio/mix';

describe('the mix', () => {
  it('is the old mix at the default settings: music 0.6, ambience 0.4, effects 0.8, footsteps 0.5', () => {
    expect([MUSIC_LEVEL, AMBIENCE_LEVEL, EFFECTS_LEVEL, FOOTSTEPS_LEVEL]).toEqual([0.6, 0.4, 0.8, 0.5]);
    expect(mixFor(DEFAULT_SETTINGS)).toEqual({ master: 1, music: 0.6, ambience: 0.4, effectsShare: 1, muted: false });
  });

  it('takes each slider as a share of its channel, and the master slider as the global volume', () => {
    const mix = mixFor({ ...DEFAULT_SETTINGS, masterVolume: 0.5, musicVolume: 0.5, ambienceVolume: 0, effectsVolume: 0.25, muted: true });
    expect(mix.master).toBe(0.5);
    expect(mix.music).toBeCloseTo(0.3);
    expect(mix.ambience).toBe(0);
    expect(mix.effectsShare).toBe(0.25);
    expect(mix.muted).toBe(true);
  });
});
