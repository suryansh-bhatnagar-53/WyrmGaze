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
  `Scale.NONE` + our own zoom, black letterbox). Tiles and sprites are 16×16. Mazes are at most
  29×15 tiles below a 30 px HUD strip (15 rows × 16 px = 240 = 270 − 30).
- **The zoom counts device pixels, not CSS pixels** (`src/game/pixelZoom.ts`). On a laptop at 125%
  Windows scaling (`devicePixelRatio` 1.25), Phaser's `MAX_ZOOM` of 2 would be 2.5 real pixels per
  game pixel, so pixels came out 2 or 3 wide. We pick the biggest whole number of *device* pixels
  that fits, then divide by `devicePixelRatio`. Recomputed on every resize (and browser zoom).

### Phaser 4 notes

- Version-matched docs ship with the package: `node_modules/phaser/skills/<topic>/SKILL.md`
  (scenes, scale-and-responsive, input-keyboard-mouse-touch, v3-to-v4-migration, ...). Check them
  before using an API from memory; much v3 advice is wrong for v4.
- Scene methods (`start`, `launch`, `pause`, `stop`) are **queued** until the next game step.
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
```

## 4. Architecture rules

1. **Rules separate from drawing.** All game rules live in `src/core/` as plain TypeScript with
   **no Phaser imports**: grid, BFS, movement, enemies, lava, timer, hearts, verdicts, mood,
   challenges and seeded random. `src/game/` only draws, plays sound and reads input. This makes
   the rules testable, and the validator reuses the same code.
2. **Fixed time step.** The rules tick 60 times a second; drawing smooths movement between tiles.
   The same seed and inputs always give the same run.
3. **Seeded randomness** for maze order, enemy wandering, rune-key placement and the coin toss.
   Never call `Math.random()` inside `core/`.
4. **One Phaser scene per screen** (section 6), with Pause and Options as overlays.
5. **Content as data.** Mazes are text grids in JSON; environments, enemy types and challenges are
   JSON too. **Shortest path and par are computed with BFS when a maze loads**, never typed by hand.
6. **Challenges and enemy abilities are plug-ins** using a few hooks: `onMazeStart`, `onTick`,
   `onPlayerStep`, `canExit`, `onEnemyDecide`.
7. **Input goes through actions** (`move`, `confirm`, `back`, `pause`, `replay`, `mute`, `skip`),
   so touch controls and key rebinding can be added later. In code, `move` is four actions
   (`moveUp`, `moveDown`, `moveLeft`, `moveRight`): see `src/game/input/actions.ts`.
8. **Small platform adapters** for saving, exiting and unlocking audio, because the game will later
   be wrapped as an Android APK.

**Enforced by ESLint** (`eslint.config.js`): files in `src/core/` may not import `phaser` or
anything from `game/`, and may not use `Math.random`, `Date.now`, `window`, `document`,
`localStorage` or `performance`.

## 5. Folder map

```
.github/workflows/deploy.yml  CI: npm ci -> typecheck -> lint -> test -> build -> deploy to Pages
docs/screenshots/             images for the README
public/assets/                atlases (png + json), audio (ogg + mp3), intro video: from Milestone 3
src/
  main.ts                     Phaser game config + the scene list (list order = draw order)
  core/                       RULES ONLY, no Phaser (lint-enforced)
    math.ts                   clamp()
    runShape.ts               MAZES_PER_RUN, FORGE_MAZE_NUMBER, FINAL_TRIAL_MAZE_NUMBER, FinalTrialMode, DeathCause
  data/mazes/                 <id>.json maze definitions (Milestone 1+)
  game/                       drawing, sound, input
    display.ts                480×270, TILE_SIZE, HUD_HEIGHT, placeholder COLORS, keepPixelPerfectZoom()
    pixelZoom.ts              pixelPerfectZoom(): zoom in whole device pixels (no Phaser, unit-tested)
    sceneKeys.ts              every scene name as a constant
    scenes/                   one file per screen (17 scenes, section 6)
    input/actions.ts          action -> key bindings; onAction(), createHeldCheck()
    input/debugKeys.ts        dev-only number keys (section 8)
    audio/mute.ts             M toggles global mute; keeps its own muted flag (Phaser's getter lags)
    ui/text.ts                addText() with the placeholder font
    ui/placeholder.ts         drawPlaceholder(), drawDimLayer()
    ui/menu.ts                createTextButton(), createMenu() (keyboard + mouse)
    ui/card.ts                createCard(): the challenge / Lava Rush card layout
    render/, storage/         empty until later milestones
tests/core/                   Vitest unit tests for core/
tests/game/                   unit tests for pure game/ helpers (only files with no Phaser import)
tools/                        maze text -> JSON converter; the Python art pipeline later
private/                      git-ignored: never committed
```

## 6. Screens, flow and controls

| Scene | Screen | Leads to |
|---|---|---|
| Boot | "Press any key" (this first interaction unlocks audio) | Logo |
| Logo | SuryaGames logo, 2 s or Enter | Disclaimer |
| Disclaimer | disclaimer, Enter | Title |
| Title | New Game · Continue (greyed with no save) · Options · Exit | Intro / Options overlay / Thanks |
| Intro | intro video; hold Space ~1 s to skip | Maze 1 |
| Maze + Hud | a maze; the HUD is a parallel scene drawn on top | Verdict / Judgement / ChapterComplete / GameOver |
| Pause (overlay) | Resume (3-2-1 countdown) · Options · Quit to title; Esc resumes; hiding the tab pauses | Maze / Options / Title |
| Options (overlay) | Audio, Display, Gameplay, Accessibility, Data | back to Title or Pause |
| Verdict | after mazes 1–4: verdict line + hunter change only | next Maze |
| Judgement | after the Forge: five verdict chips (the Forge's revealed last), the mood bar fills, then laugh / "meh" / coin toss | ChallengeCard / LavaRushCard / CoinToss |
| CoinToss | eye sigil = challenge, flame sigil = Lava Rush | a card |
| ChallengeCard, LavaRushCard | name, one rule line, looping demo, Replay (R), Ready (Enter) | Maze 6 (final trial) |
| GameOver | BURNED or CAUGHT; Try again · Title; Esc = Title | Maze 1 / Title |
| ChapterComplete | steps against par for all 6 mazes | Title |
| Thanks | "Exit" in the browser (a page can't close its own tab) | Title |

**HUD:** hearts · MAZE n/6 and cave name · the Wyrm's eyes · hunters · steps · timer · mute.

**Controls:** arrows or WASD move · Enter confirm · Esc pause / back · R replay a demo · M mute
(in mazes, Milestone 0) · hold Space to skip the intro. The mouse works on every menu.

**Music rule:** one track at a time; the old one fades out over ~0.8 s, then the new one fades in
over ~1 s. Effects can play over music.

## 7. Data formats

**MazeDef** (`src/data/mazes/<id>.json`):
```
id, name, difficulty: "easy" | "medium" | "hard" | "final",
environmentId, timeLimitSec, baseEnemyCount,
grid: string[]          // one string per row: '#' wall  '.' floor  'S' start  'X' exit  'V' lava vent  '~' water
spawnSlots: { id, x, y }[]   // ordered; length = 2 × baseEnemyCount; the Wyrm's modifier takes the first N
```
- **Environment:** `id, name, palette, musicKey, ambienceKey, enemyTypeId`
- **EnemyType:** `id, name, spriteKey, wanderStepMs, chaseStartPct, chaseCapPct, chaseRampPerSec, detectRadius, shoutRadius, ability`
- **ChallengeDef:** `id, name, description, params, inMvp`
- **SaveData** (in `localStorage`, behind the storage adapter):
  `version, chapterReached, chaptersCompleted[], introSeen, settings`.
  Progress is saved per chapter, so death means a new run of that chapter.

**The 8 caves, one enemy type each:** 1 Mossy Entrance: Cave Bat · 2 Fungal Grotto: Spore
Crawler · 3 Bone Hollow: Skeleton Rat · 4 Crystal Veins: Shard Golem · 5 Flooded Tunnels: Cave
Eel · 6 Kobold Mines: Kobold Miner · 7 Obsidian Forge: Fire Imp · 8 Wyrm's Antechamber: Drake
Hatchling.

## 8. Debug keys

Dev-only shortcuts that fake outcomes so every screen can be reached before the real rules exist.
They work **only when `import.meta.env.DEV` is true** (`npm run dev`). In a production build
(`npm run build`, GitHub Pages) Vite replaces that with `false`, `onDebugKey()` returns at once,
and the code is dropped from the bundle, so players can't skip mazes. Implemented in
`src/game/input/debugKeys.ts`; on-screen hints are green `[DEV]` text.

| Screen | Key | Effect |
|---|---|---|
| Maze | 1 | clear the maze (mazes 1–4 -> Verdict, 5 -> Judgement, 6 -> Chapter 1 complete) |
| Maze | 2 | die: BURNED |
| Maze | 3 | die: CAUGHT |
| Judgement | 1 / 2 / 3 | impressed (challenge card) / bored (Lava Rush card) / coin toss |
| CoinToss | 1 / 2 | eye sigil (challenge card) / flame sigil (Lava Rush card) |

Remove each one when the real rule replaces it (Maze in Milestone 1–2, Judgement and CoinToss in
Milestone 4).

## 9. Game rules (test every rule that can be tested)

**Run structure:** mazes 1–4 are random (2 Easy + 2 Medium from 6 caves), then **maze 5: the
Obsidian Forge** (Hard, always), then **the Wyrm's judgement**, then **the final trial: the
Wyrm's Antechamber** (always), set up as either a challenge or Lava Rush. No maze repeats within a
run. Clearing the final trial shows **Chapter 1 complete**.

**Movement:**
- One tile at a time in 4 directions (arrows or WASD), in real time.
- Holding a key repeats the move after a short cooldown.
- Only **one queued input**, so inputs can't skip tiles. Walls block.
- Step time is a tunable constant; start at about **140 ms per tile**.

**Hearts and death:**
- 3 hearts. Touching an enemy costs 1 heart and sends the player back to the maze entry with
  **1.5 s of invulnerability**. The timer keeps running.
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
  of ~90%, which varies by type. The danger comes from dead ends, pincers and groups, not speed.
- If the player is out of range for ~3 s, chasers search the last-seen tile, then go back to
  wandering.
- Enemies flee lava and **burn if it reaches them**. Nothing ever stands on lava.

**Timer and lava:** when the timer reaches 0, lava vents (`V` tiles) open and lava **spreads one
tile at a time** by flood fill.
- Fairness rule: `timeLimit ≥ 1.5 × par × stepTime + 3 s per active enemy`.

**Scoring a maze:**
- `shortestPath` = BFS from S to X. Walls block; vents count as floor; enemies are ignored.
- `par = shortestPath + ceil(0.2 × shortestPath)`.

**The Wyrm's verdict after each maze** (check the rows top to bottom; the first match wins):

| Steps taken | Verdict (hunters in the next maze) |
|---|---|
| `steps == shortest` | +3 |
| `steps <= shortest + max(1, floor(0.05 × shortest))` | +2 |
| `steps < par` | +1 |
| `steps <= 1.5 × par` | 0 |
| otherwise | −1 |

- Every maze has `shortestPath >= 20` (checked by the validator), so all five rows can be reached
  and never overlap. Example, shortest 20: par 24; +3 at 20, +2 at 21, +1 at 22–23, 0 at 24–36,
  −1 at 37 or more.
- The modifier accumulates across mazes and is clamped:
  `activeEnemies = clamp(base + modifier, 1, 2 × base)`.
- Between mazes 1–4 the player sees only the verdict line and the hunter change (Verdict screen).
- **Maze 5 (the Forge) gets no Verdict screen.** Its verdict appears inside the Judgement as the
  fifth chip, revealed last, and then the mood bar fills. The Forge's verdict still changes the
  hunter count for the final trial when the trial is a challenge.
- Steps against par for every maze are revealed only on the end screen.

**The Wyrm's mood and judgement:**
- The five verdicts add up to a mood score (−5 to +15).
- **≥ +8:** impressed. The Wyrm laughs and sets a random MVP challenge.
- **≤ −3:** bored. The Wyrm goes "meh", and the trial is **Lava Rush**.
- **Otherwise:** coin toss. The eyes stare while a coin spins; the eye sigil means a challenge, the
  flame sigil means Lava Rush.

**Cards:**
- A **challenge card** shows a name, one rule line, a looping demo, Replay (R) and Ready (Enter).
  Nothing starts until Ready.
- The **Lava Rush card** works the same way. After Ready: every enemy in the Antechamber burns
  away; a beam of light reveals the exit; a 5 s countdown runs while the player can already move;
  then every vent opens, tuned so the shortest path wins with about 10% of the time to spare.

**MVP challenges:**
- **The Gaze:** every ~10 s the eyes open wide for 2 s, with a 1 s warning. Moving while they're
  open alerts every enemy.
- **Lights Out:** wall torches go dark and view shrinks to about 4 tiles around the hero; the exit
  glow stays visible.
- **Sealed Gate:** 2–3 rune keys are placed at runtime on BFS-far tiles; par is recomputed through
  every key order.

**Validator:** every maze must pass in automated tests: the exit is reachable;
**`shortestPath >= 20`**; shortest path and par compute correctly; the timer is fair at the
maximum enemy count; the Antechamber is winnable under each MVP challenge and under Lava Rush.

### Decisions log

Rules settled after the original brief, with the date they were decided:

- **2026-12-19, Forge verdict:** no separate Verdict screen after maze 5; its verdict is the fifth
  chip inside the Judgement, revealed last, before the mood bar fills. It still changes the hunter
  count for a challenge final trial.
- **2026-12-19, steps after being caught:** they keep counting; the walk back is part of the cost.
- **2026-12-19, minimum maze length:** the validator requires `shortestPath >= 20`, so every
  verdict row stays distinct (with shorter paths the +2 row could reach par itself).

## 10. Art and audio

- Milestones 0–2 use placeholder art (coloured boxes, simple shapes). Real assets come from
  Suryansh's Python pipeline: 16×16 tile and sprite atlases per cave, 8 music tracks, ambience
  loops, ~54 sound effects (OGG + MP3), the intro video.
- The in-game hero is the 16×16 sprite; the 16×24 hero exists only in the intro video.
- Lighting is the mood: dark ambient, the hero's torch, glowing props and lava, bloom on emissive
  pixels. Sprites never drop below a minimum brightness, so enemies stay visible.
- **Licensing:** code is MIT (`LICENSE`). Art, music and sound in `public/assets/` are
  © Suryansh Bhatnagar, all rights reserved.

## 11. Non-goals (MVP)

Combat or attacks, items, the dragon fight · Chapters 2–5 · mobile touch controls and the APK ·
mid-chapter saves, leaderboards, accounts, any server · procedural mazes, the 30-maze pool · the
other 9 challenges and the other 5 enemy abilities.

## 12. Milestones (stop after each for confirmation)

| # | Milestone | Status |
|---|---|---|
| 0 | **Skeleton:** Vite + TS + Phaser 4, folder layout, every screen as a placeholder scene linked like the flow, Vitest sample test, ESLint, CLAUDE.md, README, GitHub Actions build + test + Pages deploy | Done (2026-12-19) |
| 1 | **Vertical slice:** one maze + loader, BFS shortest path and par with tests, movement with one queued input, one enemy type (wander, detect, shout, chase with ramp and cap, search, safe zone), timer, lava flood fill that kills everyone, hearts + respawn invulnerability, HUD with tracking eyes, placeholder boxes and beeps. **Gate:** playtest "is running and escaping fun?" | Not started |
| 2 | **Run loop:** 6-maze run with seeded order, verdicts + modifier + clamp + mood, Verdict / Game over / Chapter 1 complete screens, Pause and Options overlays | Not started |
| 3 | **Content:** all 8 mazes and 8 enemy types from data, the full validator as tests, real atlases and audio, music per cave with fades, ambience and effects | Not started |
| 4 | **The Wyrm's judgement:** Judgement screen, challenge cards with looping demos, The Gaze, Lights Out, Sealed Gate, Lava Rush with card, beam and countdown | Not started |
| 5 | **Polish:** boot sequence, title menu, Continue/New Game with chapter saves, all Options working, intro video with hold-Space skip, lighting and particles, comfort settings, tuning (run 10–14 min; most players finish in 1–2 attempts), 60 fps on an ordinary laptop, first load under 3 s | Not started |

After the first push, Suryansh must set **Settings → Pages → Source: GitHub Actions** once, or the
deploy job fails.
