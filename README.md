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

Lose all 3 hearts or touch lava, and the run ends. The Game Over screen reveals your steps against par for every maze you got through, and the next run picks fresh mazes.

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
| Lava | **Flood fill**, one ring every 400 ms everywhere (Lava Rush too: its vents are placed by simulation for a 10% margin) |
| The Wyrm | Adaptive difficulty: per-maze verdicts, a clamped hunter modifier and a cumulative mood score |
| Simulation | **Fixed 60 Hz time step** with **seeded randomness**, so the same seed and inputs always replay the same run |
| Fairness | An automated **maze validator** proves every maze is reachable, has a fair timer and stays winnable under every challenge |
| Maze design | Each maze is measured as a graph (**loops = edges − nodes + 1**, dead-end lengths) and checked against its difficulty tier |
| Lighting | One **fragment shader** lights every pixel: baked light + the hero's torch and the hunters' own lights (with **raycast** soft shadows) + lava light, stepped with **ordered dithering** |
| Loading | Each maze's art and sound load while you play the one before, and the climb down the ladder between mazes doubles as the loading screen; the first screen needs about 460 KB |

The game rules live in plain TypeScript with no engine code, so they are unit-tested directly. Phaser only draws, plays sound and reads input.

```
 keyboard ──► actions ──► core/  (pure TypeScript rules, 60 Hz) ──► state ──► game/  (Phaser: draw + sound)
                            ▲
                 data/  (JSON mazes, caves, enemies, challenges)

 tests/ ──► core/ + the maze validator
```

The split is enforced, not just promised: the linter fails if any file in `core/` imports Phaser or calls `Math.random()`.

## How each system works

> Each system is marked with the milestone that builds it. Shortest path, hunters and lava are **built** (Milestone 1), and so are the run, the verdicts and the mood (Milestone 2), the eight caves with the maze validator (Milestone 3A), the real art, lighting and audio (Milestone 3B), and the whole of Milestone 4 (Lava Rush, the three challenges, the Judgement screen, the coin toss and the cards with their live demos); the hunters' special abilities are still **planned**. This section is updated as they land.

### Shortest path and par: breadth-first search *(built, Milestone 1)*

The maze is a grid of tiles. BFS starts at the entrance and spreads outwards like a ripple: first every tile 1 step away, then every tile 2 steps away, and so on. The first ring that touches the exit tells you the **shortest path**. Walls stop the ripple; lava vents count as floor; enemies are ignored.

**Par** is the shortest path plus 20%, rounded up: a 40-step maze has a par of 48. Both are computed when a maze loads and never typed by hand, so editing a maze can never leave a stale par behind. The first cave, Mossy Entrance, has a shortest path of 50 and a par of 60.

The same BFS does most of the game's thinking: one ripple from the hero each tick tells every hunter how far away the hero is and which way to step to chase.

### Hunters: wander, shout, chase, search *(built, Milestone 1)*

Each hunter is a small state machine:

```
 wander ──(hero within N steps)──► shout ──► chase ──(hero gone 2 s, or 8 s of chasing)──► search last-seen tile ──► wander
```

- **Wander:** pick a random tile, walk there by BFS, never turn straight back.
- **Detect:** distance is measured in BFS steps, not a straight line, so hunters can't sense you through walls.
- **Shout:** an "!" and an alert sound. Every hunter within about 8 tiles joins the chase. Those 8 tiles are also counted in BFS steps from the shouter, so the sound follows the corridors. Hunters that join don't shout again, so one shout can't wake the whole cave.
- **Chase:** starts at about 75% of your speed and ramps up to a cap of about 85%. One hunter can always be outrun; the danger is dead ends, pincers and packs.
- **Giving up:** a hunter that falls more than a few tiles behind for 2 s gives up, and no chase lasts more than 8 s. A hunter that ran out of breath can't spot you again for 3 s.
- **After a catch:** every hunter on your trail forgets you for 4 s and wanders off, away from the entrance, so one catch isn't followed straight away by the next.
- Hunters never enter the 3-tile safe zone around the entrance, and can't see you while you stand in it.

