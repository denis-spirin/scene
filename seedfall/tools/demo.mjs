// Records the demo movie: frame-exact video from the dev build with a virtual clock, and a log of the audio calls.
//   node tools/demo.mjs --seg name [--preview]   one segment -> /tmp/demo/name.mp4 + name.json (+ name.jpg contact sheet)
//   node tools/demo.mjs --all [--jobs 3]         every segment of the storyboard (child processes), then --join
//   node tools/demo.mjs --join                   segments + sound track (tools/demo-audio.mjs) -> demo/seedfall-demo.mp4
// The page never runs in real time: requestAnimationFrame, timers, performance.now and Math.random are replaced, and each
// movie frame is one loop pass with dt = 1/60 s followed by a screenshot. The same segment gives the same frames every time,
// so a fast --preview (small, 15 fps) shows what the full render will contain.
// The player is a bot (demoBot below) that follows the gates of the floor like tools/play.mjs, but aims with a spring,
// strafes, dashes and changes weapons like a person. It cannot die (the health stops at a floor value).
import { chromium } from 'playwright-core';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
const has = (k) => a.includes('--' + k);
const OUT = opt('dir', '/tmp/demo');
const FPS = 60;
fs.mkdirSync(OUT, { recursive: true });

// ---------- storyboard
// seed: URL hash. floor: floor to start on (0 = title screen). setup: JS run after the floor is loaded (D, G, pl, GM, L in scope).
// until: JS expression; the bot plays without rendering until it is true (max `pre` seconds). dur: seconds to record.
// each: JS run before each recorded frame (t = seconds in the segment). cap: [from, to, text] captions.
const ARM = (own, am) => `pl.own=[${own}];pl.am=[${am}];pl.gr=3;`;
const KIT = (f) => ARM(f < 3 ? [1, 1, f > 1 | 0, 0, 0, 0] : f < 6 ? [1, 1, 1, 1, 0, 0] : f < 9 ? [1, 1, 1, 1, 1, 0] : [1, 1, 1, 1, 1, 1], [0, 40, 240, 24, 20]) + 'pl.w=1;';
const HUNT = 'B.hunt=60;';
const END = `document.getElementById('o').hidden = true; const e = document.createElement('div'); document.body.append(e);
  e.style.cssText = 'position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#000a;color:#fff;font:600 2vw/2 system-ui,sans-serif;letter-spacing:.3em;text-align:center;z-index:98';
  e.innerHTML = '<div style="font-size:7vw;letter-spacing:.35em;line-height:1.3;margin-right:-.35em">SEEDFALL</div><div style="color:#ffa24a">ONE HTML FILE &middot; 62,092 BYTES &middot; NO ASSETS</div><div style="font-size:1.5vw;letter-spacing:.12em;text-transform:none;margin-top:2vw">denis-spirin.github.io/scene/seedfall</div>';`;
