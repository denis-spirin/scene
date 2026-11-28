# Size-coded games

Demoscene-style tests: maximum features, minimum bytes. One game = one folder = one self-contained `index.html`.

## Seedfall

**Play: https://denis-spirin.github.io/scene/seedfall/**

An original procedural first-person shooter in one HTML file of 62,092 bytes. No runtime library, no stored assets,
no network requests: the levels, textures, models, sounds and music are all generated at start.

- 12 floors in 4 sectors, a boss at the end of each sector, then endless mode
- 8 floor plans with open yards, key doors, switches, ambushes and secrets; every seed gives a different vault
- 6 weapons with alt fire, grenades, melee, dash, slide; 19 enemy types; 27 upgrades; shops and chests
- WebGL2 renderer: procedural materials, baked shadows, sun, ambient occlusion, reflections, bloom

Needs a desktop browser with WebGL2, a keyboard and a mouse (or a gamepad). The seed is in the address after `#`.

Architecture and size results: [`seedfall/docs/notes.md`](seedfall/docs/notes.md). Build: `cd seedfall && npm i && node build.mjs`.
