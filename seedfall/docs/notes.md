# Seedfall: notes (version 2)

Original procedural FPS roguelite in one HTML file. No runtime library, no assets, no network. Method reference: .kkrieger (96 KB).

## Game
- A maintenance unit falls through a dead seed vault. 12 floors = 4 sectors x 3 floors: FOUNDRY, CRYO STACKS, OVERGROWTH, THE CORE.
  The third floor of each sector is a boss: OVERSEER, WARDEN, MATRIARCH, THE CORE. After floor 12: victory, then endless mode.
- Floor objectives: key, 3 power cells, or destroy the hives. Objective items are in arena rooms: the doors lock and waves teleport in.
- Weapons (right mouse = alt fire): sidearm (charged piercing shot), shotgun (double blast with push back), pulse rifle (plasma orb),
  launcher (proximity mine), lance (pierces, zoom), arc caster (chain lightning, shock nova). Grenades, melee, dash, slide, jump pads.
  Critical hit: top of the enemy, near its axis.
- 15 enemy types (see `ai.js` header): every attack has a telegraph (`e.k`). Elites: volatile, shielded, swift.
- Scrap from kills (combo multiplier), shops (repair, ammo, upgrade), chests, secret walls (material CRACK), upgrade caches.
  27 upgrades in 3 rarities; 3 choices after each floor; reroll for scrap.
- Hazards: sludge, pits, lasers, flame vents, barrels. The seed is in the URL hash. Daily seed, hard mode, records in localStorage.

## Source map (`src/`)
| File | Content |
|---|---|
| `main.js` | seed, input (keyboard, mouse, gamepad), pointer lock, screens, settings, loop, dynamic resolution |
| `hud.js`, `shell.html` | HUD, minimap, title, upgrade cards, pause, result screens, hints, CSS |
| `game.js` | state `G`, `pl`, `IN`; collision; `ray`; `damage`/`hurt`/`kill`/`explode`; arenas; doors; hazards; pickups; shops; exit; draw |
| `weap.js` | weapon table, fire and alt fire, grenades, melee, projectiles, mines, buddy drone, upgrade table and flow (`take`) |
| `ai.js` | enemy table `ET`, spawn, behaviour toolkit (`wind` telegraph, `nav`, `keep`, `leap`, `shoot`, `lob`...), bosses, hooks `hit`/`died`, draw |
| `level.js` | grid world (`F`, `C`, stairs `RR`/`RD`, flags `FL`), generator with room archetypes and encounter rules, themes, `fh`/`ch`, `canStep`, `flood` |
| `mesh.js` | level mesh from the grid + dressing (fixtures, ribs, pipes, railings, sky walls) |
| `render.js`, `gl/*.glsl` | materials (28 layers, `mats.glsl`), shadow bake, light grid, instancing, particles (7 modes), half-res AO + reflections, sky, bloom, auto exposure |
| `models.js` | enemy models from 4 primitives (`P`, `J`, `B`, packed strings: `tools/modelgen.mjs`) |
| `props.js` | view models with hands, pickups, props (packed strings: `tools/propgen.mjs`) |
| `fx.js` | particles, puffs, beams, lightning, rings, decals, flashes, debris from real model parts (`R.grab`/`R.put`) |
| `audio.js` | 56 synthesized effects (table from `tools/audiosfx.mjs`), generative music by sector and mode |
| `debug.js` | `window.D` hooks, bot, viewers, test fixtures (`D.mock`, `D.scene`); dev build only |

## Renderer
- Forward renderer. One draw for the level, instanced draws for 4 primitives, one instanced draw for particles.
- 28 procedural material layers (512 px) rendered at start into 2 texture arrays. World-space UV, tangent frame from derivatives,
  macro variation and grime in the main shader.
- Up to 63 static lights with baked cube shadow maps (3x2 atlas layer for each light) and a light grid texture (8 light ids for each cell).
  8 dynamic lights without shadows. Light shafts (`sh`), fan cookie (`fan`), alarm mode.
- Post: 4x MSAA, half-resolution AO + floor reflections with a depth-aware blur, sky backdrop on background pixels,
  5-level bloom, auto exposure, split-tone grade, ACES, vignette, grain. Level "grows in" at floor start.

## Size (release build)
| Stage | Bytes |
|---|---|
| Plain HTML (JS + CSS + markup) | PLAIN_BYTES |
| gzip -9 of the plain HTML (reference) | GZIP_BYTES |
| Shipped `index.html` (context-mixing packer, UTF-16) | SHIP_BYTES |

Version 1 was 28,904 bytes. The size limit is a discipline, not a goal: do not cut quality for it.
Run `node build.mjs --tune` (4-6 min) when the source changes much, then `node build.mjs`.

## Tests
- `npm test`: generated floors (40 seeds x 12 floors) can be completed on foot; arenas, secret rooms, pads, spawns are valid; determinism.
- `node tools/play.mjs --seeds a,b --to 13`: the god-mode bot plays to the victory state.
- `node tools/smoke.mjs`: the packed `index.html` starts from `file://` and http.
- `node tools/audiotest.mjs`: every effect and music mode is measured (duration, level, spectrum).
- Not testable here: frame rate on a real GPU, sound by ear, mouse feel.

## How version 2 was made
Lead: base with interfaces and stubs (`.work/SPEC.md`), then 8 Opus agents in parallel on separate files (world, renderer, materials,
enemy behaviour, enemy models, weapon/prop models, sound, interface) while the lead wrote the game core. Then: merge, 3 reviews by fresh
agents (visuals, gameplay with measurements, code), fixes, a polish round (look, models, interface, packer), and another review round.