const ORBIT = (v) => `D.tp(L.sx, L.sy + 1.7, L.sz, L.syaw + .6 + t * ${v}, .05);`;
export const ORDER = ['title', 'fall', 'yard', 'descent', 'overseer', 'upgrade', 'cryo', 'warden', 'horde', 'matriarch', 'core', 'finale', 'end'];
export const SEGS = {
  test: { seed: 'alpha', floor: 1, setup: ARM([1, 1, 0, 0, 0, 0], [0, 30, 0, 0, 0]), until: 'vis() > 2', pre: 60, dur: 6 },
  title: { seed: 'alpha', floor: 0, dur: 4, each: ORBIT(.1), setup: `{ const o = document.getElementById('o'); o.innerHTML = o.innerHTML.replace('>dev<', '>62,092<'); }` },
  fall: { seed: 'alpha', floor: 1, setup: KIT(1) + HUNT, dur: 4.5, cap: [[1.5, 4.5, 'ONE HTML FILE  ·  62,092 BYTES']] },
  yard: { seed: 'alpha', floor: 1, setup: KIT(1) + HUNT, until: 'G.time >= 7.8', pre: 30, dur: 4.5 },
  descent: { seed: 'alpha', floor: 2, setup: KIT(2) + HUNT, until: 'G.time >= 59', pre: 90, dur: 7, cap: [[1, 6, 'LEVELS, TEXTURES, MODELS AND SOUND\nARE GENERATED AT START']] },
  overseer: { seed: 'alpha', floor: 3, setup: KIT(3) + HUNT, until: 'G.time >= 6', pre: 30, dur: 7, cap: [[1, 5, '4 BOSSES']] },
  upgrade: { seed: 'alpha', floor: 3, setup: KIT(3) + HUNT, until: '0', pre: 90, dur: 7.5, each: 'if (t > 2.8 && G.st == 2) { D.api.choose(D.api.getChoices()[1]); pl.own = [1, 1, 1, 1, 0, 0]; pl.am = [0, 40, 240, 24, 20]; }' },
  cryo: { seed: 'alpha', floor: 4, setup: KIT(4) + HUNT, until: 'G.time >= 8', pre: 30, dur: 10, cap: [[1, 6, '12 FLOORS  ·  4 SECTORS']] },
  warden: { seed: 'alpha', floor: 6, setup: KIT(6) + HUNT, until: 'G.time >= 12', pre: 40, dur: 6 },
  horde: { seed: 'alpha', floor: 8, setup: KIT(8) + HUNT, until: 'G.time >= 14', pre: 40, dur: 12, cap: [[1, 6, '19 ENEMY TYPES']] },
  matriarch: { seed: 'alpha', floor: 9, setup: KIT(9) + HUNT, until: 'G.time >= 15', pre: 40, dur: 6 },
  core: { seed: 'alpha', floor: 11, setup: KIT(11) + HUNT, until: 'G.time >= 6', pre: 30, dur: 9, cap: [[1, 6, '6 WEAPONS  ·  27 UPGRADES']] },
  finale: { seed: 'alpha', floor: 12, setup: KIT(12) + HUNT, until: 'G.time >= 20', pre: 60, dur: 8 },
  end: { seed: 'alpha', floor: 0, setup: END, dur: 5, each: ORBIT(.08) },
};

// ---------- page scripts
// Virtual clock. Runs before the page scripts.
function clock(seed) {
  let vt = 0, id = 0, raf = [];
  const T = new Map(), am = new Map();
  performance.now = () => vt;
  Date.now = () => 17e11 + vt;
  let s = seed >>> 0;
  Math.random = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  window.__rs = (v) => v === undefined ? s : (s = v);
  window.requestAnimationFrame = (f) => { raf.push(f); return ++id; };
  window.setTimeout = (f, d = 0, ...x) => { T.set(++id, { f, t: vt + d, x }); return id; };
  window.setInterval = (f, d = 0, ...x) => { T.set(++id, { f, t: vt + d, x, p: Math.max(1, d) }); return id; };
  window.clearTimeout = window.clearInterval = (i) => T.delete(i);
  // The sound engine gets a context that never renders: every call is logged (window.AL) and replayed offline later.
  window.AudioContext = class extends OfflineAudioContext { constructor() { super(2, 48000, 48000); } resume() { return Promise.resolve(); } };
  window.AL = [];
  // one step of the page: timers, then the frame callbacks, then the CSS animations follow the virtual time
  window.__tick = (dt) => {
    vt += dt;
    for (let n = 0; n < 1e4; n++) {
      let b = 0, bi;
      for (const [i, o] of T) if (o.t <= vt && (!b || o.t < b.t)) { b = o; bi = i; }
      if (!b) break;
      if (b.p) b.t += b.p; else T.delete(bi);
      b.f(...b.x);
    }
    const q = raf; raf = [];
    for (const f of q) f(vt);
    for (const an of document.getAnimations()) {
      if (!am.has(an)) am.set(an, vt - dt);
      const t = vt - am.get(an);
      if (t >= an.effect.getComputedTiming().endTime) an.finish(); else { an.pause(); an.currentTime = t; }
    }
  };
}

