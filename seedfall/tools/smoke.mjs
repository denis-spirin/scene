// Smoke test for the shipped file.
//   node tools/smoke.mjs [--file index.html] [--browser chromium|firefox|webkit] [--exe path]
// In node: decodes the file, and decodes it again with every Math.log/Math.exp result moved by
// +-1 ulp (other JS engines may use another libm; the output must not change).
// Opens the file from file:// in a headless browser (default: Chrome, like tools/shot.mjs) and checks:
// - no console errors or page errors
// - the DOM when the game script starts is the same as for the unpacked HTML (decoded in node)
// - the title screen appears, and the WebGL canvas shows a non-black image
// - after a click the game runs and the canvas is still non-black
// - the size shown on the title equals the real file size
// Then loads it once more over http with "Content-Type: text/html; charset=utf-8" (what GitHub
// Pages sends) and checks the title appears without errors.
// Prints the unpack time. Exit code 1 on failure.
import { chromium, firefox, webkit } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runDecoder } from './pack.mjs';

const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
const file = path.resolve(opt('file', 'index.html'));
const bytes = fs.readFileSync(file);
let fails = 0;
const fail = (m) => { fails++; console.log('FAIL ' + m); };
const ok = (m) => console.log('ok   ' + m);

// Decode the packed file in node to get the plain HTML (reference for the DOM check).
let plain = null;
if (bytes[0] == 0xff && bytes[1] == 0xfe) {
  const s = bytes.subarray(2).toString('utf16le');
  const m = /^<script>D='([^']*)';eval\(unescape\(escape\('([^']*)'\)/.exec(s);
  if (!m) fail('packed file layout not recognised');
  else {
    let dec = '';
    for (const c of m[2]) dec += String.fromCharCode(c.charCodeAt(0) >> 8, c.charCodeAt(0) & 255);
    plain = runDecoder(dec, m[1]);
    const f64 = new Float64Array(1), i64 = new BigInt64Array(f64.buffer);
    const ulp = (x) => { f64[0] = x; i64[0] += Math.random() < .5 ? 1n : -1n; return f64[0]; };
    const { log, exp } = Math;
    let same = 0;
    for (let i = 0; i < 3; i++) {
      Math.log = (x) => ulp(log(x)); Math.exp = (x) => ulp(exp(x));
      try { same += runDecoder(dec, m[1]) === plain; } finally { Math.log = log; Math.exp = exp; }
    }
    if (same == 3) ok('decode is exact with Math.log/exp moved by +-1 ulp (3 random trials)');
    else fail(`decode changes when Math.log/exp move by 1 ulp (${same}/3 exact)`);
  }
}

// Runs in the page before any page script: timestamps and a DOM snapshot when the game starts.
const init = () => {
  window.__t0 = performance.now();
  const w = Document.prototype.write;
  Document.prototype.write = function (s) { window.__tw = performance.now(); return w.call(this, s); };
  const g = Document.prototype.getElementById;
  Document.prototype.getElementById = function (i) {
    if (!window.__tg) {
      window.__tg = performance.now();
      window.__dom = { mode: document.compatMode, doctype: document.doctype && document.doctype.name, html: document.documentElement.outerHTML };
    }
    return g.call(this, i);
  };
};

// Copies the WebGL canvas in a rAF callback (after the game's draw in the same frame) and counts
// lit pixels. The game resizes the canvas (dynamic resolution) after drawing on some frames,
// which clears it, so the best of up to 5 frames is used.
const sample = async () => {
  const grab = () => new Promise((res) => requestAnimationFrame(() => {
    const c = document.getElementById('c'), d = document.createElement('canvas');
    d.width = 160; d.height = 90;
    const x = d.getContext('2d');
    x.drawImage(c, 0, 0, d.width, d.height);
    const p = x.getImageData(0, 0, d.width, d.height).data;
    let lit = 0, sum = 0;
    for (let i = 0; i < p.length; i += 4) { const l = p[i] + p[i + 1] + p[i + 2]; sum += l; if (l > 30) lit++; }
    res({ lit: lit / (p.length / 4), mean: sum / (p.length / 4) / 3 });
  }));
  let best = { lit: 0, mean: 0 };
  for (let i = 0; i < 5 && best.lit < .5; i++) { const s = await grab(); if (s.lit > best.lit) best = s; }
  return best;
};

