import Phaser from 'phaser';

/** Placeholder sounds until the real effects arrive in Milestone 3. */
export type Beep = 'alert' | 'heartLost' | 'lava' | 'hunterBurned' | 'cleared' | 'death';

interface BeepShape {
  /** One tone per entry, played one after another (Hz). */
  readonly notes: readonly number[];
  readonly noteMs: number;
  readonly wave: OscillatorType;
  readonly volume: number;
}

const BEEPS: Record<Beep, BeepShape> = {
  alert: { notes: [880, 1320], noteMs: 70, wave: 'square', volume: 0.06 },
  heartLost: { notes: [392, 262], noteMs: 110, wave: 'square', volume: 0.08 },
  lava: { notes: [98, 87, 73], noteMs: 220, wave: 'sawtooth', volume: 0.08 },
  hunterBurned: { notes: [660, 330], noteMs: 60, wave: 'triangle', volume: 0.08 },
  cleared: { notes: [523, 659, 784, 1047], noteMs: 90, wave: 'triangle', volume: 0.1 },
  death: { notes: [220, 165, 123, 82], noteMs: 150, wave: 'sawtooth', volume: 0.08 },
};

/**
 * Plays a short synthesised beep with Web Audio oscillators: no sound files.
 *
 * The beep is connected to Phaser's `sound.destination`, which is the sound
 * manager's master mute node, so M (mute) silences beeps exactly like it will
 * silence the real sounds. If Web Audio isn't available or audio hasn't been
 * unlocked by a key press yet, it stays silent.
 */
export function playBeep(scene: Phaser.Scene, beep: Beep): void {
  const sound = scene.sound;
  if (!(sound instanceof Phaser.Sound.WebAudioSoundManager)) return;
  const { context, destination } = sound;
  if (context.state !== 'running') return;

  const shape = BEEPS[beep];
  const noteSeconds = shape.noteMs / 1000;
  shape.notes.forEach((frequency, i) => {
    const start = context.currentTime + i * noteSeconds;
    const end = start + noteSeconds;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = shape.wave;
    oscillator.frequency.value = frequency;
    // Fade each note out instead of cutting it off, which would click.
    gain.gain.setValueAtTime(shape.volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    oscillator.connect(gain).connect(destination);
    oscillator.start(start);
    oscillator.stop(end);
  });
}