// The player bot. Runs after D.ready. D.B: settings that a segment can change.
function demoBot() {
  const { GM, AI, LV, G, pl } = D, { L, W, F, C, FL, RR, flood, canStep, DX, DZ } = LV, IN = GM.IN, N = W * W;
  const { sin, cos, atan2, hypot, abs, min, max, PI } = Math;
  const BD = new Int16Array(N), FD = new Int16Array(N);
  let rs = 99;
  const rnd = () => (rs = Math.imul(rs, 1664525) + 1013904223 >>> 0) / 4294967296;   // own generator: the bot does not disturb the game's
  const ang = (v) => atan2(sin(v), cos(v));
  const B = D.B = { on: 1, hp: 62, wl: 0, fire: 1, hunt: 0 };
  let goal = 0, bt = 0, tg = 0, lost = 0, yv = 0, pv = 0, sdir = 1, sT = 0, wT = 0, mvx = 0, mvz = 0, lx = 0, lz = 0, lt = 0, exact = 0,
    dashT = 2, grT = 3, altT = 1.5, altH = 0, fl = 0;
  const cell = (x, z) => (z | 0) * W + (x | 0);
  // can the bot stand at this point without a fall or a hazard
  const safe = (x, z) => { const i = cell(x, z); return F[i] < C[i] && !(FL[i] & 34) && abs(F[i] - LV.fh(pl.x, pl.z)) < .35 && BD[i] >= 0; };
  const walk = (i, n) => {
    for (let k = 0; k < n && BD[i] > 0; k++) {
      let b = BD[i], bj = -1;
      for (let q = 0; q < 4; q++) if (canStep(i, q)) { const j = i + DX[q] + DZ[q] * W; if (BD[j] >= 0 && BD[j] < b) { b = BD[j]; bj = j; } }
      if (bj < 0) break;
      i = bj;
    }
    return i;
  };
  // number of enemies that see the player
  window.vis = () => GM.ents.filter((e) => e.los && e.st && !e.im).length;
  D.pre = (dt) => {
    if (G.st != 1) return;
    if (!B.on) { for (const k in IN) IN[k] = 0; return; }
    L.pads.length = 0;
    G.god = pl.hp < B.hp | 0;                       // the bot takes damage, but it cannot die
    if (pl.hp < B.hp) pl.hp += 5 * dt;
    // ----- goal: the objective of the floor, or the nearest thing that opens the way (same rules as the test bot)
    if ((bt -= dt) < 0 || !goal) {
      bt = .4;
      flood(cell(pl.x, pl.z), FD);
      const at = (o) => FD[cell(o.x, o.z)], ok = (o) => o && at(o) >= 0;
      goal = G.ar && GM.ents.find((e) => e.ar) || (GM.exitOpen() ? GM.exitP : G.boss && G.boss.im && GM.ents.find((o) => o.tp == 14) || G.boss || GM.picks.find((p) => p.t == 'cell' || p.t == 'key' && !p.n) || GM.ents.find((e) => e.tp == 10) || GM.exitP);
      if (!ok(goal)) {
        const c = [...GM.picks.filter((p) => p.t == 'key' || p.tg), ...GM.objs.filter((o) => o.t == 'sw' && !o.o), ...(L.trg || []).filter((q) => !GM.fired[q.id])];
        for (const d of L.doors) if (d.lk > 3 && pl.keys >> d.lk - 3 & 1) for (const i of d.c) for (const j of [i + 1, i - 1, i + W, i - W]) if (FD[j] >= 0) c.push({ x: j % W + .5, z: (j / W | 0) + .5 });
        let b = 1e9;
        for (const o of c) if (ok(o) && at(o) < b) { b = at(o); goal = o; }
      }
      if (B.hunt && !(G.ar && goal.ar)) {
        // hunt: the nearest enemy that the bot can walk to comes before the objective
        let b = B.hunt;
        for (const o of GM.ents) if (!o.dm && !o.im && o.tp != 14 && ok(o) && at(o) < b) { b = at(o); goal = o; }
      }
      flood(cell(goal.x, goal.z), BD);
    }
    // ----- path direction
    const ci = cell(pl.x, pl.z);
    if ((lt -= dt) < 0) { lt = 1; if (hypot(pl.x - lx, pl.z - lz) < .6) exact = 1.5; lx = pl.x; lz = pl.z; }
    exact -= dt;
    let mx = goal.x - pl.x, mz = goal.z - pl.z;
    if (BD[ci] > 1) {
      const n1 = walk(ci, 1), j = exact > 0 || RR[ci] || RR[n1] ? n1 : walk(ci, 2);
      mx = j % W + .5 - pl.x; mz = (j / W | 0) + .5 - pl.z;
    } else if (BD[ci] < 0) {
      let b = 1e9;
      for (let dz = -3; dz < 4; dz++) for (let dx = -3; dx < 4; dx++) {
        const j = ci + dx + dz * W, d = hypot(dx, dz);
        if (BD[j] >= 0 && F[j] < pl.y + .4 && d < b) { b = d; mx = j % W + .5 - pl.x; mz = (j / W | 0) + .5 - pl.z; }
      }
    }
    let ml = hypot(mx, mz) || 1; mx /= ml; mz /= ml;
    // ----- target: near the cross hair and near the player; the bot keeps a target for some time
    const eye = pl.y + 1.6;
    let e = 0, bs = 1e9;
    for (const o of GM.ents) {
      const d = hypot(o.x - pl.x, o.z - pl.z);
      if (!o.los || !o.st || o.im || d > 42) continue;
      const sc = d + 7 * abs(ang(atan2(o.x - pl.x, pl.z - o.z) - pl.yaw)) - (o == tg ? 6 : 0);
      if (sc < bs) { bs = sc; e = o; }
    }
    if (!e && tg && GM.ents.includes(tg) && (lost += dt) < .5) e = tg; else lost = 0;
    if (!B.fire) e = 0;
    tg = e;
    let ty, tp, k = 5, d = 0;
    if (e) {
      d = hypot(e.x - pl.x, e.z - pl.z);
      const h = GM.eh(e) * (e.tp == 15 || e.tp == 11 ? .3 : .62);
      ty = atan2(e.x - pl.x, pl.z - e.z); tp = atan2(e.y + h - eye, d); k = 13;
      // weapon by distance and group size, kept for some time
      const near = GM.ents.filter((o) => o.st && hypot(o.x - e.x, o.z - e.z) < 7).length, big = e.hp > 150;
      const have = (i) => pl.own[i] && (!B.wl || B.wl.includes(i)) && (!i || pl.am[GM.AT[i]] > 0);
      if ((wT -= dt) < 0 || !have(pl.w)) {
        const w = [d > 22 && 4, d > 9 && d < 32 && (near > 1 || big) && 3, d < 8 && 1, d < 13 && 5, 2, 1, 5, 3, 4, 0].find((i) => i !== false && have(i));
        if (w != pl.w) { GM.setW(w); wT = 2.4; }
      }
      // strafe around the target, keep the distance
      if ((sT -= dt) < 0) { sT = .7 + rnd() * 1.3; if (rnd() < .6) sdir = -sdir; }
      const ux = (e.x - pl.x) / (d || 1), uz = (e.z - pl.z) / (d || 1), want = AI.isBoss(e.tp) ? 13 : pl.w == 1 ? 5 : 9;
      const rad = d > want + 3 ? .7 : d < want - 3 ? -.9 : 0;
      let cx = mx * .45 - uz * sdir * .8 + ux * rad, cz = mz * .45 + ux * sdir * .8 + uz * rad;
      const cl = hypot(cx, cz) || 1; cx /= cl; cz /= cl;
      if (safe(pl.x + cx * 1.3, pl.z + cz * 1.3)) { mx = cx; mz = cz; } else sdir = -sdir;
    } else {
      // look along the path
      const j = walk(ci, 7), ax = j % W + .5 - pl.x, az = (j / W | 0) + .5 - pl.z, al = hypot(ax, az);
      if (al > 1.5) { ty = atan2(ax, -az); tp = max(-.45, min(.35, atan2(F[j] + 1.5 - eye, al))); } else { ty = pl.yaw; tp = 0; }
    }
    // ----- aim: a critically damped spring turns the view
    const ey = ang(ty - pl.yaw), ep = tp - pl.pitch;
    yv += (ey * k * k - 2 * k * yv) * dt; pv += (ep * k * k - 2 * k * pv) * dt;
    yv = max(-9, min(9, yv));
    pl.yaw += yv * dt; pl.pitch += pv * dt;
    const on = e && abs(ey) < .05 + .6 / (d + 1) && abs(ep) < .07 + .4 / (d + 1);
    if (on) fl = .12; else fl -= dt;
    IN.fire = e && fl > 0 ? 1 : 0;
    // ----- other actions
    IN.alt = IN.g = IN.m = IN.d = 0;
    altT -= dt; grT -= dt; dashT -= dt;
    if (e) {
      const close = GM.ents.filter((o) => o.st && hypot(o.x - pl.x, o.z - pl.z) < 5).length;
      if (pl.w == 4 && d > 20) IN.alt = 1;                                    // lance: zoom
      else if (altT < 0 && on && (pl.w == 1 && d < 6 || pl.w == 2 && d > 6 || pl.w == 5 && close > 1 || pl.w == 3 && d < 12 && d > 6)) { altH = .1; altT = 3 + rnd() * 3; }
      if ((altH -= dt) > 0) IN.alt = 1;
      if (grT < 0 && on && d > 7 && d < 17) { IN.g = 1; grT = 5 + rnd() * 4; }
      if (d < 2.3) IN.m = G.fr & 1;
      if (dashT < 0 && safe(pl.x + mx * 2.5, pl.z + mz * 2.5) && safe(pl.x + mx * 5, pl.z + mz * 5)) { IN.d = 1; dashT = 2.5 + rnd() * 3; }
    }
    // ----- move keys in view space; the direction changes smoothly
    const q = min(1, dt * 9);
    mvx += (mx - mvx) * q; mvz += (mz - mvz) * q;
    const s = sin(pl.yaw), c = cos(pl.yaw);
    IN.f = mvx * s - mvz * c; IN.s = mvx * c + mvz * s; IN.j = 0; IN.c = 0;
    IN.use = GM.objs.some((o) => o.t == 'sw' && !o.o && hypot(o.x - pl.x, o.z - pl.z) < 1.5) ? G.fr & 1 : 0;
  };
}

