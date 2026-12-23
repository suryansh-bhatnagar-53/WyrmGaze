# WyrmGaze: Chapter 1 audio

Original music and sound effects, all synthesised in Python (numpy + scipy). No samples are used.

- The finished files live in `public/assets/audio/`:
  - `music/`: 8 looping tracks, one per cave (OGG + MP3)
  - `sfx/`: footsteps, ambience loops, the lava sequence, gameplay, enemy alerts, a hunter burning, UI (OGG + MP3)
  - `audio.json`: the list the game loads from (paths without an extension)
- `tools/audio/audio_notes.json`: human notes on when each file plays.
- The generators are in this folder (`tools/audio/`). Run them from here; they write into `./music` and `./sfx`,
  and the results are copied into `public/assets/audio/` by hand:
  - `python render_music.py` rebuilds the 8 tracks (`tracks.py` holds the melodies, `compose.py` and `synth.py` the instruments)
  - `python sfx.py` rebuilds the first pack of effects and ambience
  - `python sfx_extra.py` rebuilds the effects added later (`enemy_burn`)
  - `python sfx_wyrm.py` rebuilds the Wyrm's laugh and "meh" and the coin-toss sounds
  - `python title.py` rebuilds the title theme (`music/0_title`)
  - `python sfx_ladder.py` rebuilds the ladder transition sounds
  - `python sfx_m5.py` rebuilds the Milestone 5 sounds (logo sting, slider tick)
  - `python sfx_trials.py` rebuilds the final-trial sounds (The Gaze, Lights Out, Sealed Gate, Lava Rush's beam)
- They need numpy, scipy and ffmpeg on the PATH.
- Melodies in `tracks.py` are written as chord-relative scale degrees (1 = chord root, 3 = third, '.' = hold, '-' = rest).
