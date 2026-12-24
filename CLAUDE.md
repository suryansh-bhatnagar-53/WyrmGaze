# CLAUDE.md: WyrmGaze: Rise of the Slayer

A top-down, grid-based maze action game for the browser, built by Suryansh (3rd-year B.Tech) as a
**portfolio project** and a way to **learn game development**. Every file must be explainable in an
interview or viva, so **clarity beats cleverness**. There is no deadline.

The MVP is **Chapter 1, "Humble Beginnings"**: one complete, replayable run in a desktop browser.
It succeeds if a player finishes a run and immediately wants another.

---

## 1. Work style (follow strictly)

1. **Plan first.** Before writing code for a milestone, show a short plan (files to create, systems
   and scenes to touch) and wait for Suryansh's "go".
2. **One milestone at a time** (section 9). After each one, run the game, `npm run check` and
   `npm run build`, then stop and report:
   - ✅ what was built
   - 🧪 how to test it by hand (exact keys and what should be seen)
   - ⚠️ known limitations
   - 📚 "explain it to me": the 3–5 key decisions and *why*, in plain language for a viva
3. **Keep it simple.** Plain, well-named code with short comments explaining *why*. No clever
   abstractions. **No extra libraries without asking.**
4. **Keep this file updated** every milestone.
5. **Keep README.md updated.** It is Suryansh's own text: keep its content and style and add to
   it; don't rewrite it. System explanations stay marked "planned" until they are built.
6. **The repo is public.** Never commit secrets. Anything private goes in the git-ignored `private/`.
7. **Don't change** the stack, the architecture rules (section 4) or the data formats (section 7)
   without asking first.
8. **Git: never push.** Never run `git push`, add or change remotes, or open pull requests.
   Suryansh pushes. Make local commits only, and only when asked (one per approved milestone).

## 2. Tech stack

| Part | Choice | Version | Why |
|---|---|---|---|
| Language | TypeScript (strict) | `~6.0.3` | Catches mistakes in the rules; one language for game, tools and tests |
| Game framework | Phaser 4 | `^4.3.0` | Scenes, keyboard input, Web Audio, cameras, tweens and effects out of the box |
| Build tool | Vite | `^8.4` | Fast dev server and bundling |
| Tests | Vitest | `^5.1` | Unit tests for `core/` and the maze validator |
| Lint | ESLint + typescript-eslint | `^10.17` / `^8.76` | Type-aware rules + architecture guards |
| Hosting | GitHub Pages via GitHub Actions; itch.io later | | Free static hosting, no server |

- **TypeScript is pinned to 6.0, not 7.** TypeScript 7 is the new Go-based compiler, and
  typescript-eslint 8 only supports TypeScript `< 6.1`. Move to 7 when typescript-eslint does.