const browser = opt('browser', 'chromium');
const b = await { chromium, firefox, webkit }[browser].launch({
  headless: true, executablePath: opt('exe', browser == 'chromium' ? '/usr/bin/google-chrome' : undefined),
  args: browser == 'chromium' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] : [],
});

async function open(f, url = 'file://' + f) {
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  p.errors = [];
  p.on('console', (m) => { if (m.type() === 'error') p.errors.push('[console] ' + m.text()); });
  p.on('pageerror', (e) => p.errors.push('[pageerror] ' + (e.stack || e.message)));
  await p.addInitScript(init);
  await p.goto(url + '#SMOKE');
  await p.waitForFunction(() => window.__tg, null, { timeout: 60000 });
  return p;
}

try {
  let ref = null;
  if (plain) {
    const tmp = path.join(os.tmpdir(), 'seedfall-smoke-plain.html');
    fs.writeFileSync(tmp, plain);
    const p = await open(tmp);
    ref = await p.evaluate(() => window.__dom);
    await p.close();
  }

  const p = await open(file);
  const t = await p.evaluate(() => ({ decode: window.__tw - window.__t0, game: window.__tg - window.__t0, dom: window.__dom, cs: document.characterSet }));
  console.log(`unpack: decode ${t.decode.toFixed(0)} ms, game script starts at ${t.game.toFixed(0)} ms (from document start, headless ${browser} ${b.version()})`);
  if (ref) {
    if (JSON.stringify(ref) === JSON.stringify(t.dom)) ok(`DOM at game start equals the unpacked page (${t.dom.mode}, ${t.cs})`);
    else fail('DOM at game start differs from the unpacked page');
  }

  await p.waitForSelector('#o h1', { timeout: 60000 });
  ok('title screen shown');
  await p.waitForTimeout(1500);
  let s = await p.evaluate(sample);
  if (s.lit > 0.05) ok(`title canvas renders (lit ${(s.lit * 100).toFixed(0)}%, mean ${s.mean.toFixed(0)})`);
  else fail(`title canvas is black (lit ${(s.lit * 100).toFixed(1)}%)`);

  const shown = await p.evaluate(() => document.querySelector('#o h1 + p span').textContent);
  const real = fs.statSync(file).size.toLocaleString('en-US');
  if (shown === real) ok(`size text ${shown} equals file size`);
  else fail(`size text ${shown} but file is ${real} bytes`);

  await p.mouse.click(480, 300);
  await p.waitForFunction(() => getComputedStyle(document.getElementById('h')).display !== 'none' && !document.getElementById('o').innerHTML, null, { timeout: 30000 });
  ok('game started after click');
  await p.waitForTimeout(3000);
  s = await p.evaluate(sample);
  if (s.lit > 0.05) ok(`game canvas renders (lit ${(s.lit * 100).toFixed(0)}%, mean ${s.mean.toFixed(0)})`);
  else fail(`game canvas is black (lit ${(s.lit * 100).toFixed(1)}%)`);

  for (const e of p.errors) fail(e);
  if (!p.errors.length) ok('no console or page errors');
  await p.close();

  const srv = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(bytes); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const h = await open(file, `http://127.0.0.1:${srv.address().port}/index.html`);
  await h.waitForSelector('#o h1', { timeout: 60000 });
  const hs = await h.evaluate(() => [document.characterSet, document.querySelector('#o h1 + p span').textContent]);
  if (hs[1] === real && !h.errors.length) ok(`http with charset=utf-8 header: title shown, decoded as ${hs[0]}`);
  else fail(`http: ${hs} ${h.errors}`);
  srv.close();
} catch (e) { fail('[tool] ' + e.message); }
await b.close();
console.log(fails ? `SMOKE FAILED (${fails})` : 'SMOKE OK');
process.exit(fails ? 1 : 0);
