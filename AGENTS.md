# AGENTS.md: size-coded games

Demoscene-style tests: max features, min bytes. One game = one folder = one self-contained `index.html`.

## Rules
- Work autonomously. No design-approval rounds. State key decisions in 1-2 lines, then build.
- Priority: (1) looks and plays great, (2) many features, (3) small size. Judge the result as a product.
- The size limit is a tool, not a goal: give each module a byte budget in agent briefs (it forces compact, general solutions),
  but never cut a feature or quality to hit the number.
- Install tools as needed. Use Opus subagents (`model: "opus"`) for parallel work, grunt work, judges.
- Git: one repo at this root, branch `main`, commit at each working milestone.
- Ask before publishing (GitHub repo name, visibility, Pages).
- Each game has its own name, fiction and look. In agent briefs, name reference games as the quality bar and say what to learn
  from them. Do not add "do not copy" warnings: they only make the agent timid.
- No runtime library, no stored assets, no network requests in the shipped file.
- Text from the URL must not reach `innerHTML` unfiltered (seed: letters and digits only).

## Layout
```
<game>/index.html   shipped file (built, committed)
<game>/src/         ES modules, src/gl/*.glsl, shell.html (CSS + HUD markup)
<game>/build.mjs    bundle + minify + pack
<game>/tools/       shot.mjs play.mjs smoke.mjs demo.mjs demo-audio.mjs size.mjs pack.mjs cm.mjs tune.mjs minglsl.mjs modelgen.mjs propgen.mjs audio*.mjs
<game>/test/        node tests for pure logic
<game>/docs/        notes.md: architecture and size results
.work/              scratch copies for subagents, SPEC.md (interfaces), CRITIC-*.md (reviews) (git-ignored)
```

## Commands (in the game folder)
```
node build.mjs --dev      # dev.html: unminified, window.D debug hooks
node build.mjs            # + packed index.html, prints sizes
node build.mjs --tune     # search packer settings again (4-6 min); run when the source changed much, then build
node tools/shot.mjs --eval "JS using D" --out /tmp/x.png [--hash seed] [--size 960x540]
node tools/play.mjs [--seeds a,b] [--to 13]  # bot plays the floors (13 = to the victory state); exit 1 if it cannot
node tools/smoke.mjs      # packed release starts and renders
node tools/size.mjs       # minified bytes for each source file
node tools/audiotest.mjs  # effects and music give sane output
npm test                  # node --test test/*.test.mjs
node tools/demo.mjs --scout s8 --secs 110   # time line of floor 8 (one small picture each second) -> /tmp/demo/s8.scout.jpg
node tools/demo.mjs --all --gpu [--size 1920x1080] [--preview] [--keep]  # demo movie: all scenes of the storyboard, then join -> demo/seedfall-demo.mp4
```

## Packer (`tools/pack.mjs`, `tools/cm.mjs`)
- Shipped file = UTF-16LE with BOM: context-mixing data (about 15.95 bits in each code unit) + small decoder.
  The decoder writes back the original HTML with `document.write`. Works from `file://` and https.
- Seedfall v3: 187.6 KB plain HTML -> 84.8 KB gzip -> 62.1 KB packed. Unpack time about 0.6 s. (v1: 83.9 -> 36.7 -> 28.9 KB.)
- Never edit `index.html` by hand. The size text on the title screen is part of the packed data.
- Source-level byte tricks (shorter names, CSS on one line) save almost nothing after this packer.
  Spend effort on features, not on manual minification.

## Workflow
1. Build script + renderer + `tools/shot.mjs` first. Read the PNG to see the result.
2. `src/debug.js` (`window.D`, dev build only): camera teleport, material viewer, model viewer, fast sim step, bot.
3. Engine skeleton renders -> write interface stubs -> one subagent for each independent module.
4. Write game logic yourself in parallel.
5. Verify: node tests (generator), bot run (full loop), smoke test (packed file).
6. Size pass last: readable source first, minifier and packer do the size work.

## Large change (v2 method)
1. Lead writes `.work/SPEC.md`: file owners, data contracts, function signatures, ids, byte budgets.
2. Lead commits a base where every new interface exists as a stub (placeholder models, fallback sounds, inert pickups),
   so each private copy builds and the bot test passes from the first minute.
3. One agent for each file set, in parallel. The lead writes the core in the same time.
4. Merge one agent at a time: `cp` its files, apply its "changes for other owners", build, bot test, commit.
5. Fresh reviewers on the integrated build: visuals (screenshots), gameplay (measurements with scripted players), code (seams).
   Apply fixes, then a polish round with narrow briefs, then review again. Each round found real defects.