- **Node 22.12 or newer** (Vite 8 and Vitest 5 need it). CI uses Node 22.
- **Not used, on purpose:** a backend, a database, React or any UI framework (Phaser draws the
  UI), a physics engine (it's a grid), an entity-component framework, state-management libraries.
- **Rendering:** native **480×270**, scaled by whole numbers with sharp pixels (`pixelArt: true`,
  `Scale.NONE` + our own zoom, black letterbox). Tiles and sprites are 16×16. Every maze is
  29×15 tiles (validator-checked) below a 30 px HUD strip (15 rows × 16 px = 240 = 270 − 30).
- **The zoom counts device pixels, not CSS pixels** (`src/game/pixelZoom.ts`). On a laptop at 125%
  Windows scaling (`devicePixelRatio` 1.25), Phaser's `MAX_ZOOM` of 2 would be 2.5 real pixels per
  game pixel, so pixels came out 2 or 3 wide. We pick the biggest whole number of *device* pixels
  that fits, then divide by `devicePixelRatio`. Recomputed on every resize (and browser zoom).

### Phaser 4 notes

- Version-matched docs ship with the package: `node_modules/phaser/skills/<topic>/SKILL.md`
  (scenes, scale-and-responsive, input-keyboard-mouse-touch, v3-to-v4-migration, ...). Check them
  before using an API from memory; much v3 advice is wrong for v4.
- Scene methods (`start`, `launch`, `pause`, `resume`, `stop`) are **queued** until the next game
  step, but **keys are handled inside the browser's key event** (each event, not once a frame), and
  a paused scene ignores keys. So a key pressed between `this.scene.resume()` and the next step was
  lost. `this.scene.manager.resume(key)` resumes at once (`OptionsScene.close()`).
- `this.input.keyboard.enabled` is set only once, when the scene first boots: a scene that sets it to
  false and is started again stays deaf to keys. (`this.input.enabled`, the pointer's, is set to
  true at every start.)
- **NineSlice** (`this.add.nineslice`) is WebGL-only: `ui/kit.ts` draws a plain rectangle on Canvas.
- `init()` runs on every start; the constructor runs once. Reset per-run state in `init()`.
- Listeners on `this.events`, `this.game.events`, `this.scale`, `this.sound` or another scene's
  events **outlive the scene**: remove them on `Phaser.Scenes.Events.SHUTDOWN`.
  (Listeners on `this.input` / `this.input.keyboard` are removed by Phaser automatically.)
- `pixelArt: true` turns antialiasing off and `roundPixels` on (v4's default is off).
- `this.sound.mute` (getter) reads the Web Audio gain node, which lags behind the setter. Keep
  your own state and use the `GLOBAL_MUTE` event's value instead.
- Phaser treats any frame gap over 200 ms as a lost tab and reuses its last normal frame time, so in
  a hidden or throttled browser tab, game time runs far slower than real time. Judge timings in a
  visible tab.
- `update()` is declared on `Phaser.Scene`, so a scene's `update` needs the `override` keyword
  (`noImplicitOverride`).
- Key-up events are lost while a scene is paused or the window has no focus. `MazeScene` forgets
  all held keys on its `RESUME` event and on the game's `BLUR`, so the hero never walks on alone.
- **Loader:** a key that is already cached *or queued* is skipped without firing any event, so
  `AssetScene` checks both itself. `load.start()` while a batch is loading adds the files to that
  batch. A file that downloads but fails to *decode* fires neither `FILE_COMPLETE` nor
  `FILE_LOAD_ERROR`; `COMPLETE` (fired at the very end of a batch) is the safety net.
  A request has **no time-out** unless `xhrSettings.timeout` is set (it covers the whole download,
  not just silence; a time-out fails the file like a refused request), and a failed file is quietly
  **retried 5 times** (`loader.maxRetries`, with growing pauses) before `FILE_LOAD_ERROR`.
  Per file: `this.load.image(key, url, { responseType: 'blob', timeout, maxRetries })`.
- A Web Audio sound keeps its own reference to the decoded buffer, so removing a key from
  `cache.audio` doesn't break a sound that is still playing. `sound.add()` returns a union type:
  `ReturnType<Phaser.Scene['sound']['add']>` (`GameSound` in `audio/sfx.ts`).
- **Shader game object** (`this.add.shader({ name, fragmentSource, initialUniforms, setupUniforms },
  x, y, w, h, textureKeys)`): texture *n* in the list is sampler unit *n*; `setupUniforms` runs
  before every draw; unknown uniforms are ignored. `outTexCoord` has y = 0 at the **bottom**. It
  throws with the Canvas renderer, so check `renderer.type === Phaser.WEBGL` first.
- **Bloom:** `Phaser.Actions.AddEffectBloom(camera, { threshold, blurRadius, blendAmount })`
  (additive by default; `blendMode` picks another, e.g. `Phaser.BlendModes.SCREEN`). Cameras are
  rebuilt every time a scene starts, so it never stacks. It is a `ParallelFilters` in
  `camera.filters.external.list`, whose `blend.blendMode` can be changed live (how the SCREEN trial
  compared the two on the same frame).
- **Uniform arrays** in a Shader object: WebGL names an array after its first element, so
  `setUniform('uEnemyLight[0]', float32Array)` sets the whole `uniform vec4 uEnemyLight[6]`.
- **Layers** (`this.add.layer()`, then `layer.add(obj)`): a bucket that sets draw order, drawn where it
  sits in the scene's list; its blend mode is `SKIP_CHECK`, so each child keeps its own. Every change
  of blend mode between two draws starts a new batch on the GPU, so a pool of added (ADD) images and
  a pool of normal ones go in two Layers rather than mixed in the scene's list (`particleView.ts`).
- `textures.createCanvas(key, w, h)` returns `CanvasTexture | null`; after drawing on its context,
  call `refresh()` to upload it. `setFilter(Phaser.Textures.FilterMode.LINEAR)` smooths one texture
  even with `pixelArt: true`.
- **BitmapText** (`this.add.bitmapText(x, y, fontKey, text, size?)`): the font must be BMFont **XML**
  (`load.bitmapFont(key, png, xml)`); BMFont's text `.fnt` can't be read. With no size it draws at the
  font's own size (scale 1). An unknown font key logs `Invalid BitmapText key` and then **throws**.
  `setTint` colours it, WebGL only (on the Canvas renderer text stays white). No stroke: use a font
  with the outline drawn in. `setMaxWidth()` wraps, `setCenterAlign()` centres the lines.
  `RetroFont.Parse(scene, config)` makes a font from a sheet of fixed cells (our stand-in font).
- **Video** (`this.add.video(x, y)`, then `loadURL(url, noAudio)`): `noAudio` also sets `autoplay`.
  Remove it before `play()`, or `play()` finds the video already playing and never asks for frames
  (the video plays with no texture). `VIDEO_PLAY` fires on the first frame drawn, not when `play()`
  is called; `VIDEO_COMPLETE` on the element's `ended`. A Video pauses and resumes with the game (a
  hidden tab) by itself. `resume()` calls `play()` on a video that never played, so only resume one
  that did. Destroying it stops it and lets go of the element and its `src`.
- **Camera shake:** `camera.shake(duration, intensity, force, onUpdate)`; the intensity is a share of
  the camera's width and height (a `Vector2` sets each). `onUpdate` runs every frame *before* the
  offset is worked out, so setting `camera.shakeEffect.intensity` there makes a shake fade. Without
  `force`, a new shake is ignored while one runs. `camera.flash` always starts at full strength, so a
  flash of a given strength is our own rectangle (`render/cameraEffects.ts`).
- **Web Audio sounds:** `sound.seek` gives the position in seconds (while paused, where it paused);
  setting it restarts the sound from there. `pause()` keeps the position, `resume()` starts from it.
  The sound manager suspends all sound while the window has no focus (`pauseOnBlur`, on by
  default), but a Video keeps playing then (only a hidden tab pauses it), so the intro pauses its
  video on the game's `BLUR` itself.
- **Shader programs are compiled on first draw**, and Phaser then waits for the link (tens of ms on
  the laptop's Intel GPU). One program is kept per shader name and source for the whole game, so the
  same Shader object config shares one. The quad batch compiles **a variant for each number of
  textures in a batch** (1 up to `renderer.maxTextures`, 16 here), each the first time it is needed.
  `render: { skipUnreadyShaders: true }` (`main.ts`) compiles in parallel and skips an object for
  the frames until its program is ready, so draw everything once early (`render/shaderWarmUp.ts`).
  But not all in one frame: any WebGL call that has to wait for the GPU (a program's status, a new
  framebuffer's) waits behind every compile in flight, so 23 programs asked for together made one
  400 ms frame. A batch's texture count includes every texture in it, other objects' too.
  Outlines, circles and ellipses use their own program (`SHAPE`); filled rectangles `FLAT`.
- A loader's texture uploads and decode callbacks run outside the frame step, so they show as long
  gaps between frames with almost no game work in them (the intro, the ladder).
- `load.atlas(key, image, json)` fetches the JSON once per key, even when two atlases share it. An
  image texture takes frames with the public `texture.add(name, 0, x, y, w, h)` (BootScene does this
  for the boot atlases); Phaser's own atlas parser (`Textures.Parsers.JSONHash`) is private.

## 3. Commands

```
npm install          install dependencies
npm run dev          dev server at http://localhost:5173 (debug keys ON)
npm run check        typecheck + lint + tests: run before every report
npm run typecheck    tsc --noEmit
npm run lint         eslint .
npm test             vitest run (npm run test:watch to re-run on save)
npm run build        production build in dist/ (debug keys stripped)
npm run preview      serve dist/ locally

.venv\Scripts\python tools/art/render_mazes.py     re-render public/assets/mazes/ (after any grid change)
.venv\Scripts\python tools/art/render_open_layouts.py
                                                   then the open layouts (the Forge's <id>-open layers): after
                                                   render_mazes.py, whenever a maze with openings changes
.venv\Scripts\python tools/art/render_mazes.py src/data/demos public/assets/demos
                                                   the same for the cards' demo mazes
```

**Python (the art pipeline):** a git-ignored `.venv` with Python 3.12 and `tools/requirements.txt`
(numpy, scipy, pillow). It was made with uv: `uv venv .venv --python 3.12`, then
`uv pip install --python .venv\Scripts\python.exe -r tools/requirements.txt`.

## 4. Architecture rules

1. **Rules separate from drawing.** All game rules live in `src/core/` as plain TypeScript with
   **no Phaser imports**: grid, BFS, movement, enemies, lava, timer, hearts, verdicts, mood,
   challenges and seeded random. `src/game/` only draws, plays sound and reads input. This makes
   the rules testable, and the validator reuses the same code.
2. **Fixed time step.** The rules tick 60 times a second; drawing smooths movement between tiles.
   The same seed and inputs always give the same run.
3. **Seeded randomness** for maze order, enemy wandering, rune-key placement and the coin toss.
   Never call `Math.random()` inside `core/`.
4. **One Phaser scene per screen** (section 6), with Pause and Options as overlays, **plus one
   invisible `AssetScene` that owns loading and music** (it runs for the whole game), **plus helper
   scenes that run beside a screen** (the HUD, a card's demo).
5. **Content as data.** Mazes are text grids in JSON; environments, enemy types and challenges are
   JSON too. **Shortest path and par are computed with BFS when a maze loads**, never typed by hand.
6. **Challenges and enemy abilities are plug-ins** using a few hooks: `onMazeStart`, `onTick`,
   `onPlayerStep`, `canExit`, `onEnemyDecide`. Built in Milestone 4 as `TrialRules`
   (`core/trial.ts`); where each hook runs inside a tick is in section 9, "One tick". A maze with no
   trial plays exactly as before the hooks (`tests/core/noTrial.test.ts`).
7. **Input goes through actions** (`move`, `confirm`, `back`, `pause`, `replay`, `mute`, `skip`),
   so touch controls and key rebinding can be added later. In code, `move` is four actions
   (`moveUp`, `moveDown`, `moveLeft`, `moveRight`): see `src/game/input/actions.ts`. (Key
   rebinding is built since Milestone 5, phase 4: `src/game/input/bindings.ts`.)
8. **Small platform adapters** for saving, exiting and unlocking audio, because the game will later
   be wrapped as an Android APK.

**Enforced by ESLint** (`eslint.config.js`): files in `src/core/` may not import `phaser` or
anything from `game/`, and may not use `Math.random`, `Date.now`, `window`, `document`,
`localStorage` or `performance`.

## 5. Folder map

```
.github/workflows/deploy.yml  CI: npm ci -> typecheck -> lint -> test -> build -> deploy to Pages
docs/screenshots/             images for the README
ASSETS.md                     the asset pack's own notes (its first line names the current pack version): what each
                              file is, the lighting formula, the ladder transition, the title screen, the final
                              trials' art and sounds, the fonts, the UI kit, the particles (with a per-cave table),
                              the logo sting and the intro
public/assets/                the asset pack: GENERATED OUTPUT, never hand-edited (section 10)
  sprites/ hud/ tiles/        atlases (png + Phaser JSON hash): actors (+ emissive), Wyrm's eyes (with The Gaze's
                              frames; + emissive, drawn since phase 6), hearts, lava; since v1.6 sprites/trial
                              (+ emissive), sprites/coin (+ emissive), hud/runes; since v1.7 sprites/hatchling
                              (+ emissive: The Gaze's bow)
  mazes/                      <id>.albedo/.light/.emissive/.receive.png per maze, from tools/art/render_mazes.py
                              (<id>.preview.png too: git-ignored, never shipped); obsidian-forge-open.* (the Forge's
                              open layout) from tools/art/render_open_layouts.py
  demos/                      the same four layers for the cards' 15 × 7 demo mazes (240 × 112), from the same
                              script: render_mazes.py src/data/demos public/assets/demos (previews git-ignored)
  audio/                      audio.json + music, ambience, effects (.ogg + .mp3); the title theme (`title`:
                              music/0_title) and v1.8's logo_sting play since phase 3, v1.8's
                              ui_slider_tick (one per Options slider step) since phase 4, and v1.9's intro
                              soundtrack (`intro`: music/intro, 184.9 s, no loop) since phase 5
  fonts/                      pack v1.8's bitmap fonts: ui, ui_outline (Wyrm 6), heading, menu (Cinzel Bold), each
                              .png + .xml (what Phaser reads; shipped) + .fnt (BMFont text; not shipped);
                              OFL-Cinzel.txt (shipped with them, never loaded)
  ui/                         pack v1.8's UI kit (kit.png + .json + _emissive): the Options overlay's panel, slider,
                              toggles, arrows, key caps and flame cursor since phase 4; loaded in Boot, shipped
  sprites/particles*          pack v1.8's particles (8 × 8 frames, + emissive): drawn since phase 6, loaded in Boot,
                              shipped
  ladder/                     the ladder between mazes: shaft strip and bottom piece, hero climb frames (+ glow),
                              torch flames, ladder.json (every number of the scene)
  logo/                       the SURYABIT GAMES logo: the flicker atlas (4 frames; their durations in its JSON's
                              meta) loads in Boot and ships; the still suryabit_logo.png is neither used nor shipped
  title/                      the title screen (pack v1.5: background loop video, poster, wordmark, eyes, title.json):
                              loaded after "Press any key" and shipped, never in the first load (tests check); the
                              video streams
  intro/                      the intro (since pack v1.9): intro.mp4 (3:05, 960×540, muted, index at the start: it
                              streams), intro_poster.png (960×540), intro_cues.json (its 8 shakes and flashes);
                              loaded when New Game is chosen and shipped, never in the first load (tests check)
scripts/publicFiles.js        Node helpers for vite.config.ts and the tests: read public/ files, readMazeDefs(),
                              readDemoDefs(), inflateBytes() (for the tests' PNG reader), gzippedSize() (the
                              first-load guard counts text files gzipped), listProjectFiles() (the glyph test's
                              source files), shipOnly() (the Vite
                              plugin that copies only the listed files to dist/), firstLoadBudget() (the Vite
                              plugin that adds up the first load after each build, the page and code gzipped
                              plus the boot files, prints it, and fails the build over 600 KB: phase 7);
                              .d.ts for TypeScript
scripts/simRecording.js       reads and writes tests/core/noTrialRecording.json (how to re-record: its comment)
src/
  main.ts                     Phaser game config + the scene list (list order = draw order)
  core/                       RULES ONLY, no Phaser (lint-enforced)
    math.ts                   clamp()
    runShape.ts               MAZES_PER_RUN, FORGE_MAZE_NUMBER, FINAL_TRIAL_MAZE_NUMBER, FinalTrialMode, DeathCause,
                              MVP_CHALLENGES, ChallengeId, CHAPTER (the chapter this build plays: 1)
    tuning.ts                 every tunable number (section 9, "Tuning"); msToTicks()
    grid.ts                   Point, Direction, tiles parsed from the text grid, neighbours (fixed order);
                              Terrain ('land' | 'water' | 'amphibious') and canStandOn()
    bfs.ts                    distancesFrom() (multi-source BFS), nextStepToward(), routeTo(), pathBetween()
    random.ts                 seeded generator (mulberry32): one number of state; pickOne(), shuffled()
    scoring.ts                parFor(), verdictFor() (the parity comment), devClearSteps(), judgeMood()
    run.ts                    RunState; planRunOrder(), startRun(), huntersFor(), recordClear() (the clamped
                              modifier), afterClear(), moodScore(), judgeRun(), trialFor(), withTrial(),
                              withChallenge() (the challenge card's dev keys)
    maze.ts                   MazeDef, Environment, loadMaze() (format checks + shortest path + par), LayoutKind,
                              loadOpenLayout() and layoutForHunters() (the Forge's extra-hunter openings),
                              validateMaze() (the design rules: "Validator", section 9), shortestRoutes() (every
                              shortest route, for the trial validator), findById(),
                              ruleTimeLimitSec() (the 2.4 rule, for a par computed at run time)
    mazeShape.ts              measureShape() (loops, dead ends), TIER_BANDS, tierBandProblems() (an open layout skips
                              the loops and dead-ends part)
    mover.ts                  from / to / progress movement shared by hero and hunters; currentTile()
    player.ts                 the hero: MoveInput, one queued input, hold to repeat, turn buffering
    enemy.ts                  EnemyType, checkEnemyType() and the hunter state machine; recruitAround() (the shout),
                              riseAndChase() (The Gaze); `held` (a hatchling bowed to the Wyrm: finishes its step,
                              then stands with its clocks stopped)
    lava.ts                   vents, one ring per spread, the exit never burns; lava distance map
    mazeSim.ts                one maze: createMazeSim(), tick() -> events, collisions, hearts, timer;
                              isInHomeRange() (amphibious hunters); calls the final trial's hooks; sim.scoring
                              (the shortest and par a clear is judged on)
    trial.ts                  TrialRules: the five hooks a final trial plugs in (architecture rule 6)
    challenge.ts              ChallengeDef, checkChallengeDef(), challengeParam()
    autopilot.ts              the keys a player would press to walk a route (press from standing, hold while
                              walking); routeThrough(); used by the trial validator and the card demos
    trials/finalTrial.ts      finalTrial(run, challengeById): maze 6's trial as { kind, rules } (null for mazes 1–5);
                              challengeTrial(), gazeTimingOf(), lightsOutParamsOf(), sealedGateParamsOf()
    trials/trialValidator.ts  finalTrialProblems(): the final maze is winnable under every trial (section 9,
                              "Validator")
    trials/lavaRush.ts        Lava Rush (`LavaRush`): every hunter burns at 0.3 s, a 1 s intro, up to 15 s of study
                              (the lava clock stands still), a 5 s countdown from the first step (or the study's
                              end), then the usual 400 ms rings
    trials/sealedGate.ts      Sealed Gate: runeCandidates(), runePairs() (every pair inside the detour band),
                              pickRunePair(), shortestThroughRunes(); par and timer through the runes, pickup in
                              onTick, canExit
    trials/theGaze.ts         The Gaze: gazeTiming(), gazePhaseAt(); reverence: while the eyes are open the
                              hatchlings bow (held); a step started then makes them all rise and chase (once per
                              opening)
    trials/lightsOut.ts       Lights Out: no rules of its own; huntersInEarshot() (who the hero can hear)
    readout.ts                the dev readout's text: mazeReadout(), attemptReadout(), verdictReadout(),
                              judgementReadout(), formatClock()
    save.ts                   SaveData and Settings (section 7): newSave(), readSave() (never fails: bad parts
                              become defaults, with the problems listed), writeSave(), startNewGame(),
                              markIntroSeen(), completeChapter(), resetProgress(), withSettings(), hasProgress()
  data/                       content as JSON (section 7)
    mazes/<id>.json           the 8 mazes, one file per cave; the file name is the maze id
    demos/<id>.json           the cards' 4 demo mazes (15 × 7, MazeDef format, Antechamber art); kept out of
                              mazes/ so they are never in a run or put through the maze validator (D1)
    enemies.json              the 8 enemy types (spriteKey = the frame name in the actors atlas)
    environments.json         the 8 caves (audioKey = the cave's key in audio.json; palette = placeholder fallback)
    challenges.json           the 3 MVP challenges and their numbers (params)
  game/                       drawing, sound, input
    display.ts                480×270, TILE_SIZE, HUD_HEIGHT, PLAY_AREA, placeholder COLORS; keepDisplaySettings() (the
                              zoom on every resize, Sharp or Fill; the brightness filter on the canvas; leaving full
                              screen is saved), setFullScreen(), fullScreenAvailable(), currentPixelZoom()
    pixelZoom.ts              pixelPerfectZoom(): zoom in whole device pixels; fillZoom() (Fill: the largest zoom that
                              fits, never below Sharp's); brightnessFilter() (the CSS filter); no Phaser, unit-tested
    optionsRows.ts            the Options pages as data: OPTION_SECTIONS, OPTION_ROWS (sliders, toggles, choices, key
                              rows, buttons), OPTIONS_LAYOUT, slider steps, choices, the help line, the messages and
                              the Credits page's lines (no Phaser, unit-tested)
    comfort.ts                the comfort settings' rules: Reduce flashes' numbers (a 30% wash over 0.5 s, the coin's
                              3 sigils a second, glows at half), reducedFlash() (any flash: at most 30%, always
                              fading, over at least 0.5 s) and flashAlpha(), effectsAudible(), soundCuesOn() (no
                              Phaser, tested)
    typewriter.ts             text speed as data: CHARS_PER_SECOND, charsShown(), typedLines(), typingMs() (no Phaser,
                              unit-tested)
    sceneKeys.ts              every scene name as a constant
    content.ts                every maze in data/mazes/ (import.meta.glob); mazeById(), mazePool(), caveFor(),
                              allMazes(), allEnemyTypes(), allEnvironments(), mazeAssetInfoFor(), allChallenges(),
                              challengeById(); the demo mazes in data/demos/: demoMazeById(), allDemoMazes();
                              the open layouts: mazeLayoutById(), allOpenLayouts(), playedMaze() (a maze as the
                              run will play it: its active hunters and the layout they give)
    assets/manifest.ts        every asset path and key in one place: ATLASES, TRIAL_FRAMES and UNSEAL_FPS (Sealed
                              Gate's sprites), FONTS and FONT_LICENCE_FILE, LOGO_ATLAS, bootFiles() (the first
                              load: atlases, fonts, the logo, the sound list), atlasFrameLists() (each shared
                              frame list once) and readAtlasFrames() (BootScene adds an atlas's frames itself:
                              phase 7), the title's files (TITLE_SPEC,
                              TITLE_IMAGES, TITLE_EYES, TITLE_VIDEO_FILE), logoSting(), titleMusic() (the
                              `title` track in audio.json), the intro's files (INTRO_POSTER, INTRO_CUES,
                              INTRO_VIDEO_FILE, introMusic(): the `intro` track), maze and demo layers, mazeArtId() (a
                              layout's art: "<id>-open" for the open Forge), the ladder's files and sounds, SFX
                              names, audio.json reader, shippedFiles() (what goes in dist/, both Forge layouts).
                              Type-only imports, because vite.config.ts and Node tests import it too (no Phaser)
    assets/mazeArtLedger.ts   each maze's art in tries: loading / ready / retry / failed, which files failed, the
                              10 s request time-out, 2 failed tries in a row = placeholder (no Phaser,
                              unit-tested); AssetScene feeds it the loader's events
    runSetup.ts               newRun(): the run seed (DEV ?seed=) and the maze order; DEV ?trial=:
                              devTrialFromUrl(), newRunAtFinalTrial()
    verdictText.ts            the Verdict / Judgement / coin words; verdictScreenLines() (the Verdict
                              screen's lines, picked by how the clamp moved the hunters), nextCaveLine(),
                              OPEN_LAYOUT_CUE (the open Forge's cue; no Phaser, unit-tested)
    runReport.ts              the end-screen table, steps vs par: reportRows() (cells), REPORT_COLUMNS (widths in
                              pixels, left/right), because the font isn't monospace (no Phaser, unit-tested)
    hudLayout.ts              where the HUD's labels go (HUD_ROW_Y, HUD_COLUMNS), so the font tests can check
                              each label fits its slot; hudMuteLabel() ("M: SOUND ON", with the mute key in use); no
                              Phaser
    ladderTimeline.ts         the ladder between mazes: readLadderSpec() (ladder.json) and the scene's whole
                              timeline as one pure function, ladderMoment() (no Phaser, unit-tested; section 10)
    lavaRushTimeline.ts       Lava Rush on screen, from the sim's clock: beamStrength(), beamAppearsOn(), ventGlow(),
                              studySecondsLeft(), studyReadout() ("MOVE WHEN READY 0:15"), countdownDigit() (no
                              Phaser, unit-tested)
    gazeTimeline.ts           The Gaze on screen: gazeEdgeAlpha() (the red edge, a soft pulse when seen),
                              gazeEyeFrame(), GAZE_WARNING_SOUND_MS (the warning lasts as long as its sound),
                              bowFrame() (`bow0` then `bow1` as it bows, `bow0` for a moment as it rises;
                              BOW_DOWN_MS, RISE_MS); no Phaser, unit-tested
    lightsOutTimeline.ts      Lights Out: lightsOutDarkness() (the fade), hunterVisibility(), drakeStepVolume(),
                              drakeStepPan(); the visual sound cues: soundCuePlace(), soundCueAlpha() (no Phaser,
                              unit-tested)
    judgementTimeline.ts      the Judgement screen as data: markerStops(), MOOD_ZONES, moodPosition(),
                              judgementReveal() (when each chip and the outcome show); no Phaser, unit-tested
    coinTossTimeline.ts       the coin toss as data: COIN_CUES (the sounds' order), coinPose() (where the coin is,
                              which frame of sprites/coin), eyesLook(), eyesBlinkFrame(); no Phaser, unit-tested
    cardText.ts               the cards' words (D11): cardText() (title, the Wyrm's words, the rule line),
                              pickedByFor(); no Phaser, unit-tested
    cardDemos.ts              the cards' looping demos: CARD_DEMOS (maze, seed, drakes, script), startDemo(),
                              demoTick(), demoOver(); the real rules and the autopilot; no Phaser, unit-tested
    screenText.ts             the boot screens' words: the disclaimer (Suryansh's text, pre-broken into lines), the
                              title menu's labels and hint (titleHint(): the move keys in use), the New Game
                              question, "Chapter 2 is coming.", the Thanks screen (with "Made by Suryansh
                              Bhatnagar"), the credits, and the intro's "Loading…" and skip hint (introSkipHint():
                              the skip key in use); no Phaser, unit-tested
    introTimeline.ts          the intro as data (phase 5): readIntroCues() (intro_cues.json), cuesDue() (the cues to
                              start this frame, by the video's clock), soundtrackFix() (the soundtrack waits for a
                              video that fell behind, jumps to one that went ahead; 0.2 s margin), introCanStart(),
                              skipHintAlpha(), SKIP_BAR, SKIP_HOLD_MS; no Phaser, unit-tested
    logoTimeline.ts           the logo as data: logoMoment() (flicker frame and fade at a time), readFrameDurations()
                              (the atlas JSON's meta); no Phaser, unit-tested
    titleScreen.ts            the title's rules: readTitleSpec() (title.json), TITLE_MENU_LAYOUT, eyeFrame() (the
                              eyes follow the cursor), blinkOverlay(), nextBlinkDelayMs(), continueChoice() (none /
                              new run / Chapter 2 is coming), newGameAsksFirst(); no Phaser, unit-tested
    particles.ts              the particles as data (phase 6): PARTICLE_KINDS (frames, motion, life, fade),
                              CAVE_PARTICLES (ASSETS.md's per-cave table), LAVA_PARTICLES, BURN_BURST,
                              glowingWallTiles() (the Forge's pits from its emissive art), createParticles()
                              (prewarmed), stepParticles(), addLava(), burnBurst(), particlePosition() (motion as a
                              function of age), particleFrame(), particleFade(), dustAppearance(); seeded; no Phaser,
                              unit-tested
    slicedWork.ts             slicedWork(): a list of jobs run a few ms a frame (runFor(budget), finish()); the list
                              may grow (the lava light's queue); no Phaser, unit-tested
    scenes/                   one file per screen (19 scenes with CardDemo, section 6); MazeScene runs the fixed step
                              (and builds itself behind a black cover, a few jobs a frame: startSetUp());
                              LadderScene draws ladderMoment(); IntroScene plays the intro video with its soundtrack
                              and cues (introTimeline.ts); AssetScene (invisible, launched by Boot, runs
                              all game): loading, music, ambience, the card demos' setup, the end of the
                              shader warm-up when a key came first; CardDemoScene
                              (beside a card, like the HUD beside a maze): runs and draws a card's demo in the
                              card's box
    input/bindings.ts         which keys do what and the rules for changing them (D12): DEFAULT_BINDINGS, FIXED_KEYS
                              (Enter, Esc), BINDING_ROWS (the Controls page), assignKey() (a key in use swaps),
                              clearKey(), bindingsFromSave() (a broken save gives the defaults), keyLabel(), keyHint(),
                              menuMoveHint() (no Phaser, unit-tested)
    input/actions.ts          looks the bindings up at every key press (currentBindings(), from the save);
                              isActionKey(), onAction(), onActionHold(), createHeldCheck(), keyNameFor()
    input/movementInput.ts    key events -> one MoveInput per tick (presses + held keys, newest first)
    input/debugKeys.ts        dev-only keys, the dev readout, the frame-time readout (worst frame, long frames,
                              drops) and the end-screen line with C to copy (section 8)
    render/light.ts           the lighting formula as plain functions (falloff, ray, dither, quantise, sprite
                              tint, the lava light grid (addLavaTileLight() whole or a few rows at a time,
                              lavaLightCellRows()), Lights Out's darkness; since phase 6 the soft shadows:
                              wallDistanceField() (also row by row: emptyWallDistances(), fillWallDistanceRows()),
                              softRayVisibility(), softLightAt(); the hunters' lights:
                              ENEMY_LIGHTS, carriedLightPosition(); the vignette: vignetteAlpha()); no Phaser,
                              unit-tested; the shader repeats it in GLSL
    render/mazeLighting.ts    createLitMaze(): the lit maze as one Shader object (soft shadows from the wall
                              distance texture, up to 6 hunters' lights as uniform arrays); the lava light grid on
                              the CPU; lightAt() (the same sum at one point, for sprites and particles), glowAt()
                              (Lights Out's glow near the exit, for particles), setEnemyLights(), setDarkness()
                              (Lights Out); addVignette(), makeVignetteTexture(); addMazeShaderStub() (a 1×1 copy
                              of the maze shader, for the warm-up). Takes a PreparedMaze: it builds nothing slow
    render/mazePrep.ts        startMazePrep(): a maze's slow setup as sliced jobs, run during the ladder (or the
                              intro, or for the card demos in AssetScene) about 3 ms a frame: the wall distance
                              field and its texture, the baked light (readPixels()), the vignette, the Forge's
                              pits and the prewarmed particles; finish() hands MazeScene a PreparedMaze
    render/shaderWarmUp.ts    startShaderWarmUp(): asks for every shader program the game uses (the maze shader,
                              the bloom, a batch of each texture count, TileSprite, filled and outlined shapes)
                              behind "Press any key", one small group at a time, each once the last group's
                              programs are ready, seen only by a 1 × 1 camera; AssetScene finishes it if a key
                              comes first. No program is compiled during play
    render/mazeView.ts        layoutFor(), tileCenter(); drawPlaceholderMaze(): the cave palette blocks, the
                              fallback when the maze art fails to load
    render/lavaView.ts        animated lava tiles (lava0-7 at 8 fps, staggered) and the crust line
    render/actorView.ts       atlas sprites: shadows, lit tint, glow pass, flip, bob, blink; "!" / "?" / "z"
                              marks, noise ring, burn flash; a bowing hatchling's frames (sprites/hatchling);
                              enemyLights(): where each living hunter's light is this frame (none while bowed)
    render/particleView.ts    createParticleView(): draws a prepared particle system (two image pools in two
                              Layers: the glowing ones added, dust and smoke lit); addLava(), burn()
    render/trialView.ts       TrialView: what maze 6's trial draws and plays (afterTick, update, hunterVisibility,
                              hunterPose);
                              createTrialView() picks the trial's own view; TrialViewOptions: the frame its
                              overlays cover (the play area, or a demo's box) and whether it plays sounds
    render/wyrmEyes.ts        createWyrmEyes(): the Wyrm's eyes looking towards the hero, The Gaze's shut / half /
                              wide frames, with their glow layer added on top (phase 6); the HUD's (2×) and The
                              Gaze demo's (1×)
    render/trialArt.ts        what the trials still draw in code (soft glows, rings); TRIAL_OVERLAY_DEPTH
    render/cameraEffects.ts   shakeCamera() and flashCamera(), and for the intro's cues shakeCameraPixels() (up to n
                              game pixels, holding or fading) and flashScreen() (a given strength, holding or
                              fading): every shake and flash goes through them, so Reduce screen shake (none) and
                              Reduce flashes (comfort.ts's reducedFlash()) apply everywhere
    render/lavaRushView.ts    Lava Rush: the beam over the exit and the vents' glow (drawn in code), the big
                              5-4-3-2-1 digits and their ticks
    render/sealedGateView.ts  Sealed Gate: the rune stones (1 px bob) and the seal over the exit, lit like the actors
                              with their glow added; the seal breaks once at 10 fps
    render/gazeView.ts        The Gaze: the red edge round the maze, its sounds (the warning, seen, the bow), the
                              bow frames (the eyes: wyrmEyes.ts)
    render/lightsOutView.ts   Lights Out: darkens the lit maze, the drakes' steps; a fallback darkness without
                              the shader
    audio/mute.ts             the mute key (M by default) toggles the saved `muted` setting (read from the save:
                              Phaser's getter lags)
    audio/mix.ts              the mix's levels (music 0.6, ambience 0.4, effects 0.8, footsteps 0.5) and mixFor():
                              the player's sliders as shares of them, master as the global volume (no Phaser, tested)
    audio/applyAudio.ts       puts the volume settings into effect (master, mute, the two channels); AssetScene calls
                              it at start and after every change to the save
    audio/sfx.ts              playSfx(), playStep(), playLavaSpread(), startLoop(), effectVolume(): effects at their
                              volume × the effects slider; refreshLoopVolumes(): playing loops follow the slider live
    audio/music.ts            LoopChannel: one looping track at a time with the fade rule (music, ambience); setVolume();
                              playOnce() (the intro's soundtrack: once, at once, from a given time, on a quiet
                              channel), position(), seek(), isQuiet()
    ui/text.ts                addText() in one of the four bitmap fonts (ui, outline, heading, menu: section 10,
                              "Fonts"), setTextColor() (a tint: white glyphs)
    ui/fallbackFont.ts        addMissingFonts(): a rough monospace stand-in, drawn at run time, for a font whose
                              files failed to load (BitmapText throws for an unknown font); BootScene calls it
    ui/fontMetrics.ts         readFontMetrics() (BMFont XML: line height, advances, kerning) and textWidth(), for the
                              tests that check lines fit in the real fonts (pack v1.8); no Phaser
    ui/placeholder.ts         drawPlaceholder(), drawDimLayer()
    ui/kit.ts                 kitBox() (the UI kit's nine-slice panel and key cap; a plain rectangle on Canvas),
                              createFlameCursor() (the kit's two-frame flame with its glow)
    ui/typewriter.ts          typeTexts(): the Wyrm's lines appear at the text speed (Verdict, Judgement, cards, the
                              Options sample); finish() shows the rest (Enter)
    ui/menu.ts                createTextButton(), createMenu() (keyboard + mouse, with UI sounds; `isActive` lets
                              two menus share a screen, as on the title; `enabled` may be a function, read again
                              when the screen resumes); onConfirm(), onBack(): the confirm / back actions with
                              their sounds
    ui/card.ts                createCard(): the challenge / Lava Rush card (title, the Wyrm's words, rule line, the
                              demo's box, Replay, Ready); launches CardDemoScene (the first time on the card's
                              first update, not in its create: phase 7), stops it when the card closes
    ui/reportTable.ts         drawReportTable(): runReport.ts's rows, centred, each cell at its column's x, header
                              dimmed
    storage/saveStorage.ts    where the save is kept (architecture rule 8): browserSaveStorage() (localStorage, key
                              `wyrmgaze.save`; a refused write just reports false), memorySaveStorage() for tests
    storage/saveStore.ts      SaveStore: the save while the game runs (read once in main.ts, written after every
                              update(), listeners, firstLaunch, saving); initSaves(), saves(); no Phaser, tested
tests/core/                   Vitest unit tests for core/ (testMazes.ts: shared helpers, not a test);
                              noTrial.test.ts replays 16 recorded runs tick by tick (noTrialRecording.json);
                              lavaRush.test.ts checks Lava Rush, its study time and its 10% spare on the real
                              Antechamber;
                              sealedGate.test.ts, theGaze.test.ts and lightsOut.test.ts the three challenges;
                              trialValidator.test.ts breaks each final-trial rule on purpose; autopilot.test.ts
tests/game/                   unit tests for pure game/ helpers (only files with no Phaser import);
                              content.test.ts runs the validators on every maze file and checks the content;
                              assets.test.ts checks the pack against the code (every file, frame and sound,
                              the ladder's too), what ships and the first load, and the Forge's two layouts'
                              art pixel by pixel (pngPixels.ts: a small PNG reader, not a test); light.test.ts checks the
                              lighting formula (since phase 6 the soft shadows: radius 0 gives the hard shadow,
                              a penumbra across a shadow's edge; the hunters' lights; the vignette);
                              mazeArtLedger.test.ts checks maze art loading, failure, retry
                              and the time-out; ladderTimeline.test.ts checks the ladder's timeline;
                              lavaRushTimeline.test.ts the Lava Rush beam, vents' glow, study line and countdown;
                              gazeTimeline.test.ts the red edge (never a flash), eye frames and bow frames; lightsOutTimeline.test.ts the fade,
                              hidden hunters and the steps' volume and pan; judgementTimeline.test.ts and
                              coinTossTimeline.test.ts the two screens' timing; cardText.test.ts the approved
                              wordings and line widths; cardDemos.test.ts runs every demo to its end and checks
                              it shows its rule with no catch; fontMetrics.test.ts the measurer, then the real
                              fonts: every character the game shows, and the HUD, end table, Judgement and coin
                              lines fit (gameFonts.ts: the real fonts' widths for every width test, not a test);
                              onScreenGlyphs.test.ts reads every string in src/game (with TypeScript's own
                              parser), core/readout.ts and src/data, and fails on a character a font lacks;
                              screenText.test.ts pins the disclaimer and checks the boot screens' lines fit;
                              muteKey.test.ts reads the scenes with the same parser: M works in the mazes, on
                              the ladder and in the intro, and nowhere else;
                              logoTimeline.test.ts and titleScreen.test.ts the logo's timing, the eye frames, the
                              blink and the menu's states; bindings.test.ts the key rules (assign, swap, the fixed
                              keys, saving, labels); optionsRows.test.ts every setting's row, the slider steps and
                              every label, control, message and help line fitting the page (with the longest key
                              names Phaser has: phaserKeys.ts reads them from Phaser's KeyCodes.js, not a test);
                              introTimeline.test.ts the intro's cues, the soundtrack's sync (through a 2 s stall),
                              the start and the skip hint; assets.test.ts also checks the intro ships, its MP4
                              streams (index before the pictures) and its cues file;
                              comfort.test.ts and typewriter.test.ts the comfort and text speed rules; the reduced
                              coin, red edge and beam in their timelines' tests; particles.test.ts every particle
                              rule (frames exist, each cave's emitters, where each kind is born, the Forge's pits
                              in the real art, the caps over 12 s in every maze with lava, motions, fades, the
                              dust's light, the same particles for the same seed)
tools/                        maze text -> JSON converter; art/ and audio/: the Python pipeline (from the pack);
                              art/render_open_layouts.py is the repo's own (not the pack's): it renders open layouts
                              with render_mazes.py unchanged, fed the base grid's pits and prop tiles
.venv/                        git-ignored: Python 3.12 for tools/ (section 3)
private/                      git-ignored: never committed
```

## 6. Screens, flow and controls

| Scene | Screen | Leads to |
|---|---|---|
| Boot | loads the atlases, the fonts, the logo and the sound list, then "Press any key" (this first interaction unlocks audio); launches the invisible AssetScene | Logo |
| Logo | the SURYABIT GAMES logo: its torch flickers to `logo_sting` (fade in 0.12–0.3 s, fade out 1.9–2.2 s; `logoTimeline.ts`). It waits up to 1 s on black for the sting, then plays without it. Enter skips | Disclaimer (Enter on a later visit: straight to Title) |
| Disclaimer | Suryansh's text (`screenText.ts`), the photosensitivity lines highlighted; Enter or the button (after 0.5 s). Leaving it writes the save for the first time, which makes every later launch a "later visit" | Title |
| Title | the poster at once (a dark screen with the wordmark until it arrives), the looping video fading in over it once it can play through (the poster stays if it fails), the Wyrm's eyes following the mouse and blinking every 4–9 s, the title theme. New Game (asks first when there is progress: "No, keep it" is the default) · Continue (greyed with no save; in Chapter 1 a new run down the ladder; after it, "Chapter 2 is coming." in the hint's place) · Options · Exit | Intro / Ladder / Options overlay / Thanks |
| Intro | the poster with "Loading…" while the video buffers and the soundtrack loads (the title theme fades out meanwhile); then the poster fades and the video plays at half size, sharp, its soundtrack on the music channel from its first frame, its 8 shakes and flashes through the comfort helpers (section 10, "The intro"). Hold Space 1 s to skip (a bar fills, top right; the hint shows while loading, for 4 s after the start and after any key). M mutes, as in a maze. A failed video, or 30 s of "Loading…", goes straight to maze 1. Records `introSeen` | Maze 1 of a new run (no ladder: the intro ends with the hero falling into it) |
| Ladder | the hero climbs down a torch-lit shaft, lands and fades into the maze, with "MAZE n/6" and the cave's name; also the loading screen (section 10, "The ladder"). Enter or Space skips to the fade once the next maze has loaded | Maze |
| Maze + Hud | a maze; the HUD is a helper scene drawn on top (architecture rule 4). The run (`core/run.ts`) travels in the scene data from screen to screen | Verdict / Judgement / ChapterComplete / GameOver |
| Pause (overlay) | Resume (3-2-1 countdown) · Options · Quit to title; Esc resumes; hiding the tab pauses | Maze / Options / Title |
| Options (overlay) | Audio, Display, Gameplay, Accessibility, Controls, Data, Credits, Back (below, "Options as built"); every change saved and in effect at once | back to Title or Pause |
| Verdict | after mazes 1–4: the Wyrm's words + the real hunter change after the clamp (the Wyrm taunts instead when the cap or floor stops it) | Ladder, then the next Maze |
| Judgement | after the Forge: five verdict chips (the Forge's revealed last), the mood bar fills, then laugh / "meh" / coin toss; Enter during the reveal shows it all | ChallengeCard / LavaRushCard / CoinToss |
| CoinToss | the Wyrm's eyes stare while the coin flies up, spins and lands: eye sigil = challenge, flame sigil = Lava Rush; Enter during the toss lands it at once | a card |
| ChallengeCard, LavaRushCard + CardDemo | the trial's name, the Wyrm's words (by how it was picked), one rule line, a looping live demo (CardDemo, a helper scene like the HUD), Replay (R), Ready (Enter) | Ladder, then Maze 6 (final trial) |
| GameOver | BURNED or CAUGHT; the first reveal of steps against par (each cleared maze, then the fatal one); Try again · Title; Esc = Title | Ladder, then Maze 1 of a new run (no intro) / Title |
| ChapterComplete | steps against par for all 6 mazes; records the chapter as finished in the save | Title |
| Thanks | "Exit" in the browser (a page can't close its own tab): thanks, the credits (the fonts' authors and licence), "Made with Phaser"; the title theme plays on | Title |

**The ladder plays before every maze except right after the intro:** before mazes 2–6 (after the
Verdict screen, and after the challenge or Lava Rush card before maze 6) and before maze 1 when the
intro didn't just play ("Try again", and Continue in Chapter 1). New Game always plays the intro
(D2), even when `introSeen` is already true.

**HUD:** hearts · MAZE n/6 and cave name · the Wyrm's eyes · hunters · steps · timer · mute. In
Sealed Gate, the runes held sit under the hearts; in The Gaze, the eyes shut, half open and open;
in Lava Rush, the timer's place shows "MOVE WHEN READY 0:15" (in the highlight colour) while the
hero studies the cave, then the countdown.

**Controls** (the defaults; every one can be changed in Options → Controls, and the hints on screen
name the keys in use): arrows or WASD move · Enter confirm · Esc pause / back · R replay a demo · M
mute (in mazes, on the ladder and in the intro; `muteKey.test.ts` checks which scenes listen) · hold
Space to skip the intro · Enter or Space skips the ladder once the next maze has loaded. Enter and
Esc always stay the first keys of Confirm and Pause / back, so nobody can lock themselves out of the
menus. The mouse works on every menu.

**Options as built** (Milestone 5, phase 4; `scenes/OptionsScene.ts`, the pages as data in
`optionsRows.ts`, drawn with pack v1.8's UI kit). Sections down the left with the flame cursor, the
open section's rows on the right, a help line at the bottom naming the keys in use. Up/Down choose,
Enter or Right opens a section, Left/Right change a value, Enter switches or acts, Esc goes back
(from the sections, Esc or Back closes). The mouse: hover selects, a click on a slider sets it.
- **Audio:** Master, Music, Effects, Ambience (0–100% in 10% steps, a `ui_slider_tick` per step,
  heard at once, playing loops included) and Mute.
- **Display:** Full screen (saved on: asked for again at "Press any key", since a browser only
  allows it from a key press or click), Brightness 70–130% in 5% steps (a CSS filter on the canvas),
  Scaling Sharp (whole pixels) or Fill (fills the window, never smaller than Sharp, uneven pixels
  kept sharp).
- **Gameplay:** Text speed Instant / Fast / Normal / Slow (80 / 40 / 20 characters a second) for the
  Wyrm's lines (Verdict, Judgement, cards); Enter shows the rest of a line first. The page types a
  sample at the chosen speed; it starts again only when the page opens or the speed changes, not
  when a row is hovered or the page redrawn.
- **Accessibility:** Reduce screen shake (no shake), Reduce flashes (D9: a 30% wash fading over
  0.5 s instead of a flash, the coin in 7 slower half turns so at most 3 sigils a second, no swell
  of The Gaze's red edge, the seal's glow, a rune's ring and the beam's rings at half, the beam capped
  at its settled strength), Visual sound cues Off / On / Auto (D11, Lights Out: a mark at the edge of
  the torch light pointing to each heard hunter, as bright as its step is loud; Auto shows them when
  the effects can't be heard). Samples through the same helpers: switching Reduce screen shake
  shakes the screen (so nothing happens when it goes on), and switching Reduce flashes on shows the
  soft wash.
- **Controls:** two keys per row (Move up, down, left, right, Confirm, Pause / back, Replay demo,
  Mute, Skip); Enter waits for a key, Backspace empties the slot, Esc cancels. A key used by another
  row swaps over (that row gets the old key), a row's only key can't be taken, Enter and Esc stay
  put, and F5, F11, F12, Tab, Print Screen, Caps Lock and Backspace can't be bound. Reset keys to
  defaults.
- **Data:** Reset progress (asks first; only from the title, and only with progress to reset). The
  settings and keys stay (D7).
- **Credits:** the Thanks screen's lines, "Made by Suryansh Bhatnagar" included.

**Music rule:** one track at a time; the old one fades out over ~0.8 s, then the new one fades in
over ~1 s. Effects can play over music. Built in `audio/music.ts` (Milestone 3B); ambience follows
the same rule on its own channel. The Title plays the title theme (since Milestone 5, phase 3; the
Thanks screen keeps it playing, and the Intro fades it out). The Intro then plays its soundtrack
once, on the music channel, starting with the video's first frame (`LoopChannel.playOnce()`, phase
5), and fades it out at the end or on a skip. Game Over and Chapter Complete fade the
music out, and so does the ladder as it starts; the next cave's music starts with its maze.

## 7. Data formats

**MazeDef** (`src/data/mazes/<id>.json`):
```
id, name, difficulty: "easy" | "medium" | "hard" | "final",
environmentId, timeLimitSec, baseEnemyCount,
grid: string[]          // one string per row: '#' wall  '.' floor  'S' start  'X' exit  'V' lava vent  '~' water
spawnSlots: { id, x, y }[]   // ordered; length = 2 × baseEnemyCount; the Wyrm's modifier takes the first N
extraHunterOpenings?: { x, y }[]   // optional (2026-12-23; only obsidian-forge): '#' tiles, not on the border, that
                                   // become floor when the active hunters are more than baseEnemyCount
```
- **extraHunterOpenings** (approved by Suryansh, 2026-12-23): `loadMaze()` checks each is a whole-number
  tile inside the border, a `#`, listed once. `loadOpenLayout()` gives the maze with them as floor
  (the "open" layout: its own shortest path, par and distance maps; the file's time limit).
- **Environment:** `id, name, palette, audioKey, enemyTypeId`
  (`palette` is `{ wall, floor, accent }` as `"#rrggbb"` strings: the placeholder colours, drawn
  only if the maze art fails to load. `audioKey` is the cave's key in `audio.json`: it picks
  `music.<key>`, `ambience.<key>` and the footstep surface `footsteps.byCave.<key>`; one key
  replaced `musicKey` and `ambienceKey` in Milestone 3B, and a test checks it exists in all three)
- **EnemyType:** `id, name, spriteKey, movesOn, wanderStepMs, chaseStartPct, chaseCapPct, chaseRampPerSec, detectRadius, shoutRadius, ability`
  (`spriteKey` is the frame name in the actors atlas, `"bat"` ... `"drake"`, and the alert sound
  is `alert_<spriteKey>` (tested);
  `movesOn` is `"land"`, `"water"` or `"amphibious"`: land hunters walk on every open tile, water
  hunters only on `~` (no type uses it now), amphibious hunters on every open tile, slower on land
  and kept near the water (section 9, "Water and amphibious hunters"); percentages as whole numbers: `75` = 75% of the hero's speed; `chaseRampPerSec` in percentage
  points per second; radii in BFS steps; `ability` is `null` for none)
- **Spawn slot ids** are short strings (`"a"`, `"b"`...); a spawn slot must be a `.` floor tile, or a
  `~` water tile when the cave's enemy is a water or amphibious hunter (Milestone 3A; amphibious
  since 2026-12-22).
- **ChallengeDef:** `id, name, description, params, inMvp`
  (`data/challenges.json`; `params` is an object of numbers, the challenge's own tunables, e.g. The
  Gaze's `cycleMs`; `checkChallengeDef()` refuses a broken entry with a clear message)
- **SaveData** (in `localStorage`, behind the storage adapter):
  `version, chapterReached, chaptersCompleted[], introSeen, settings`.
  Progress is saved per chapter, so death means a new run of that chapter.
  Built in Milestone 5 (`core/save.ts`; decision 5): `version` 1; `chapterReached` 0 until the first
  New Game ("no save": Continue greyed out, New Game doesn't ask), 1 in Chapter 1, 2 once it is
  finished; `settings` = `masterVolume, musicVolume, effectsVolume, ambienceVolume` (0–1, each a share
  of its channel's level), `muted, fullScreen, brightness` (0.7–1.3), `scaling` ("sharp" | "fill"),
  `textSpeed` ("instant" | "fast" | "normal" | "slow"), `reduceShake, reduceFlashes, soundCues`
  ("off" | "on" | "auto"), `bindings` (only rebound actions: action → 1–2 Phaser key names). A missing
  setting takes its default, an out-of-range one is clamped, and a broken or unknown save starts a
  new one; New Game and Reset progress keep the settings. The first visit is remembered from the
  moment the disclaimer is left (the save is written for the first time).

**The 8 caves, one enemy type each** (all built in Milestone 3A; the environment id is the maze id):

| Cave | Tier | Enemy | Moves on |
|---|---|---|---|
| 1 Mossy Entrance | easy | Cave Bat | land |
| 2 Fungal Grotto | easy | Spore Crawler | land |
| 3 Bone Hollow | easy | Skeleton Rat | land |
| 4 Crystal Veins | medium | Shard Golem | land |
| 5 Flooded Tunnels | medium | Cave Eel | amphibious |
| 6 Kobold Mines | medium | Kobold Miner | land |
| 7 Obsidian Forge | hard | Fire Imp | land |
| 8 Wyrm's Antechamber | final | Drake Hatchling | land |

## 8. Debug keys

Dev-only shortcuts, so every screen and every kind of run can be tested quickly. They work **only when `import.meta.env.DEV` is true** (`npm run dev`). In a production build
(`npm run build`, GitHub Pages) Vite replaces that with `false`, `onDebugKey()` returns at once,
and the code is dropped from the bundle, so players can't skip mazes. Implemented in
`src/game/input/debugKeys.ts`; on-screen hints are green `[DEV]` text.

| Screen | Key | Effect |
|---|---|---|
| Maze | 1 | clear now as **+3** (steps = shortest) |
| Maze | 2 | clear now as **0** (steps = par) |
| Maze | 3 | clear now as **−1** (steps = floor(1.5 × par) + 1) |
| Maze | 4 | set the maze timer to 5 s, to playtest the lava without waiting (ignored once lava is out, and in Lava Rush's study time, where the timer already stands at 5 s) |
| Judgement | 1 / 2 / 3 | go to the challenge card / the Lava Rush card / the coin toss, whatever the mood |
| CoinToss | 1 / 2 | eye sigil (challenge card) / flame sigil (Lava Rush card), whatever the coin |
| ChallengeCard | 1 / 2 / 3 | switch the challenge to The Gaze / Lights Out / Sealed Gate (the card's words, rule and demo change; Ready plays that challenge) |
| GameOver, Verdict, Judgement, ChapterComplete | C | copy the end-screen playtest line (below) to the clipboard |

Maze keys 1–3 go through the real rules (`recordClear()`), as if the hero had taken that many steps
(`devClearSteps()` in `core/scoring.ts`), so a whole run can be tested without pacing exact step
counts. There is no key to die: Game Over comes from a real death (key 4 makes a burn quick).
Every key here stays as a tuning tool. The Judgement keys go to a card as if the mood had picked it
(the card's words say so); the CoinToss keys as if the coin had. The challenge card's keys use
`withChallenge()` (`core/run.ts`): the same run with another challenge, nothing else changed.

Also dev-only, in the maze, top right: **`[DEV] worst N.N ms`**, the longest frame of the last 2 s,
measured on the CPU from Phaser's `PRE_STEP` to `POST_RENDER` (`showFrameTime()`). The GPU's work
isn't in it. The 3B budget is 8 ms in the worst case (the Obsidian Forge, 6 imps, lava everywhere).
Under it (phase 7), counted from the moment the maze shows: **`long N`**, frames whose work took
over 16.7 ms (a missed frame at 60 fps on its own), and **`drops N`**, times two frames started more
than 25 ms apart (1.5 frames at 60 fps: a frame wasn't shown, whatever the cause: our work, the GPU,
the browser, garbage collection). The 60 fps goal is `long 0`; a drop with `long 0` is the browser's
or the GPU's, not our code's. Hiding the tab doesn't count as a drop.

Also dev-only, in the maze: a green readout on the bottom wall row (run seed, maze n/6, shortest,
par, then the playtest line `lava at mm:ss · closest N tiles`: the time into the maze when the vents
opened, and the closest the lava has come to the hero in BFS steps; `--` until it happens; on maze 6
also the trial), and `?seed=123` in the address bar to replay a **run**: the same maze order, maze
seeds, coin and challenge. A seed replays the hunters' wandering exactly until they first spot the hero;
after that the hero's own moves change what they do.

Also dev-only: **`?trial=gaze`, `lights`, `gate` or `rush`** in the address bar (Milestone 4, so each
trial can be hand-tested as it lands). New Game skips the intro and mazes 1–5, recording each as
cleared at par (verdict 0, so the modifier stays 0 and the Antechamber gets its base 3 hunters), and
goes straight to that trial's card (with that challenge), then the ladder and the Antechamber. It
works with `?seed=`. The end screens show five "at par" rows. Every trial plays with its own
rules (section 9, "MVP challenges as built"). Five clears at par make mood 0, a coin toss, so the
card speaks as after the coin ("The eye has it…", "The flame has it…").

**End-screen playtest line** (dev only): the screen a maze leads to (GameOver; Verdict, Judgement or
ChapterComplete after a clear) shows the whole attempt on one line, built by `attemptReadout()` in
`core/readout.ts` (unit-tested):

```
CAUGHT  hearts 0  time left 00:41  steps 37  seed 2024  maze 2/6  shortest 50  par 60  lava at --:-- · closest -- tiles
CLEARED ...  lava at --:-- · closest -- tiles  verdict +3  modifier +2  next hunters 4           (Verdict)
CLEARED ...  lava at --:-- · closest -- tiles  verdicts +3 +3 0 -1 +2  mood 7  coin toss  trial Lava Rush   (Judgement)
```

The result (CAUGHT / BURNED / CLEARED), hearts left, time left (as the HUD shows it) and steps, then
the maze readout; after a clear, what it led to (`verdictReadout()`, `judgementReadout()`). C
copies it (without the `[DEV]` tag) and shows "copied" for 1 s; if the browser refuses, the screen
says so and the line stays visible. After dev keys 1–3 the steps are the pretended ones, the other
numbers are wherever the maze was, and the line ends in `(dev key)`. The 0.9 s pause before the
end screen is unchanged.
The readout text is only built inside `import.meta.env.DEV` checks, so production builds don't
contain it. Never hand dev-only work to a helper as a closure (`helper(() => readout())`): the
helper's body is stripped, but the closure, and the readout function it names, stay in the bundle.
Check after each build by searching `dist/assets/*.js` for plain words from the readouts ("lava at",
"next hunters", "verdicts", "(dev key)", "[DEV]", "worst ", "copy this line", "URLSearchParams"
(it also covers `?trial=`), "placeholder blocks"); search case-sensitively (`verdictSame` is real code);
the minifier rewrites template literals, so don't search for `${`. ("closest" does appear: in
Phaser's physics code and the sim's own `closestLava` field.)

## 9. Game rules (test every rule that can be tested)

**Run structure:** mazes 1–4 are random (2 Easy + 2 Medium from 6 caves), then **maze 5: the
Obsidian Forge** (Hard, always), then **the Wyrm's judgement**, then **the final trial: the
Wyrm's Antechamber** (always), set up as either a challenge or Lava Rush. No maze repeats within a
run. Clearing the final trial shows **Chapter 1 complete**.
- **Order:** Easy, Easy, Medium, Medium. Which two caves of each kind, and their order within the
  pair, come from the run seed (`planRunOrder()`). The pool is tagged by `difficulty`: 3 `easy`,
  3 `medium`, the Forge `hard`, the Antechamber `final`.
- **One seed fixes the run.** `startRun()` draws, from the run seed's generator and in this order:
  the maze order, one seed per maze (for its hunters), the coin, and the challenge the Wyrm sets
  if the trial is a challenge (one of `MVP_CHALLENGES`, the same draw whether impressed or the
  coin's eye). The challenge is drawn last (Milestone 4), so every seed keeps the mazes and coin it
  had before (`content.test.ts` pins seeds 2, 4 and 2024). A run is one immutable `RunState` object
  handed from scene to scene.
- `newRun()` stops with an error if the pool can't fill a run (it needs 2+ easy, 2+ medium, 1 hard
  and 1 final maze); the content tests make sure the shipped pool always can.

**Movement:**
- One tile at a time in 4 directions (arrows or WASD), in real time.
- Holding a key repeats the move after a short cooldown.
- Only **one queued input**, so inputs can't skip tiles. Walls block.
- Step time is a tunable constant; start at about **140 ms per tile**.
- A tap moves exactly one tile. Holding a key repeats after **180 ms**, then walks continuously.
  The newest press replaces the queued one. Pressing into a wall does nothing and costs no step.
- **Turn buffering:** at the end of each step the hero tries the queued press, then every held
  direction, newest first. Hold the new direction early and the hero turns at the first opening.
- A step is **counted when it starts**. A mover (hero or hunter) **counts as standing on a tile
  once it is more than halfway into it**; lava, the exit and the safe zone all use that tile.

**Hearts and death:**
- 3 hearts. Touching an enemy costs 1 heart and sends the player back to the maze entry with
  **1.5 s of invulnerability**. The timer keeps running.
- **Respawn and lava:** if the entry is not lava, the player comes back at the entry. If it is,
  the player comes back on the **nearest tile that isn't lava**, found by BFS from the entry over
  lava-free tiles, ties broken by the fixed neighbour order (up, right, down, left), still with
  1.5 s of invulnerability. **If no lava-free tile is reachable, the catch ends the run as
  BURNED.** Because the search never steps onto lava, the answer is always the entry or a tile
  next to it. Losing the last heart is still CAUGHT, wherever the lava is. Tested in
  `tests/core/mazeSim.test.ts` ("respawning after a catch").
- 0 hearts means game over (CAUGHT). **Touching lava ends the run immediately** (BURNED), however
  many hearts are left.
- **Steps keep counting after being caught.** Walking back from the entry is part of the cost of
  being caught.

**Enemies:**
- Spawn at least a minimum BFS distance from the entry.
- **Never enter the entry safe zone** (≤ 3 tiles) and don't linger near the exit.
- They **roam freely**: BFS to random destinations, with no immediate backtracking.
- They **detect** the player within a radius measured in BFS tiles (no sensing through walls),
  then **shout**: an "!" icon, an alert sound and a noise ring. **Every enemy within the shout
  radius (~8 tiles) joins the chase.**
- **Chases are escapable:** chase speed starts at ~75% of the player's speed and ramps up to a cap
  that varies by type (Cave Bat: 85%). The danger comes from dead ends, pincers and groups, not
  speed.
- **Lose rule:** if the player is more than **`detectRadius + 3` BFS tiles** away for **2 s**, the
  chaser gives up: it searches the last-seen tile, then goes back to wandering.
- **Chase stamina:** one chase lasts at most **8 s** (`MAX_CHASE_MS`). Then the hunter gives up the
  same way and gets a **3 s cooldown**: it can't detect the player or be recruited by a shout.
- **Cooldown after a catch:** when the player is caught, every hunter that is shouting, chasing or
  searching forgets the player (last-seen cleared) and enters the **cooldown** state for **4 s**
  (`POST_CATCH_COOLDOWN_MS`). In cooldown it wanders only to destinations **at least 8 BFS tiles
  from the entry**, can't detect the player and can't be recruited; then it wanders normally.
  Hunters that were already wandering carry on. The safe zone stays as it is.
- Enemies flee lava and **burn if it reaches them**. Nothing ever stands on lava.
- **Water and amphibious hunters (`~`, Milestone 3A, Flooded Tunnels only; the eel became
  amphibious on 2026-12-22):** the hero wades through water at normal speed and it costs normal
  steps. A hunter's `movesOn` says where it may stand (`canStandOn()` in `core/grid.ts`): land and
  amphibious hunters on any open tile, water hunters only on water (no type uses `"water"` now).
  The Cave Eel is **amphibious**:
  - **Seeing:** the normal BFS from the hero over the tiles it may stand on, so it sees and
    catches a hero anywhere, on land too.
  - **Speed:** while the tile it counts as standing on isn't water, its chase and wander speeds are
    × **0.75** (`AMPHIBIOUS_LAND_SPEED`). In water it keeps its own numbers (80% → 90%), so on land
    it chases at 60% → 67.5% and wanders at 320 ms a tile.
  - **Home range:** water, plus land within **3** BFS steps of water (`AMPHIBIOUS_HOME_RANGE`;
    `isInHomeRange()` in `core/mazeSim.ts`). Wandering, cooling down or giving up, it picks
    destinations only there, and once it is home its wander *route* stays inside the home range
    too: in Flooded Tunnels the river meets land only at its bends, and the shortest way between
    two bends often runs overland, far from the water. A chase can take it anywhere. When it gives
    up, it searches the last-seen tile only if that tile is in its home range; otherwise it heads
    straight home.
  - The shout still travels through every open tile. Lava spreads over water like floor and burns
    eels like any hunter. Tested in `tests/core/enemy.test.ts`.
- How Milestone 1 builds these (`core/enemy.ts`):
  - One BFS from the hero each tick, over tiles hunters may enter (not walls, lava or the safe
    zone), gives every hunter its detection distance and its next chase step. A hero standing in
    the safe zone can't be reached, so **hunters can't see a hero in the safe zone**.
  - **The shout radius is measured in BFS steps from the shouting hunter**, through open tiles
    (walls block), so sound follows the corridors. Shouting is a 0.4 s pause. Wandering or
    searching hunters in range join the chase at once; **recruits don't shout again**.
  - Wanderers pick random destinations (seeded), never within 3 BFS steps of the exit, and never
    turn straight back except out of a dead end.
  - A chaser that is more than `detectRadius + 3` BFS steps away (or can't reach the hero) for
    2 s in a row, or has chased for 8 s, goes to search the last-seen tile, then wanders. Lava
    within 4 steps makes a hunter step away from it first, in every state.
  - Cooldowns are one counter per hunter, `cooldownTicks`: while it is above 0 the hunter can't
    detect or be recruited. A catch sets it to 4 s together with the `cooldown` state (which ends
    in `wander` when the counter runs out); running out of stamina sets it to 3 s and the hunter
    searches and wanders as usual. If a maze has no tile 8 steps from the entry, cooldown
    wandering falls back to any tile. In the placeholder art a cooling-down hunter shows a "z".
  - **Touching** = drawn positions less than 0.5 tile apart (Manhattan). This also catches a
    head-on pass. Hunters may share a tile.

**Enemy abilities: not built; decide after Milestone 4** (Decisions log, 2026-12-22). Every
`ability` in `enemies.json` is `null`. Rough cost estimates from the Milestone 3A plan, each
including tests:
- **Shared plumbing first** (architecture rule 6: `onEnemyDecide` / `onTick`) plus a "telegraph"
  visual: about ½ day.
- **Shard Golem charge:** a 0.6 s glow, then a straight dash at ~150% speed until it hits a wall,
  then a 1 s stun. Needs new states and a line-of-sight scan; it must be dodgeable round a corner.
  About 1 day.
- **Cave Eel lunge:** a 0.5 s telegraph, then a strike onto one dry tile next to the water. About
  ½ day. (Planned when eels were water-only; now that they chase onto land, the lunge needs another
  look before it is built.)
- **Drake Hatchling fire breath:** a telegraphed line of fire that costs a heart. Needs a new hazard
  layer and **a change to the tick order** (needs Suryansh's approval). About 1½–2 days.

**Timer and lava:** when the timer reaches 0, lava vents (`V` tiles) open and lava **spreads one
tile at a time** by flood fill.
- Fairness rule: `timeLimit ≥ 1.5 × par × stepTime + 3 s per active enemy`.
- **Every maze's time limit** (Milestone 3A): the fair minimum at the most hunters the Wyrm can send
  (`2 × base`), times **2.4** (`TIME_LIMIT_SLACK`), rounded up to the next 5 s. The same slack for
  every cave. 2.4 is a **starting point**, not a tuned value: it reproduces Mossy Entrance's 60 s,
  and that 60 s was never tuned (playtest clears took 8–11 s on a memorised maze). Real tuning is
  Milestone 5, with fresh players. The validator checks the fairness rule; `content.test.ts`
  checks that every `timeLimitSec` follows the 2.4 rule exactly.
- "One tile at a time" means one ring every **400 ms**: every tile touching lava catches, so the
  front moves one tile along every corridor at once.
- **The exit tile never becomes lava**, so a race to the exit can always be won.

**One tick (1/60 s), always in this order** (`core/mazeSim.ts`). The final trial's hooks
(`core/trial.ts`, Milestone 4, order approved by Suryansh) run at the points in brackets;
`onMazeStart` runs once, as the maze is created, and may set the timer or the lava's ring time:
1. the hero moves (`onPlayerStep`, when a step started this tick)
2. the timer counts down; at 0 the vents open (then `onTick`)
3. the lava spreads
4. the hunters decide and move (`onEnemyDecide`, before each living hunter)
5. collisions: **lava first** (the hero burns: BURNED; hunters on lava burn), **then the exit**
   (cleared, if `canExit` allows it), **then hunters** (a heart, a lava-safe respawn and the
   post-catch cooldown; or CAUGHT on the last one; or BURNED if no lava-free respawn tile is
   reachable)

- **A tie goes to the player:** reaching the exit in the same tick a hunter touches the hero counts
  as cleared (Chapter 1 is meant to be easy). Because the exit never becomes lava, lava and the
  exit can never both apply; lava being first decides lava against a hunter's touch (BURNED, no
  heart lost).

**Tuning** (Milestone 1 values, retuned after playtest 1 on 2026-12-21; all in `core/tuning.ts` or
`data/enemies.json`):

| Number | Value |
|---|---|
| Hero step / hold repeat / invulnerability | 140 ms / 180 ms / 1.5 s |
| Safe zone / spawn distance / exit avoid (BFS steps) | 3 / ≥ 10 / 3 |
| Shout pause / lose distance / lose time | 0.4 s / more than `detectRadius + 3` steps (Cave Bat: 8) / 2 s |
| Chase stamina / stamina cooldown | 8 s / 3 s |
| Post-catch cooldown / its wander distance from the entry | 4 s / ≥ 8 steps |
| Lava spread / hunter flee distance | 400 ms per ring / 4 steps |
| Lava Rush: burn / intro / study / countdown / ring | 0.3 s / 1 s / up to 15 s (the first step ends it) / 5 s / the usual 400 ms (11.3% spare on both shortest routes, measured; the validator requires 10%) |
| Maze size / smallest eel pool | 29 × 15 / 10 water tiles |
| Amphibious hunters on land / home range | × 0.75 chase and wander speed / water + land within 3 steps of it |
| Time-limit slack | × 2.4 on the fair minimum, rounded up to 5 s (a starting point; Milestone 5 tunes it) |

**Enemy types** (`data/enemies.json`; Milestone 3A starting values, only the Cave Bat has been
playtested). Every chase cap is below 100%, so one hunter can always be outrun; `content.test.ts`
also checks that each type reaches its cap within the 8 s stamina and shouts at least as far as it
sees. Lose distance = detect + 3.

| Enemy | Wander (ms per tile) | Chase start → cap, ramp | Detect | Shout | Character |
|---|---|---|---|---|---|
| Cave Bat | 280 | 75% → 85%, +2%/s | 5 | 8 | the baseline |
| Spore Crawler | 360 | 70% → 80%, +2%/s | 4 | 10 | slow and short-sighted, but its alarm carries |
| Skeleton Rat | 220 | 75% → 85%, +3%/s | 4 | 6 | a fast wanderer, so it turns up anywhere |
| Shard Golem | 400 | 65% → 88%, +4%/s | 7 | 8 | slow to start, sees far, keeps speeding up |
| Cave Eel (amphibious) | 240 | 80% → 90%, +3%/s | 5 | 8 | the fastest in water; × 0.75 on land, and it keeps near the river |
| Kobold Miner | 300 | 75% → 85%, +2%/s | 5 | 12 | the loudest shout: one alarm wakes the mine |
| Fire Imp | 240 | 80% → 88%, +3%/s | 6 | 8 | quick everywhere |
| Drake Hatchling | 300 | 78% → 88%, +3%/s | 7 | 10 | keen senses, for the final trial |

**Mazes** (`data/mazes/`; all 29 × 15; numbers measured by the code, not typed). Fair minimum =
`1.5 × par × 0.14 s + 3 s × (2 × base)`; time limit = fair × 2.4, rounded up to 5 s.

| Maze | Tier | Shortest | Par | Loops | Dead ends (lengths) | Base (max) | Vents | Fair min | Time |
|---|---|---|---|---|---|---|---|---|---|
| Mossy Entrance | easy | 50 | 60 | 12 | 5 (8 8 4 2 2) | 2 (4) | 2 | 24.6 s | 60 s |
| Fungal Grotto | easy | 42 | 51 | 8 | 4 (6 4 4 4) | 2 (4) | 2 | 22.7 s | 55 s |
| Bone Hollow | easy | 46 | 56 | 8 | 6 (4 4 4 4 2 2) | 2 (4) | 2 | 23.8 s | 60 s |
| Crystal Veins | medium | 62 | 75 | 6 | 12 (12 6 4 4 4 4 2 2 2 2 2 2) | 3 (6) | 3 | 33.8 s | 85 s |
| Flooded Tunnels | medium | 66 | 80 | 4 | 8 (12 10 6 4 4 4 4 2) | 3 (6) | 3 | 34.8 s | 85 s |
| Kobold Mines | medium | 66 | 80 | 5 | 8 (16 10 6 4 4 4 2 2) | 3 (6) | 3 | 34.8 s | 85 s |
| Obsidian Forge | hard | 82 | 99 | 3 | 13 (22 12 6 6 4 4 4 4 2 2 2 2 2) | 3 (6) | 4 | 38.8 s | 95 s |
| Wyrm's Antechamber | final | 58 | 70 | 10 | 4 (6 4 2 2) | 3 (6) | 4 | 32.7 s | 80 s |

**Scoring a maze:**
- `shortestPath` = BFS from S to X. Walls block; vents count as floor; enemies are ignored.
- `par = shortestPath + ceil(0.2 × shortestPath)`.

**The Wyrm's verdict after each maze** (check the rows top to bottom; the first match wins):

| Steps taken | Verdict (hunters in the next maze) |
|---|---|
| `steps == shortest` | +3 |
| `steps <= shortest + max(2, floor(0.05 × shortest))` | +2 |
| `steps < par` | +1 |
| `steps <= 1.5 × par` | 0 |
| otherwise | −1 |

- **Grid parity:** colour the grid like a chessboard. Every step changes the colour under the
  hero, so a clear always takes `shortest`, `shortest + 2`, `shortest + 4`... steps, never
  `shortest + 1`. That is why the +2 allowance is at least 2 (with 1 it would be the same as +3),
  and why the minimum shortest path is **21**: at 20, par is 24 and +2 ends at 22, so +1 would need
  exactly 23 steps, which can't be walked. Comments in `core/scoring.ts` and `core/tuning.ts`; a
  test checks that every verdict can be walked for every shortest path from 21 to 200.
- Every maze has `shortestPath >= 21` (checked by the validator). Example, shortest 21: par 26;
  +3 at 21, +2 at 22–23, +1 at 24–25, 0 at 26–39, −1 at 40 or more. Mossy Entrance (shortest 50,
  par 60): +3 at 50, +2 at 51–52, +1 at 53–59, 0 at 60–90, −1 at 91 or more.
- **The modifier is clamped after every verdict**, by the next maze's base count:
  `modifier = clamp(modifier + verdict, 1 − nextBase, nextBase)`, then
  `activeEnemies = clamp(base + modifier, 1, 2 × base)`. Clamping the modifier itself (not only
  the hunter count) means a perfect start can't bank extra +3s above the cap, so the moment the
  player struggles, the Wyrm eases off. Mossy (base 2): +3, +3, −1 gives 4, 4, 3 hunters
  (a running sum would still give 4). `recordClear()` in `core/run.ts`, unit-tested.
- Between mazes 1–4 the player sees only the Wyrm's words and the hunter change (Verdict screen,
  `verdictScreenLines()` in `game/verdictText.ts`). The change shown is the **real** one after the
  clamp, and **no two lines on the screen may contradict each other**. Each verdict's line is a
  judgement and a threat (`WYRM_WORDS`, e.g. "Not one step wasted." + "Then I shall send more."),
  and the Wyrm speaks every taunt itself (no narrator line about the cap or floor):
  - **Normal** (the change is the whole verdict): judgement and threat, then "Hunters in the next
    maze: +3" (or "-1", or "no change").
  - **Full cap** (a positive verdict, no change): the judgement, then "Every hunter I have is
    already after you. Keep this up, if you can." instead of the threat. No change line (the Next
    line already shows the count).
  - **Part cap** (only some of the rise): judgement and threat, the real "+n", then "That is every
    hunter I have. Keep this up, if you can."
  - **Floor** (a −1, no change): "Lost, little slayer?", then "I'll call none back. Even one hunter
    is too many for you." No change line. At the floor the modifier is `1 − base`, so the next
    maze always has exactly 1 hunter (tested).
  - The change never has the opposite sign to the verdict, or more than it, because the base never
    shrinks along a run (2, 2, 3, 3, 3). If it ever did, the screen would show the judgement and
    the real change with no threat.
  - Every case fits the screen's **6 body lines** (`VERDICT_MAX_LINES`: from y 72, 14 px apart, above
    the dev line at 160); the widest line is 294 px of 480 in Wyrm 6 (measured from the font's
    XML; the test allows 444). `verdictText.test.ts` covers each case, checks
    every verdict against every change for a contradiction, and replays seed 4.
  - **Dev keys on `?seed=4`:** key 1 on maze 1 = part cap (+2); 1, 1 = part cap again on the second
    screen (+1); 1, 1, 1 = full cap on the third screen; 3, 3, 3 = the floor on the third screen
    (the first two really call one back). The verdict lines are placeholders for now.

  Below them, a separate line gives the next cave and its actual hunter count, e.g. "Next: Bone
  Hollow · 4 hunters" (`nextCaveLine()`, Milestone 3A), so a harder cave's jump never looks like
  the Wyrm's doing (Decisions log, 2026-12-21). Example (seed 4: Fungal, Bone, Flooded, Kobold),
  dev keys 1, 1, 3, 2 on mazes 1–4: "Next: Bone Hollow · 4 hunters", "Next: Flooded Tunnels ·
  6 hunters", "Next: Kobold Mines · 5 hunters", "Next: Obsidian Forge · 5 hunters".
- **Maze 5 (the Forge) gets no Verdict screen.** Its verdict appears inside the Judgement as the
  fifth chip, revealed last, and then the mood bar fills. The Forge's verdict still changes the
  hunter count for the final trial when the trial is a challenge.
- Steps against par for every maze are revealed only on the end screen: Chapter 1 complete, or
  Game Over, which shows a row per maze cleared so far (cave, steps, shortest, par, verdict) and
  then the maze the hero died in, marked CAUGHT or BURNED, with no verdict. The final trial's row
  says `(trial)` (it gets no verdict). `reportRows()` in `game/runReport.ts` (drawn column by
  column by `ui/reportTable.ts`).

**The Wyrm's mood and judgement:**
- The five verdicts add up to a mood score (−5 to +15). The mood adds up the **raw** verdicts;
  the modifier's clamp doesn't touch it.
- The coin is tossed when the run starts (from the run seed) and only matters if the mood lands
  in the middle. In Milestone 2 the mood already decides the final trial.
- **≥ +8:** impressed. The Wyrm laughs and sets a random MVP challenge.
- **≤ −3:** bored. The Wyrm goes "meh", and the trial is **Lava Rush**.
- **Otherwise:** coin toss. The eyes stare while a coin spins; the eye sigil means a challenge, the
  flame sigil means Lava Rush.
- **The Judgement screen as built** (Milestone 4, step 10; `judgementTimeline.ts`): the bar has one
  slot per mood from −5 to +15, split into bored (−5 … −3), coin toss (−2 … +7) and impressed
  (+8 … +15), so the marker is always plainly inside one zone. The marker starts at 0; chips 1–4
  appear every 0.45 s from 0.4 s, the Forge's 1 s after the fourth, and each slides the marker
  (0.3 s) to the running total. 0.7 s after it settles, the zone lights, the outcome line shows,
  and the Wyrm laughs (`wyrm_laugh`) or says "meh" (`wyrm_meh`). Enter during the reveal shows
  everything at once; Enter after it moves on.
- **The coin toss as built** (`coinTossTimeline.ts`, the sound order is ASSETS.md's): the screen
  opens with `heartbeat_loop` and the Wyrm's eyes (the HUD frames at 4×) staring at the empty spot
  for 1 s; then `coin_flip` as the coin flies up from below, `coin_spin_loop` while it spins high up
  and sways from side to side (18 half turns of 144 ms: a face catches the light about 7 times a
  second), and `coin_land` as it drops onto its spot showing the run's coin, at about 3.6 s. The
  eyes follow the coin and never blink until it has landed; the heartbeat stops 0.3 s after the
  landing and the eyes blink once 0.3 s after that (`half`, `shut`, `half`, 50 ms each). The coin is
  pack v1.6's `sprites/coin` at 2×: the spin plays `eye`, `edge0`, `edge1`, `edge2`, `edge1`,
  `edge0`, `flame`, … (24 ms a frame), and its glowing sigils (`coin_emissive`) are added on top.
  Enter during the toss lands it at once.

**Cards:**
- A **challenge card** shows a name, one rule line, a looping demo, Replay (R) and Ready (Enter).
  Nothing starts until Ready.
- The **Lava Rush card** works the same way. After Ready: every enemy in the Antechamber burns
  away; a beam of light reveals the exit; the hero may study the cave for up to 15 s with the lava
  clock standing still; its first step (or the end of the 15 s) starts a 5 s countdown; then every
  vent opens, placed so every shortest path wins with at least 10% of the time to spare.
- **Lava Rush as built** (Milestone 4, `core/trials/lavaRush.ts`; Suryansh's D6, and the study time
  after the Milestone 4 playtest): the card stays before the ladder, and the rest plays in the maze,
  timed from the moment it appears (the end of the ladder's fade). The hero may move from that
  moment.
  - **0.3 s:** every hunter burns (`hunterBurned`: the usual flash, one burn sound for all), the beam
    appears over the exit with three rings and `beam_reveal`; full by 0.6 s. The vents start to glow
    faintly (0.3, drawn in code, under the actors).
  - **1 s – 16 s: the study time** (`LAVA_RUSH_STUDY_MS`, 15 s). The lava clock doesn't run: the
    timer stands at 5 s (step 2 of each tick takes a tick off it, and `onTick` puts it back; no change
    to the tick order). The HUD shows "MOVE WHEN READY 0:15" counting down (from the maze's start:
    it stays 0:15 through the intro). The beam settles to half strength and stays, so the exit can
    still be found. Counted in ticks, so the Pause overlay freezes it.
  - **The first step, or 16 s:** starts the countdown (`countdownStartTick`), big digits 5-4-3-2-1
    in the middle of the maze, each with the timer's tick (played by the Lava Rush view, in the maze
    and the card's demo; MazeScene's own last-10-seconds tick is off in Lava Rush). It *is* the maze
    timer, so the HUD follows it. The vents' glow swells to full over it. A first step during the
    1 s intro starts it too.
  - **5 s later:** the vents open as in any maze (roar, vents, panic music); the beam and the vents'
    glow fade. So a first step on tick *t* opens the vents on tick *t* + 300; no step opens them on
    tick 1,260 (21 s after the maze appears: 15 s + 5 s after the study starts).
  - **Ring time: the usual 400 ms** (since 2026-12-23; it was a special 500 ms). **Winnable on
    every shortest route:** a hero who starts walking when the countdown starts (as one walking from
    its first step does), along either of the Antechamber's two shortest routes (58 steps, 486
    ticks = 8.1 s; they split at (27, 7), one up column 27 through the top corridor, one along
    row 5), has 11.3% to spare. Measured by `lavaRush.test.ts` on the real rules, with the countdown
    started by the study's end: the latest start that still wins is 55 ticks (0.92 s) after the
    countdown starts on both routes; 10% late clears on both, 12% late burns on both. The trial
    validator requires at least 10% on every shortest route.
  - **The vents** are (9, 3), (5, 9), (20, 11), (27, 11) (2026-12-23). Before, the vents at (17, 4)
    and (25, 4) sat beside row 5 and the top corridor: the row-5 route burned even from the
    countdown's start, and the other had 9.7% at 500 ms (6% at 400 ms). Claude chat checked on the
    core rules that moving just one of them never fixes it; Suryansh's fix removes both and adds
    (27, 11), which measured 55/55 ticks at 400 ms. A fourth vent keeps the final tier band's 4
    (Suryansh chose (9, 3), in the top-left, which had none; it leaves the race at 55/55). Every
    vent passes the maze validator (none on a shortest route or in the safe zone). The art was
    re-rendered (only the Antechamber's layers changed).
  - **Earlier (D6, option C):** the vent at (26, 3) moved to (25, 4): (26, 3) was next to tile
    (27, 3), which both shortest routes reach at step 40, so that one tile decided the race.
- **Lava Rush plays the same whether "bored" or the coin picked it.** Only the wording differs:
  the Lava Rush card reads differently after "bored" and after the coin toss, and the challenge
  card differently after "impressed" and after the coin toss (Milestone 4; Decisions log,
  2026-12-21).
- **The cards as built** (Milestone 4, step 11; `ui/card.ts`, `cardText.ts`, `cardDemos.ts`,
  `scenes/CardDemoScene.ts`). Top to bottom: the trial's name, the Wyrm's words in quotes, the rule
  line, the demo in a 240 × 112 box, Replay (R) and Ready (Enter). The challenge card plays
  `wyrm_laugh` as it opens (ASSETS.md). The wordings (Suryansh's D11, approved 2026-12-23;
  `cardText.test.ts` pins them and keeps every line within 420 px in the real fonts; the widest is
  280 px):

  | Card, picked by | The Wyrm's words |
  |---|---|
  | challenge, impressed | "Ha! You walk well, little slayer. Now walk by my rules." |
  | challenge, the coin's eye | "The eye has it. Now you play my game." |
  | Lava Rush, bored | "You bore me. Outrun my fire, and be gone." (the Wyrm wants the run over fast, not the hero dead: Lava Rush is winnable) |
  | Lava Rush, the coin's flame | "The flame has it. Run, little slayer." |

  | Trial | Rule line |
  |---|---|
  | The Gaze | When the eyes open, the hatchlings bow. Move, and they all come. (Suryansh, 2026-12-23) |
  | Lights Out | The torches die. Find the glowing exit; listen for the hunters. |
  | Sealed Gate | The exit is sealed. Take both runes to break it, then get out. |
  | Lava Rush | Study the cave. Your first step starts the 5-second countdown. (Suryansh, 2026-12-23; the 5 comes from `LAVA_RUSH_COUNTDOWN_MS`) |

  Judgement (and its dev keys 1 and 2) hands the card `pickedBy: 'mood'`, the coin toss `'coin'`.
- **The looping demos (D1):** each card runs a 15 × 7 maze from `src/data/demos/` (the Antechamber's
  art, rendered into `public/assets/demos/`) under the trial's **real rules and real views**, with a
  fixed seed and the autopilot walking the hero, so it shows the same thing every time. When it has
  made its point it holds 1 s (The Gaze: 1 s after the hero is seen) and starts again, silent;
  its first run and Replay play its sounds. No white flash on the clear (unlike the maze), because
  it loops. `CardDemoScene` runs beside the card like the HUD beside a maze, with its camera cut to
  the box; the card stops it when it closes. If the demo's art isn't loaded yet it draws the
  placeholder blocks and asks AssetScene again (the art loads after "Press any key", about 190 KB).
  Nothing may catch the scripted hero, so each demo keeps its drakes away with the real rules
  (drakes in a demo see nothing, detect radius 0, except The Gaze's):
  - **The Gaze** (redesigned for reverence, 2026-12-23): a new demo maze, one long winding corridor
    from S to X with a side pocket by the entry. Two drakes doze (an hour a tile) in the pocket; as
    the hero walks out of the safe zone the demo wakes them with `riseAndChase()` (the call The Gaze
    makes when it sees the hero move: a scripted cue, because dozing drakes never look) and they
    chase it (sight 20, `DEMO_GAZE_SIGHT`, so the lose rule never ends the chase in this small maze).
    The hero walks while the eyes are shut or warning and starts no step while they are open, so the
    drakes bow mid-chase, 6–7 steps behind it, while it stands; they bow again as the second opening
    comes; half a second into it the hero takes a step (3 steps from the exit): seen, the drakes
    rise and charge with the eyes still open, and the demo starts again 1 s later
    (`HOLD_AFTER_SPOTTED_TICKS`, was 1.5 s: the chase leaves them only about 8 steps behind, which
    they cover in about 1.4 s). Timing: the real warning (1 s) and opening (2 s) from
    `challenges.json`; only the shut time is the demo's own, 1.5 s instead of 7 s, before the first
    warning and between openings alike (`DEMO_GAZE_SHUT_MS`). The eyes sit on the top wall row at 1×.
    Rechecked over seeds 1–300: no catch, both bow in both openings, the closest a drake gets is 4
    steps (3 before rising took 0.08 s).
  - **Lights Out:** the real trial. Two drakes wander in a wing joined to the maze only through the
    entry's safe zone (which hunters never enter); the hero stands in the dark for 2.5 s, so a drake
    is seen stepping out of the dark into the torch light, then walks to the glowing exit.
  - **Sealed Gate:** no drakes. Runes placed by the real code, but 4 steps from S, X and each other,
    with a detour of 6–40 steps (12 and 20–60 don't fit 15 × 7). The hero takes both (the shorter
    order), the seal breaks, it gets out.
  - **Lava Rush:** the real trial. Both drakes burn at 0.3 s; the hero studies the cave for 2 s
    ("MOVE WHEN READY", drawn on the top wall row, since a demo has no HUD), takes its first step
    (the countdown starts), stops for 1.2 s (`DEMO_LAVA_RUSH_HESITATE_TICKS`: the demo's 36-step
    walk takes about as long as the countdown, so a hero running from its first step would never be
    chased), then runs; the vents open behind it, and it clears with the lava within 4 steps.
  - `cardDemos.test.ts` runs each to its end: no heart lost, each shows its rule (the drakes chasing
    as the eyes first open, bowed and still with the hero standing by the end of that opening, bowed
    again in the second before the mistake, seen once, both rising and closer; a drake hidden in the
    dark then fully drawn, steps heard, cleared; both runes, then the seal, then the clear; every
    drake burned, no step while studying, the first step starting the countdown, lava before the
    clear, closest lava ≤ 4), the same events on every replay, and every demo is 15 × 7 and never in
    the run pool. Searched over seeds 1–300 while building: all four pass for every seed.

**MVP challenges:**
- **The Gaze:** every ~10 s the eyes open wide for 2 s, with a 1 s warning. Moving while they're
  open alerts every enemy. (Since 2026-12-23 the hatchlings also bow while the eyes are open: "as
  built", below.)
- **Lights Out:** wall torches go dark and view shrinks to about 4 tiles around the hero; the exit
  glow stays visible.
- **Sealed Gate:** 2–3 rune keys are placed at runtime on BFS-far tiles; par is recomputed through
  every key order.

**MVP challenges as built** (Milestone 4, steps 4–8; Suryansh's D3–D5 and D7; numbers in
`data/challenges.json`). The challenge's hunters are the usual ones (base + the Wyrm's modifier).
- **Sealed Gate** (`core/trials/sealedGate.ts`): **2 runes**, placed by `onMazeStart` from the
  maze's seed (its own stream, so the hunters wander exactly as without runes). Each is on a plain
  `.` floor tile (never a vent, S or X), not on a spawn slot, and at least **12 BFS steps** from S,
  from X and from the other rune (so never in the safe zone or within 3 of X). The exit stays shut
  until both are taken (`canExit`). **The clear is judged on the shortest walk S → runes (better
  order) → X**: `sim.scoring` holds that shortest path and its par, and the end tables, the
  verdict rules and dev keys 1–3 all use it. The **time limit** is the usual 2.4 rule on that par
  (`ruleTimeLimitSec()`; e.g. shortest 98 → 105 s, 118 → 115 s). A rune is picked up in `onTick`
  (Suryansh: option B), right after the hero moves, so it always counts before the exit check in the
  same tick (architecture rule 6 is unchanged). **The detour band** (Suryansh, after checkpoint 2):
  the walk through both runes must be **20 to 60 steps longer** than the maze's own shortest path
  (`minDetour`, `maxDetour`). Without it the same challenge ran from no extra walking at all to a
  route three times as long. There is no retry loop: `runePairs()` lists every pair that meets all
  the rules and the maze's rune stream picks one (`pickRunePair()`). On the Antechamber (shortest
  58) that is a walk of 78–118 steps: 1,778 pairs of the 7,481 that meet the distance rules
  (24%; 1,776 before the vents moved on 2026-12-23), listed in about 20 ms as the maze starts. An empty list would be a content error; the
  trial validator checks it never is. On screen (pack v1.6, `sprites/trial`): a rune stone on
  each rune's tile (`rune0`, `rune1`: a different glyph each), floating with a 1 px bob, its glyph
  shimmering slowly; the seal (`exit_seal`) on the exit, which flares while the hero stands on it;
  when the last rune is taken, `exit_unseal0..3` once at 10 fps, then nothing. Stones and seal are
  lit like the actors (the light where they lie, never below 0.62) with their glowing pixels added
  on top. The HUD shows the runes held under the hearts (`hud/runes`: `empty`, `full`).
- **The Gaze** (`core/trials/theGaze.ts`): a fixed cycle from the maze's start: shut 7 s, warning
  1 s (`gaze_warning`), open 2 s, then every 10 s (warnings at 7, 17, 27 s …).
  - **Reverence** (Suryansh, after the Milestone 4 playtest): the Antechamber's hatchlings worship
    the Wyrm, their living ancestor. Shut or warning: they behave as always. **Open:** every
    hatchling finishes the step it is on, then stops where it stands and bows, even mid-chase
    (`onEnemyDecide` sets `hunter.held`; enemy.ts then only finishes its step). While bowed **all its
    clocks pause** (chase stamina, the lose timer and search, cooldowns; from the moment the eyes
    open, including the finishing step), it doesn't detect the hero and a shout can't recruit it. It
    doesn't flee lava either (it can't move). **Eyes shut:** it stands up and carries on in exactly
    the mode and with the timers it had. `huntersBowed` (a sim event) names each hatchling as it
    comes to rest; `bowedAt` keeps the tick, for the bow's frames.
  - **Standing up takes 0.08 s** (`GAZE_RISE_MS`, 5 ticks; Suryansh, after the Milestone 4 hand
    test): a bowed hatchling that rises (the eyes shut, or the hero moved) stays held, clocks
    paused, for the 5 ticks from the one it stood up in (`roseAt`), then moves. So it never slides
    along while the game shows `bow0`. One still finishing its step never bowed, so it has nothing
    to stand up from and moves at once.
  - **Disrespect:** starting a step while the eyes are open (`onPlayerStep`, which runs before
    `onTick` updates the eyes, so a step started in the tick they open, or already under way, is
    safe). Every hatchling not in post-catch cooldown rises (chasing from that tick, moving after
    the 5 ticks of standing up) under the normal chase rules (`riseAndChase()`), even though the
    eyes stay open, and stays up until they shut. A
    chaser keeps its own chase; any other starts a fresh chase; a stamina cooldown ends. It plays
    `gaze_spotted`, and happens **once per opening**. Cooling down after a catch, a hatchling keeps
    bowing (and its cooldown stays paused). Collisions are unchanged, and so is the validator's
    rule: a hero who stands still while the eyes are open is never seen. `gaze_warning` is
  exactly 1.0 s: it starts in the tick the warning starts and cuts off as the eyes open, so the
  warning must stay exactly 1 s (`GAZE_WARNING_SOUND_MS`, tested). On screen: the HUD eyes show the
  eyes atlas's `shut`, `half` (the warning) and `wide-2` … `wide+2` (open, looking at the hero; pack
  v1.6), and a faint red edge round the maze fades in while they are open and swells
  once, over 0.25 s and back over 0.75 s, when the hero is seen (`gazeTimeline.ts`; a test checks it
  never changes by more than 0.04 a tick). A bowing hatchling is drawn from pack v1.7's
  `sprites/hatchling` (16 × 16, facing right, + emissive; only `bow0` glows): `bow0` (the head going
  down) for 0.1 s from the tick it came to rest, then `bow1` (bowed); when it rises (the hero moved,
  or the eyes shut) `bow0` for the 0.08 s it is held standing up, then the usual drake frame
  (`BOW_DOWN_MS`, `GAZE_RISE_TICKS`; The Gaze's `roseAt` keeps the tick it stood up). No "!"/"?"
  mark while bowing or rising. `hatchlings_bow` (0.65 s) plays once per opening, on the first bow.
- **Lights Out** (`core/trials/lightsOut.ts`: no hooks, the rules are unchanged): the maze appears
  lit, and from 0.3 s its light fades out over 0.5 s with `lights_out`. Then the shader drops the
  baked light for a flat **0.03 ambient**, keeps the torch and the lava light, and keeps glowing
  pixels only within **2 tiles** of the exit (ASSETS.md's recipe; `setDarkness()`). **Hunters
  outside the torch light aren't drawn** (D3, option A): each fades with the light where it stands
  (fully drawn up to about 4.3 tiles from the torch on a clear line, hidden from about 5.4; body,
  glow, shadow and mark together). They are **heard**: each step of the nearest **2** hunters within
  **10** BFS steps (`huntersInEarshot()`) plays `drake_step_1..3`, louder the closer and panned
  towards its side of the hero. Shouts still play and show their ring. Without the shader (the
  Canvas renderer, or placeholder blocks) a black overlay with a hole round the hero stands in.

**Maze tiers** (Milestone 3A; `TIER_BANDS` in `core/mazeShape.ts`). Each difficulty must *play*
differently, not only be longer, so the validator measures each maze's shape and checks it against
its tier's band:
- **Loops** are extra ways round: treat every open tile as a dot and every pair of neighbouring open
  tiles as a line; a maze with no loops (a tree) has one line fewer than dots, so
  `loops = lines − dots + 1`. More loops = more ways to escape a pincer.
- A **dead end** is an open tile with one open neighbour (S and X don't count). Its length is the
  number of steps from its tip back to the first junction (a tile with 3+ open neighbours), or to S
  or X, whichever comes first. A wrong turn into it wastes twice that.

| Tier | Shortest | Loops | Dead ends | Long dead ends | Base hunters | Vents |
|---|---|---|---|---|---|---|
| easy | 40–55 | 8+ | 0–6 | none longer than 8 | 2 | 2 |
| medium | 56–70 | 4–7 | 8–12 | at least one ≥ 10 | 3 | 3 |
| hard (the Forge) | 72–90 | 2–4 | 10+ | at least two ≥ 12 | 3 | 4 |
| final (the Antechamber) | 54–66 | 8+ | 0–6 | (no rule) | 3 | 4 |

The Antechamber is open on purpose: the trial (a challenge or Lava Rush) brings the difficulty, and
an open maze keeps both fair.

**The Forge's openings for extra hunters** (Suryansh, after a playtest, 2026-12-23). A player who has
done well faced 6 hunters in the Obsidian Forge, its longest, most tree-like maze: close to
impossible. So when the Forge's **active hunters are more than its baseEnemyCount (3)**, five of its
lava-pit wall tiles become floor: (5, 4), (16, 9), (20, 11), (25, 6), (26, 2)
(`extraHunterOpenings`, section 7). The story: the Wyrm cools the pits to let its extra hunters in,
which opens paths for the hero too.
- **When:** the layout is chosen as the Forge starts, from its active hunters (`layoutForHunters()`
  in `core/maze.ts`; `playedMaze()` in `game/content.ts`), and doesn't change during the maze. With
  1–3 hunters the base layout, with 4–6 the open one.
- **Scoring:** shortest path and par come from the layout played (architecture rule 5). Both are 82
  and 99 (the openings shorten no route to X); the time limit stays 95 s for both (the 2.4 rule on
  par 99 gives 95 too). The maze result records the layout (`MazeResult.layout`), and the dev line
  says `layout open` or `layout base` on the Forge.
- **Shape (measured, `content.test.ts` pins it; Claude chat's numbers confirmed):** loops 3 → 8,
  dead ends 13 → 11, the longest 22 → 12 (dead ends 12 6 4 4 2 2 2 2 2 2 1), no vent on a shortest
  route.
- **Validator:** the base layout must fit the hard band as before; the open layout must pass every
  other rule (reachable, shortest ≥ 21 and in the band, verdicts walkable, timer fair at 6 hunters,
  spawn slots, safe zone, vents) but not the band's loops and dead ends, since it is meant to be
  easier (`tierBandProblems()` skips them for an open layout). Held to them it would fail two (8
  loops; only one dead end of 12+).
- **Art:** `<id>-open.*` layers from `tools/art/render_open_layouts.py` (the repo's own script;
  section 10). Shipped and loaded like any maze's (`mazeArtId()`).
- **Prefetch:** while maze 4 is played, the Forge's layout isn't known (it waits for maze 4's
  verdict), so AssetScene prefetches the layout the Forge would get if that verdict changed nothing.
  The ladder then asks for the real one and waits for it if the guess was wrong (it is the loading
  screen). Checked in the browser on `?seed=4` with keys 2, 2, 2, 1: base prefetched, open fetched
  by the ladder, the Forge lit.
- **Cue:** as the open layout appears, "The pits have cooled. New paths are open." in the middle of
  the play area for about 2 s (0.25 s in, 1.5 s held, 0.25 s out), over the actors (Suryansh chose
  the maze over the Verdict screen, so its 6 lines are untouched).
- **Dev keys on `?seed=4`:** key 1 on mazes 1–4 gives the Forge 6 hunters and the openings; key 2 on
  mazes 1–4 gives it its own 3 hunters, no openings (`verdictText.test.ts` replays both).

**Validator** (`validateMaze()` in `core/maze.ts`). `content.test.ts` runs it on every maze file,
with its problems in the failure message, and `tests/core/maze.test.ts` breaks a small maze on
purpose for **each** rule, to prove the rule really fires. A maze must:
- be **29 × 15** tiles, with **no sealed pockets** (every open tile reachable from S); `loadMaze()`
  already refuses a maze whose exit can't be reached
- have **`shortestPath >= 21`**, and every verdict (+3 … −1) must be walkable (grid parity)
- give a **fair timer** at the most hunters the Wyrm can send (`2 × base`)
- have **spawn slots** with unique ids, one per tile, on the right tile for the cave's hunters
  (`.` for land hunters, `~` for water and amphibious ones), at least 10 BFS steps from S (so never
  in the safe zone) and more than 3 steps from X
- have **at least one lava vent**, none in the safe zone, and **no vent on any shortest route**
  (a tile is on one exactly when `steps from S + steps to X = shortest`). Lava is meant to be a
  last chance to escape: a vent on the main route could cut off a player who still has a way out.
  So vents sit next to the route.
- **water:** none in a land cave; in a cave with water or amphibious hunters there must be water,
  none in the safe zone or within 3 steps of X, every water spawn slot in a pool of at least 10
  water tiles, and **every route from S to X must cross water** (no dry way round the eels; the
  self-tests run every water rule for both kinds)
- fit its **tier band** (above); a maze's open layout (the Forge's extra-hunter openings) is
  validated too, against every rule but the band's loops and dead ends

**The trial validator** (`finalTrialProblems()` in `core/trials/trialValidator.ts`; Milestone 4,
Suryansh's D8). The final maze must be **winnable under Lava Rush and under each MVP challenge**,
judged on the rules alone with no hunters (an autopilot walks a shortest route), plus the fairness
rule adjusted for the time a trial takes away; the hunters' share is the fairness rule's usual 3 s
each at the most the Wyrm can send. `content.test.ts` runs it on every `final` maze, and
`tests/core/trialValidator.test.ts` breaks each rule on purpose, to prove it fires:
- **Lava Rush:** on **every** shortest route (`shortestRoutes()` in `core/maze.ts`; at most 50 are
  checked), a hero who stands through the study time and starts walking 10% of its walk late after
  the countdown starts still clears (`LAVA_RUSH_MIN_SPARE`; since 2026-12-23). One who walks from its
  first step starts the countdown with it, so it has all of that spare. The self-tests: a corridor
  cut off even from the countdown's start, a corridor that clears from it but not 10% late, and the
  Antechamber with its old vents (6% on one route, burned on the other).
- **Sealed Gate:** at least one rune pair meets the placement rules and the detour band, or the
  maze couldn't start. Whichever pair is picked, its timer is the 2.4 rule on its own par, so it is
  fair by construction (`sealedGate.test.ts` checks every pair).
- **The Gaze:** the timer passes the fairness rule on the walking time alone (the eyes leave 80% of
  it), and a hero who stands still while the eyes are open clears without ever being seen.
- **Lights Out:** the rules don't change, so the maze validator covers the walk; the exit must keep
  its glow (`exitGlowTiles` at least 1) and the hunters outside the light must be heard
  (`hearNearest` and `hearSteps` at least 1).

### Decisions log

Rules settled after the original brief, with the date they were decided:

- **2026-12-19, Forge verdict:** no separate Verdict screen after maze 5; its verdict is the fifth
  chip inside the Judgement, revealed last, before the mood bar fills. It still changes the hunter
  count for a challenge final trial.
- **2026-12-19, steps after being caught:** they keep counting; the walk back is part of the cost.
- **2026-12-19, minimum maze length:** the validator requires `shortestPath >= 20`, so every
  verdict row stays distinct (with shorter paths the +2 row could reach par itself).
- **2026-12-19, the exit and ties (Milestone 1):** the exit tile never becomes lava. Reaching the
  exit in the same tick a hunter touches the hero counts as cleared. Lava stays first in the
  collision order. Both rules are tested in `tests/core/mazeSim.test.ts`.
- **2026-12-19, shout radius:** measured in BFS steps from the shouting hunter, not straight-line
  distance, so sound follows the corridors (tested in `tests/core/enemy.test.ts`).
- **2026-12-19, dev key 4:** sets the maze timer to 5 s, to playtest the lava (section 8).
- **2026-12-19, respawn into lava (Milestone 1 fix):** a caught hero comes back at the entry if it
  isn't lava, else on the nearest lava-free tile (BFS from the entry over lava-free tiles, ties
  in neighbour order), with the usual 1.5 s of invulnerability. If none is reachable, the catch
  ends the run as BURNED (events: heart lost, then burned). Before this fix, a catch after lava
  reached the entry respawned the hero straight into lava.
- **2026-12-21, playtest 1 tuning (catches were raw speed, not pincers or dead ends):** a
  4 s post-catch cooldown for every hunter shouting, chasing or searching; the lose rule is now
  `detectRadius + 3` steps for 2 s (at 90% speed a bat could never fall 10 tiles behind); chase
  stamina of 8 s, then a 3 s cooldown; Cave Bat chase 75% → 85% at +2%/s (was → 90% at +3%/s).
  The dev readout shows `lava at mm:ss · closest N tiles`. All tested in
  `tests/core/enemy.test.ts` and `tests/core/mazeSim.test.ts`.
- **2026-12-21, dev end-screen line:** end screens show the whole attempt on one dev-only line
  (result, hearts, time left, steps, then the maze readout), C copies it (section 8). The "z"
  cooling-down mark stays as a placeholder; its final look is decided in Milestone 5.
- **2026-12-21, Milestone 1 gate passed:** running and escaping is fun. Playtest attempts 2–5,
  all on Mossy Entrance (shortest 50, par 60):
  - `BURNED   hearts 2  time left 00:00  steps 34  lava at 01:00`
  - `CLEARED  hearts 3  time left 00:52  steps 50` (perfect run)
  - `CAUGHT   hearts 0  time left 00:45  steps 83` (catches were deliberate, to test the cooldown)
  - `CLEARED  hearts 3  time left 00:49  steps 70`

  Seen in play: hunters forget the hero once he gets far enough away, a shout pulls in nearby
  hunters, patrolling looks natural, and after a catch the hunter pauses on that tile, then
  wanders off. The chase rules are kept as they are. Timer length not tuned yet: every attempt
  used the same memorised maze, so clears took 8–11 s of 60 s. Time limits get set per maze in
  Milestone 3 using the fairness rule. Tagged `v0.1-slice` (local tag).
- **2026-12-21, Milestone 2 decisions:**
  - **Verdict tolerance:** +2 uses `max(2, floor(0.05 × shortest))` and the minimum shortest path
    is 21 (was `max(1, ...)` and 20), because of grid parity (section 9). Replaces the 2026-12-19
    minimum.
  - **Order:** mazes 1–4 are Easy, Easy, Medium, Medium; which caves, and their order within each
    pair, come from the run seed. Pool tags: 3 easy, 3 medium, the Forge hard, the Antechamber final.
  - **The mood decides the final trial already in Milestone 2** (impressed: challenge card; bored:
    Lava Rush card; otherwise the coin).
  - **The modifier itself is clamped after every verdict**, by the next maze's base:
    `clamp(modifier + verdict, 1 − nextBase, nextBase)`, so the Wyrm eases off as soon as the
    player struggles. The mood still adds up the raw verdicts.
  - **The Verdict screen shows the real change after the clamp**, with a placeholder line when the
    cap (or floor) stops it; never "+3" when the count doesn't move. (The placeholder lines were
    replaced by the Wyrm's own taunts on 2026-12-22.)
  - **Game Over reveals steps against par** for every maze so far plus the fatal one (CAUGHT or
    BURNED, no verdict).
  - **Dev keys:** maze 1 / 2 / 3 now clear as +3 / 0 / −1 through the real rules; 4 and C stay;
    there is no dying key. All stripped from production builds.
  - `?seed=` now replays a whole run; "Try again" starts a new run at maze 1 without the intro.
- **2026-12-21, Milestone 2 approved.** Run D, played by hand with no seed and no dev keys (all six
  slots Mossy Entrance, shortest 50, par 60):
  - steps 62, 50, 50, 74, 84 gave verdicts 0, +3, +3, 0, 0: mood +6, a coin toss that landed on
    Lava Rush
  - hunters per maze 2, 2, 4, 4, 4, 4 (the clamp held the modifier at +2 after both +3s)
  - the end table matched every copied dev line

  Runs A–C (with dev keys) also passed: impressed, bored with a death in maze 6, and both sides of
  the coin. Tagged `v0.2-run-loop` (local tag).
- **2026-12-21, for Milestone 3: the Verdict screen's hunter lines.** Keep the Wyrm's change (how
  far the modifier moved, after the clamp) as its line, and add the next cave's actual hunter
  count as a separate line, e.g. "Next: Fungal Grotto · 3 hunters". Once caves have different
  base counts, a jump caused by a harder cave must never look like the Wyrm's doing. Built in
  Milestone 3A (2026-12-22).
- **2026-12-21, for Milestone 4: Lava Rush is the same either way.** It plays the same whether
  "bored" or the coin picked it: every hunter burns away, a beam reveals the exit, a 5 s countdown
  runs, then every vent opens. Only the card's wording differs: the Lava Rush card reads
  differently after "bored" and after the coin toss, and the challenge card differently after
  "impressed" and after the coin toss. (Milestone 2's Lava Rush card always says "The Wyrm is
  bored.", even after the coin.)
- **2026-12-22, Milestone 3A decisions** (Suryansh's answers to the 3A plan):
  - **Water as data:** `EnemyType` gains `movesOn: "land" | "water"`, and a spawn slot is a `.`
    tile, or a `~` tile when its enemy moves on water (section 7).
  - **Flooded Tunnels: every route crosses water** (a validator rule). Built as a one-tile-wide
    river that snakes down columns 13–15 (27 water tiles) between two dry halves. The shortest
    route wades 11 tiles; the fords at the river's two ends (rows 1 and 13) are 3 tiles each (via
    the lower one a clear takes 70 steps, still under par 80, so +1 stays possible). The plan said fords of 2–3
    tiles; a 5-wide snaking river made every crossing longer, so the river was narrowed to 3
    columns. The six eel slots are spread along the river.
  - **Time limits:** the same slack for every cave: fair minimum (at `2 × base` hunters) × **2.4**,
    rounded up to 5 s. Logged as a **starting point**: 2.4 reproduces Mossy Entrance's 60 s, which
    was never tuned (clears took 8–11 s on a memorised maze). Real tuning in Milestone 5, with
    fresh players.
  - **Obsidian Forge base 3** (up to 6 hunters), not 4: Chapter 1 is meant to be easy, and the
    Forge is already the longest, most tree-like maze, with fast imps. It can be raised in tuning.
  - **No lava vent on any shortest route** (a new validator rule, with a self-test that proves it
    fires): lava is meant to give a last chance to escape, and a vent on the main route can cut off
    a player who still has a way out. Vents now sit next to the route. Moved because of it: Mossy
    Entrance's (11, 5) to (10, 7) (shortest path and par unchanged), and in the plan's drafts
    Crystal Veins' (7, 11) to (9, 12) and Fungal Grotto's (19, 13) to (21, 10).
  - **Dead-end length stops at S or X** as well as at a junction: a corridor that leads into X is
    the way out, not a wrong turn. This changed Crystal Veins' longest dead end in the plan's
    preview from 14 to 12.
  - **Enemy abilities: not now.** Cost estimates in section 9, "Enemy abilities"; decide after
    Milestone 4.
  - **The maze drafting script stays outside the repo.** The mazes were drafted with a scratch
    generator, then edited by hand. Only the JSON files ship, and the validator tests are the
    judge of every maze.
  - **Verdict screen:** the "Next: <cave> · N hunters" line is built (2026-12-21 entry).
  - **`.gitattributes`:** `* text=auto eol=lf`, plus `binary` for images, audio, video and fonts, so
    every checkout has LF line endings whatever `core.autocrlf` says.
- **2026-12-22, Milestone 3A approved.** Suryansh re-measured all eight grids independently, and every
  number (shortest, par, loops, dead ends, time limit) matched. No tag yet: `v0.3-content` goes on
  after 3B.
- **2026-12-22, Milestone 3B decisions** (Suryansh's answers to the 3B plan, with asset pack v1.2):
  - **Pack v1.2** fixed what the plan found: a fourth maze layer, `<id>.receive.png` (wall tops
    take 0.42 of the game's own torch and lava light), `sfx.enemy_burn` for a burning hunter (it
    replaced the beep), and the enemy-light table (for Milestone 5). The studio name is
    **SURYABIT GAMES**.
  - **The pack is generated output:** never hand-edited; anything wrong or missing goes to
    Suryansh; re-running `render_mazes.py` is fine. Its files are committed with 3B.
  - **Data:** one `audioKey` per cave replaces `musicKey` and `ambienceKey` (a test checks it is in
    music, ambience and footsteps); `spriteKey` values are atlas frame names, and the alert sound is
    `alert_<spriteKey>`.
  - **AssetScene:** architecture rule 4 now reads "one scene per screen, plus one invisible
    AssetScene that owns loading and music".
  - **Bloom in 3B:** Phaser's built-in bloom on the maze camera, *unless it pushed the worst frame
    over 8 ms* (then it would move to Milestone 5). Measured in the dev build on an Intel UHD laptop
    GPU, in the Obsidian Forge with 6 imps and lava on 151 of its 198 open tiles (the most before
    the hero burns): CPU worst 4.6 ms; GPU (timer queries) 2.6 ms median, 2.9 ms worst with bloom,
    0.44 ms without. Even added end to end, 7.5 ms. **Bloom stays.**
  - **Lava light spread over frames:** the same measurement found the real spike. Adding a whole
    ring's lava light in one frame took up to 6.5 ms (every other ring: rings alternate between
    tiles that shine and tiles that don't). Now at most one lava light per frame, and the raycast's
    wall check reads a precomputed mask: at most about 2 ms in any frame.
  - **First load at most 600 KB compressed** before "Press any key". Measured: 439 KB of
    compressed bodies (443 KB over the wire with headers); the JS bundle is 432 KB of it.
  - **Only the files the game loads ship:** `copyPublicDir: false` plus a copy plugin that reads
    the asset manifest. Preview PNGs are git-ignored and never shipped. `index.html` uses nothing
    from `public/` (its icon is a data URL), and the manifest test checks that anything it ever
    uses is listed.
  - **Python:** a git-ignored `.venv` with Python 3.12 (section 3).
  - **Wall bump:** `updateHero()` now reports a fresh press into a wall and the sim emits a
    `bumped` event, so the bump sound plays once per press, not on every tick a key is held into
    a wall (a small rule-side addition, tested).
  - **Flooded Tunnels with 6 eels** (`?seed=4`, keys 1 and 1 on mazes 1 and 2), driven by a
    simple script, not by hand: wading straight across the shortest route (11 water tiles) was
    caught three times (CAUGHT, 117 steps). Waiting on the bank, then taking the lower 3-tile ford
    at row 13: caught once, then cleared with 2 hearts, 122 steps, 1:02 left (verdict −1). Six eels
    guard a 27-tile river closely; whether that is fun is for Suryansh's own hand test and
    Milestone 5 tuning. (These eels were still water-only: see the next two entries.)
- **2026-12-22, Milestone 3B approved** and committed as `355d7b9`, together with the asset pack's
  files. No tag yet.
- **2026-12-22, the amphibious Cave Eel** (Suryansh's change after playtesting 3B: water-only eels
  were too easy to avoid, because a hero on dry land was always safe):
  - **Data format change (approved):** `EnemyType.movesOn` gains a third value, `"amphibious"`, and
    the Cave Eel uses it. `"water"` stays valid, but no type uses it now.
  - **Movement:** amphibious hunters stand on land and water. On land their chase and wander speeds
    are × 0.75 (`AMPHIBIOUS_LAND_SPEED` in `core/tuning.ts`); in water the eel keeps its numbers
    (80% → 90%).
  - **Seeing:** the normal BFS over the tiles it can stand on, so it sees a hero anywhere. The old
    "an eel can't see a hero on land" rule is gone.
  - **Home range:** water, plus land within 3 steps of water (`AMPHIBIOUS_HOME_RANGE`). Wandering,
    cooling down or giving up, an eel picks destinations only there.
  - **One addition beyond the brief: the wander route stays home too.** Measured first without
    it: in Flooded Tunnels the river meets land only at its four bends (18 bank tiles), the
    shortest way between two bends often runs overland, and six wandering eels spent about 40% of
    their time *outside* the home range (60 s each, seeds 1–5). With it: 0% outside, about 25% of
    the time on the banks. A hunter outside its home range (after a chase) may use any tile to get
    back. A test guards this, and fails without it.
  - **Kept:** eel spawn slots on `~`, each slot's pool ≥ 10 tiles, no dry route to X in Flooded
    Tunnels, lava burns eels. The validator's water rules apply to water and amphibious hunters
    alike (its messages now say "land hunters" / "amphibious hunters").
  - **Drawing:** the shadow ellipse follows the tile: none while an eel is in water, one on land.
- **2026-12-22, bug: the Obsidian Forge drew its placeholder blocks** (reported by Suryansh:
  `?seed=4`, maze 5/6, 4 hunters, the imps, hearts and eyes in real art).
  - **Cause:** a failed download, made permanent and silent by the code. The dev server serving the
    page was stopped mid-run (Claude stopped its own preview server at the end of a turn while the
    game was still open in the app's browser pane, and the run went on there). Kobold Mines' art
    was already loaded; the Forge's four layers (and its six sounds) are requested during maze 4,
    and every request was refused (`net::ERR_CONNECTION_REFUSED`, `[vite] server connection
    lost`). AssetScene marked the Forge `failed` and **never asked for it again**: a maze already
    in its list was skipped, so a failed maze stayed failed for the whole session, while failed
    sounds were retried. MazeScene then drew the placeholder without a word. On GitHub Pages one
    dropped request would do the same to any cave.
  - **Ruled out:** the Forge PNGs (valid, 464×240, byte-identical to a fresh `render_mazes.py`
    run), the audio release step (audio only), texture-key collisions, a skipped duplicate load
    and a time-out (the loader has none). Dev keys and normal play to the Forge both worked with
    the server up.
  - **Fix:** `assets/mazeArtLedger.ts` (no Phaser, unit-tested) keeps each maze's art state; a
    failed maze is tried again the next time it is prefetched or entered (only its missing
    layers). In dev builds, the fallback logs which maze and which files failed.
  - **Regression test:** `tests/game/mazeArtLedger.test.ts`, "tries a failed maze again the next
    time it is asked for": the Forge's layers fail, then the server is back. With the old rule
    restored ("a known maze is never queued again") it fails.
  - **Then the time-out (Suryansh's follow-up):** a request that never answers must not keep a
    maze waiting for ever (a coming ladder scene would climb for ever). Phaser 4 has a request
    time-out (`xhrSettings.timeout`, off by default), so maze layers use it: 10 s, with Phaser's
    own 5 hidden retries turned off for them (with those, a hung layer took about a minute to
    fail). After a failed try a waiting maze asks again; after 2 failed tries in a row it draws
    the placeholder blocks with the dev warning. Tested in `mazeArtLedger.test.ts` (the settings,
    and "gives up after two failed tries in a row"). Checked in the browser against a test server
    that never answers: with it on for good, maze 1 started with its placeholder after two 10 s
    time-outs, the warning naming all four files; with it lifted after try 1, try 2 loaded the art.
  - **Lesson for the workflow:** a page served by a dev server dies with it. When Claude stops its
    own server, it says so, and hand tests run on Suryansh's own `npm run dev`.
- **2026-12-22, Milestone 3 complete.** Suryansh kept the eel's home-range route rule. Committed
  as the maze-art fix (`c822915`), the amphibious eel (`c41876b`) and this milestone mark; tagged
  `v0.3-content` (annotated, local).
- **2026-12-22, the ladder transition** (asset pack v1.4; Suryansh approved the design and the
  preview video). Details in section 10, "The ladder between mazes".
  - **Where:** before mazes 2–6 and before maze 1 after "Try again"; never right after the intro.
    New Game always plays the intro until Milestone 5 (section 6).
  - **It is the loading screen:** at least 1.2 s of climbing, then on until the next maze's art is
    ready or has failed twice; only then the landing. MazeScene's "Loading…" stays as the fallback.
    The "can the maze start?" check moved from MazeScene to `AssetScene.mazeArtSettled()`, so both
    scenes ask the same question (and both trigger the retry).
  - **The landing comes in 3.6 s slots** (1.2, 4.8, 8.4 s …), not the moment the art arrives: the
    bottom piece must be placed out of sight *and* on a join row of the strip (every 96 cells). Art
    already loaded: 5.7 s in all. Otherwise the maze starts 4.5–8.1 s after the art is ready.
  - **Hold 0.5 s and fade 0.4 s** (the brief and ASSETS.md), not the preview's 1.0 s and 0.6 s.
  - **Skip:** Enter or Space, only once the art is ready; straight to the fade.
  - **Not in the first load:** AssetScene loads the ladder in the background after "Press any key";
    `bootFiles()` and a test keep it (and every sound) out of Boot.
  - **The timeline is one pure function** (`ladderMoment()`), unit-tested with the pack's own
    `ladder.json`; the scene only feeds it the time, the art's readiness and the skip.
  - Checked in the browser (`?seed=4`): art loaded, 5.72 s from the ladder to the lit maze; layer
    downloads held back 2.5 s, art ready at 2.56 s, landed at 8.4 s, maze at 9.32 s; Space at 0.5 s
    with the art loaded, maze at 0.91 s; Enter before the art was ready ignored; Verdict, Lava Rush
    card and "Try again" all go down the ladder; steps every 0.3 s and the landing at 4.8 s; no
    "Loading…" in any of them.
  - Committed as `e91a22d`, together with the asset pack v1.4 files. No tag.
- **2026-12-22, the Verdict screen never contradicts itself** (Suryansh's rule: a full cap showed
  "Then I shall send more." followed by "The Wyrm can send no more."):
  - **No two lines on the Verdict screen may contradict each other, and the Wyrm speaks the taunt
    itself** (no narrator line about the cap or floor). `CAP_LINE` and `FLOOR_LINE` are gone.
  - Each Wyrm line is split into its **judgement** and its **threat**; how the clamp moved the
    hunters decides which are shown, with which taunt (section 9, "The Wyrm's verdict"). A full cap
    and the floor show no hunter-change line, because the Next line already shows the count.
  - Tested: each case, every verdict against every change (no screen has a threat to send more next
    to a blocked rise; a threat is only made when the change happens; no "+" without a rise), the
    6-line limit and line length for every cave, and the seed-4 dev keys through the real run rules.
    Checked in the browser on `?seed=4`: keys 1 (part cap, +2), 1, 1 (part cap, +1), 1, 1, 1 (full
    cap) and 3, 3, 3 (floor), each screen inside its 6 lines. Committed as `f48c230`.
  - **The floor taunt fits a single hunter** (Suryansh, after reading f48c230): in Chapter 1 the
    floor always means exactly 1 hunter, so "Even these few are too many for you." became "Even one
    hunter is too many for you." A test checks the floor is 1 hunter for every maze base.
- **2026-12-22, Milestone 4 decisions** (Suryansh's answers to the Milestone 4 plan; 13 steps, with a
  checkpoint commit after step 3, Lava Rush, and after step 8, all four trials):
  - **D1 Live mini-maze demos** on the cards; their grids live in `src/data/demos/`, not in
    `src/data/mazes/` (the run pool and the validator read every file there).
  - **D2 Tick order** as in section 9, "One tick". Kept as a test: **no trial = today's events, tick
    by tick** (`tests/core/noTrial.test.ts`: 16 scripted runs, two per cave, recorded *before* the
    hooks were added; a checksum per second names the first second that differs). Checked that it
    bites: a ring time of 420 ms failed it at second 25. The Antechamber runs there on its grid as
    recorded (the vent move below is a content change, not a rules change).
  - **D3 Lights Out:** option A: hunters outside the torch light aren't drawn at all (no body, glow,
    shadow or mark), but heard: each drake step plays `drake_step_1..3`, louder the fewer BFS steps
    away and panned by x, only the nearest 2 within 10 steps; shouts still play and show their ring.
  - **D4:** new sounds `gaze_warning` and `gaze_spotted`; the red edge is a soft pulse, never a flash.
  - **D5 The Gaze:** a fixed 10 s cycle, 7 s shut, 1 s warning, 2 s open (`challenges.json`).
    "Moving" means starting a step (a step already under way when the eyes open is safe); being
    seen recruits every hunter not cooling down, as a shout would, once per open window.
  - **D6 Lava Rush:** option C (move the vent at (26, 3) to (25, 4), re-render the art), and the burn
    and the beam play first (about 1 s from the maze appearing), then the 5-4-3-2-1 countdown; the
    hero may move from the moment the maze appears; the ring time gives a hero who starts at the
    countdown about 10% spare. *Why:* the plan's spare assumed a hero moving the instant the maze
    appears, and a first-time player watching the drakes burn would lose every time. Built as
    section 9, "Lava Rush as built" (500 ms rings, 9.7% measured).
  - **D7 Sealed Gate:** always 2 runes; placement and time limit as planned (each rune at least 12
    BFS steps from S, X and the other rune; the 2.4 rule on par through the best rune order).
  - **D8** winnable in tests = the rules alone with no hunters, plus the fairness rule adjusted for
    the time a trial takes away. **D9** the challenge is drawn from the run seed after the coin.
    **D10** the card stays before the ladder. **D12** `?trial=` (section 8; moved to step 1 so each
    trial can be hand-tested as it lands), and challenge-card keys 1/2/3 switch the challenge.
  - **D11:** the four card wordings and three rule lines are drafted for Suryansh before step 11.
  - **Art and sound:** asset pack v1.6 (v1.5 is the title screen for Milestone 5; v1.6 includes it).
    Until then, shapes drawn in code and stand-in sounds under the final names (section 10).
  - **Small calls while building Lava Rush** (open to change): the beam stays at half strength during
    the countdown instead of going out at 1 s, so a player who looked away can still find the exit;
    when several hunters burn in one tick, one burn sound plays (like shouts).
  - **Checkpoint 1** (steps 1–3) committed as `5984fd0`. Suryansh kept both small calls.
- **2026-12-22, Milestone 4 steps 4–8** (Sealed Gate, The Gaze, Lights Out; built as section 9,
  "MVP challenges as built"):
  - **Rune pickup: option B** (Suryansh): in `onTick`, right after the hero moves; architecture
    rule 6 is unchanged (no new hook).
  - **`sim.scoring`** (new): the shortest path and par a clear is judged on. Every maze but Sealed
    Gate keeps its own; the end tables, verdicts and dev keys read it.
  - **Measured, not decided:** on 5.5% of seeds both runes land on a shortest route, so Sealed Gate
    adds no walking (D7 allows it). Raised with Suryansh at checkpoint 2. (Settled on 2026-12-23
    by the detour band: see that entry.)
  - **Small calls (open to change):**
    - Lights Out fades from 0.3 s to 0.8 s rather than starting dark, so the player sees it happen.
    - Hunters fade with the light rather than popping in and out, between a light of 0.06 (hidden)
      and 0.18 (fully drawn).
    - A heard step is panned by where the hunter is relative to the hero, not on the screen, at most
      0.7 to one side. Its volume runs from 0.8 next to the hero to 0.15 at 10 steps.
    - The red edge is 0.28 while the eyes are open and swells by 0.32 when seen. The eyes'
      placeholders are the usual frame squashed (shut), half-height (warning) or larger and red
      (open).
    - The gate opens 0.3 s after the last rune's pickup, so the two sounds don't land together. The
      seal flares while the hero stands on a sealed exit.
    - The stand-in sounds listed in section 10.
  - **Checkpoint 2** (steps 4–8) committed as `99c495d`.
- **2026-12-23, Milestone 4 steps 9–13** (the detour band, the trial validator, the Judgement and
  coin toss screens, the cards with live demos; built as section 9):
  - **Sealed Gate's detour band** (Suryansh, after checkpoint 2): the walk S → both runes → X must
    be the maze's shortest + 20 to + 60 steps (`minDetour`, `maxDetour` in `challenges.json`).
    `runePairs()` lists every pair that fits and the seed picks one; no retry loop. Antechamber:
    78–118 steps, 1,776 of about 7,700 pairs (23%), about 20 ms at maze start. It ends the 5.5% of
    seeds that added no walking and the routes three times as long.
  - **D11 wordings approved** (section 9, "The cards as built"). After "bored" the Wyrm says
    "be gone", not "die": it wants the run over fast, and Lava Rush is winnable.
  - **The demos keep their drakes away by design, not by a lucky seed.** Even blind (detect 0),
    wandering drakes walked into the scripted hero: a 15 × 7 maze's corridors force the same first
    moves, so 0 of 300 seeds passed for The Gaze and Lights Out. After the redesign (dozing drakes
    in The Gaze, the Lights Out wing behind the safe zone, no drakes in Sealed Gate) all four
    demos pass for seeds 1–300.
  - **Small calls (open to change):**
    - The demos: drakes see nothing (detect 0); The Gaze's drakes doze in the far corridor; Lights
      Out's wing joins the maze only through the safe zone; Sealed Gate has no drakes; Lava Rush's
      hero sets off at "4"; demo runes 4 steps apart with a 6–40 step detour; sound on the first run
      and after Replay only; no white flash on a demo's clear; The Gaze demo's eyes at 1× on the top
      wall row. (The Gaze demo's timing changed after Suryansh's review: next entry.)
    - `CardDemoScene` is a helper scene beside the card, like the HUD beside a maze. (Approved
      after Suryansh's review, and architecture rule 4 reworded: next entry.)
    - The Judgement's timing: chips every 0.45 s, the Forge's after 1 s, 0.3 s slides, 0.7 s before
      the outcome.
    - The coin: about 7 shimmers a second (to match `coin_spin_loop`; see the Milestone 5 note on
      reducing flashes), flying up from below, and the eyes blink once after it lands.
    - `lavaRush.test.ts` has a 30 s time-out (it plays hundreds of starts on the real rules).
  - **The Wyrm's and coin-toss sounds now load and ship** with the common sounds (`wyrm_laugh`,
    `wyrm_meh`, `heartbeat_loop`, `coin_flip`, `coin_spin_loop`, `coin_land`).
  - Committed as `e375d98`.
- **2026-12-23, after Suryansh's Milestone 4 review:**
  - **Helper scenes approved:** architecture rule 4 now reads "one scene per screen, plus
    AssetScene, plus helper scenes that run beside a screen (the HUD, a card's demo)".
  - **The Gaze demo teaches the real rhythm:** the real warning (1 s) and opening (2 s), and only
    the shut time shortened, to one number used before the first warning and between openings
    (`DEMO_GAZE_SHUT_MS`, 1.5 s). Before, the warning and opening were already real, but the eyes
    stayed shut 1 s before the first warning and 2 s between openings. 1.5 s, not 2 s: the hero's
    walking time (1.3 s, then 1.5 s) stays the same as before, and at 2 s it would reach the exit
    before the second opening (the rule test fails). A test pins the rhythm; seeds 1–300 still all
    pass.
- **2026-12-23, asset pack v1.6** (Suryansh: swap the stand-ins for the real art and sounds under
  the same names; section 10):
  - **Stand-ins gone:** `PLACEHOLDER_SFX` and the test that said when to remove each line; the
    eyes' squashed placeholders; the rune, seal and coin textures drawn in code.
  - **Boot loads the three new atlases** (`trial`, `coin`, `runes`, with the two glow layers; about
    8 KB), so a trial never waits for its art. The first-load guard on files besides the code went
    from 20 KB to 30 KB (about 25 KB now).
  - **Rune stones and the seal are lit like the actors** (tinted by the light where they lie, glow
    added on top), so in Lights Out they sink into the dark with everything else.
  - **The coin's blink is `half`, `shut`, `half`** (50 ms each), the eyes atlas's own frames.
    `CoinPose.side` is gone: the frame name says it.
  - **`gaze_warning` starts with the warning:** checked in the browser on The Gaze's demo, the
    sound at 792 ms and the `half` frame at 793 ms (one frame apart); 1,000 ms long, decoded.
  - **Kept in code** (effects, not pixel art): the seal's soft violet glow (it flares and turns gold
    as before) and the ring when a rune is taken.
  - **First load measured** on the production build: 457 KB of compressed bodies, 464 KB with
    headers, of the 600 KB budget.
- **2026-12-23, two design changes from Suryansh's playtest** (built as section 9, "MVP challenges as
  built" and "Lava Rush as built"):
  - **The Gaze, reverence:** the hatchlings bow while the eyes are open (finish the step, stand,
    clocks paused, blind and deaf); a step started while they are open makes every hatchling not
    cooling down after a catch rise and chase at once, once per opening; eyes shut, each carries on
    as it was. Rule line: "When the eyes open, the hatchlings bow. Move, and they all come."
    **Data:** `Hunter.held` (rules state, not a data format). `recruitAll()` became `riseAndChase()`.
  - **Lava Rush, study time:** after the burn and the beam, up to 15 s with the lava clock standing
    still ("MOVE WHEN READY 0:15", the vents glowing faintly); the first step or the 15 s starts the
    5 s countdown. The tuning is kept (9.7% from the countdown's start; the ring time is unchanged).
    Rule line: "Study the cave. Your first step starts the 5-second countdown."
  - **Small calls (open to change):**
    - A bowing hatchling's clocks pause from the moment the eyes open, including the step it is
      finishing; it doesn't flee lava while bowed; it shows no "!"/"?" mark.
    - Risen hatchlings stay up until the eyes shut. A chaser that rises keeps its own chase (its
      stamina and ramp go on); a stamina cooldown ends ("not in post-catch cooldown" was the only
      exception asked for). Rising is instant (no frames).
    - The bow sound plays once per opening, on the first hatchling to bow; its stand-in is
      `rune_pickup`. The stand-in bow tips the sprite forward from its feet, 20° then 40°.
    - The Gaze demo is a new maze: the drakes are woken by a scripted cue as the hero leaves the
      safe zone, see the whole maze (20) once awake, the hero walks through the warnings, and the
      demo restarts 1 s after the hero is seen (was 1.5 s: they would catch it).
    - Lava Rush: a step during the 1 s intro starts the countdown too; the study's 15 s start after
      the intro (the HUD shows 0:15 from the maze's start); the vents' glow swells over the
      countdown; the countdown's view plays its own ticks (5 included), in the maze and the demo.
    - The Lava Rush demo studies 2 s, then stops 1.2 s after its first step before running.
  - **Measured:** of the Antechamber's two 58-step routes, the one along row 5 burns even when walked
    from the first step (it already did from the countdown's start). The better route keeps 9.7%.
  - **First load measured** on the production build: 23 requests, 448 KB of compressed bodies,
    454 KB with headers, of the 600 KB budget.
- **2026-12-23, asset pack v1.7 and Lava Rush on every route** (Suryansh):
  - **Pack v1.7:** `sprites/hatchling` (`bow0`, `bow1`, + emissive) and `hatchlings_bow` replace the
    bow's stand-ins under the same names; `PLACEHOLDER_SFX` and the two reminder tests are gone. Boot
    loads the hatchling atlas with the others (about 1 KB). Bowing shows `bow0` for 0.1 s then holds
    `bow1`; rising shows `bow0` for 0.08 s (ASSETS.md), so rising is no longer instant on screen.
    `TheGaze.roseAt` keeps when each bowed hatchling stood up. The rules still let it move at once
    (a small call, open to change: the first 0.08 s of its chase shows `bow0`). Changed after the
    hand test: the rules hold it for those ticks too ("Milestone 4 done", below).
  - **Lava Rush winnable on every shortest route:** the row-5 route burned even from the first
    step. Suryansh's fix (measured by Claude chat on the core rules, confirmed here): remove the
    vents at (17, 4) and (25, 4), add (27, 11), and go back to the usual 400 ms rings. Both routes
    then have 55 ticks (0.92 s, 11.3%) from the countdown's start. **Three vents broke the final tier
    band's 4**, so Suryansh chose a fourth at (9, 3) (114 tiles passed the maze validator; most,
    (9, 3) among them, leave the race at 55/55). Vents: (9, 3), (5, 9), (20, 11), (27, 11). Art
    re-rendered (only the Antechamber's layers changed).
  - **The trial validator now checks every shortest route** with at least 10% to spare from the
    countdown's start (`shortestRoutes()` moved into `core/maze.ts`). Re-run for all four trials:
    the maze validator and the trial validator pass. The vents also change the challenges'
    timer-out lava: Sealed Gate's pair list grew from 1,776 to 1,778 (runes go on plain floor, never
    a vent); `noTrial.test.ts` puts row 11 back as recorded, like rows 3 and 4.
  - **First load measured** on the production build: 27 requests, 450 KB of compressed bodies,
    458 KB with headers, of the 600 KB budget (the JS 435 KB of it).
- **2026-12-23, the Forge's openings for extra hunters** (Suryansh, from a playtest: a strong run
  met 6 hunters in the Forge, close to impossible; built as section 9, "The Forge's openings"):
  - **Data format change (asked for):** `MazeDef.extraHunterOpenings` (optional), filled in for
    `obsidian-forge` only: (5, 4), (16, 9), (20, 11), (25, 6), (26, 2). More active hunters than the
    base 3 open them, chosen as the Forge starts and fixed for the maze. Shortest and par from the
    layout played (82 and 99 either way), time limit 95 s for both, the layout in `MazeResult` and
    the dev line.
  - **Validator:** the base layout keeps the hard band; the open one passes every other rule but
    not the band's loops and dead ends. Claude chat's measurements confirmed and pinned: shortest 82,
    par 99, loops 3 → 8, longest dead end 22 → 12, no vent on a route.
  - **Asked and decided (Suryansh):**
    - The baked light may differ within a cooled pit's glow (70 px) of an opening, not just
      1 tile: each pit was a light, and a cooled one stops glowing. Albedo and emissive differ only on
      the opened tiles, receive not at all (tested).
    - The open layout's render is the repo's own script, `tools/art/render_open_layouts.py`, using
      the pack's `render_mazes.py` unchanged (an edit there would be lost with the next pack).
    - The cue shows in the Forge for about 2 s, not on the Verdict screen.
  - **Small calls (open to change):**
    - The next maze's prefetch guesses the Forge's layout from the modifier before maze 4's verdict;
      the ladder fetches the real one and waits if the guess was wrong.
    - The cue: in the play area's middle, highlight colour with a dark outline, 0.25 s in, 1.5 s held,
      0.25 s out; no sound.
    - The art id for a layout is `<id>-open`, so its files load, retry and ship like a maze's.
    - The render script refuses an opening that isn't a lava pit in the base art.
    - The tests read PNG pixels with a small reader of their own (`tests/game/pngPixels.ts`, Node's
      zlib through `scripts/publicFiles.js`), not a library.
  - **First load measured** on the production build: 27 requests, 450 KB of compressed bodies,
    458 KB with headers (unchanged: maze art loads after "Press any key").
- **2026-12-23, Milestone 4 done.** Suryansh's hand test passed. Two fixes, then the tag:
  - **Standing up takes 0.08 s in the rules too** (`GAZE_RISE_MS`, 5 ticks, in `core/tuning.ts`): a
    risen hatchling (the eyes shut, or the hero moved) is held, clocks paused, for the 5 ticks the
    game shows `bow0`, so it no longer slides along in its bowing frame. The game's frame reads the
    same number (`GAZE_RISE_TICKS`). Tests updated: risen hatchlings move from the 6th tick, clocks
    resume and a bowed hatchling sees the hero 5 ticks after the eyes shut (605, not 600). The Gaze
    demo is unchanged and still passes for seeds 1–300 (closest drake 4 steps, was 3).
  - **README facts corrected** (Suryansh allowed it, keeping the wording elsewhere): the lava cell
    (400 ms everywhere, the appended note removed), the rune pairs (1,778), the validator's Lava Rush
    sentence (every shortest route, 10% late), "rises at once", and Milestone 4 ticked off.
  - Committed as "Milestone 4 polish: rising hold, README fix" and tagged `v0.4-judgement`
    (annotated, local).
- **2026-12-23, Milestone 5 decisions** (Suryansh's answers to the Milestone 5 plan; phases 1–8 with
  checkpoints A–F, each committed locally before a hand test):
  - **D1 The intro is a video** for Chapter 1 (asset pack v1.9): `intro.mp4` (960×540, H.264, 30 fps,
    faststart, muted; the dialogue boxes, portraits and text drawn in it, so text speed doesn't
    apply), the sound as an `intro` track in `audio.json` (so the volume settings apply),
    `intro_poster.png`, and `intro_cues.json` (`{ t, kind: "shake" | "flash", dur, strength, color }`:
    not baked in, so the game plays them through the Reduce shake / Reduce flashes helpers). Claude
    chat measured it at about 8 MB for 3:05 (0.35 Mbit/s). It starts loading when New Game is chosen,
    streams, and starts when it can play through ("Loading…" until then); hold Space skips; if it
    fails, straight to maze 1. A cutscene system waits for Chapter 2.
  - **D2** the intro always plays on New Game (hold Space skips); `introSeen` is recorded.
  - **D3/D4** fonts: Pixelify Sans for the game text, Cinzel Bold for the title menu and headings, as
    bitmap fonts (asset pack v1.8). **Phaser 4 reads only BMFont XML** for BitmapText (checked in
    `node_modules/phaser/skills/text-and-bitmaptext`), not the BMFont text `.fnt` the plan named: the
    request to Claude chat must say XML. BitmapText's `setTint` works only with WebGL, so on the
    Canvas fallback coloured text draws white. (Pack v1.8 changed the game text's font: "Wyrm 6", an
    original pixel font, because Pixelify Sans doesn't land on whole pixels at a 9 px line; Pixelify
    isn't shipped. Phase 2, below.)
  - **D5** the save format as in section 7 (`chapterReached` 0 = no save). **D6** Continue in Chapter 1
    starts a new run down the ladder (no intro). **D7** New Game and Reset progress keep the
    settings; the first visit is remembered once the disclaimer is left.
  - **D8** the disclaimer starts from the plan's draft, with photosensitivity and headphones lines;
    Suryansh sees the text before checkpoint B. **D9** Reduce flashes softens (30% fades over 0.5 s,
    the coin at most 3 face changes a second, no red-edge swell, the seal and beam dimmed), off by
    default. **D10** text speed applies to the Wyrm's lines. **D11** Lights Out's visual sound cues
    (Off / On / Auto, default Auto). **D12** every action rebindable, Esc and Enter always work in
    menus, a key in use swaps. **D13** fill scaling with sharp uneven pixels, brightness 70–130% as a
    filter, full screen re-applied at "Press any key". **D14** a production "Copy report" plus stats
    in the save. **D15** runs measured including the intro and screens, before any tuning. **D16**
    Fast 4G with cache off for the first-load test, credits on the Thanks screen and in Options, the
    logo in Boot (first-load guard 45 KB), tag `v1.0-chapter1`.
  - **Checkpoint A (phase 1, and the font measurer):** `core/save.ts`, `game/storage/` (the adapter
    and the store, read in `main.ts`), the audio mix from the saved sliders (`audio/mix.ts`,
    `applyAudio.ts`; at 100% the old mix exactly), M saved, and `ui/fontMetrics.ts` with a reminder
    test that fails once pack v1.8's fonts arrive. Small calls: a slider change reaches a playing
    lava loop only at the next maze (Options can only change it from the pause menu; phase 4 can make
    it live: it does since Checkpoint C); `startLoop` and the ladder's crackle follow the effects slider.
  - **Checkpoint A, the fonts (phase 2, asset pack v1.8):** every text is a BitmapText in one of the
    pack's four fonts (section 10, "Fonts"); Boot loads them before "Press any key" (its prompt is
    text). The reminder test is gone; the width tests measure the real fonts (`gameFonts.ts`).
    - **The end-screen table is drawn column by column** (`REPORT_COLUMNS`, widths in pixels): it
      lined up by padding with spaces, and Wyrm 6 isn't monospace. `reportLines()` became
      `reportRows()` (cells).
    - **The HUD's label positions moved into `hudLayout.ts`** (no Phaser), so a test checks each label
      fits its slot. The tightest: "MOVE WHEN READY 0:15", 95 px in a 96 px slot.
    - **A font that fails to load gets a stand-in** (`ui/fallbackFont.ts`), because BitmapText throws
      for an unknown font and would stop the game on its first screen. Checked in the browser with
      `heading.xml` redirected to a missing file: "PRESS ANY KEY" drew in the stand-in and the dev
      console named `font-heading`.
    - **The first-load guard counts bytes over the wire** (PNGs as they are, JSON and XML gzipped, as
      GitHub Pages serves them), limit 45 KB (D16), about 26 KB now. The fonts' XML is 48 KB on disk
      but about 5 KB gzipped, so counting raw bytes would have measured the wrong thing.
    - **Cinzel's licence ships** (`assets/fonts/OFL-Cinzel.txt`, never loaded): a bitmap version of an
      OFL font counts as a Modified Version, so the licence goes with it. The `.fnt` files don't ship.
    - **Small calls (open to change):** the title menu is the only menu in the `menu` font (Cinzel, as
      in the approved title preview); the pause, end-screen and card menus use Wyrm 6. Screen titles
      and the pause's 3-2-1 use `heading`. The hunters' "!" / "?" / "z", the open Forge's cue and the
      card demo's study line use `outline` (over the maze). Lava Rush's digits are `heading` at 3×
      (they pop from 4.8× and settle on a whole number). The ladder's caption is Wyrm 6 for both
      lines. HUD rows moved down 1 px (y 5 and 17) to sit centred with the 6 px capitals.
    - **Seen in the browser pass, not changed:** right after closing Options from the title, a key
      pressed within about 0.3 s was lost once (a later press worked). Not caused by the fonts;
      to look at when phase 4 rebuilds Options. (Fixed at Checkpoint C, below.)
  - Checkpoint A was committed as `9ae69ea` (saves) and `ab47c2d` (fonts); Suryansh's hand test passed.
  - **Checkpoint B (phase 3: the logo, the disclaimer, the title and its menu):** built as section 6.
    - **The disclaimer is Suryansh's final text**, in Wyrm 6's characters only ("Options >
      Accessibility", no arrow); `screenText.test.ts` pins it word for word.
    - **Every on-screen string uses only characters its font has** (Suryansh asked for the test):
      `onScreenGlyphs.test.ts` reads every string literal in `src/game` with TypeScript's own parser
      (already a dev dependency), plus `core/readout.ts` and the data JSON, skipping imports, console
      lines and error messages. It checks against the characters all four fonts share (the same 103 in
      each), so a line can move to another font without breaking. `\n` is allowed: a line break, not a
      glyph.
    - **The logo is in Boot** (D16): its flicker atlas adds about 10 KB, so the files besides the code
      are about 36 KB over the wire, of the 45 KB guard. Its frame durations come from the atlas
      JSON's `meta` (Phaser keeps it as the texture's `customData.meta`).
    - **The title files load after "Press any key"** with the sting and the common sounds; the title
      theme (1.8 MB) comes in a second batch with the ladder and the demos, so it never holds up the
      logo's sting. The theme is released from memory when a maze starts, like a cave's music, and
      loads again on the title.
    - **The video is streamed by a Video object** (the loader doesn't download videos), muted, and
      stays invisible until it can play through and its first frame is drawn. **Found in the browser
      pass:** `loadURL(url, noAudio)` also sets `autoplay`, so the browser started the video by itself;
      Phaser's `play()` then saw it already playing and returned before asking for frames, so the video
      played but never got a texture. Now `autoplay` is removed and `play()` starts it.
    - **The New Game question is a second menu in TitleScene**, not an overlay scene: a confirm overlay
      would have been a new kind of scene beside Pause and Options (architecture rule 4). `createMenu()`
      takes an `isActive` check, and a mode change remembers the frame it happened in
      (`game.loop.frame`), so the Enter that opens the question can't also answer it.
    - **Small calls (open to change):**
      - The logo: black until 0.12 s (the match strikes), fade in over 0.18 s, flicker, fade out from
        1.9 s to 2.2 s. It waits up to 1 s for the sting, then plays silently. No "Enter: skip" hint.
      - The disclaimer: a 0.5 s guard before Enter works (so a held Enter from the logo can't skip it),
        the photosensitivity paragraph in the highlight colour, lines broken at sentences (at most 380
        px).
      - The title: "Continue" (the plan said "Continue Game"); the question "Start a new game?" /
        "This replaces your saved progress." with "No, keep it" first; "Chapter 2 is coming." in the
        hint's place for 2.5 s. The question and the hint use the outlined font (the video behind them
        is bright). The wordmark stand-in is centred.
      - The eyes: halves round away from the middle (title.json says `round()`; `Math.round` would
        send -0.5 to 0 and 0.5 to 1, so one side would turn a step early).
      - The menu's layout lives in code (`TITLE_MENU_LAYOUT`) and a test checks it against title.json.
      - The credits name the fonts' authors and licence (ASSETS.md asks for them), the studio and
        "Made with Phaser"; Suryansh may add their own lines. No © sign: no font has it.
    - **Checked in the browser** (the save backed up and put back afterwards): first visit: Press any
      key, the logo with its sting (2.2 s), the disclaimer, the save written on leaving it; a reload:
      Enter on the logo went straight to the title; the poster, then the video at 480 × 270; the eyes
      at `-3_-1` and `+3_+1` in the corners; blinks of 5 frames at 70 ms, 6.1 s apart; Continue greyed
      and skipped by the arrows; New Game with no progress went straight to the Intro (and set chapter
      1), holding Space skipped it and recorded `introSeen`; with progress, the question, Esc and "No"
      back to the menu; Continue went down the ladder into maze 1; a dev-key run to Chapter Complete
      recorded chapter 1 finished; Continue then showed "Chapter 2 is coming."; Exit showed the
      credits. No errors in the console. Not checked: the stand-in before the poster arrives (the dev
      server is too fast to see it).
  - Checkpoint B was committed as `17be227`; Suryansh's hand test passed.
  - **Checkpoint C (phase 4: Options):** built as section 6, "Options as built". Suryansh added "Made
    by Suryansh Bhatnagar" to the Thanks screen and the Options credits (under the game's name).
    - **The lost key after closing Options (Checkpoint A's note) is fixed.** Cause, reproduced in the
      browser pane by pressing Esc and Down in the same instant: Options closed with
      `this.scene.resume()` / `this.scene.stop()`, which wait for the next game step, and the still
      paused title ignored the Down in between (in a throttled tab the gap is long, hence 0.3 s). Now
      Options stops listening itself and resumes the screen underneath at once
      (`this.scene.manager.resume()`); the same test moved the selection as it should. The old
      `addKey` path in `onAction()`, which could swallow a press whose key Phaser still thought
      held, is gone too (actions now read ANY_KEY_DOWN and skip the browser's repeats).
    - **Found in the browser pass and fixed:** (1) the first fix also set
      `this.input.keyboard.enabled = false`, and Phaser sets that only when a scene first boots, so
      Options opened a second time took no keys at all; (2) an Enter that came before a redraw could
      be eaten by the Gameplay page's typing sample after leaving that page (the sample now only
      takes an Enter while its page is the one on screen).
    - **Keys are looked up at every press** (`input/actions.ts` reads the save's bindings, cached by
      the saved object), so a change applies everywhere at once; hints name the keys in use (the
      title, Options, the HUD's mute label, the card's Replay, the intro's skip).
    - **Testable as data:** the pages, the slider and choice rules, the help line, the messages and
      the credits live in `optionsRows.ts` (no Phaser), so `optionsRows.test.ts` checks every label,
      control, message and help line fits in the real font, also with the longest key names a player
      can bind (read from Phaser's own KeyCodes.js), and that every setting has exactly one row.
    - **The reduced coin keeps its path and landing:** only the spin's frame length changes (7 half
      turns instead of 18 in the same 2.6 s), so the coin lands on the same side at the same moment.
    - **Small calls (open to change):**
      - Enter and Esc are the fixed first keys of Confirm and Pause / back, which share one row (Esc
        does both by default). Unbindable: F5, F11, F12, Tab, Print Screen, Caps Lock, Backspace
        (Backspace empties a slot while a key is chosen; Esc cancels).
      - Brightness is a CSS filter on the canvas (the letterbox stays black); Fill is never smaller
        than Sharp; Reduce screen shake means no shake at all.
      - The reduced coin uses 7 half turns; the reduced beam is capped at half strength; the cue mark
        sits 60 px from the hero (inside the torch light) and fades 0.6 s after each step.
      - Samples: switching Reduce screen shake shakes the screen, switching Reduce flashes on shows
        the wash; the text speed page types one of the Wyrm's lines.
      - The HUD's mute label names the key in capitals ("M: SOUND ON").
      - Reset progress is greyed from the pause menu and with no progress; it asks first.
      - Text speeds 80 / 40 / 20 characters a second (Normal the default).
      - On Canvas the kit's nine-slices become plain rectangles (NineSlice is WebGL-only).
    - **Checked in the browser** (the save backed up and put back afterwards): Esc + Down together
      moved the title's selection; Options opened again after closing took keys; master 80% set the
      global volume to 0.8; brightness 110% and Fill changed the canvas at once and again after a
      reload, before "Press any key"; text speed, Reduce screen shake, Reduce flashes and sound cues
      saved; Move up → I and Move down → K, then K on Move left swapped ("Move down now uses Left");
      the menus and the title's hint ("I/Left + Enter, or click") followed; Reset keys put every key
      back; Reset progress with no progress said so; the Credits page showed the "Made by" line. No
      errors in the console. Not checked in the browser (the hidden pane runs the game at about 1
      frame a second): anything inside a maze (the wash, no shake, the reduced coin and edge, the
      sound cues, a loop following the effects slider), full screen, and the pause menu's Options.
  - Checkpoint C was committed as `f81d2c9`; Suryansh's hand test passed.
  - **Checkpoint D (phase 5: the intro, asset pack v1.9.1):** built as section 6 and section 10, "The
    intro". Pack v1.9.1 includes v1.8 and adds `intro/intro.mp4`, `intro_poster.png`,
    `intro_cues.json` and the `intro` soundtrack in `audio.json`.
    - **The video is the clock.** The soundtrack starts on the video's first frame (`VIDEO_PLAY`), at
      the video's own time, and every frame `soundtrackFix()` compares the two: a soundtrack more than
      0.2 s ahead (the video stopped to buffer) pauses until the video catches up, then goes on from
      the video's time; one more than 0.2 s behind jumps to it. The cues go by the video's time too
      (`cuesDue()`), so a stall delays them with the picture. Why the video leads: a streamed video
      can stall, a decoded soundtrack can't, so the one that may stop sets the time.
    - **The cues go through the comfort helpers:** `shakeCameraPixels()` (none with Reduce screen
      shake) and `flashScreen()` (with Reduce flashes, `reducedFlash()`: at most 30%, always fading,
      over at least 0.5 s; the intro's flashes are 45%, 35% and 7%). `reducedFlashAlpha()` became
      `reducedFlash()` and `flashAlpha()`, and `flashCamera()`'s reduced wash uses them too.
      `comfort.test.ts` reads the real cues file: each reduced flash is at most 30% and never brighter
      than the flash it replaces.
    - **The skip hint is the game's own** (the video has none baked in): "Hold Space to skip" (the
      skip key in use) and a bar that fills over the 1 s hold, top right.
    - **Found in the browser pass and fixed:** (1) the hint first sat bottom right, inside the video's
      dialogue boxes; a 16-frame contact sheet showed every box along the bottom and nothing drawn in
      the top strip, so it moved to the top right; (2) a shake uncovered the game's dark blue
      background at the picture's edges, so the intro's camera background is black; (3) from
      Checkpoint C: hovering the open section's label from its rows moved the cursor without a
      redraw; it now redraws.
    - **The Gameplay page's typing sample** (Suryansh): it no longer starts again when a row is
      hovered or the page redrawn, only when the page opens or the text speed changes.
    - **Vite's chunk-size warning limit went from 1,700 to 1,750 kB** (`vite.config.ts`): the intro's
      code took the bundle to 1,703 kB (465 kB gzipped). The limit only silences a warning; the
      first-load budget (600 KB compressed) is the real check, measured again before the tag.
      (Suryansh, after the hand test: never raise it again; Notes for Milestone 5, "the bundle".)
    - **Small calls (open to change):**
      - The hint shows while loading, always while the skip key is held, and for 4 s after the video
        starts or any key is pressed (then fades over 0.4 s).
      - The drift margin is 0.2 s.
      - The poster fades in and out over 0.4 s; "Loading…" gives up after 30 s (straight to maze 1,
        like a failed video); maze 1 comes after a 0.3 s fade to black.
      - The intro pauses its video while the window has no focus (Phaser silences all sound then, so
        the soundtrack waits with it).
      - Maze 1's files start loading when the video starts, not at New Game, so the video gets the
        connection first.
      - The soundtrack is released from memory after the intro (65–71 MB once decoded).
      - A failed soundtrack plays the intro silent; a failed or broken cues file plays it without its
        shakes and flashes; a failed poster leaves "Loading…" on black.
    - **Checked in the browser** (the save backed up and put back afterwards): the poster with
      "Loading…" and the hint; the video muted and without `autoplay`, the title video let go; the
      soundtrack started 0.036 s in (the video's first frame); drift about 1 ms over 5 s; the video
      held still for 2 s: the soundtrack waited 0.2 s ahead and went on 0.21 s after the video did,
      drift back to about 1 ms; the video jumped 1 s ahead: the soundtrack followed within 5 ms (82 ms
      left, the video's own seek lag, inside the margin); the shakes at 154.7 and 156.6 s moved the
      picture, none before them; the flash at 163.0 s raised the frame's mean brightness from 4 to
      about 20 for about 54 ms; at the end the video let go of its file, `introSeen` was true and maze
      1 lit with no ladder; the hint faded after 4 s and came back on a key; holding Space 1.3 s
      skipped to maze 1; a missing video went to maze 1 within 3 s with the dev warning; the Gameplay
      sample kept typing through hover redraws and started again on a speed change. No errors in the
      console. Not checked in the browser: Reduce screen shake and Reduce flashes in the intro (the
      helpers are unit-tested), the pause on blur, the 30 s give-up, a failed soundtrack, and the
      flashes at 55 s and 70 s (the sampling missed them).
  - Checkpoint D was committed as `f23a777`; Suryansh's hand test passed.
  - **M mutes in the intro** (Suryansh, after the hand test: it did nothing there). The intro now
    calls `enableMuteKey(this)` like the mazes and the ladder. Muting sets Phaser's master gain to 0
    (checked in its source: `masterMuteNode.gain`), so the soundtrack plays on silently and stays in
    step with the video, which never stops. `muteKey.test.ts` reads every scene with TypeScript's
    parser and checks that exactly the mazes, the ladder and the intro listen for the key; it failed
    on the intro before the fix. Checked in the browser: M during the intro saved `muted` and M again
    cleared it; the soundtrack was started once and never again; the video kept playing; the drift
    stayed where it was (−9, −13, −20 ms around the two presses).
    - **Seen while measuring, not changed:** without touching M, the soundtrack fell slowly behind
      the video, −9 ms at 0:14 to −44 ms at 1:16 (the sound's position worked out from the
      AudioContext's clock, as Phaser's `seek` does). Over one 10 s window the two clocks agreed to
      0.012%, so it looks like small video hiccups adding up, not a steady skew. It stays inside the
      0.2 s margin, so `soundtrackFix()` never acted.
  - **Checkpoint E (phase 6: lighting and particles):** the approved plan's six steps, built as
    section 10, "Lighting" and "Particles".
    - **Soft shadows** from one per-pixel distance field, in the shader and on the CPU. Built pixel
      by pixel, the field took about 140 ms (measured in Node); it now finds each tile's neighbours of
      the other kind once: 13–17 ms, once, as the maze starts.
    - **The hunters' lights** (ASSETS.md's table), **the vignette** and **the HUD eyes' glow** (the
      coin toss's eyes too).
    - **Particles** with a cap per emitter, the Forge's pits read from its emissive art, prewarmed and
      seeded; the two image pools in two Layers, so added and normal images don't alternate.
    - **Bloom: the screen blend was tried and not kept** (the plan: keep it only if it looks better).
      Switched live on two frames in a row of Fungal Grotto with lava: mean brightness 42.6 (additive)
      against 41.6 (screen) out of 255, near-white pixels 90 against 75 of 111,360; magnified side by
      side, no difference could be seen. The cost is the same either way (only the blend differs).
    - **Small calls (open to change):**
      - Dust shows only where it is lit: unseen below a light of 0.45, fully there at 0.75.
      - Embers sway 2 px; glints blink twice a second; fireflies weave 6 px about every 3 s; a
        burn's sparks spread wider (1.4 rad) than the lava's (0.5).
      - No particles in the card demos or in an unlit maze; no vignette in the demos.
      - A bowed hatchling (`bow1`) carries no light; the hunters' lights go out with Lights Out's
        darkness.
      - The vignette: 0.22 in the corners, starting 55% of the way out.
      - The coin toss's eyes get the glow layer too.
      - The lava light keeps its hard shadows.
    - **Frame time.** Measured on the dev build, the same Intel UHD laptop as 3B, but not the same
      way: the browser pane, hidden on the desktop, ran the game at about one frame a second, so a
      timer called Phaser's frame function itself (about 90 times a second, no vsync), timing each
      frame on the CPU and with WebGL timer queries. A fixed test loop took 118–234 ms at different
      times this session, so the machine's speed varied by about 2×: not directly comparable with 3B.
      In ms:

      | Case | CPU median | CPU p99 | CPU worst | GPU median | GPU worst |
      |---|---|---|---|---|---|
      | Fungal Grotto (110 spores) | 1.8 | 3.8 | 4.6 | 2.2 | 6.9 |
      | Kobold Mines, 6 kobolds (240 dust motes, each lit by 7 lights) | 1.9 | 3.4 | 3.8 | 3.0 | 8.7 |
      | Obsidian Forge, 6 imps, open layout, before the lava | 1.6 | 3.2 | 4.0 | 2.7 | 9.2 |
      | the Forge from key 4 to the burn, two runs | 1.7 | 4.3–4.6 | 12.0 | 2.0–2.2 | 22 |
      | Lights Out (the Antechamber) | 2.1 | 4.6 | 6.1 | 3.1 | 8.6 |

      - **Over 8 ms in five Forge frames** of the two runs: 12.0 and 11.2 ms about half a second after
        key 4, before the vents opened (10 ms of the 11.2 outside the maze's update and the render,
        11 ms of the 12.0 in the render); 9.8 ms in the lava, 6.6 ms of it the lava light's update
        (3B's code, unchanged; 1–1.5 ms in its other frames, 2.5 ms at most); 8.7 ms as the vents
        opened; 8.3 ms. Profiled by wrapping the views' `update` and timing Phaser's
        `PRE_STEP`, `PRE_RENDER` and `POST_RENDER`: the particles' own work was 0.3 ms a frame
        (median), 2.7 ms at most. Suryansh checks the `[DEV] worst` readout on a visible tab.
      - **The GPU timer's worst values** aren't trusted alone: a still Game Over screen read up to
        3.7 ms against a median of 0.2, so other work on the GPU shows up in them. The medians (2–3 ms)
        are close to 3B's 2.6 ms.
      - **A maze's first frame takes 20–41 ms** (the lit maze, the distance field, the first particle
        images): one dropped frame as the maze appears.
    - **Checked in the browser** (`?seed=4` with key 1 on mazes 1–4, `?trial=lights`, `?trial=rush`;
      the save backed up and put back): Fungal's spores; Bone Hollow's soft shadow edges, the vignette
      and drifting dust; Flooded's eels with their lights on the river; Kobold Mines' headlamps, each
      lighting a pool round its kobold, dust only where lit; the Forge's embers over its pits with 6
      imps in the open layout; Lights Out dark but for the torch, the exit and the glints near it.
      No console errors. Not checked in the browser: a burn's burst up close, the eyes' glow up close
      (HUD and coin toss), Crystal Veins and Mossy Entrance (seed 4 doesn't visit them), lava sparks
      up close.
  - **Checkpoint F (phase 7: performance), 2026-12-24.**
    - **A maze's setup moved into the ladder** (Suryansh: the ladder is the loading screen already).
      `render/mazePrep.ts` splits the setup into small jobs (the distance field row by row, its
      texture in bands, the baked light, the vignette, the Forge's pits, the prewarmed particles) and
      runs them about 3 ms a frame (`slicedWork.ts`) while the hero climbs; the intro does the same
      for maze 1, and AssetScene for the four card demos (1 ms a frame). The ladder waits for the
      setup the way it waits for the art; MazeScene gets the finished `PreparedMaze` and, if it has
      none (a dev key, a placeholder), builds one itself behind "Loading…".
    - **That alone wasn't enough:** maze 1 after the intro still took 70 ms in its first frame. A
      trace showed WebGL compiling shader programs on first use: the maze shader (59 ms), each bloom
      pass (8–11 ms), the quad batch's variant for 3 textures (24 ms); over a run the title, the
      intro and the first ladder paid for others (2, 4, 5 textures, FLAT, TILESPRITE: 14–37 ms each).
      So `render/shaderWarmUp.ts` draws one of everything off screen behind "Press any key", and
      `render: { skipUnreadyShaders: true }` lets those compiles run in parallel.
    - **Measured** (a separate Chrome window driven over its debugging port, visible, 144 Hz; the
      pane was hidden and ran at 2 frames a second): **0 shader compiles during a run** (23 programs,
      all at boot). First maze frames before: 46.9, 43.4 and 84.3 ms; after: 19.1 ms (maze 1), 11.5
      ms, then 6.9, 7.3 and 6.9 ms (a second, traced run: 15.6, 19.6, 10). What is left in the first
      two is cold code (the HUD's first build, the first particle images), not setup. Card demos:
      a restart's create from 12.4–15.1 ms to 2.0 ms; the first card's first frame is still 27.7 ms.
    - **The Forge's frames over 8 ms (Checkpoint E): the root cause.** Re-recorded the way Suryansh
      asked: a visible window, the normal frame loop (144 Hz, median gap 6.9 ms), seed 4, key 1 to
      the Forge (6 imps, open layout), 4 s quiet, then key 4 to the burn; each frame's work split by
      scene (update and render) and by view, plus a Performance trace (CDP Tracing, the panel's
      format) and the JS heap read every frame. Findings:
      - **Not garbage collection.** We allocate 10 MB/s in the quiet Forge and 14.5 MB/s in the lava
        (sampled: about 40% Phaser's own drawing; about a third ours, mostly `particlePosition()`,
        `particleFrame()`, the particle view and the sprites' `lightAt()`), so a
        minor GC (about 6.4 MB) runs every 0.3–0.6 s; all 32 in 15 s ran **between** frames, in idle
        time, and none made a frame late. Not a texture upload either (the render's share of the
        long frames was its usual 1–2 ms), nor particle spawning (0.4–0.5 ms in them).
      - **Ours: the lava light's raycast.** The one frame over 8 ms per run (8.3, 8.6, 9.3 ms) was
        always a lava light (`addLavaTileLight()`, about 700 rays of 48 samples: 2.5–4.5 ms) landing
        in the same frame as a lava spread (the rules' tick and its events, 1.2–2.1 ms).
      - **Fixed:** the ray looks a tile up only when a sample enters a new one (samples are about a
        pixel apart, tiles 16 px; a test checks the same answers as every sample on 3,000 rays), and
        each light is queued in 4-row jobs run on a 1 ms budget (`LAVA_LIGHT_BUDGET_MS`); the lava
        texture's pixels are made once. After: the lava light's worst frame 1.5–1.9 ms; frames over
        8 ms in four runs: 1, 0, 0, 0 (the one, 8.9 ms, as the vents opened); no gap over 16.7 ms.
      - **Checkpoint E's 11–12 ms frames half a second after key 4 never came back** (eight runs on
        a visible tab). E measured with a timer calling Phaser's frame function in a hidden pane, so
        frames ran back to back with no idle time; the likeliest cause is that the GCs, and the
        browser's own tasks, landed inside frames there. Not proven: they can't be re-created the
        way Suryansh asked.
      - **The vents opening** (`lavaStarted`) is 3–9 ms, a dozen small things (two sounds, the lava
        loop, the vents' tiles, light and particles, the shake), none over 1 ms: left as it is.
      - **The shader warm-up made no difference here:** with it switched off for one run, no program
        was compiled in the Forge (mazes 1–4 had compiled them all). A traced run showed 28 ms and
        19 ms frames with almost no JavaScript sampled and the GPU process idle: the tracing itself.
    - **The warm-up, in stages.** Measuring the first load (below) found the warm-up's own cost:
      asked for all at once, the 23 programs made the prompt's first frame 406 ms long, and on a
      first visit (production build, Fast 4G) "Press any key" appeared 0.16–0.42 s after the last
      boot file. Now it waits for the prompt's own program, then draws one small group at a time
      and starts the next only once Phaser reports the last one's programs ready (`compiling` false;
      at most 90 frames a group): about 0.7–0.8 s, longest frame 15–22 ms (dev build). Found on the
      way:
      - **Only the even texture counts were compiled** (2, 4 … 16): the 1 × 1 camera also drew the
        prompt, whose font texture joined each batch. The camera now ignores everything but the
        group on show; all 16 counts are made.
      - **The first card compiled `SHAPE`** (outlines and circles: the card's box, the shout's ring):
        added to the warm-up, with a black outline (the 1 × 1 camera draws one pixel in the corner).
        24 programs now.
      - **A key pressed early** (0.3 s after the prompt, as the harness does) ended BootScene with
        groups left, and the first ladder compiled `TILESPRITE`. AssetScene, started by that key and
        running all game, now runs the warm-up too (a module flag skips it when Boot's finished);
        groups already made pass in a frame or two. Each warm-up has its own texture keys: Boot's
        removes its own as it shuts down, in the step AssetScene's starts.
      - Measured over a run (seed 4, the intro skipped, mazes 1–5): 24 programs before play, none
        compiled after; the first card (a real run) 10.4 ms in its first frame, was 27.7.
    - **The maze's own first frame.** After the two changes above it still took 13–22 ms (each
      maze's first frame split by scene and profiled, 50 µs samples): `begin()` 3.6–7.3 ms (the lit
      maze's Shader object and lava-light texture 3.2, the sim 0.65, the actors 0.6, the lava view,
      the vignette, the bloom), the particle view's first update 3–5 ms (its pool's images made, each
      particle lit), the HUD's create, the music starting. All game objects, so none of it can be made
      before the scene starts. The ladder and the intro end on black, so MazeScene now builds itself
      behind a black cover (`startSetUp()`: seven jobs on `slicedWork`, `MAZE_PREP_BUDGET_MS` a
      frame; the particles drawn once there, so their images exist) and shows on about its third
      frame (`reveal()`), about 20 ms later at 144 Hz, 50 ms at 60 Hz. The last job launches the HUD,
      which is made at the start of the next step, the one the cover goes in, so the two appear
      together. The rules' clock and the pause key start at the reveal. Measured (seed 4, mazes 1–5,
      dev build): the black setup frames 4.1–8.9 ms, the first visible frames 3.8–8.0 ms (the
      steady maze frame: median 1.4–2.3 ms, worst 3.1–7.5).
    - **How everything below was measured:** the same separate Chrome window (visible, its
      occlusion and background throttling off, on AC power, 144 Hz: median frame gap 6.9 ms, so not
      throttled), started muted, driven over its debugging port; per frame the CPU work
      (`PRE_STEP` to `POST_RENDER`, as the readout), the gap since the last frame, each scene's
      create, update and render, the page's visibility. Long gaps were looked into with Performance
      traces (CDP Tracing, the format the DevTools Performance panel records and opens). The app's
      own browser pane was hidden (2 frames a second) and wasn't used for any number.
    - **The bundle, looked at before deciding anything** (Suryansh): 1,722.6 kB minified, 471 kB
      gzipped. By the source map: **Phaser 1,548 kB (90%; 408 kB gzipped)**, our `src/game` 138 kB,
      `src/core` 25 kB, the JSON data and Vite's helpers 11 kB. Our biggest files are 8–10 kB
      (OptionsScene, MazeScene, the manifest). Of Phaser, about **380 kB minified is code we never
      use**: physics (Matter and its library, Arcade: 164 kB), tilemaps (74 kB), the 3D objects,
      Phaser's own particles, SpriteGPULayer and Rope; without it Phaser would be about 304 kB
      gzipped instead of 408 (an upper bound: each part gzipped alone). Phaser's ESM build is one
      prebuilt file, so the bundler can't drop it; only a custom Phaser build could (a stack change:
      for Suryansh to decide). **Decision: no change.** The first load is inside its budget (below),
      and `chunkSizeWarningLimit` stays 1,750 (the bundle is under it).
    - **First load** (production build on `npm run preview` with base `/WyrmGaze/`, Chrome's Fast 4G
      profile: 165 ms latency, about 1 MB/s down; cache off; timed from navigation to the first
      frame with "Press any key" drawn, found by reading the canvas each frame, which adds about
      0.15 s, so the times are slightly pessimistic): before this phase's changes 2.79–3.14 s (2 of 5
      over 3 s), 47 requests, 525 KB. The prompt now came 40–90 ms after the last file (the staged
      warm-up; it was 0.16–0.42 s), so what was left was network: 45 small boot requests, 6 at a
      time on the local server (HTTP/1.1; GitHub Pages serves HTTP/2, so there it should be
      quicker), 7 of them duplicates (each glow atlas fetched its base sheet's frame list again).
      Each boot atlas is now its image plus one fetch of its frame list (`readAtlasFrames()`, the
      frames added with Phaser's public `texture.add()`, not its private atlas parser; a test reads
      every real list and checks no frame is trimmed or rotated, which the plain x, y, w, h would get
      wrong). **After: "Press any key" at 2.56, 2.75, 2.82, 2.82 and 2.96 s (median 2.82), 40
      requests, 521 KB over the wire**; on the final build of the checkpoint 2.58, 2.62 and
      2.69 s. The JS (469 KB) is 0.2–1.1 s of it. The build check
      (`firstLoadBudget()`) counts 507.7 KB (bodies only; the browser's figure has headers); with the
      limit lowered to 500 KB for one try, the build failed as it should.
    - **60 fps across a run** (dev build, seed 4: the title 3 s, New Game, the intro skipped, mazes
      1–4 with key 1, the Forge with 6 imps and the open layout; then either key 4 and lava until
      the hero burns, or key 1, the Judgement, the challenge card, maze 6 and Chapter Complete; each
      way twice untraced, plus one traced run whose last part didn't count: from the Forge on its
      window got only one frame a second, though the page still said visible). **No frame's work
      over 16.7 ms anywhere but one:** the challenge card's first frame, 18.3 ms (the card's create
      2.7, the demo's create 4.8 and its first draw with bloom 6.3, all in one frame). The card now
      launches its demo on its first update (`ui/card.ts`; the dark panel fills the box for that
      frame): 2.6 ms, then 9.3 ms; in the repeat run the card's worst frame was 7.5 ms. In the
      Forge with lava: work median 2.0–2.4 ms, no gap over 15.8 ms; frames over 8 ms: 3 and 10 in
      the two runs, 6 in a third split by view (worst 9.6, 13.4 and 14.9 ms), where fix 2's runs had
      0–1. In those frames everything was slower at once (the render 4.4 ms against its usual 1.5,
      the lava light 4.6–4.9 ms on a 1 ms budget), so the machine was probably busier; not proven.
      Still under 16.7 ms. Gaps over 25 ms (a missed frame at 60 Hz) were a handful a run, mostly at
      changes of screen, each with under 2 ms of our work in it:
      - **The title and the intro's "Loading…"** (29–52 ms): Phaser's loader decoding the intro's
        poster (two image decodes, 11–13 ms each, and the upload in its load callback, 32 ms in all)
        and the GPU process starting the video decoder (14 ms); on the title, one or two with every
        thread idle (perhaps its video starting; not proven). Both screens are still pictures then.
      - **Maze 1's first frames after the intro** (27–29 ms untraced, up to 70 ms traced): the GPU
        process waited in `Present` (17–30 ms), so the GPU itself was still busy; our work was 2–4 ms.
        Only after the intro (mazes 2–6 open within 25 ms), so most likely the video's teardown on
        the GPU; not proven.
      - **The next maze's art arriving during a maze**: two loader callbacks of 7–8 ms (a PNG decode
        of 2.6–3.0 ms and an upload per layer), between frames: one missed 144 Hz frame (about
        20 ms), not a missed 60 Hz one.
      - **A few on each ladder** (17–28 ms untraced, up to 45 ms traced), and one each in the
        Judgement (45 ms) and on the card (26 ms) in one run: every CPU thread idle (main 3–4 ms
        busy, the GPU process 3–9 ms) while Chrome's compositor waited to commit the frame and logged
        dropped frames. The trace can't see inside the GPU (shared on this laptop with the rest of
        the desktop), so the cause isn't known; nothing of ours runs then.
      - A garbage collection never made a frame late (they run between frames: Checkpoint E's
        root cause above).
    - **The brightness filter's cost** (Suryansh, since phase 5): in the Forge with 6 imps, the
      canvas's CSS filter switched between `none` (100%), `brightness(0.70)` and `brightness(1.30)`
      every 1.5 s (exactly what `display.ts` sets), three rounds with no lava and the rest with lava
      until the burn, the first 100 ms after each switch left out. **Frame to frame, no difference:**
      median 6.9 ms and 99th percentile 7.5 ms at 144 Hz in all three, with and without lava; no
      missed frame at 70% or 130% (one gap of 25.7 ms at 100%). Our CPU work doesn't change (a
      traced run: 1.4 ms median in every round at every setting). Where the filter does cost:
      Chrome's GPU process, which draws the canvas through the filter instead of passing it on as
      it is, worked **about 0.25 ms more a frame** (3.17 ms at 70% and 130%, 2.92 at 100%; with the
      lava, under tracing, 4.4–4.5 against 2.1). That is why 100% is `none`. The filter's own GPU
      time can't be seen from a trace; it never cost a frame here.
    - **The frame-time readout counts long frames and drops** (`long N · drops N` under `worst`,
      section 8), from the moment the maze shows, on two lines (one long line ran into the dev keys'
      hint on the top wall row).
- **2026-12-19, Milestone 1 small calls:** hunters may share a tile; the seed is picked in `game/`
  and shown in a dev-only readout; every maze number plays Mossy Entrance until Milestones 2–3;
  dev keys 1–3 stay until Milestone 2.

## 10. Art and audio

Milestones 0–3A used placeholder boxes. Since **Milestone 3B** the game uses Suryansh's asset pack
(the current version is on the first line of `ASSETS.md`, which describes every file), made by the
Python pipeline in `tools/`.
v1.3's title theme and v1.5's title screen (`public/assets/title/`, with three OFL fonts in
`tools/art/fonts/`) are loaded and shipped since Milestone 5, phase 3, with the logo. v1.3's
Wyrm's and coin-toss sounds load with the common sounds since Milestone 4, and v1.6 brought the
judgement's and the final trials' own art and sounds (below), and v1.7 The Gaze's bow
(`sprites/hatchling`, `hatchlings_bow`), so nothing in Milestone 4 is a stand-in any more. v1.8
brought Milestone 5's bitmap fonts (used since phase 2, below), the UI kit, the particles and two
sounds (`logo_sting`, used by the logo since phase 3, and `ui_slider_tick`); the kit and the slider
tick are used by Options since phase 4, and the particles since phase 6 (below). v1.9 brought the intro
(its video, poster, cues and soundtrack; used since phase 5, below); v1.9.1 and v1.9.2 changed only
the video.

**Fonts (pack v1.8, Milestone 5 phase 2; `ui/text.ts`, ASSETS.md "Fonts").** Every text is a Phaser
BitmapText, drawn at its font's own size so a font pixel is a game pixel:

| `addText` font | Face | Line | Used for |
|---|---|---|---|
| `ui` (the default) | Wyrm 6: original, © Suryansh; capitals 6 px, about 4.3 px a character, every digit 5 px | 9 | all game text: HUD, Verdict lines, cards, menus, end table, dev lines |
| `outline` | Wyrm 6 with a 1 px `#1a0c08` outline, the same advances | 11 | text over the maze: the hunters' marks, the open Forge's cue, the card demo's study line; and over the title video: the New Game question and the hint |
| `heading` | Cinzel Bold 16 px, 1 px dark outline | 24 | screen titles, the pause's 3-2-1, Lava Rush's digits (at 3×) |
| `menu` | Cinzel Bold 12 px, 1 px dark outline | 19 | the title menu |

- The glyphs are white: `setTextColor()` tints them (WebGL only; with the Canvas renderer text stays
  white). Wyrm 6 has printable ASCII and · – … × — ’ “ ”; a test checks every font has every character
  the game shows, and the width tests measure lines with the fonts' own XML (`ui/fontMetrics.ts`).
- Boot loads the PNG + XML of all four before "Press any key" (about 14 KB over the wire). A font
  whose files fail gets a rough monospace stand-in (`ui/fallbackFont.ts`) instead of stopping the game.
- Cinzel is under the SIL Open Font License 1.1: `assets/fonts/OFL-Cinzel.txt` ships with the fonts.

**The pack is generated output. Never hand-edit its PNGs, JSON or audio.** If something in it is
wrong or missing, tell Suryansh, who fixes the pack. Re-running `tools/art/render_mazes.py` (with
`.venv`, section 3) is fine, and **required after any change to a maze grid**: the maze art is drawn
from the grid, and `assets.test.ts` checks that each maze has its four layers at 464×240 (each card
demo maze at 240×112), but it can't tell whether they still match the grid. The render is
deterministic. Preview PNGs are git-ignored and never shipped. The cards' demo mazes are rendered
the same way, into `public/assets/demos/` (section 3).

**The Forge's open layout** (`<id>-open.*`, 2026-12-23) comes from `tools/art/render_open_layouts.py`,
the repo's own script, run after `render_mazes.py`. It is not in the pack, because the pack would
overwrite an edit to `render_mazes.py`; it uses that script unchanged. `render_mazes.py` picks the
Forge's lava pits, and the floor tiles its props go on, at random from the grid it is given, so
rendering the open grid as it is would move every pit and prop. The open render gets the base grid's
answers instead: its pits minus the five openings (a cooled pit is plain floor) and its free-tile
list. Pits aren't walls to the painter, so the faces and shadows round them don't change. Measured,
and checked by `assets.test.ts` on the shipped files (with a small PNG reader, `pngPixels.ts`):
albedo and emissive differ only on the opened tiles (within 1 tile), receive not at all, and the
baked light only within a pit's glow (70 px) of an opening, because a cooled pit stops glowing
(Suryansh's choice; the spec first said within 1 tile for every layer). The script refuses an
opening that isn't a pit in the base art: opening a plain wall would change the wall faces and
move every torch and prop.

- The in-game hero is the 16×16 sprite; the 16×24 hero exists only in the intro video. Every
  sprite faces right; `flipX` for left.
- **Licensing:** code is MIT (`LICENSE`). Art, music and sound in `public/assets/` are
  © Suryansh Bhatnagar, all rights reserved.

**Lighting (built in 3B; the formula is ASSETS.md's, as functions in `render/light.ts`):**
- The maze is one Shader object (one draw call) over the four layers:
  `L = light × 2 + (torch + lava light) × receive`, then `q = floor(clamp(L, 0, 1.6) × 7 + bayer4x4) / 7`,
  `colour = max(albedo × q, emissive)`. The receive layer keeps wall tops at 0.42 of the
  game's own light. `light.ts` and the GLSL must stay in step (`light.test.ts` checks the CPU side,
  including the Bayer formula against the matrix).
- **Torch:** colour (1, 0.68, 0.36), radius 96 px, intensity 1.15, falloff `(1 − d/r)^1.6`, in the
  hand at (+12, +2) from the sprite's corner (+4 facing left). Soft shadows since phase 6 (below);
  until then hard tile shadows: a ray of 48 samples through a 29×15 wall mask, the tiles at both
  ends never blocking.
- **Lava light:** every lava tile with (x + y) even, colour (1, 0.42, 0.12), radius 60, intensity
  0.55. Added up on the CPU in 4 px cells (lava only grows, so each tile's light is added once)
  and uploaded as a small LINEAR texture. **About 1 ms of lava light per frame**
  (`LAVA_LIGHT_BUDGET_MS`, since phase 7): each tile's light is queued as jobs of 4 rows of cells
  (`addLavaTileLight()`'s row range, `slicedWork.ts`); a whole ring at once was a 5 ms spike, and a
  whole light at once (until phase 7) 2.5–4.5 ms. Its shadows stay hard (the
  wall mask ray), since each tile's light is worked out once.
- **Soft shadows (Milestone 5, phase 6):** a light is a disc of `LIGHT_SOURCE_RADIUS` (2 px, a
  flame's size), not a point. Along the same 48 samples, the cone from the disc to the lit point
  has radius `2 × (1 − t)` at sample `t`, and the point sees `min(smoothstep(−cone, cone, d))`, where
  `d` is the distance from the sample to the nearest wall (negative inside one). So shadows start
  sharp at the wall that casts them and soften with distance. `d` comes from a per-pixel field
  (`wallDistanceField()`, clamped to ±16 px, built once per maze during the ladder or the intro,
  `render/mazePrep.ts`, and also uploaded as a texture for the shader). With a radius of 0 it gives exactly the hard answer (tested on 400 rays).
  The torch and the hunters' lights use it, in the shader and on the CPU (`softLightAt()`).
- **The hunters' lights (phase 6, ASSETS.md's table; `ENEMY_LIGHTS` by spriteKey):** each hunter
  carries a small light, added like the torch (× receive, soft shadows), mirrored with its sprite:

  | Sprite | At (from its corner, facing right) | Colour | Radius | Intensity |
  |---|---|---|---|---|
  | kobold | (8, 1) | (1, 0.75, 0.4) | 44 | 0.7 |
  | imp | (8, 3) | (1, 0.5, 0.2) | 44 | 0.7 |
  | golem | (8, 6) | (0.4, 0.9, 1) | 34 | 0.5 |
  | eel | (12, 1) | (1, 0.9, 0.4) | 30 | 0.55 |
  | spore | (8, 5) | (0.4, 1, 0.85) | 28 | 0.4 |
  | bat | (8, 6) | (1, 0.2, 0.25) | 16 | 0.3 |
  | rat | (12, 7) | (1, 0.2, 0.2) | 14 | 0.3 |
  | drake | (8, 5) | (1, 0.8, 0.3) | 16 | 0.25 |

  Up to 6 (`MAX_ENEMY_LIGHTS`, 2 × the largest base), sent to the shader as uniform arrays every
  frame. In Lights Out each is × (1 − darkness), so it goes out with the baked light and the drakes
  outside the torch stay hidden. A bowed hatchling (`bow1`) carries none.
- **Vignette (phase 6):** a black overlay, alpha `0.22 × smoothstep(0.55, 1, r)` with `r` the
  elliptical distance from the play area's centre (1 at the middle of each edge): clear over the
  middle, 0.22 in the corners. Over the actors and particles, under the trials' overlays. Mazes only.
- **The HUD eyes' glow (phase 6):** `hud/wyrm_eyes_emissive.png`, the same frame added on top, in the
  HUD, The Gaze's demo and the coin toss.
- **Sprites:** tinted by the light where they stand (stepped like the maze, never below 0.62), an
  additive pass with their emissive frames, a shadow ellipse (not under a hunter in water: eels
  swim, so an eel on land has one), a 1 px bob while moving.
- **Lava tiles:** `lava0`–`lava7` at 8 fps, each tile starting on frame `(x + y) % 8`, with a 1 px
  crust in `#3a1a18` where lava meets dry floor.
- **Bloom:** Phaser's built-in bloom on the maze camera, threshold 0.85, additive. ASSETS.md
  describes a screen blend; phase 6 tried it (decisions log, Checkpoint E) and kept additive, since
  the two look the same at this strength.
- **Fallbacks:** the Canvas renderer draws the maze unlit (colours plus glowing pixels, no bloom).
  If a maze's art fails to load twice in a row, that maze draws its placeholder palette blocks, and
  in dev builds the console says which maze and which files (`[WyrmGaze dev] <maze>: maze art failed
  to load 2 times in a row (last try: ...)`). A failed maze is tried again the next time it is asked
  for (below).

**Particles (Milestone 5, phase 6; ASSETS.md "Particles").** `particles.ts` (no Phaser, tested)
decides everything; `render/particleView.ts` only draws it.
- **Kinds** (`PARTICLE_KINDS`): dust, firefly, spore, sparkle, drip, ripple, ember, smoke, glint, spark
  and the burst's spark, each with its frames in `sprites/particles`, a motion (still, drift, wander,
  rise, fall, arc), a life and a fade. A particle's position is a function of its age (no speed kept
  from frame to frame), so stepping is cheap and the same seed always gives the same particles.
- **Per cave** (`CAVE_PARTICLES`, ASSETS.md's table, each emitter with a rate and a cap): Mossy dust
  and fireflies, Fungal spores, Bone dust, Crystal sparkles on the walls beside the floor, Flooded
  drips under wall tops and ripples on the water, Kobold dust, the Forge's embers (60% from its lava
  pits, 40% anywhere, at most 170) and smoke from the pits, the Antechamber's glints.
- **Lava, in any cave** (`LAVA_PARTICLES`): sparks off its front (0.3 a tile a second, at most 80),
  embers off every lava tile (1, at most 120), smoke (1 in 8, at most 30). A burning hunter: 6 sparks
  and a puff of smoke, once (`BURN_BURST`).
- **The Forge's pits** come from its emissive art (`glowingWallTiles()`, read once during the ladder): a
  wall tile with more than 40% of its pixels glowing (a channel above 64). 26 in the base art, 21 in
  the open one (tested on the real files).
- **Prewarmed:** each emitter starts with rate × life particles (up to its cap), so a cave never starts
  empty and then fills up.
- **Drawn:** the glowing kinds from the particles' emissive layer, added, × `glowAt()` (in Lights Out
  only near the exit, like the maze's glow); dust from the base layer, lit: unseen below a light of
  0.45, fully there at 0.75, tinted light × (1, 0.95, 0.85); smoke tinted like a sprite. Two pools of
  images, made as needed and reused, in two Layers (Phaser notes). Over the actors, under the
  vignette. Not in the card demos, and not in an unlit maze (Canvas renderer, placeholder blocks).
- **Time:** stepped by the frame's time, at most 0.1 s at once; seeded from the maze's seed.

**HUD:** the Wyrm's eyes are 5 frames (`look-2` … `look+2`) at 2×, picked by which fifth of the
maze's width the hero is in; hearts use the `full` and `empty` frames.

**The ladder between mazes** (2026-12-22, pack v1.4; `LadderScene`, `ladderTimeline.ts`). The scene
is 240 × 135 cells drawn at 2×; every number comes from `ladder.json`:
- **Layers, back to front:** the pre-lit shaft strip (a TileSprite scrolled up as he climbs down),
  the bottom piece once it is stacked, the wall-torch flames (`torch_flame`, 4 frames at 8 fps, each
  torch on its own beat), the hero (`climb0`–`climb3`, one every 0.15 s, then `stand`) with his
  glow frame added on top, "MAZE n/6" and the cave's name in capitals over a dark band (fading in
  0.3–0.8 s; colours and band from the approved preview, `tools/art/ladder_preview.py`), and the
  fade. The camera has the maze's bloom.
- **Timeline (`ladderMoment()`, one pure function of time):** climb at one rung (8 cells) every
  0.3 s for at least **1.2 s** (`MIN_CLIMB_MS`) and on until the next maze's art is settled
  (`AssetScene.mazeArtSettled()`: ready, or failed twice) and, if it is ready, the maze is set up
  (`render/mazePrep.ts`, 3 ms a frame: its 20–40 ms of work fits well inside the 1.2 s climb);
  then the **approach**: the bottom piece is stacked 136 cells below the camera (a screen and one
  cell, so it never pops into view) and the hero climbs the last **96 cells (3.6 s)** onto its floor; hold **0.5 s**; fade **0.4 s**; the
  maze. ASSETS.md's "about 1.9 s" is the part of the approach where the floor is in view.
- **Joins every 96 cells, so the approach starts in slots.** The bottom piece may only join the strip
  where the strip looks like its own start: its torches (so its baked light) repeat every 96 cells,
  and its bricks (16) and rungs (8) fit 96, so any multiple of 96 is a seamless join (the tests
  check ladder.json's torches). The camera starts at cell 24, so that a 1.2 s climb ends exactly a
  join away; after that a join comes past every 3.6 s. So the approach starts at 1.2, 4.8, 8.4 s …,
  the first slot at or after the art is ready.
- **How long:** art already loaded: **5.7 s** (land at 4.8 s). Art arriving later: the maze starts
  **4.5–8.1 s after the art is ready** (e.g. ready at 2.5 s: maze at 9.3 s). Art that fails twice in
  a row (about 20 s): about 27 s, then the placeholder blocks.
- **Skipping:** Enter or Space jumps to the 0.4 s fade, but only once the art is ready (an earlier
  press is ignored, not remembered).
- **Sound:** the cave's music fades out as the ladder starts; `torch_crackle_loop` plays throughout
  (fading with the picture); a random `ladder_step_*` each time the frame becomes `climb0` or
  `climb2` (one per rung); `ladder_land` on landing. M mutes. The next cave's music starts with the
  maze, as before.
- **Fallback:** if the ladder's own files aren't loaded, the scene asks for them again and goes
  straight to the maze (dev builds say so in the console); MazeScene's "Loading…" still covers
  that case and the intro, but no longer shows in normal play.

**The intro** (since pack v1.9, Milestone 5 phase 5; `IntroScene`, `introTimeline.ts`; ASSETS.md, "The
intro"):
- **Files:** `intro/intro.mp4` (3:05, 960×540, muted, its index before the pictures so it streams;
  about 9 MB (exact size in ASSETS.md)), `intro_poster.png` (960×540), `intro_cues.json` (5 shakes,
  3 flashes) and the soundtrack,
  `audio.json`'s top-level `intro` (`music/intro`, 184.9 s, not in `loops`; 2.8 MB as .ogg).
  `assets.test.ts` checks the MP4's boxes (`ftyp` first, `moov` before `mdat`), the poster's size,
  the soundtrack's entry and the cues.
- **Half size, sharp:** the video and the poster are drawn at 480×270 (`setDisplaySize`), so each
  game pixel is a 2×2 block, and `pixelArt` keeps it sharp.
- **Loading:** New Game opens the Intro, which asks AssetScene for the poster, the cues and the
  soundtrack (`loadIntro()`) and streams the video with a Video object (the loader doesn't download
  videos). It starts when the video can play through, the soundtrack and the cues have loaded or
  failed, and the title theme has faded out (`introCanStart()`).
- **Sync:** the video is the clock (decisions log, Checkpoint D): the soundtrack starts on its first
  frame at its time, waits when it is more than 0.2 s ahead and jumps when it is more than 0.2 s
  behind (`soundtrackFix()`).
- **Cues** (`{ t, kind, dur, px?, strength?, color?, decay }`; `readIntroCues()` refuses a broken
  one with its number): a shake moves the picture up to `px` game pixels for `dur` seconds (its
  `strength` is px / 4, tested), holding or fading (`decay`); a flash covers the screen in `color` at
  `strength`, holding or fading. A cue starts in the frame the video's time passes `t`, and not at
  all if the video jumped past its end (`cuesDue()`).
- **Leaving:** at the video's end, a skip, a failed video or 30 s of "Loading…", the soundtrack fades
  out and is let go, the save records `introSeen`, and maze 1 starts after a 0.3 s fade.

**Audio (built in 3B):**
- **Mix:** music 0.6, ambience 0.4, effects 0.8, footsteps 0.5. `M` mutes everything.
- **Per cave** (`audioKey`): its music and ambience loop with the fade rule (section 6), and its
  footstep surface; water tiles use the water steps. A step sound plays when a step starts.
- **Maze events:** wall bump (a fresh press into a wall, once per press: the `bumped` sim event),
  the hunter's alert on a shout (once per tick), timer ticks in the last 10 s, then at 0 s the
  Wyrm's roar and the vents, the music at 1.12× ("lava panic"), the ambience at half volume, the
  lava loop and a spread sound per ring; a hunter burning; heart lost, then the respawn sound
  0.3 s later; maze clear; the lava death. Pause pauses the lava loop and the ambience.
- **Screens:** menu move / select / back on every menu; verdict stingers (more, fewer, same
  hunters); the Game Over and Chapter Complete stingers.
- **The final trials' sounds (pack v1.6; ASSETS.md, "Final trials"):** `gaze_warning` (exactly
  1.0 s, started with the warning), `gaze_spotted`, `lights_out`, `drake_step_1..3` (dry and
  centred: the game sets volume and pan; `playSfx()` takes a pan, −1 … 1), `rune_pickup`,
  `gate_unseal`, `beam_reveal`, and since v1.7 `hatchlings_bow`. Until v1.6 each played from an existing sound's files under its own
  name (`PLACEHOLDER_SFX`). v1.7 added `hatchlings_bow` (0.65 s, The Gaze's bow), whose stand-in
  (`rune_pickup`'s files) brought `PLACEHOLDER_SFX` back for a day; it is gone again, with its
  reminder tests.
- **The final trials' art (pack v1.6):** the eyes atlas's `shut`, `half`, `wide-2` … `wide+2` (the
  HUD at 2×, The Gaze's demo at 1×, the coin toss at 4×); `sprites/trial` (`rune0..2`, `exit_seal`,
  `exit_unseal0..3`, + `trial_emissive`); `hud/runes` (`empty`, `full`); `sprites/coin` (`eye`,
  `flame`, `edge0..2`, + `coin_emissive`); since v1.7 `sprites/hatchling` (`bow0`, `bow1`, +
  `hatchling_emissive`, where only `bow0` glows). Their glow layers (emissive) share the frames JSON
  and are drawn on top with ADD, like the actors'. All four atlases load in Boot (about 9 KB). Still drawn
  in code (`render/trialArt.ts` and the views), because they are effects, not pixel art:
  - **Lava Rush's beam** (`render/lavaRushView.ts`): two small canvas textures (a shaft, a round
    glow) stretched over the exit with the ADD blend, so the camera's bloom catches them; the
    countdown's digits are text. The vents' glow is the soft glow texture tinted the lava's orange,
    made before the actors (they walk over it).
  - **Sealed Gate:** a ring when a rune is taken, and a soft violet glow under the seal (it flares
    while the hero stands on the sealed exit; gold, fading, as the seal breaks).
  - **The Gaze:** a red edge texture (clear in the middle) over the play area, under the HUD.
  - Everything a trial draws over the actors (beam, digits, red edge, Lights Out's fallback) is at
    `TRIAL_OVERLAY_DEPTH`; runes and the seal are made before the actors, so they walk over them.
- **Lights Out in the shader:** two more uniforms do the darkness (`uDarkness`, faded in by the
  game; `uAmbient`) and two the exit's glow (`uExitTile`, `uExitGlowTiles`). At darkness 0 they
  change nothing, so every other maze draws exactly as before. `light.ts` has the same two steps
  (`bakedLightInDarkness()`, `glowKeptInDarkness()`), and the sprites' light uses them too.

**Loading and what ships:**
- Boot loads the atlases, the four fonts, the logo's flicker atlas and `audio.json` before "Press
  any key" (`bootFiles()`; first load budget: **at most 600 KB compressed** before that screen, and
  **under 3 s on Fast 4G**). Measured at Checkpoint F on the production build (`npm run preview`,
  gzip like GitHub Pages; Chrome's Fast 4G, cache off; section 9's Checkpoint F entry): 40
  requests, 521 KB over the wire, "Press any key" at 2.6–3.0 s. Every build prints the total
  (`firstLoadBudget()` in `scripts/publicFiles.js`: the page and code gzipped, plus the boot files;
  507.7 KB) and **fails over 600 KB**. `assets.test.ts` keeps the files besides the code under
  **45 KB over the wire** (D16; PNGs as they are, JSON and XML gzipped), about 39 KB now). Each
  boot atlas is loaded as its image plus its frame list, and BootScene adds the frames itself
  (`texture.add()`), so a list an atlas shares with its glow layer is fetched once (since phase 7;
  `load.atlas()` fetched it once per atlas: 7 extra requests). `AssetScene`
  then loads, first, the logo's sting, the title screen's files (title.json, poster, wordmark, eyes)
  and the common sounds; then the title theme, the ladder (art, `ladder.json`, its sounds; about 90
  KB of images) and the demos; and each maze's four layers, music, ambience, alert and footsteps:
  maze 1's once the intro's video starts (or by the ladder), the next maze's after the current
  one's. Other caves' music and ambience, and the title theme, are released from memory when a maze
  starts (the title loads its theme again). The title video (1.4 MB) never goes through the loader:
  the title screen streams it.
- **The intro loads only when New Game is chosen** (never in the first load; `assets.test.ts`
  checks): the poster, the cues and the soundtrack through the loader, the video (about 9 MB (exact
  size in ASSETS.md)) streamed by the intro. The soundtrack is released when the intro ends: it is
  stereo at 44.1 kHz, about 65 MB once decoded (Web Audio keeps 32-bit samples; 71 MB if the browser
  resamples it to 48 kHz).
- **A failed file is tried again:** a sound the next time its maze is prefetched, a ladder file the
  next time a ladder is wanted, a maze's art (`assets/mazeArtLedger.ts`) the next time it is
  prefetched or entered, or at once if a maze or the ladder is waiting for it on screen.
- **Maze art comes in tries, and no try lasts for ever:** one try is one request per missing
  layer, each with Phaser's own request time-out of **10 s** (`MAZE_ART_TIMEOUT_MS`) and none of
  Phaser's hidden retries (`maxRetries: 0`: with its default 5, each with its own time-out, a hung
  layer would take about a minute to fail). A try ends when all its layers have loaded or failed.
  After **2 failed tries in a row** (`MAZE_ART_TRIES`) the maze starts with its placeholder blocks
  and the dev warning. So "Loading…" lasts at most about 20 s (the maze is entered while try 1 is
  still on its way, and both time out), and usually at most 10 s (try 1 was the prefetch).
  The time-out counts the whole download: a layer is at most 163 KB, so 10 s still allows a slow
  connection, but one shared with the cave's music on a very slow line could fail. Sounds keep no
  time-out (music is up to 1.7 MB, and nothing waits for a sound: it just doesn't play).
- `vite.config.ts` turns off Vite's copy of `public/` and copies only the files the game can load
  (`shippedFiles()`; the `shipOnly()` plugin). `assets.test.ts` checks every listed file exists,
  that no preview, still-logo, eye-glow or particle file ships (none is used yet), that the logo,
  the title's files, the video, the sting, the theme, the UI kit, `ui_slider_tick`, and the intro's
  files and soundtrack do, and that
  everything `index.html` uses is listed. The fonts ship as PNG + XML with Cinzel's licence (`OFL-Cinzel.txt`); a test checks
  no `.fnt` ships and that each XML names its own PNG at its real size.

**Performance budget:** the worst frame at most **8 ms** of CPU work (the dev readout, section 8)
in the worst case: the Obsidian Forge, 6 imps, lava everywhere. **60 fps** (phase 7): no frame's
work over 16.7 ms anywhere in a run (the readout's `long 0`). Measured at Checkpoint F (section 9).

## 11. Non-goals (MVP)

Combat or attacks, items, the dragon fight · Chapters 2–5 · mobile touch controls and the APK ·
mid-chapter saves, leaderboards, accounts, any server · procedural mazes, the 30-maze pool · the
other 9 challenges and the other 5 enemy abilities.

**For the Android build (after the browser release; architecture rule 8):**
- **Saving:** `storage/saveStorage.ts` is the adapter: the APK can keep the save its own way behind
  its two calls.
- **Exit:** in the browser it shows the Thanks screen (a page can't close its tab); the APK can really
  quit.
- **The intro's soundtrack** (Suryansh, 2026-12-23): decoded, it holds about **65 MB** while the
  intro plays (stereo, 44.1 kHz, 32-bit samples in Web Audio; about 71 MB if resampled to 48 kHz),
  released when the intro ends. That is a lot of memory for one track on a phone: the Android build
  should consider streaming it (from an audio element or the platform's media player) instead of
  decoding it whole. No change in the browser build.

## 12. Milestones (stop after each for confirmation)

| # | Milestone | Status |
|---|---|---|
| 0 | **Skeleton:** Vite + TS + Phaser 4, folder layout, every screen as a placeholder scene linked like the flow, Vitest sample test, ESLint, CLAUDE.md, README, GitHub Actions build + test + Pages deploy | Done (2026-12-19) |
| 1 | **Vertical slice:** one maze + loader, BFS shortest path and par with tests, movement with one queued input, one enemy type (wander, detect, shout, chase with ramp and cap, search, safe zone), timer, lava flood fill that kills everyone, hearts + respawn invulnerability, HUD with tracking eyes, placeholder boxes and beeps. **Gate:** playtest "is running and escaping fun?" | Done (2026-12-19); gate passed 2026-12-21, tag `v0.1-slice` |
| 2 | **Run loop:** 6-maze run with seeded order, verdicts + modifier + clamp + mood, Verdict / Game over / Chapter 1 complete screens, Pause and Options overlays | Done (2026-12-21), tag `v0.2-run-loop` (all six slots played Mossy Entrance until 3A) |
| 3 | **Content.** **3A:** all 8 mazes (29 × 15, tier bands) and 8 enemy types from data, water and the Cave Eel, the full validator as tests, the Verdict screen's "Next" line. **3B:** real atlases and audio, music per cave with fades, ambience and effects; the lit mazes (shader, torch, lava light, bloom) | Done (2026-12-22): 3A `ba6414e`, 3B `355d7b9`, then the maze-art fix `c822915` and the amphibious eel `c41876b`; tag `v0.3-content` |
| 4 | **The Wyrm's judgement:** Judgement screen, challenge cards with looping demos, The Gaze, Lights Out, Sealed Gate, Lava Rush with card, beam and countdown | Done (2026-12-23), tag `v0.4-judgement`. Checkpoints `5984fd0` (steps 1–3), `99c495d` (steps 4–8), steps 9–13 `e375d98`, then asset pack v1.6 (real art and sounds) `b97d8f1`, then The Gaze's reverence and Lava Rush's study time (from the playtest) `c4dc431`, then asset pack v1.7 and Lava Rush on every route `b41763c`, then the Forge's openings for extra hunters `7c53687`, then the polish after the hand test (the rising hold, README facts) |
| 5 | **Polish:** boot sequence, title menu, Continue/New Game with chapter saves, all Options working, intro video with hold-Space skip, lighting and particles, comfort settings, tuning (run 10–14 min; most players finish in 1–2 attempts), 60 fps on an ordinary laptop, first load under 3 s | In progress (plan approved 2026-12-23; checkpoints A–F). Checkpoint A: saves, settings and the audio mix `9ae69ea`, then the fonts (asset pack v1.8) `ab47c2d`. Checkpoint B: the logo, the disclaimer, the title and its menu `17be227`. Checkpoint C: Options (every setting, key rebinding, the comfort settings, text speed) `f81d2c9`. Checkpoint D: the intro (asset pack v1.9.1) `f23a777`, then M in the intro `d398bf3`. Checkpoint E: lighting and particles `21a0a45`. Checkpoint F: performance: the maze setup during the climb `13a5117`, the Forge's lava light `dbf1a8a`, the staged shader warm-up `4c60fd1`, the maze behind a black cover `20fbcbf`, then phase 7 (first load, the bundle, 60 fps, the brightness filter) |

**Notes for Milestone 5:**
- **Reduce flashes** (Options → Accessibility): the coin's ~7 shimmers a second should be dimmed or
  slowed (common guidance is no more than 3 flashes a second). Built in phase 4: with Reduce flashes
  on, 7 slower half turns (a sigil every 370 ms; tested: at most 3 in any second).
  - A smaller problem remains with it off: a spin frame lasts 24 ms, so below about 42 fps some
    frames are never drawn. In a throttled browser tab running at 34 fps, a face was sometimes
    skipped. At 60 fps every frame shows (`coinTossTimeline.test.ts` checks the order). The reduced
    spin's frames last about 62 ms.
- **Credits** (ASSETS.md): pack v1.5's title wordmark uses New Rocker and Cinzel (SIL Open Font
  License 1.1, licences in `tools/art/fonts/`); credit them on a Credits screen if there is one.
  Since phase 2 the game's own `heading` and `menu` fonts are Cinzel too, and their licence ships
  (`assets/fonts/OFL-Cinzel.txt`); Wyrm 6 is Suryansh's own. Credits (D16: the Thanks screen and
  Options) should name Cinzel and its licence. The Thanks screen's credits are built (phase 3:
  Cinzel, New Rocker, their licence; `CREDITS_LINES` in `screenText.ts`); Options shows the same
  lines since phase 4 (`OPTIONS_CREDITS`), with "Made by Suryansh Bhatnagar" on both.
- **Phase 7, the brightness filter's cost** (Suryansh, when asking for phase 5): measure the frame time at
  brightness 70% and 130% against 100% (where the filter is `none`, so the browser does no
  filtering). The filter is CSS on the canvas, applied by the browser after Phaser has drawn, so the
  dev readout (CPU time from `PRE_STEP` to `POST_RENDER`) probably can't see it: measure with the
  browser's performance panel or frame-to-frame times over several seconds, in the worst case (the
  Forge, 6 imps, lava everywhere), in a visible tab. **Measured at Checkpoint F** (section 9): no
  change frame to frame; Chrome's GPU process about 0.25 ms more a frame.
- **Phase 7, the bundle** (Suryansh, after Checkpoint D): **never raise Vite's
  `chunkSizeWarningLimit` again** (it went from 1,700 to 1,750 kB for the intro). If the warning comes
  back, or before deciding anything about the bundle's size, first look at what is actually in it:
  which modules, and how big each is. A tool for that would be a new dev dependency, so ask first.
  **Looked at at Checkpoint F** (section 9; read from the build's source map with a scratch script,
  no new dependency): Phaser is 90% of it, about 380 kB of that unused; no change, the limit stays.

After the first push, Suryansh must set **Settings → Pages → Source: GitHub Actions** once, or the
deploy job fails.
