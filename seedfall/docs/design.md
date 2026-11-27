# Seedfall: a procedural FPS in one small HTML file

Status: draft, waiting for approval.
"Seedfall" is a working title. The owner can change it.

## 1. Intent

This project is a capability test. The owner wants to see what the model can
build with the demoscene method: the maximum number of features in the minimum
number of bytes. The first test is a first-person shooter. All content comes
from code. A link must be sufficient to play it.

The reference for the idea is .kkrieger (a 3D shooter in 96 KB). The reference
is for the method only. The game is an original design.

## 2. Goals

1. The shipped game is one self-contained `index.html`. It makes no network
   requests. It contains no stored assets.
2. The game is a full FPS with a win/lose loop, not a technical demo. Section 5
   lists the features.
3. Each feature uses the smallest sensible implementation.
4. Each build measures the file size (raw and gzip). The title screen shows the
   raw byte count.
5. The same seed gives the same levels. The seed is in the URL, so a player can
   share a run.
6. The game runs in current desktop Chrome, Edge, Firefox, and Safari.

Priority when goals conflict: (1) the game works and is fun, (2) the feature
list is complete, (3) the size is small.

Size target: 96 KB raw or less for `index.html`. This is a soft target. It is
the size of .kkrieger, which makes a clear comparison. The build does not fail
above the target. It reports the number.

## 3. Non-goals

- Touch controls, phones, and gamepads.
- Multiplayer, saved games, and online score tables.
- A hard byte limit.
- An executable-style packer (for example Roadroller). This is a possible later
  step, not part of this work.
- A settings menu. Two keys change the mouse sensitivity. One key mutes sound.
- Bloom and other full-screen post-process passes.

## 4. Anti-goals

These make the project a failure, even if the game runs:

- A copy of .kkrieger or of any other game: its name, levels, art, or look.
- A runtime library (three.js, Babylon, a physics engine, a sound library).
- Stored assets: image files, sound files, model files, or font files.
- A pretty engine with no game in it.

## 5. The game

### 5.1 Loop

1. Title screen. It shows the seed, the controls, and the byte count.
2. The player starts on floor 1 with a pistol.
3. The player finds the key, then the exit door.
4. Between floors, the player selects one of three random upgrades.
5. The next floor is larger and has more and stronger enemies.
6. Each fifth floor is a boss arena.
7. The descent has no end. Death shows the floor, the kills, the time, and the
   seed, with a "copy link" button.

### 5.2 Levels

- A seeded generator makes each floor on a grid: rooms and corridors.
- Rooms have different floor heights and ceiling heights. Stairs connect them.
  This is real 3D, not a flat maze.
- Sliding doors open when the player is near. The exit door stays locked until
  the player has the key.
- The generator puts the start, the key, and the exit far apart.
- Props: pillars, crates, light fixtures, and barrels that explode.
- Each floor gets a theme from the seed: a set of materials, a colour palette,
  and a light colour.
- Invariants: all rooms connect, and the player can always reach the key and
  the exit.

### 5.3 Player

- Move with WASD. Look with the mouse (pointer lock). Jump with Space.
- Fire with the left mouse button. Select a weapon with 1 to 4 or the wheel.
- Health and armor.
- `M` mutes sound. `[` and `]` change the mouse sensitivity. `Esc` pauses.

### 5.4 Weapons

| Weapon | Type | Note |
|---|---|---|
| Pistol | Hitscan | Ammunition has no limit |
| Shotgun | Hitscan, spread | Strong at short range |
| Pulse rifle | Fast projectiles | Projectiles give light |
| Launcher | Rocket, splash damage | Can hurt the player |

Each weapon has a view model made from primitives, with recoil and walk bob.
The player finds the three later weapons as pickups.

### 5.5 Enemies

| Enemy | Behaviour |
|---|---|
| Crawler | Fast, weak, melee attack |
| Gunner | Keeps its distance, fires slow projectiles |
| Drone | Flies, moves sideways, fires short bursts |
| Brute | Slow, strong, charges at the player |
| Boss | Each fifth floor. Large. Two attack patterns |

- Code builds each enemy from primitive parts. Code animates the parts.
- The seed changes colours and proportions for each floor.
- AI states: idle, alert, chase, attack. An enemy becomes alert when it sees
  the player or hears a shot.
- Enemies find the way to the player through doors and around walls.

### 5.6 Pickups and upgrades

