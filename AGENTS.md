# AGENTS.md: size-coded games

Demoscene-style tests: max features, min bytes. One game = one folder = one self-contained `index.html`.

## Rules
- Work autonomously. No design-approval rounds. State key decisions in 1-2 lines, then build.
- Priority: (1) looks and plays great, (2) many features, (3) small size.
- Install tools as needed. Use Opus subagents (`model: "opus"`) for parallel work, grunt work, judges.
- Git: one repo at this root, branch `main`, commit at each working milestone.
- Ask before publishing (GitHub repo name, visibility, Pages).
- Original designs only. No copy of an existing game's name, levels, characters, or look.
- No runtime library, no stored assets, no network requests in the shipped file.
- Text from the URL must not reach `innerHTML` unfiltered (seed: letters and digits only).

## Layout
```
<game>/index.html   shipped file (built, committed)
<game>/src/         ES modules, src/gl/*.glsl, shell.html (CSS + HUD markup)
<game>/build.mjs    bundle + minify + pack
<game>/tools/       shot.mjs play.mjs smoke.mjs size.mjs pack.mjs minglsl.mjs
<game>/test/        node tests for pure logic
<game>/docs/        notes.md: architecture and size results
.work/              scratch copies for subagents (git-ignored)
```

## Commands (in the game folder)
```
node build.mjs --dev      # dev.html: unminified, window.D debug hooks
node build.mjs            # + packed index.html, prints sizes
node build.mjs --tune     # search packer settings again (about 1 min); run when the source grew, then build
node tools/shot.mjs --eval "JS using D" --out /tmp/x.png [--hash seed] [--size 960x540]
node tools/play.mjs [--seeds a,b] [--to 7]   # bot plays the floors; exit 1 if it cannot
node tools/smoke.mjs      # packed release starts and renders
node tools/size.mjs       # minified bytes for each source file
node tools/audiotest.mjs  # effects and music give sane output
npm test                  # node --test test/*.test.mjs
```

## Packer (`tools/pack.mjs`, `tools/cm.mjs`)
- Shipped file = UTF-16LE with BOM: context-mixing data (about 15.95 bits in each code unit) + small decoder.
  The decoder writes back the original HTML with `document.write`. Works from `file://` and https.
- Seedfall: 83.9 KB plain HTML -> 36.7 KB gzip -> 28.9 KB packed. Unpack time about 0.2 s.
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

## Subagents
- Private copy for each: `cp -r` src, tools, build.mjs, package.json to `.work/<name>/`, symlink `node_modules`.
- One agent owns one file. Other changes go in its report.
- Brief must have: goal, fixed interface, art direction, exact build/screenshot commands, size budget
  (minified bytes), definition of done, report format.
- Tell visual agents to read and criticise their own screenshots.
- Merge with `cp`, then build, run `play.mjs`, look at screenshots.

## Environment
- Chrome: `/usr/bin/google-chrome`, driven by `playwright-core`.
- WebGL2 in headless needs `--use-angle=swiftshader --enable-unsafe-swiftshader`. Software rendering:
  good for images, useless for frame rate. The owner checks frame rate on a real GPU.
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
