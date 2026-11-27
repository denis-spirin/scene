// Integration test: a bot plays the dev build (god mode) through the floors, for several seeds.
// It proves the full loop: movement, doors, key, exit, upgrade screen, next floor, boss floor.
//   node tools/play.mjs [--seeds a,b,c] [--to 7]     (--to 13 = the full run to the victory state)
// Exit code 1 if a run does not reach the target floor or the page logs an error.
import { chromium } from 'playwright-core';
import path from 'node:path';

const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
const seeds = opt('seeds', 'alpha,beta,gamma').split(','), to = +opt('to', 7);
const b = await chromium.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
let bad = 0;
for (const seed of seeds) {
  const p = await b.newPage({ viewport: { width: 320, height: 180 } });
  p.on('console', (m) => { if (m.type() === 'error') { bad++; console.log(`[${seed}] ${m.text()}`); } });
  p.on('pageerror', (e) => { bad++; console.log(`[${seed}] ${e.stack || e.message}`); });
  await p.goto('file://' + path.resolve('dev.html') + '#' + seed);
  await p.waitForFunction(() => window.D && window.D.ready, null, { timeout: 60000 });
  const r = await p.evaluate((to) => { D.start(); D.bot(2); return D.run(to, 150000); }, to);
  const ok = r.floor >= to || r.st == 5;   // st 5 = victory after floor 12
  if (!ok) {
    bad++;
    // state for the diagnosis of a stuck bot
    console.log(JSON.stringify(await p.evaluate(() => { const b = D.G.boss, e = D.GM.exitP; return { state: D.state(), weapon: D.pl.w, ammo: D.pl.am, boss: b && { x: b.x, y: b.y, z: b.z, hp: b.hp, los: b.los }, exit: e && { x: e.x, y: e.y, z: e.z }, awake: D.GM.ents.filter((o) => o.st).map((o) => [o.tp, o.x | 0, o.y, o.z | 0, o.los]) }; })));
  }
  console.log(`${ok ? 'ok  ' : 'FAIL'} seed ${seed}: floor ${r.floor}, ${r.time} s game time, ${r.kills} kills, stuck ${r.stuck}`);
  await p.close();
}
await b.close();
process.exit(bad ? 1 : 0);