- Pickups: health, armor, three ammunition types, three weapons, the key.
- Enemies sometimes drop health or ammunition.
- Upgrades (one of three between floors) come from a pool of approximately
  eight. Examples: maximum health, damage, fire rate, move speed, ammunition
  capacity, health on kill, splash radius, armor regeneration.

### 5.7 Graphics

- WebGL2. The project has its own small renderer.
- Shader code makes all textures when the game starts. Each material has a
  colour map and a normal map. Six to eight materials (for example brick,
  stone, metal panel, tile, concrete, grate).
- Static light from the light fixtures. Static light must not go through
  walls.
- Dynamic point lights with normal mapping: muzzle flash, projectiles,
  explosions, pickups.
- Distance fog.
- Particles: sparks, enemy debris, smoke, explosions.
- Screen effects: damage flash, pickup flash, screen shake.

### 5.8 Sound

- WebAudio makes all sound. No samples.
- Effects: each weapon, hits, enemy alert and death, pickups, doors, steps,
  explosions.
- Music: a seeded step sequencer (bass, lead, drums). Each floor has its own
  pattern. The music becomes more intense when enemies are alert.

### 5.9 HUD and screens

- HUD: health, armor, ammunition, weapon, floor number, key indicator,
  crosshair, minimap of explored cells, damage direction indicator, short
  messages.
- Screens: title, pause, upgrade selection, death.
- The HUD uses HTML and CSS above the canvas. This costs few bytes.

### 5.10 Seed

- The URL hash holds the seed: `index.html#<seed>`.
- If the hash is empty, the game makes a random seed and writes it to the
  hash.
- The layout of floor N depends only on the seed and N.
- Combat (enemy decisions, spread, drops) does not have to be deterministic.

## 6. Approaches

| | Approach | Trade-off |
|---|---|---|
| A | WebGL2 written by hand, no library | Most features for each byte. Most work. |
| B | Ray marching: one shader draws the world from math functions | Very small, good light. Slow on weak GPUs. Many enemies and effects are difficult. |
| C | A 3D library (three.js) | Fastest to build. The library adds approximately 600 KB, which cancels the method. |
| D | 2.5D ray caster on a 2D canvas | Smallest. Flat levels. A weak capability test. |

Selected: **A**. The owner gave the technical decisions to the model. The model
selected A because it is the only approach that gives a full game at a small
size.

## 7. Technical decisions

All items in this section are the model's decisions, not the owner's.

- Language: plain JavaScript (ES modules) and GLSL ES 3.00. No TypeScript.
- Source: readable modules in `src/`.
- Build: `node build.mjs`. It bundles and minifies the source with esbuild,
  minifies the shaders, and puts all code into one `index.html` at the
  repository root. It prints the raw size and the gzip size. It writes the raw
  size into the title screen.
- Dependencies: esbuild for the build. Tools for tests. Nothing at runtime.
- Tests for logic: Node's built-in test runner. Subjects: the random number
  generator, the level invariants of section 5.2, seed determinism, collision,
  and enemy path finding.
- Test for the built file: headless Chrome loads `index.html`, starts a run
  with a fixed seed, and checks that there are no console errors and that the
  image is not empty.
- Hosting: GitHub Pages from the `main` branch, repository root. The built
  `index.html` is committed.
- Publishing (create the GitHub repository, push, enable Pages) is the last
  step. It needs the owner's permission, a repository name, and the visibility
  setting.

## 8. Success criteria

1. `index.html` opens from a local file and from GitHub Pages. The browser
   makes no other requests.
2. All features of section 5 are in the game.
3. Two loads with the same seed give the same floor layouts.
4. The logic tests and the headless test pass.
5. The build reports the size. The title screen shows it.
6. Target frame rate: 60 frames each second at 1080p on an integrated GPU.
   Headless Chrome cannot prove this. The owner checks it on a real machine.

## 9. Build order

Each stage ends with a game that runs.

1. Skeleton: build script, renderer, generated floor, movement, collision.
2. Combat: weapons, enemies, AI, damage, death.
3. Content: materials, themes, props, lights, particles.
4. Sound and music.
5. HUD, screens, pickups, upgrades, floors, boss.
6. Size pass, then publishing.

## 10. Left to the builder

- The split into modules.
- The algorithms (level generation, light, collision, path finding).
- All numbers: damage, speed, health, counts, level size.
- The exact look of materials, enemies, weapons, and effects.
- The music patterns and the sound design.
- The tool that drives headless Chrome.