// ---------- one segment
async function seg(name, preview, scout) {
  const S = SEGS[name];
  if (!S) throw new Error('no segment ' + name);
  const [w, h] = (preview ? '480x270' : opt('size', '1280x720')).split('x').map(Number), every = preview ? 4 : 1;
  const t0 = Date.now();
  // --gpu: Chrome with a window uses the Windows GPU through the Mesa D3D12 driver (headless Chrome has only software
  // rendering). The window is on a private virtual display (Xvfb), so nothing shows on the desktop.
  if (has('gpu')) delete process.env.WAYLAND_DISPLAY;
  const b = await chromium.launch(has('gpu') ? {
    executablePath: '/usr/bin/google-chrome', headless: false, env: { ...process.env, GALLIUM_DRIVER: 'd3d12', MESA_D3D12_DEFAULT_ADAPTER_NAME: 'NVIDIA' },
    args: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist', '--ozone-platform=x11', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--window-position=0,0', `--window-size=${w + 40},${h + 160}`],
  } : {
    executablePath: '/usr/bin/google-chrome', headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
  });
  const p = await b.newPage({ viewport: { width: w, height: h } });
  let bad = 0;
  p.on('console', (m) => { if (m.type() === 'error') { bad++; console.log('[console.error] ' + m.text()); } });
  p.on('pageerror', (e) => { bad++; console.log('[pageerror] ' + (e.stack || e.message)); });
  let seedN = 7; for (const c of name) seedN = Math.imul(seedN, 31) + c.charCodeAt(0) | 0;
  await p.addInitScript(`(${clock})(${S.rs || seedN})`);
  await p.goto('file://' + path.resolve('dev.html') + '#' + S.seed);
  for (let i = 0; !(await p.evaluate(() => window.D && D.ready)); i++) { if (i > 600) throw new Error('page did not start'); await new Promise((r) => setTimeout(r, 100)); }
  const gr = await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); });
  if (has('gpu') && !/D3D12/.test(gr)) throw new Error('no GPU: ' + gr);
  // start, set up, play to the first frame of the segment without rendering
  const pre = await p.evaluate(`(${demoBot})();
    Object.assign(window, { G: D.G, pl: D.pl, GM: D.GM, L: D.L, B: D.B });
    __tick(${1000 / FPS});
    if (${S.floor}) D.start(${S.floor});
    ${S.setup || ''};
    let n = 0;
    for (; n < ${scout ? 0 : (S.pre || 0) * FPS} && G.st == 1 && !(${S.until || 1}); n++) D.step(1);
    window.__each = (t) => { ${S.each || ''} };
    [n, G.st, G.floor, AL.splice(0)]`);
  if (pre[0] && !scout) await p.evaluate(`__tick(${1000 / FPS}); document.getElementById('si').innerHTML = ''; AL.length = 0`);
  console.log(`${name}: pre-roll ${(pre[0] / FPS).toFixed(1)} s, state ${pre[1]}, floor ${pre[2]} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  if (scout) {
    // time line of the floor: the bot plays without rendering, one small picture each second (the picture does not change the run)
    const secs = +opt('secs', 90), cols = 8, cdp = await p.context().newCDPSession(p), sheet = path.join(OUT, name + '.scout.jpg');
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-i', '-', '-vf', `scale=240:-1,tile=${cols}x${Math.ceil(secs / cols)}`, '-frames:v', '1', sheet], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((r) => ff.on('close', r));
    console.log(name, await p.evaluate(`['plan ' + L.plan, 'obj ' + L.obj, L.name, 'ents ' + GM.ents.length, 'amb ' + GM.amb.length, 'boss ' + L.boss].join(', ')`));
    let line = '';
    for (let t = 1; t <= secs; t++) {
      const info = await p.evaluate(`D.step(${FPS}); (() => { const r = __rs(), i = (pl.z | 0) * D.LV.W + (pl.x | 0);
        const s = [G.time | 0, 'v' + vis(), 'a' + GM.ents.filter((e) => e.st).length, D.LV.FL[i] & 64 ? 'sky' : '', G.ar ? 'ARENA' : '', G.boss ? 'boss ' + (G.boss.hp | 0) : '', 'w' + pl.w, 'st' + G.st].filter(Boolean).join(' ');
        __cap(s); document.getElementById('demo-cap').style.cssText += ';bottom:auto;top:40%;font-size:5vw;letter-spacing:0';
        if (G.st == 1) { GM.draw(G.t, 0); D.R.render(G.t); } __rs(r); return s; })()`);
      { const m = /v(\d+)/.exec(info); line += /ARENA/.test(info) ? 'A' : /boss/.test(info) ? 'B' : +m[1] > 9 ? '+' : m[1]; if (t % 10 == 0) line += ' '; }
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
      ff.stdin.write(Buffer.from(data, 'base64'));
      if (/st[^1]/.test(info)) break;
    }
    ff.stdin.end(); await done; await b.close();
    console.log(line);
    console.log(`${name}: scout -> ${sheet} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    return bad;
  }
  // sound state at the first frame: the last music, intensity and listener call
  const ev = [];
  for (const kind of 'mil') { const l = pre[3].filter((x) => x[0] == kind).pop(); if (l) ev.push([0, ...l]); }
  // record
  const frames = Math.round(S.dur * FPS), file = path.join(OUT, name + (preview ? '.pre' : '') + '.mp4');
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS / every), '-c:v', 'png', '-i', '-',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:v', 'libx264', '-preset', preview ? 'veryfast' : 'medium', '-crf', preview ? '24' : '13', '-g', '30', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((r) => ff.on('close', r));
  const cdp = await p.context().newCDPSession(p);
  const caps = S.cap || [];
  for (let f = 0; f < frames; f++) {
    const t = f / FPS;
    const cap = caps.find((c) => t >= c[0] && t < c[1]);
    const al = await p.evaluate(`__each(${t}); __cap(${JSON.stringify(cap ? cap[2] : '')}); __tick(${1000 / FPS}); AL.splice(0)`);
    for (const x of al) ev.push([+t.toFixed(4), ...x.map((v) => typeof v == 'number' ? +v.toFixed(3) : v)]);
    if (f % every) continue;
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
    if (!ff.stdin.write(Buffer.from(data, 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
    if (f % 120 == 0) console.log(`${name}: ${t.toFixed(0)} / ${S.dur} s (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  ff.stdin.end();
  await done;
  await b.close();
  fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify({ dur: frames / FPS, ev }));
  if (preview) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', file, '-vf', `fps=2,scale=320:-1,tile=${Math.min(6, Math.ceil(S.dur * 2))}x${Math.ceil(S.dur * 2 / 6)}`, '-frames:v', '1', path.join(OUT, name + '.jpg')]);
  console.log(`${name}: ${frames} frames -> ${file} in ${((Date.now() - t0) / 1000).toFixed(0)} s, ${ev.length} sound events${bad ? ', ERRORS: ' + bad : ''}`);
  return bad;
}

// caption layer (in the page, in the style of the game)
const CAP = `window.__cap = (s) => {
  let e = document.getElementById('demo-cap');
  if (!e) { e = document.createElement('div'); e.id = 'demo-cap'; document.body.append(e);
    e.style.cssText = 'position:fixed;left:0;right:0;bottom:21%;text-align:center;font:600 1.7vw/1.5 system-ui,sans-serif;letter-spacing:.25em;color:#fff;text-shadow:0 0 1vw #000,0 .2vw .4vw #000;z-index:99;white-space:pre-line;pointer-events:none'; }
  if (e.textContent != s) e.textContent = s;
};`;

// scout entries: s1 .. s12 = the floors of --seed with the hunting bot
for (let f = 1; f < 13; f++) SEGS['s' + f] = { seed: opt('seed', 'alpha'), floor: f, setup: KIT(f) + 'B.hunt=60;', dur: 10 };
if (has('gpu') && (has('seg') || has('scout')) && !process.env.DEMO_XVFB) {
  // run this command again on a private virtual display
  const [w, h] = opt('size', '1280x720').split('x').map(Number);
  const r = spawnSync('xvfb-run', ['-a', '-s', `-screen 0 ${w + 80}x${h + 200}x24`, 'node', ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, DEMO_XVFB: '1' } });
  process.exit(r.status ?? 1);
}
if (has('seg')) {
  SEGS[opt('seg')].setup = CAP + (SEGS[opt('seg')].setup || '');
  process.exit(await seg(opt('seg'), has('preview')) ? 1 : 0);
}
if (has('scout')) {
  SEGS[opt('scout')].setup = CAP + (SEGS[opt('scout')].setup || '');
  process.exit(await seg(opt('scout'), 1, 1) ? 1 : 0);
}

// ---------- all segments in child processes, then the join
if (has('all')) {
  const jobs = +opt('jobs', 3), todo = ORDER.slice(), fail = [];
  await Promise.all(Array.from({ length: jobs }, async () => {
    for (let n; (n = todo.shift());) {
      if (has('keep') && fs.existsSync(path.join(OUT, n + '.mp4'))) continue;   // --keep: only the segments that are not there
      const c = spawn('node', ['tools/demo.mjs', '--seg', n, '--dir', OUT, ...(has('preview') ? ['--preview'] : []), ...(has('size') ? ['--size', opt('size')] : []), ...(has('gpu') ? ['--gpu'] : [])], { stdio: ['ignore', 'pipe', 'inherit'] });
      c.stdout.on('data', (d) => { const l = String(d).trim().split('\n').filter((x) => /->|pre-roll|error/i.test(x)); if (l.length) console.log(l.join('\n')); });
      if (await new Promise((r) => c.on('close', r))) fail.push(n);
    }
  }));
  if (fail.length) { console.log('FAILED: ' + fail); process.exit(1); }
}
if (has('join') || has('all') && !has('preview')) {
  // one sound track for the whole movie: the events of all segments on one time line (the music cross-fades at the cuts)
  const ev = [[0, 'v', 1, .8]];
  let t = 0;
  const list = ORDER.map((n) => {
    const j = JSON.parse(fs.readFileSync(path.join(OUT, n + '.json')));
    for (const e of j.ev) ev.push([+(e[0] + t).toFixed(4), ...e.slice(1)]);
    t += j.dur;
    return `file '${path.join(OUT, n + '.mp4')}'`;
  });
  fs.writeFileSync(path.join(OUT, 'audio.json'), JSON.stringify({ dur: t, ev }));
  fs.writeFileSync(path.join(OUT, 'list.txt'), list.join('\n'));
  execFileSync('node', ['tools/demo-audio.mjs', '--in', path.join(OUT, 'audio.json'), '--out', path.join(OUT, 'audio.wav')], { stdio: 'inherit' });
  const out = path.resolve(opt('out', 'demo/seedfall-demo.mp4'));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(OUT, 'list.txt'), '-i', path.join(OUT, 'audio.wav'),
    '-vf', `fade=t=in:st=0:d=0.6,fade=t=out:st=${t - 1}:d=1`, '-af', `afade=t=in:st=0:d=0.3,afade=t=out:st=${t - 1.5}:d=1.5`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', opt('crf', '19'), '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', out], { stdio: 'inherit' });
  console.log(`movie: ${out}, ${t.toFixed(1)} s, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
}
