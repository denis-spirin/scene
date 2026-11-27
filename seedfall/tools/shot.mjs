// Headless screenshot and smoke tool.
//   node tools/shot.mjs [--file dev.html] [--hash seed] [--eval "js"] [--out /tmp/s.png]
//                       [--size 960x540] [--wait ms] [--frames n]
// --eval runs in the page after window.D.ready is true. It can be async and can use the D debug hooks.
// Exit code 1 if the page logs an error.
import { chromium } from 'playwright-core';
import path from 'node:path';

const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
const file = path.resolve(opt('file', 'dev.html'));
const [w, h] = opt('size', '960x540').split('x').map(Number);
const out = opt('out', '/tmp/shot.png');

const b = await chromium.launch({
  executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const p = await b.newPage({ viewport: { width: w, height: h } });
let bad = 0;
p.on('console', (m) => { const t = m.type(); if (t === 'error') bad++; console.log(`[${t}] ${m.text()}`); });
p.on('pageerror', (e) => { bad++; console.log('[pageerror] ' + (e.stack || e.message)); });
await p.goto('file://' + file + '#' + opt('hash', 'test'));
try {
  if (file.endsWith('dev.html')) await p.waitForFunction(() => window.D && window.D.ready, null, { timeout: 60000 });
  const ev = opt('eval');
  if (ev) { const r = await p.evaluate(`(async()=>{${ev}})()`); if (r !== undefined) console.log('eval =>', JSON.stringify(r)); }
  await p.waitForTimeout(+opt('wait', 300));
  if (file.endsWith('dev.html')) await p.evaluate((n) => window.D.frames(n), +opt('frames', 2));
  if (out !== 'none') await p.screenshot({ path: out });
} catch (e) { bad++; console.log('[tool] ' + e.message); }
await b.close();
process.exit(bad ? 1 : 0);
