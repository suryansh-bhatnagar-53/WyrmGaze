# WyrmGaze: Rise of the Slayer

> Escape the dragon's maze. The Wyrm is watching, and it adapts to how well you play.

![Status](https://img.shields.io/badge/status-in%20development-orange)
![Phaser 4](https://img.shields.io/badge/Phaser-4-8a2be2)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Platform](https://img.shields.io/badge/platform-browser-2ea44f)

### Concept shots

| | |
|---|---|
| ![The hunt](docs/screenshots/WyrmGaze_1_the_hunt.png) | ![The lava](docs/screenshots/WyrmGaze_2_the_lava.png) |
| ![Lights Out](docs/screenshots/WyrmGaze_3_lights_out.png) | ![The Wyrm's judgement](docs/screenshots/WyrmGaze_4_the_judgement.png) |

*Concept renders made with the game's art pipeline. Real screenshots will replace them as milestones land.*

**WyrmGaze** is a top-down, grid-based maze action game for the browser, drawn in pixel art. A broke adventurer goes hunting a thousand-year-old dragon for a princess's hand and a crown. He falls through the floor of its cave into a dungeon of mazes, and two crimson eyes follow his every step.

Each maze is scored against its **BFS shortest path**. Escape efficiently and the Wyrm grows interested and sends more hunters. Struggle and it eases off. When the clock runs out, **lava floods the maze tile by tile**, and it burns everything it touches, enemies included.

This repository holds **Chapter 1: Humble Beginnings**, the first of five planned chapters.

---

## How a run works

1. **Four random mazes:** 2 easy and 2 medium, picked from 6 caves, each with its own enemy, music and ambience.
2. **The Obsidian Forge:** the hard maze, always fifth.
3. **The Wyrm's judgement:** your five verdicts add up to its mood.
   - **Impressed:** it laughs and sets you a challenge.
   - **Bored:** it goes "meh" and starts a **Lava Rush**.
   - **In between:** it stares into your soul and flips a coin.
4. **The final trial, the Wyrm's Antechamber:** under the challenge or the Lava Rush it chose.
5. **Chapter 1 complete:** your steps against par for every maze are finally revealed.

Lose all 3 hearts or touch lava, and the run ends. The next run picks fresh mazes.

## Planned features (Chapter 1)

- **Tile-by-tile real-time movement** with one queued input, so no tile is ever skipped.
- **Enemies that roam the whole dungeon,** spot you, and **shout to call nearby hunters**, Pac-Man style. Chases are always escapable: hunters top out below your speed.
- **A lava clock:** vents open when time runs out and lava spreads by flood fill.
- **The Wyrm's eyes** in the HUD always track you; its verdict after each maze changes the hunter count.
- **Three challenges for the final trial,** each introduced with a demo card:
  - **The Gaze:** red light, green light with the Wyrm's eyes
  - **Lights Out:** only your torch lights the way
  - **Sealed Gate:** collect rune keys before the exit opens
- **8 caves:** Mossy Entrance, Fungal Grotto, Bone Hollow, Crystal Veins, Flooded Tunnels, Kobold Mines, Obsidian Forge and the Wyrm's Antechamber.
- **A pixel-art intro cutscene** across nine maps. Hold Space to skip it.
- **Chapter saves, options and comfort settings,** including reduce screen shake and reduce flashes.

## What's under the hood

This project is built to show real algorithms, not just to look good:

| System | Technique |
|---|---|
| Maze scoring | **Breadth-first search** for the shortest path; par = shortest + 20% |
| Hunters | BFS wandering, line-of-sight-free detection by BFS distance, shout propagation, speed ramp with a cap, search state |
| Lava | **Flood fill**, one tile per tick |
| The Wyrm | Adaptive difficulty: per-maze verdicts, a clamped hunter modifier and a cumulative mood score |
| Simulation | **Fixed 60 Hz time step** with **seeded randomness**, so the same seed and inputs always replay the same run |
| Fairness | An automated **maze validator** proves every maze is reachable, has a fair timer and stays winnable under every challenge |

The game rules live in plain TypeScript with no engine code, so they are unit-tested directly. Phaser only draws, plays sound and reads input.

```
 keyboard ──► actions ──► core/  (pure TypeScript rules, 60 Hz) ──► state ──► game/  (Phaser: draw + sound)
                            ▲
                 data/  (JSON mazes, caves, enemies, challenges)

 tests/ ──► core/ + the maze validator
```

## Tech stack

| Part | Choice |
|---|---|
| Language | TypeScript (strict) |
| Game framework | Phaser 4 |
| Build tool | Vite |
| Tests | Vitest |
| Hosting | GitHub Pages (playtest builds), itch.io (release) |

There is no backend and no database. Progress and settings are saved in the browser.

## Project structure

```
wyrmgaze/
  src/core/        game rules only: grid, BFS, movement, enemies, lava, timer, verdicts, challenges
  src/game/        Phaser scenes, rendering, HUD, audio, input, saving
  src/data/        mazes (text grids in JSON), caves, enemy types, challenges
  public/assets/   sprite atlases, music and sound effects, intro video
  tools/           asset pipeline and maze converter
  tests/           unit tests for core/ and the maze validator
```

## Getting started

You need a current LTS release of [Node.js](https://nodejs.org/).

```bash
git clone https://github.com/suryansh-bhatnagar-53/wyrmgaze.git
cd wyrmgaze
npm install
npm run dev      # play at http://localhost:5173
npm test         # rules + maze validator
npm run build    # production build in dist/
```

## Controls

| Key | Action |
|---|---|
| Arrow keys / WASD | Move one tile |
| Enter | Confirm / Ready |
| Esc | Pause / back |
| R | Replay a challenge demo |
| M | Mute |
| Hold Space | Skip the intro |

## Roadmap

- [ ] **Milestone 0:** project skeleton, every screen as a placeholder, tests and auto-deploy
- [ ] **Milestone 1:** vertical slice: one maze, one enemy type, the lava clock. *Is running and escaping fun?*
- [ ] **Milestone 2:** the full 6-maze run, verdicts and the Wyrm's mood
- [ ] **Milestone 3:** all 8 caves and enemies, real art and audio, the full maze validator
- [ ] **Milestone 4:** the Wyrm's judgement: challenges, the coin toss and Lava Rush
- [ ] **Milestone 5:** polish: boot screens, title menu, saves, options, intro, tuning

**The saga:** 1 Humble Beginnings · 2 Wyrm's Trials · 3 Loyalty or Betrayal? · 4 Conflicts · 5 Happy Forever..?
Only Chapter 1 is in progress. An Android version is planned after the browser release.

## Art and audio

All pixel art, the intro cutscene, the original soundtrack (one track per cave) and the sound effects are generated by custom Python scripts written for this project. No third-party or copyrighted assets are used.

## Author

**Suryansh Bhatnagar** · [@suryansh-bhatnagar-53](https://github.com/suryansh-bhatnagar-53)

## License

To be added.