### The lava flood *(built, Milestone 1)*

When the clock hits zero, the vents open. Every 400 ms, each floor tile touching lava becomes lava: a **flood fill** that grows one ring at a time. Touching lava ends the run; hunters flee it and burn if it reaches them.

The exit never turns to lava, so a race to the exit can always be won. And if you reach the exit in the same instant a hunter touches you, you escape: ties go to the player.

If a hunter catches you after the lava has reached the entry, you come back on the nearest tile that isn't lava (another BFS). If there's none, the lava gets you.

To keep it fair, every maze must give at least `1.5 × par × step time + 3 s per hunter`, and the maze validator checks that automatically.

### The run *(built, Milestone 2)*

A run is one random seed. From it come the order of the six mazes (two easy, then two medium, then the Forge and the Antechamber), a seed for each maze's hunters, and the coin the Wyrm may flip later. The same seed always gives the same run. Since Milestone 3A the mazes come from all eight caves.

### The Wyrm's verdict and mood *(built, Milestone 2)*

After each maze, the Wyrm compares your steps with the shortest path:

| Your steps | Hunters next maze |
|---|---|
| exactly the shortest path | +3 |
| within about 5% of it (at least 2 steps) | +2 |
| under par | +1 |
| par to 1.5 × par | ±0 |
| worse than 1.5 × par | −1 |

Why "at least 2 steps"? Colour the maze like a chessboard: every step changes the colour under your feet, so you can finish in the shortest path, or 2 more, or 4 more, but never exactly 1 more. For the same reason every maze needs a shortest path of at least 21, or one of the verdicts could never be earned. A test checks every maze size from 21 to 200.

The changes add up across the run, but the hunter count always stays between 1 and twice the maze's base, and the Wyrm can't save up extra: once it's sending all it can, one bad maze brings the count straight down. In Mossy Entrance (2 hunters to start), +3, +3, −1 gives 4, 4, then 3 hunters. The screen between mazes shows the real change (and when every hunter is already after you, or there are none left to call back, the Wyrm taunts you instead of threatening), and then the next cave with its real hunter count ("Next: Bone Hollow · 4 hunters"). Harder caves start with more hunters, and that jump should never look like the Wyrm's doing.

The five verdicts also add up to the Wyrm's **mood** (−5 to +15): **+8 or more** and it sets a challenge, **−3 or less** and it starts a Lava Rush, anything in between and it flips a coin.

### Eight caves and the maze validator *(built, Milestone 3A)*

Every cave is a 29 × 15 text grid with its own kind of hunter. The tiers don't just make mazes longer; they change their shape. Think of a maze as a graph: every open tile is a dot, and neighbouring tiles are joined by a line. A maze with no loops is a tree, and every extra line closes one loop, so **loops = lines − dots + 1**. The validator counts the loops, measures every **dead end**, and checks both against the maze's tier:

