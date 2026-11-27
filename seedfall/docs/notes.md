# Seedfall: notes

Original procedural FPS in one HTML file. Method reference: .kkrieger (96 KB). No runtime library, no assets.

## Game
- Descend through generated floors. Each floor: find the key, reach the exit pad, select 1 of 3 upgrades.
- Each 5th floor is a boss arena. The run has no end. The seed is in the URL hash (`#SEED`).
- Weapons: pistol, shotgun, pulse rifle, launcher. Enemies: crawler, gunner, drone, brute, boss.
- 4 themes (2 floors each): warm foundry, cold lab, green depths, red core.

## Source map (`src/`)
| File | Content |
|---|---|
| `main.js` | seed, input, pointer lock, screens, loop, dynamic resolution |
| `game.js` | player, collision, weapons, enemy AI, projectiles, pickups, doors, upgrades, draw calls |
| `level.js` | grid world (1 m cells: floor `F`, ceiling `C`, stairs `RR`/`RD`), generator, `fh`/`ch`, `canStep`, `flood`, themes |
| `mesh.js` | level mesh from the grid (walls, stairs, vertex AO) + decoration (pilasters, beams, door frames, pipes, screens, fixtures) |
| `render.js` | texture generation, shadow bake, light grid, instancing, particles, bloom chain, final pass |
| `models.js` | all models from 4 primitives (`P()` parts, packed part strings; encoder: `tools/modelgen.mjs`) |
| `fx.js` | particles, beams, decals, light flashes, debris |
| `audio.js` | WebAudio synth: 24 effects from a data table (`tools/audiosfx.mjs` writes it), generative music |
| `hud.js`, `shell.html` | HUD, minimap, screens, CSS |
| `debug.js` | `window.D` hooks, dev build only |
| `gl/*.glsl` | `mats` (20 procedural materials), `main` (shading), `final` (AO, air glow, tone map), `bloom`, `part`, `shadow` |

## Renderer
- Forward renderer, one draw for the level, instanced draws for 4 primitive meshes.
- Materials: one shader renders 20 layers (512 px) into 2 texture arrays at start: albedo+roughness, normal+emission+metal.
  UV = world position (dominant axis). Tangent frame from derivatives.
- Static lights (max 63): cube shadow maps baked at floor load into a 3x2 atlas layer for each light
  (depth texture array, hardware PCF). A light grid texture gives up to 8 light ids for each cell (flood fill from the light),
  so the fragment loop is short and light does not leak through walls.
- Dynamic lights: 8 uniforms, no shadow (muzzle flash, projectiles, explosions, pickups, head lamp).
- Post: 4x MSAA resolve, SSAO from depth, floor reflections (ray march in the depth buffer), analytic air glow for the
  8 nearest lights, 5-level bloom, ACES, vignette, grain. Particles are soft (depth fade).

## Size (release build)
| Stage | Bytes |
|---|---|
| JS after esbuild + terser | 80,296 |
| Plain HTML (JS + CSS + markup) | 83,865 |
| gzip -9 of the plain HTML (reference) | 36,745 |
| Shipped `index.html` (context-mixing packer, UTF-16) | 28,904 |

Run `node build.mjs --tune` when the source grows, then `node build.mjs`. `tools/size.mjs` shows the cost of each file.

## Tests
- `npm test`: 480 generated floors must be completable on foot; a seed must give the same floor.
- `node tools/play.mjs`: the bot (god mode) must reach floor 7 on each seed (includes the boss floor).
- `node tools/audiotest.mjs`: each effect and the music give sane output in headless Chrome.
- `node tools/smoke.mjs`: the packed `index.html` starts from `file://` and renders.
- Not testable here: frame rate on a real GPU, sound quality, mouse feel.

## Balance check
`D.bot(1)` (no god mode, perfect aim, no dodge, no health pickup on purpose) reaches floors 3-5.
