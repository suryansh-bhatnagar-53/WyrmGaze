# WyrmGaze asset pack v1.7 (Milestones 3B, 4, 5 and the ladder transition)

**Changes in v1.7:** The Gaze's reverence: `sprites/hatchling` (`bow0`, `bow1`: a hatchling bowing to the open eyes) and the sound `hatchlings_bow`. `trial_art.py` and `sfx_trials.py` make them. Everything from v1.6 is unchanged.

**Changes in v1.6:** the art and sounds for the Wyrm's judgement and the final trials (Milestone 4), replacing Claude Code's stand-ins: the HUD eyes gain `wide-2` … `wide+2`, `half` and `shut`; new `sprites/trial` (rune stones, the exit seal and its breaking), `sprites/coin` and `hud/runes`; nine sounds (`gaze_warning`, `gaze_spotted`, `lights_out`, `drake_step_1..3`, `rune_pickup`, `gate_unseal`, `beam_reveal`). New scripts `tools/art/trial_art.py` and `tools/audio/sfx_trials.py`. The five `look` eye frames are byte-identical to before. See "Final trials" below.

**Changes in v1.5:** the title screen for Milestone 5: `public/assets/title/` (a 12 s background loop video, its poster frame, the wordmark, the Wyrm's eyes, `title.json`), `tools/art/title_bg.py`, and three fonts in `tools/art/fonts/` with their licences. See "Title screen" below. Nothing else changed.

**Changes in v1.4:** the ladder transition between mazes: `public/assets/ladder/` (art + `ladder.json`) and five sounds (`ladder_step_1..3`, `torch_crackle_loop`, `ladder_land`). See "Ladder transition" below.

**Changes in v1.3:** the title theme (`audio.json` → `title`) and six sounds for the Wyrm's judgement and the coin toss: `wyrm_laugh`, `wyrm_meh`, `coin_flip`, `coin_spin_loop`, `coin_land`, `heartbeat_loop`. Nothing else changed.

**Changes in v1.2:** a fourth maze layer, `<id>.receive.png`; a sound for a hunter burning (`sfx.enemy_burn`); the enemy-light table for Milestone 5; a corrected `tools/audio/README.md`. The studio name is **SURYABIT GAMES** (not "SuryaGames").

Made by Claude (chat) from the Python art and audio pipeline used for the concept art, demo video and soundboard.
Unzip at the repo root: it adds `public/assets/…`, `tools/…` and this file. Nothing in `src/` is touched.

Licence: the art and audio are © Suryansh Bhatnagar, all rights reserved (as decided in Milestone 0).
The scripts in `tools/` are code and fall under the repo's MIT licence.

## What's inside

| Path | What | Size and frames |
|---|---|---|
| `public/assets/sprites/actors.png` + `.json` | hero, bat, spore, rat, golem, eel, kobold, imp, drake | 16×16 each, 1 frame each, Phaser JSON-hash atlas |
| `public/assets/sprites/actors_emissive.png` | same layout, only the glowing pixels (eyes, torch flame, fire) | for the glow pass |
| `public/assets/hud/wyrm_eyes.png` + `.json` + `_emissive.png` | the Wyrm's eyes: `look-2` … `look+2` (pupils look left … right), and for The Gaze `wide-2` … `wide+2`, `half`, `shut` | 42×8 each, drawn at 2× in the HUD |
| `public/assets/hud/hearts.png` + `.json` | frames `full`, `empty` | 7×6 each |
| `public/assets/hud/runes.png` + `.json` | Sealed Gate's rune counter: frames `full`, `empty` | 7×7 each |
| `public/assets/sprites/trial.png` + `.json` + `_emissive.png` | `rune0` … `rune2` (rune stones), `exit_seal`, `exit_unseal0` … `exit_unseal3` | 16×16 each |
| `public/assets/sprites/coin.png` + `.json` + `_emissive.png` | the Wyrm's coin: `eye`, `flame`, `edge0` … `edge2` | 24×24 each, drawn at 2× |
| `public/assets/sprites/hatchling.png` + `.json` + `_emissive.png` | The Gaze: a drake hatchling bowing, `bow0` (head going down), `bow1` (bowed) | 16×16 each, facing right like `actors` |
| `public/assets/tiles/lava.png` + `.json` | frames `lava0` … `lava7`, seamless | 16×16 each, play at ~8 fps |
| `public/assets/logo/suryabit_logo.png` | SURYABIT GAMES boot logo (still) | 480×270 |
| `public/assets/logo/suryabit_logo_flicker.png` + `.json` | 4-frame torch flicker of the same logo | 480×270 each; durations in `meta.frameDurationsMs` |
| `public/assets/audio/…` + `audio.json` | the title theme, 8 music tracks, 8 ambience loops, 68 effects, each as `.ogg` and `.mp3` | see Audio |
| `public/assets/ladder/` | the ladder transition: shaft strip, shaft bottom, hero climb frames, torch flames, `ladder.json` | see Ladder transition |
| `public/assets/title/` | the title screen: `title_bg_loop.mp4`, `title_bg_poster.png`, `title_wordmark.png`, `title_eyes.png` + `.json`, `title.json` | see Title screen |
| `public/assets/mazes/` | **not in the pack yet.** Generate it from the real maze files (next section). | 4 PNG layers per maze |
| `tools/art/` | `render_mazes.py`, `export_sprites.py`, `trial_art.py`, `title_bg.py`, `ladder.py`, `logo8.py` and the modules they use | Python 3.10+ |
| `tools/audio/` | the scripts that synthesised all the audio, plus `audio_notes.json` (human notes on every file) | |
| `tools/art/fonts/` | New Rocker (the wordmark), Cinzel Bold (the subtitle), Pixelify Sans (preview only), each with its licence | SIL Open Font License 1.1 |
| `tools/requirements.txt` | `numpy`, `scipy`, `pillow` (`title_bg.py` also needs `ffmpeg` on the PATH for the video) | |

Every sprite faces **right**; use `flipX` for left. The 16×16 hero is the in-game hero (the 16×24 one is intro-only).

## Maze art: generated from the maze files

The 8 mazes are fixed data, so each is drawn once as a full 464×240 background instead of being assembled from tiles at runtime. That's what makes them look like the concept art (3/4 walls with lit brick faces, props, wall torches).

```
pip install -r tools/requirements.txt
python tools/art/render_mazes.py            # reads src/data/mazes/*.json, writes public/assets/mazes/
```

Run it again whenever a grid changes. It reads `grid` (`#` `.` `S` `X` `V` `~`) and picks the cave art from a word in `environmentId` or the maze id (`mossy`, `fungal`, `bone`, `crystal`, `flood`, `kobold`/`mine`, `forge`/`obsidian`, `ante`/`wyrm`). If Python isn't available, Suryansh can upload the 8 maze JSON files to Claude (chat), which renders them and sends the PNGs back.

For each maze `<id>`, 1 px = 1 game pixel:

| File | Meaning |
|---|---|
| `<id>.albedo.png` | colour with no light: floors, walls, props, contact shadows |
| `<id>.light.png` | baked light: the cave's ambient + wall torches + glowing props + vents + the exit. **Encoded as value ÷ 2** (255 means 2.0) |
| `<id>.emissive.png` | pixels that glow by themselves (black elsewhere): torch flames, mushrooms, crystals, vents, the exit |
| `<id>.receive.png` | greyscale, how much light each pixel takes (255 = 1.0): **wall tops 0.42**, wall faces, rims and floors 1.0. `light.png` already includes it; multiply the game's own torch and lava light by it |
| `<id>.preview.png` | for people only: lit roughly as in game, 3× size |

In the **Obsidian Forge** the tool paints some wall tiles as glowing lava pits so the cave is lit and the route can be read. They stay walls: the maze file is not changed, and they are not the timer's lava.

## How the game lights a frame (the look of the concept art)

Per game pixel, in this order:

1. `L = light (decoded ×2) + (torch + lava light) × receive`
   - **Torch:** colour (1.0, 0.68, 0.36), radius 96 px, intensity 1.15, falloff `(1 − d/96)^1.6`, centred on the hero's hand at `(tileX·16 + 12, tileY·16 + 2)` (mirror the 12 when facing left). Walls block it. A tile raycast is enough; soft wall shadows can wait for Milestone 5.
   - **Lava light:** for every other lava tile, colour (1.0, 0.42, 0.12), radius 60 px, intensity 0.55.
2. **Quantise** for the pixel-art look: `q = floor(clamp(L, 0, 1.6) × 7 + bayer4x4(x, y)) / 7`, where bayer4x4 is the standard 4×4 ordered-dither matrix ÷ 16.
3. `colour = albedo × q`. **Sprites** never get less than 0.62 light (the readability rule), and each non-eel sprite has a soft dark ellipse under its feet (6×2.2 px).
4. `colour = max(colour, emissive)`, for both the maze's emissive layer and the sprites' emissive frames.
5. **Bloom:** blur the emissive pixels (plus anything brighter than 0.85) and screen-blend it over the frame.

**Lava tiles:** draw `lava<k>` on each lava tile, with each tile starting on a different frame (`(x + y) % 8`) so the repeat doesn't show. The tile counts as emissive. Where lava meets dry floor, a 1 px crust line in `#3a1a18`.

**Enemy lights (Milestone 5):** in the concept art each enemy carries a small light, added like the torch (× receive). Offset is from the sprite's top-left, in px:

| Enemy | Offset | Colour | Radius px | Intensity |
|---|---|---|---|---|
| kobold (lantern) | (8, 1) | (1.0, 0.75, 0.4) | 44 | 0.7 |
| imp (fire) | (8, 3) | (1.0, 0.5, 0.2) | 44 | 0.7 |
| golem (crystals) | (8, 6) | (0.4, 0.9, 1.0) | 34 | 0.5 |
| eel (lure) | (12, 1) | (1.0, 0.9, 0.4) | 30 | 0.55 |
| spore | (8, 5) | (0.4, 1.0, 0.85) | 28 | 0.4 |
| bat (eyes) | (8, 6) | (1.0, 0.2, 0.25) | 16 | 0.3 |
| rat (eyes) | (12, 7) | (1.0, 0.2, 0.2) | 14 | 0.3 |
| drake | (8, 5) | (1.0, 0.8, 0.3) | 16 | 0.25 |

**Lights Out (Milestone 4):** ignore `light.png` and use a flat 0.03 ambient, keep the torch, and keep emissive pixels only within about 2 tiles of the exit, so the exit glow stays visible.

How much of this is built in 3B, and how much waits for Milestone 5 polish, is Claude Code's plan to propose.

## Audio

`audio.json` holds paths **without an extension**: load `<path>.ogg` and `<path>.mp3` and let the browser pick.

- `music.<cave>` and `ambience.<cave>` for each cave key: `mossy`, `fungal`, `bones`, `crystal`, `flooded`, `mines`, `forge`, `ante`. Both loop.
- `title`: the title theme, "Rise of the Slayer" (1:43, loops; D minor like the caves). For the title screen in Milestone 5.
- **The Wyrm's judgement (Milestone 4):**
  - `wyrm_laugh` (2.6 s): when the Wyrm is impressed, and again when a challenge card is revealed
  - `wyrm_meh` (1.9 s): when it's bored, before the Lava Rush card
  - coin toss: start `heartbeat_loop` when the coin toss screen opens; `coin_flip` as the coin leaves; `coin_spin_loop` while it spins; `coin_land` when it lands, then stop the heartbeat
- `loops` lists what loops: music, `title`, ambience, `lava_flow_loop`, `coin_spin_loop`, `heartbeat_loop`.
- `sfx.<name>` for all 68 effects: alerts per enemy, the lava sequence, `enemy_burn` (a hunter caught by the lava), run events, verdict stingers, UI, footsteps.
- Footsteps: `step_<surface>_<1-3>` (pick a variant at random). `footsteps.byCave` maps cave → surface, and water tiles use `water`.
- **Rules from the plan:**
  - one music track at a time: the old one fades out over 0.8 s, then the new one fades in over 1 s
  - when the vents open, play the music at about 1.12× ("lava panic")
  - suggested mix: music 0.6, ambience 0.4, effects 0.8
- `tools/audio/audio_notes.json` says when each effect plays (e.g. the timer tick plays once a second in the last 10 s).

## Ladder transition (between mazes)

The hero climbs down a ladder in a torch-lit shaft, lands, and the scene fades into the next maze. A preview video was approved by Suryansh. Every number is in `ladder.json`; the scene is 240×135 cells drawn at 2× (480×270).

- **Layers, back to front:**
  1. `shaft_strip.png` (240×192, pre-lit, tiles seamlessly up and down) scrolling upward as he descends
  2. at the bottom, `shaft_bottom.png` stacked under the strip (its `groundRow` is where his feet land)
  3. wall-torch flames from `torch_flame` (4 frames, 8 fps, each torch starting on a different frame), drawn at each torch spot + `flameOffset`; they glow
  4. the hero from `hero_climb` at a fixed spot on screen (`climb0..3`, one frame every 0.15 s; `stand` once landed), with `hero_climb_emissive` for the flame on his back
  5. the caption: "MAZE n/6" and the cave's name
- **Movement:** one rung (8 cells) every 0.3 s, so about 26.7 cells/s (53 px/s at 2×). Play a random `ladder_step_*` on frames `climb0` and `climb2`. `torch_crackle_loop` plays for the whole scene.
- **Landing:** stack the bottom piece below the strip a little more than a screen below the current camera, then keep scrolling until the hero's feet reach `groundRow` (about 1.9 s). Switch to `stand`, play `ladder_land`, hold about 0.5 s, then fade (0.4 s) into the maze.
- **Bloom** on the flames is optional (the maze camera already has it).
- `tools/art/ladder.py export` rebuilds the art; `tools/audio/sfx_ladder.py` rebuilds the sounds; `tools/art/ladder_preview.py` renders the preview video.

## Title screen

Approved by Suryansh on 22 Dec (version 2, without the Slayer). The Wyrm's head looms out of the dark over a lava chasm, its horns framing the wordmark; embers rise, mist drifts, a cold shaft of light falls from the ceiling, and twice a loop it breathes smoke from its glowing nostrils. Every number is in `title.json`; everything is in game pixels (480×270).

- **Layers, back to front:**
  1. `title_bg_loop.mp4`: the background, **with the wordmark and subtitle already in it**. 12 s, 30 fps, muted, loops with no seam (the last frame leads straight into the first). It is 960×540 so each game pixel is a 2×2 block (the video's colour compression would smear single pixels); show it at scale 0.5, with pixel-sharp filtering.
  2. the eyes from `title_eyes` at the `x`, `y` given for each eye in `title.json`. They follow the mouse: pick the frame `<side>_look_<ix>_<iy>` from the formula in `title.json` (21 frames per eye, the pupil moves 2 px per step). With no mouse yet, use `_look_+0_+0`. A soft glow on them is optional.
  3. a blink every 4–9 s (random): draw the overlays `lid1`, `lid2`, `shut`, `lid2`, `lid1` on top of the current look frame, 70 ms each.
  4. the menu and the hint: centred at x 240, first item at y 205, 13 px apart, hint at y 260. This is lower than the menu is now (y 130): there it would sit on the Wyrm's glowing nostrils. The menu font is Milestone 5's choice; the preview used Cinzel Bold 12 px with a 1 px dark outline.
- **Loading:** don't put the video in the first load. Show `title_bg_poster.png` at once, start loading the video, and swap it in when it can play through (cross-fade about 0.3 s). If it fails or autoplay is refused, the poster stays: the title is complete without the video. Muted video may autoplay; the title theme plays from `audio.json → title` as before.
- `title_wordmark.png` is the same wordmark and subtitle on transparent (at x 104, y 10), for other screens such as the Chapter Complete screen.
- `tools/art/title_bg.py export` rebuilds everything here; `preview <out.mp4>` renders the 24 s preview with the eyes following a pretend cursor, a sample menu and the title theme.
- **Fonts:** New Rocker (Pablo Impallari, Brenda Gallo, Rodrigo Fuenzalida) and Cinzel (The Cinzel Project Authors) are under the SIL Open Font License 1.1, which allows using them in a game, including a paid one. The licence files are in `tools/art/fonts/`; credit them on a Credits screen if there is one.

## Final trials (Milestone 4)

`python tools/art/trial_art.py` rebuilds the art below; `python sfx_trials.py` (from `tools/audio/`) rebuilds the sounds.

- **HUD eyes for The Gaze** (same atlas as the normal eyes, so the HUD only switches frame names):
  - shut phase: `shut`, a thin glowing slit
  - the 1 s warning: `half`, the upper lids half down (pupils centred)
  - open: `wide<shift>`, a taller opening with a hotter iris and a taller slit pupil; `<shift>` follows the hero exactly like `look<shift>`
  - a blink anywhere can use `half`, `shut`, `half`
- **Sealed Gate** (`sprites/trial`):
  - `rune0`, `rune1`, `rune2`: rune stones with three different cyan glyphs and a faint cyan halo. Use one per rune in order. They float: bob them 1 px.
  - `exit_seal`: a violet ring with a lock glyph, laid over the exit stairs; its middle is see-through.
  - `exit_unseal0` … `3`: flare, gold cracks, flying fragments, fading sparks. Play once at 10 fps when the last rune is taken, then draw nothing.
  - `hud/runes`: `full` / `empty`, beside the hearts like them.
- **The Gaze's reverence** (`sprites/hatchling`, v1.7): when the eyes open and a hatchling has finished its step, show `bow0` for about 0.1 s, then hold `bow1` while it's bowed. When it rises (disrespect, or the eyes shut), show `bow0` for about 0.08 s, then the normal `drake` frame. The eyes are dim in `bow0` and shut in `bow1`, so only `bow0` has glowing pixels. Play `hatchlings_bow` once per opening, as they bow.
- **The coin** (`sprites/coin`, 24×24, drawn at 2×): `eye` (crimson eye sigil) and `flame` (orange flame sigil) are the two faces. `edge0` … `edge2` turn towards edge-on and show no sigil, so the spin plays `eye, edge0, edge1, edge2, edge1, edge0, flame, …` in either direction. The sigils are in the emissive layer.
- **Sounds** (`sfx.*`, notes in `audio_notes.json → trials`):
  - `gaze_warning` (exactly 1.0 s): start it when the warning starts; it cuts off sharp as the eyes open
  - `gaze_spotted` (0.85 s): the Wyrm's snarl when the hero moves under the open eyes
  - `lights_out` (1.25 s): as the maze goes dark
  - `drake_step_1..3` (about 0.15 s): unseen drakes in Lights Out; dry and centred, so the game sets the volume and pan
  - `rune_pickup` (0.6 s), `gate_unseal` (1.3 s): a rune taken, and the last one taken
  - `beam_reveal` (1.6 s): Lava Rush's beam landing on the exit
  - `hatchlings_bow` (0.65 s): The Gaze, once per opening, as the hatchlings bow
- These replace the stand-ins under the same names, so no code change is needed beyond removing the stand-in lines.

## Not in this pack yet

- Preview PNGs are for people only: git-ignore them and never ship them.
- The intro (Milestone 5).
- Walk and idle animation frames. Sprites have 1 frame for now; bob them 1 px while they move. Extra frames are a Should-have.
- Eva, Lynx and Fang (Chapter 2): the source is in `tools/art/chapter2_bosses.py`, and it isn't used by Chapter 1.