- **Easy:** short, lots of loops, short dead ends. Hard to get cornered.
- **Medium:** longer, fewer ways round, and at least one long dead end: a wrong turn costs 20 steps or more.
- **Hard (the Obsidian Forge):** the longest maze, nearly a tree, with several long dead ends.
- **Final (the Wyrm's Antechamber):** medium length but open, because the Wyrm's trial brings the difficulty.

| Cave | Tier | Hunter | Hunters (most) | Shortest | Par | Time |
|---|---|---|---|---|---|---|
| Mossy Entrance | easy | Cave Bat | 2 (4) | 50 | 60 | 60 s |
| Fungal Grotto | easy | Spore Crawler | 2 (4) | 42 | 51 | 55 s |
| Bone Hollow | easy | Skeleton Rat | 2 (4) | 46 | 56 | 60 s |
| Crystal Veins | medium | Shard Golem | 3 (6) | 62 | 75 | 85 s |
| Flooded Tunnels | medium | Cave Eel | 3 (6) | 66 | 80 | 85 s |
| Kobold Mines | medium | Kobold Miner | 3 (6) | 66 | 80 | 85 s |
| Obsidian Forge | hard | Fire Imp | 3 (6) | 82 | 99 | 95 s |
| Wyrm's Antechamber | final | Drake Hatchling | 3 (6) | 58 | 70 | 80 s |

Each hunter type is the same state machine with different numbers: the Spore Crawler is slow but its alarm carries far, the Skeleton Rat wanders fast, the Shard Golem starts slow and keeps speeding up, and the Kobold Miner has the loudest shout of all. In **Flooded Tunnels** a river cuts the cave in two and every route has to cross it. The Cave Eels are amphibious: they live in and around the river, and they can see you and come after you anywhere, even on dry land. They're slower out of the water (three quarters of their speed), so the shore is where you outrun them, and once they lose you they slip back to the river.

The validator runs as a test on every maze file, and every rule has its own test that breaks a small maze on purpose to prove the rule fires. A maze must be 29 × 15 with no sealed-off pockets, have a shortest path of at least 21 with every verdict walkable, a fair timer at the most hunters the Wyrm can send, spawn points far from the entrance, and **no lava vent on any shortest route**: the lava should be a last chance to escape, not a wall dropped on the main road.

Time limits are the fair minimum × 2.4 for now, the same for every cave. That's a starting point; real tuning comes with fresh players in Milestone 5. The hunters' special abilities (the Golem's charge, the Eel's lunge, the Drake's fire breath) are still **planned**.

**The Forge opens up for extra hunters (after a playtest).** Play well and the Wyrm sends up to six hunters into the Obsidian Forge, its longest and most tree-like maze, which was close to impossible. Now, when it sends more than the Forge's usual three, it cools five of the lava pits in its walls to let them in, and those tiles become floor: new paths for the hero too, and a short "The pits have cooled. New paths are open." as the maze appears. The layout is picked as the Forge starts and stays for the whole maze, and the shortest path and par are measured on the layout you actually play (82 and 99 either way: the new paths are ways round, not shortcuts). The validator checks both layouts: the usual one must still fit the hard band, and the open one every other rule, without the band's loops and dead ends (it has 8 loops instead of 3, and its longest dead end is 12 steps instead of 22). Its art is the same picture with the five pits cooled: a small script of my own renders it, reusing the art pipeline with the usual layout's pits and props, and a test compares the two pictures pixel by pixel to make sure nothing moved anywhere else.

### Light and sound *(built, Milestone 3B)*

Every maze is fixed data, so its art is drawn once by a Python script, straight from the maze file, as four full-size images: the **colours**, the **baked light** (the cave's own glow, wall torches, mushrooms, crystals), the **glowing pixels**, and how much light each pixel **takes in** (wall tops take less, so they stay dark). Change a maze and one script redraws it.

In the game, a single **fragment shader** (a small program that runs on the graphics card, once per pixel) puts them together every frame:

```
light  = baked light + (torch + lava light) × takes in
level  = one of 7 steps per unit of light, chosen with a 4 × 4 dither pattern
colour = brighter of (colour × level, glowing pixel)
```

- **The torch** moves with the hero's hand. A wall casts a shadow: for each pixel, the shader walks a straight line back to the torch and checks whether it crosses a wall tile (a **raycast**).
- **The steps** are what make it look like pixel art: smooth light would look like a photo filter, so the light is rounded to a few levels, and a fixed **ordered-dither** pattern breaks up the edges between them.
- **Lava light** can come from a hundred tiles at once, too many to add up per pixel. But lava only ever grows, so each new tile's glow is worked out once, on the CPU, into a small grid that the graphics card smooths out. That work is spread over frames, about a millisecond of it per frame, so a big ring of lava never makes the game stutter.
- **Sprites** are tinted by the light where they stand, but never drop below 62% brightness: you must always be able to see the hunters. A soft **bloom** makes the glowing pixels shine.

Each cave has its own music and ambience, and footsteps that match its floor (water has its own splash). The rest of the sound follows the game: an alert when a hunter shouts, the last ten seconds ticking, the Wyrm's roar as the vents open, and the music speeding up into a "lava panic".

The first screen needs only the code, the sprites and a list of sounds, about **460 KB**. Each maze's art and sound load while you play the one before it, and only the files the game uses are published.

### Down the ladder *(built, between Milestones 3 and 4)*

Between mazes the hero climbs down a ladder in a torch-lit shaft: the wall scrolls up past him one rung every 0.3 s, the wall torches flicker, each rung creaks, and the next cave's name fades in ("MAZE 3/6, FLOODED TUNNELS"). Then the floor comes up, he lands, and the screen fades into the maze. It plays before every maze except the first one after the intro, which ends with the hero falling in.

The ladder is also the **loading screen**. It climbs for at least 1.2 seconds, and keeps climbing until the next maze's art has arrived; only then does the floor come up. A shaft can't end just anywhere: the floor piece has to join the wall where the bricks and torch light line up, and appear below the screen, not pop into view. Such a join comes past every 3.6 seconds, so the landing waits for the next one. With the maze already loaded the whole climb takes 5.7 seconds; Enter or Space skips straight to the fade once the maze is ready.

The whole timeline (climb, wait, approach, landing, fade, when a skip is allowed) is one small function of time with no engine code, so it is unit-tested like the game rules.

### Lava Rush *(built, Milestone 4)*

When the Wyrm is bored (or the coin shows the flame), the final trial is a race. The moment the Antechamber appears, every drake in it bursts into flame, and a beam of light falls on the exit. A second later a big 5-4-3-2-1 countdown starts, and then every vent opens at once. You can move from the very first moment.

How hard should that race be? The rule was: someone who starts walking when the countdown starts, and takes the shortest route, should reach the exit with about **10% of the walk to spare**. Rather than guess, a test plays it on the real rules: it walks both shortest routes, starting later and later after the countdown, and finds the latest start that still wins. With the lava spreading one ring every 500 ms, that is 0.78 s on an 8.1 s walk: 9.7%. Start 9% late and you make it; 11% late and you burn. (One vent sat right next to both shortest routes, so that single tile decided every race; it moved one tile over.)

The beam and the countdown are drawn from the game's own clock, not the screen's, so pausing pauses them too, and they are unit-tested like the rules.

**Study time (after the first playtest).** Watching the drakes burn and then racing at once left no time to find the way. Now, after the burn and the beam, you stand at the entry for up to 15 seconds with the lava clock stopped: the HUD says "MOVE WHEN READY" with the time left, and the vents glow faintly so you can see where the lava will come from. Your first step (or the end of the 15 seconds) starts the 5-4-3-2-1 countdown. Because the countdown starts when you move, the race is measured from your first step, and the 10% margin is unchanged. The trick in the code: the countdown is still the maze's own timer, held at 5 seconds while you study, so nothing in the tick order had to change. Tests check that a first step at any moment opens the vents exactly 5 seconds later, that no step opens them 15 + 5 seconds after the study starts, and that pausing freezes the study time.

**Every route must be winnable.** The Antechamber has two equally short routes, and the 10% margin had only ever been measured on the better one: the other, along a lower corridor, ran past two vents and burned even if you set off the moment the countdown started. Moving one of those vents was never enough (Claude chat checked this on the core rules), so both went, one new vent went in where it can't cut either route off, and a fourth went in a far corner, because the final maze must have four. With the lava back at the usual one ring every 400 ms, both routes now clear with 0.92 s to spare (11.3%). The validator now walks **every** shortest route and refuses the maze unless each one still clears when the hero sets off 10% of the walk late.

### The final trial's rules *(built, Milestone 4)*

The final trial plugs its rules into the maze through five small hooks: when the maze starts, when the hero starts a step, every tick, before each hunter decides, and whether the exit may open yet. The first four mazes and the Forge use none of them, and a test proves they still play exactly as before: 16 scripted runs were recorded before the hooks existed, and every tick of every run is compared against that recording.

### Challenges *(built, Milestone 4)*

When the Wyrm is impressed (or the coin shows the eye), it sets one of three challenges for the Antechamber. The hunters are the usual ones; the challenge changes how you have to play.

- **Sealed Gate.** The exit is sealed until you pick up two rune keys. Each rune is placed from the maze's seed, at least 12 steps from the start, the exit and the other rune. Because you have to walk further, your steps are judged against the shortest walk through both runes (in the better order), not the maze's own shortest path, and the timer is set from that walk by the same rule as every other maze. The runes must also add a fair detour: the walk through both has to be 20 to 60 steps longer than the maze's shortest path, so the gate never adds nothing (as it did on about 1 seed in 20 at first) and never triples the walk. Rather than throw runes down and retry until they fit, the game lists every pair that fits and the seed picks one: in the Antechamber that's 1,778 pairs, worked out in about 20 ms as the maze starts.
- **The Gaze.** The Wyrm's eyes are shut for 7 seconds, half open for a 1 second warning, then wide open for 2 seconds, and again every 10 seconds. Start a step while they are open and every hunter in the cave comes after you, once per opening. A step you started before they opened is safe, so the warning is really your cue to stop. The edge of the screen glows red while they are open and swells when you are seen.
- **Lights Out.** The cave's torches go out a moment after you arrive; only your own torch lights about four tiles around you, and the exit keeps a faint glow. Drakes outside your light aren't drawn at all, but you can hear the two nearest within 10 steps: their footsteps get louder as they get closer and come from their side.

**The hatchlings' reverence (after the first playtest).** The Antechamber's drake hatchlings worship the Wyrm, their living ancestor. When its eyes open, every hatchling finishes the step it's on, then stops and bows, even in the middle of a chase: while bowed, its clocks stop and it can't see or hear you. When the eyes shut, each one carries on exactly where it left off. But move while the eyes are open and that's disrespect: every hatchling rises (standing up takes a moment) and comes for you, though the eyes are still open. So the open eyes are a moment of calm if you stand still, and the worst moment to move. (The asset pack draws the bow in two frames, the head going down and then bowed, and the same first frame flashes by as a hatchling rises.)

Every one of them is tested on the real Antechamber: where the runes go and how the walk is measured, the exact tick the eyes open (and that the step in that very tick is safe), and who can be heard in the dark. How the screen fades, pulses and dims is also written as small pure functions, so it is tested too: for example, the red edge never jumps by more than a few percent between two frames, so it reads as a pulse, never a flash.

The maze validator also checks the Antechamber against every trial: someone who walks any shortest route clears Lava Rush even setting off 10% of the walk late after the countdown starts, clears The Gaze by standing still whenever the eyes are open (without ever being seen), and always has a fair pair of runes to fetch. A small **autopilot** does the walking: it presses the keys a player would press, so it obeys exactly the same movement rules.

### The Wyrm's judgement and the coin toss *(built, Milestone 4)*

After the Forge, the Wyrm weighs you. Your five verdicts appear one by one, the Forge's last after a pause (it's the one that can still change everything), and each moves a marker along the mood bar. The bar is split into bored, coin toss and impressed, and the marker stops plainly inside one. Then the Wyrm laughs, says "meh", or reaches for its coin.

The coin was tossed the moment the run began (it comes from the run's seed), so the coin toss screen only reveals it: a heartbeat, the Wyrm's huge eyes staring, then the coin flies up, spins and sways while the eyes follow it, and lands showing the eye (a challenge) or the flame (Lava Rush). Both screens are written as timelines of plain data, so when each chip, sound and coin face appears is unit-tested.

### The cards and their live demos *(built, Milestone 4)*

Before the final trial, a card names it, gives the Wyrm's words and one rule to remember, and shows a small **live demo**: a tiny 15 × 7 maze running the trial's real rules and real visuals, with the hero walked by the autopilot. In The Gaze's demo the hero freezes through the first opening, then moves in the second and the drakes charge; in Lights Out a drake steps out of the dark into the torch light; in Sealed Gate the hero fetches both runes and the seal breaks; in Lava Rush the hero outruns the lava. R replays it with sound; Enter starts the trial.

The Wyrm speaks differently depending on how it chose: "Ha! You walk well, little slayer. Now walk by my rules." when impressed, "You bore me. Outrun my fire, and be gone." when bored, and "The eye has it." or "The flame has it." after the coin.

Keeping a scripted hero safe in a maze that small was the hard part: even blind, wandering drakes kept bumping into it. So each demo keeps them away with the real rules instead (sleeping drakes, a wing they can only leave through the entrance's safe zone), and a test runs every demo to the end to check that it shows its rule and nobody gets caught.

### Saves and settings *(in progress, Milestone 5)*

The game keeps one small save in the browser: how far you've got (saved per chapter, so a death means a new run of that chapter), whether you've seen the intro, and your settings. Reading it can never crash the game: a missing, broken or older save simply starts fresh, and a setting that is missing or out of range falls back to its default. The save sits behind a tiny storage adapter, so the planned Android version can keep it its own way, and if the browser refuses to store anything (some private windows), the game still runs, it just doesn't remember. The volume sliders are shares of the game's own mix, so at 100% everything sounds exactly as before, and mute (M) now carries over to your next visit. The intro comes next.

All the text is now pixel-perfect bitmap fonts: "Wyrm 6", a tiny pixel font made for this game, for everything you read while playing, and Cinzel (open-source, its licence ships with the game) for titles and the title menu. Because Wyrm 6 isn't monospace, the end-of-run table is laid out column by column, and tests measure every line the game shows (HUD labels, the Wyrm's lines, the cards) in the real fonts to check it fits. If a font ever fails to download, the game draws a rough stand-in instead of stopping.

The game now opens like a finished one: the SURYABIT GAMES logo, its torch flickering in time with a match-strike sting, then a disclaimer (with a photosensitivity warning), then the title screen. There the Wyrm's eyes follow your mouse and blink every few seconds, over a looping video that only fades in once it can play smoothly; until then, or if it ever fails, a still poster stands in, so the screen is never empty. New Game asks before it replaces your progress, Continue starts a fresh run of your chapter down the ladder (greyed out when there's nothing to continue), and on later visits Enter skips straight past the logo and the disclaimer. A test reads every line of text in the game's code and checks that each character exists in the fonts, so nothing ever shows up as a missing glyph.

Every option now works, and each change is saved and takes effect the moment you make it: four volume sliders (with a tick per step, so you can hear the level), full screen, brightness, sharp or fill scaling, how fast the Wyrm's words type out, and the comfort settings. **Reduce screen shake** turns shaking off; **Reduce flashes** turns every flash into a soft fade, slows the coin toss so a sigil flashes at most three times a second (a test checks it), and dims the brightest glows; **visual sound cues** show where the hunters you can hear in Lights Out are, for anyone playing without sound. Every key can be changed: pick a key that another action uses and the two swap, Enter and Esc always keep working in menus so you can't lock yourself out, and the hints on screen always name the keys you chose. Building it turned up an old bug: a key pressed in the instant after closing Options could vanish, because Phaser resumes the screen underneath only on its next frame while keys arrive straight away. Options now hands control back immediately. The Credits page names the fonts' authors, and both it and the Thanks screen say who made the game.

The intro is in: the approved pixel-art cutscene (3:05 across nine maps) as a video of about 9 MB, streamed rather than downloaded first. New Game shows its poster with "Loading…" and starts it as soon as the browser says it can play through to the end. Its soundtrack is a separate track on the music channel, so the volume sliders and mute apply to it, and the screen shakes and flashes aren't baked into the video: they come as a list of cues the game plays itself, so Reduce screen shake and Reduce flashes apply to them too. Keeping the sound in step was the interesting part. A streamed video can stop to buffer and a soundtrack can't, so the video is the clock: every frame the game compares the two, and a soundtrack more than 0.2 s ahead waits while one that falls behind jumps forward. A test simulates a 2-second stall and checks they never drift further apart than that. Hold Space for a second to skip (a bar fills in the top corner, clear of the dialogue boxes), and if the video can't load, the game goes straight to the first maze.

The caves have their finished light now. Shadows are soft: a flame isn't a point, so the shader treats the torch as a tiny disc and works out how much of it each pixel can see. A shadow's edge is sharp next to the wall that casts it and softens further away, as real shadows do. To keep that cheap, each maze gets a map of how far every pixel is from the nearest wall, built once per maze, so each step along the ray is a single lookup. Every hunter carries a small light of its own (a kobold's headlamp, an imp's flame, an eel's glow) with the same soft shadows; in Lights Out they go out with the torches, so the drakes stay hidden. A faint vignette darkens the corners, and the Wyrm's eyes in the HUD get their glow. Each cave has its own particles: dust that only shows where the light catches it, fireflies, spores, crystal sparkles, drips and ripples, embers rising from the Forge's lava pits, and sparks, embers and smoke off any lava. A particle's position is a function of its age, so moving hundreds of them costs almost nothing and the same seed always gives the same particles. Every kind has a cap, and a test runs each cave for 12 seconds with lava everywhere to check the caps hold. I also tried a "screen" blend for the bloom instead of plain adding; on the same frame the two looked the same, so the simpler one stayed.

All that light used to cost one stutter as each maze appeared: its first frame took 20 to 80 ms instead of the usual 7. Part of it was the maze's own setup (the wall-distance map, the baked light, the particles), so that now happens during the climb down the ladder, a few milliseconds a frame, while the screen is only showing the shaft; the intro does the same for the first maze. But the bigger part turned out to be the graphics card compiling its shader programs the first time each one is used: about 60 ms for the maze's lighting shader alone. So behind "Press any key" the game now draws one of everything once, off screen, and the browser compiles them all there. Not all at once, though: asked for together they froze the prompt's first frame for 0.4 s, so they go a few at a time, each group once the last one is ready, and if you press a key before it's done it carries on behind the logo. The last of it was the maze making its own pieces (the sprites, the particles, the HUD, the music) all in its first frame. The ladder ends on black anyway, so the maze now builds them behind a black cover over two or three frames and only then shows. Across a whole run, no shader is compiled during play, and no frame from the end of the ladder into the maze takes more than about 9 ms.

Then I measured the rest of the polish goals. The Forge used to take one frame over 8 ms as its lava spread: each new lava tile's light comes from about 700 rays, and when that landed in the same frame as the spread itself, the frame ran long. A ray now looks up a tile only when it crosses into a new one, and the light is added in small pieces, at most 1 ms a frame. The whole game is a 1.7 MB JavaScript file, so before deciding anything I looked at what's inside it: 90% is Phaser, and about a quarter of that is parts the game never uses (physics, tilemaps, 3D), which only a custom Phaser build could drop. It didn't need one. A first visit downloads about 520 KB and shows "Press any key" in under 3 seconds on a simulated Fast 4G connection, after one fix: each glowing sprite sheet was fetching its base sheet's frame list a second time, seven extra requests. Every build now adds up the first load and fails if it goes over 600 KB. Across a whole run, no frame takes the game more than 16.7 ms (60 fps). The few frames the browser still drops come mostly at changes of screen, while it decodes an image or starts a video, with almost none of the game's own work in them. The brightness setting is a CSS filter on the canvas, and it made no difference you could measure from frame to frame; at 100% it's switched off entirely.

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
  tools/           asset pipeline (Python) and maze converter
  scripts/         build helpers: which files get published
  tests/           unit tests for core/, the maze validator and the asset pack
  .github/         the workflow that tests and deploys every push to main
  docs/            screenshots for this README
```

## Getting started

You need a current LTS release of [Node.js](https://nodejs.org/) (22.12 or newer).

```bash
git clone https://github.com/suryansh-bhatnagar-53/wyrmgaze.git
cd wyrmgaze
npm install
npm run dev      # play at http://localhost:5173
npm run check    # type-check + lint + tests
npm test         # rules + maze validator
npm run build    # production build in dist/
```

Every push to `main` is type-checked, linted, tested and deployed by GitHub Actions: **[play the latest build](https://suryansh-bhatnagar-53.github.io/WyrmGaze/)**.

In the dev server only, the number keys 1–3 clear a maze at once as a +3, 0 or −1 verdict, so a whole run can be tested in a minute, and 4 sets the maze timer to 5 seconds to test the lava. Add `?seed=123` to the address to replay a run, or `?trial=rush` (or `gaze`, `lights`, `gate`) to jump straight to that final trial. On the challenge card, 1–3 switch between The Gaze, Lights Out and Sealed Gate. After each attempt, the end screen shows a one-line playtest summary (result, hearts, time left, steps, seed, lava, and the verdict or mood), and C copies it. In a maze, the top right shows the slowest frame of the last two seconds. The deployed build doesn't have any of these.

## Controls

| Key | Action |
|---|---|
| Arrow keys / WASD | Move one tile |
| Enter | Confirm / Ready |
| Esc | Pause / back |
| R | Replay a challenge demo |
| M | Mute |
| Hold Space | Skip the intro |
| Enter / Space | Skip the ladder between mazes (once the next maze has loaded) |
| Mouse | Click any menu item |

These are the defaults: every key can be changed in Options → Controls.

## Roadmap

- [x] **Milestone 0:** project skeleton, every screen as a placeholder, tests and auto-deploy
- [x] **Milestone 1:** vertical slice: one maze, one enemy type, the lava clock. *Is running and escaping fun?*
- [x] **Milestone 2:** the full 6-maze run, verdicts and the Wyrm's mood
- [x] **Milestone 3:** all 8 caves and enemies, real art and audio, the full maze validator
  - [x] **3A:** all 8 caves and enemy types, water, the full maze validator (placeholder art)
  - [x] **3B:** real art and audio: the lit mazes, sprites, music, ambience and sound effects
- [x] **Milestone 4:** the Wyrm's judgement: challenges, the coin toss and Lava Rush
- [ ] **Milestone 5:** polish: boot screens, title menu, saves, options, intro, tuning

**The saga:** 1 Humble Beginnings · 2 Wyrm's Trials · 3 Loyalty or Betrayal? · 4 Conflicts · 5 Happy Forever..?
Only Chapter 1 is in progress. An Android version is planned after the browser release.

## Art and audio

All pixel art, the intro cutscene, the original soundtrack (one track per cave) and the sound effects are generated by custom Python scripts written for this project. No third-party or copyrighted assets are used, apart from two open-source fonts: Cinzel and New Rocker (SIL Open Font License 1.1).

The scripts are in `tools/`. The maze backgrounds are rendered from the maze files themselves (`tools/art/render_mazes.py`), so the art always matches the mazes the game plays.

## Author

**Suryansh Bhatnagar** · [@suryansh-bhatnagar-53](https://github.com/suryansh-bhatnagar-53)

## License

The source code is released under the [MIT License](LICENSE).

The art, music and sound in `public/assets/` are © Suryansh Bhatnagar, all rights reserved.
