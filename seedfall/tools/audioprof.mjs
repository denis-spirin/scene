// Profiling helper: times audioInit and each buffer synthesis in Chrome.
//   node tools/audioprof.mjs [page.html]   (default: a bare page with tools' bundle /tmp/audio_a.js)
// TT: ms between buffers; entry 0 = reverb, then sound ids from the last down to 0.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const page = process.argv[2] || '/tmp/prof.html';
if (!process.argv[2]) fs.writeFileSync(page, `<!doctype html><script src="audio_a.js"></script>`);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage();
if (process.argv[3]) p.on('console', m => console.log(m.text()));
await p.goto('file://' + page);
console.log(await p.evaluate(async () => {
  const cb = AudioContext.prototype.createBuffer; const TT = []; let last = performance.now();
  AudioContext.prototype.createBuffer = function (...a) { const n = performance.now(); TT.push(+(n - last).toFixed(1)); last = n; return cb.apply(this, a); };
  let t0 = last = performance.now(); A.audioInit(); const ti = performance.now() - t0;
  await new Promise(r => setTimeout(r, 2000));
  return { ti, TT: TT.join(' ') };
}));
await b.close();