## Subagents
- Private copy for each: `cp -r` src, tools, build.mjs, package.json to `.work/<name>/`, symlink `node_modules`.
- One agent owns one file. Other changes go in its report.
- Brief must have: goal, fixed interface, art direction, exact build/screenshot commands, size budget
  (minified bytes), definition of done, report format.
- Tell visual agents to read and criticise their own screenshots.
- Merge with `cp`, then build, run `play.mjs`, look at screenshots.
- Machine: 4 cores, 6 GB. Tell agents: one headless browser at a time, 960x540 shots. 8 agents in parallel worked.
- Reviewer briefs: "do not edit", ask for ranked problems with file:line, numbers, and the cheapest high-value fixes.
- Agents report "changes needed in files I do not own" as code. Read these: they hold the integration work.

## Demo movie (`tools/demo.mjs`, `tools/demo-audio.mjs`)
- No GPU here, so no real-time capture. The page gets a virtual clock (rAF, timers, `performance.now`, seeded `Math.random`):
  one loop pass with dt = 1/60 s for each frame, then a screenshot. The result is exact 60 fps and repeatable.
- Sound: `audio.js` logs its calls in the dev build (`window.AL`); `demo-audio.mjs` replays the log through the real sound
  engine in an `OfflineAudioContext` (one render for the whole movie, so the music cross-fades at the cuts).
- The player is a bot with a spring on the aim, strafing and weapon rules. Scout a floor first, then set `until` and `dur`.
- GPU: `--gpu` runs Chrome with a window under `xvfb-run` with the Mesa D3D12 driver (`--use-angle=gl`, `GALLIUM_DRIVER=d3d12`):
  it uses the Windows GPU, 0.14 s for each 1920x1080 frame. Headless Chrome is software only (0.8 s for each 1280x720 frame).
  Never open the window on the owner's desktop (`DISPLAY=:0`).
- Preview first (`--preview`: small, same run), then the full render in the background.
- A shell loop `until ! pgrep -f "x"` matches its own command line and never ends. Wait on the task notification.

## Environment
- Chrome: `/usr/bin/google-chrome`, driven by `playwright-core`.
- WebGL2 in headless needs `--use-angle=swiftshader --enable-unsafe-swiftshader`. Software rendering:
  good for images, useless for frame rate. For the real GPU see "Demo movie" (`--gpu`); measured there at 1920x1080 with vsync off: about 2 ms between frames (floors 1, 8, 11).
- No pointer lock in headless. Drive the game through `window.D`.
- Read WebGL pixels only in a `requestAnimationFrame` callback of the same frame.
- `package.json` needs `"type": "module"`.
- WSL: Windows programs are not in `PATH`. Open a file in the Windows browser with
  `/mnt/c/Windows/explorer.exe "$(wslpath -w <file>)"` (exit code 1 is normal).

## Pitfalls
- GLSL minifier strips white space only: never `a - -b`; one line for each `#define`.
- Path finding and physics must agree (stairs entered from the side stopped the bot).
- Level generator: validate, retry, and test hundreds of seeds in node.
- Type tags with a shared prefix collide (`'exit'` matched `t[0] == 'e'`).
- After each generator or movement change, run `tools/play.mjs` on several seeds.
- A dynamic light near the camera must not go into a full-screen effect (air glow filled the screen).
- Smoke colour in linear space must be below 0.01, or it shows as grey fog in dark rooms.
- Flying enemies need the same wall-sliding movement and the same path field as ground enemies.
- A head lamp at the camera makes the weapon and near walls flat: keep it weak, light the weapon with a separate key light.
- Headless Chrome can drop the pointer lock and pause the game: the test bot must ignore that (`D.auto`).
- Ask a fresh subagent for a code review and a visual review before the end. Each found real defects.
- Field names collide between modules: `e.z` (position) was used as a size factor; `r.st` (arena state) was also a generator flag
  and stopped 39% of the arenas. Give shared objects one owner for each field name and list the names in the spec.
- Screenshots: the game runs on in real time after `--eval`. To capture a short effect, end the eval with `D.G.st = 4` (freeze).
- Test targets: use a static enemy type that is tall enough for the aim line, on a free line (`GM.ray` scan), not in a wall.
- The bot must ignore jump pads (it walks back onto them) and must target arena enemies and boss pylons.
- A hit flash that adds to the colour makes white blobs under fire: use a short glow.
- One fixed exposure cannot serve 4 sectors: use auto exposure plus a value for each theme.
- An effect light near the camera (muzzle star, key beam) blows out fast: test at 0.5 m.
