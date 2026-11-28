// Debug hooks for the headless tools. This module is not in the release build.
import * as R from './render.js';
import * as GM from './game.js';
import * as AI from './ai.js';
import * as FX from './fx.js';
import { L, F, C, RR, DI, FL, W, N, NMAT, THEMES, flood, canStep, DX, DZ } from './level.js';
import * as LV from './level.js';
import { custom, box } from './mesh.js';
import * as MD from './models.js';
import * as PR from './props.js';
import { m4, trs } from './math.js';

const EC = [[1, .5, .14], [.25, .5, 1], [1, .82, .15], [.9, .14, .1], [.5, .5, .6], [1, .3, .1], [.3, .8, 1], [.8, .2, .9], [.6, .7, .3], [.3, .3, .35], [.5, .9, .3], [.5, .7, 1], [.4, .9, .4], [1, .2, .2], [.4, .6, 1], [.33, .2, .33], [.87, .8, .6], [.73, .4, .27], [.27, .27, .33]];

export function debugInit(api) {
  const { G, pl, IN } = GM;
  let fr = 0, view = 0, bot = 0, bt = 0;
  const M = m4(), BD = new Int16Array(N), FD = new Int16Array(N);
  let goal = 0;
  const D = window.D = {
    ready: 1, R, L, G, GM, AI, MD, PR, LV, pl, api, hold: 0,
    cam: R.cam,
    // waits for n rendered frames
    frames: (n) => new Promise((ok) => { const e = fr + n; const w = () => fr >= e ? ok() : setTimeout(w, 30); w(); }),
    // ASCII map of the level
    map: () => { let s = ''; for (let z = 0; z < W; z++) { for (let x = 0; x < W; x++) { const i = z * W + x; s += F[i] > 90 ? ' ' : F[i] >= C[i] ? '#' : RR[i] ? '/' : FL[i] & 1 ? '+' : FL[i] & 2 ? '~' : '.'; } s += '\n'; } return s; },
    // camera: position, yaw, pitch (title state or free view). hold = 1 stops the title camera.
    tp: (x, y, z, yaw = 0, pitch = 0) => { D.hold = 1; Object.assign(R.cam, { x, y, z, yaw, pitch }); },
    // starts a run without pointer lock. floor: jump to that floor.
    start: (floor) => { D.auto = 1; api.start(); if (floor) { G.floor = floor; GM.loadFloor(); } },
    // moves the player (play state)
    go: (x, z, yaw = pl.yaw, pitch = 0) => Object.assign(pl, { x, z, yaw, pitch, y: 9, vy: 0, gnd: 0 }),
    // n simulation steps without rendering
    step: (n, dt = 1 / 60) => { for (let i = 0; i < n && G.st == 1; i++) { D.pre(dt); GM.update(dt); GM.draw(G.t, dt); R.drop(); } if (G.st != 1) api.screens(); },
    // bot: plays the game (walks to the key and the exit, shoots). on: 1 normal, 2 with god mode
    bot: (on) => { bot = on; G.god = on == 2; },
    // runs the bot until the given floor or until maxSteps. Returns statistics.
    run: (toFloor, maxSteps = 60000) => {
      let n = 0, stuck = 0, lx = 0, lz = 0;
      const log = [];
      for (; n < maxSteps && G.floor < toFloor && G.st != 3 && G.st != 5; n++) {
        if (G.st == 2) { log.push({ floor: G.floor, t: G.time | 0, kills: G.kills, hp: pl.hp | 0 }); api.choose(api.getChoices()[0]); }
        D.step(1);
        if (n % 600 == 0) { if (Math.hypot(pl.x - lx, pl.z - lz) < 1) stuck++; lx = pl.x; lz = pl.z; }
      }
      return { floor: G.floor, st: G.st, steps: n, time: G.time | 0, kills: G.kills, hp: pl.hp | 0, stuck, ents: GM.ents.length, log };
    },
    state: () => ({ st: G.st, floor: G.floor, hp: pl.hp, ar: pl.ar, x: pl.x, y: pl.y, z: pl.z, key: pl.key, ents: GM.ents.length, awake: GM.ents.filter((e) => e.st).length, picks: GM.picks.length, shots: GM.shots.length, msg: G.msg, lights: L.lights.length, rooms: L.rooms.length }),
    // Test fixtures for systems that the generator of this copy may not make: shop, chest, pad, hazards, arena, scrap.
    mock: () => {
      const x = L.sx, y = L.sy, z = L.sz;
      [0, 1, 2].map((n) => GM.objs.push({ t: 'shop', n, x: x + 2, y, z: z - 1.5 + n * 1.5, o: 0, c: 10 }));
      GM.objs.push({ t: 'chest', x: x - 2, y, z, o: 0 });
      L.pads.push({ x, y, z: z + 2, vx: 0, vy: 9, vz: 3 });
      L.haz.push({ t: 0, x: x - 2, y: y + .6, z: z - 2, x1: x + 2, z1: z - 2, per: 3, ph: 0 }, { t: 1, x: x - 2, y, z: z + 2, per: 3, ph: 1 });
      for (const r of L.rooms) if (!r.k) {
        r.k = 1; r.pts = [];
        while (r.pts.length < 12) { const p = { x: r.x + 1.5 + Math.random() * (r.w - 3), y: r.y, z: r.z + 1.5 + Math.random() * (r.h - 3) }; if (LV.fh(p.x, p.z) == r.y) r.pts.push(p); }
        break;
      }
      pl.sc = 500;
      // a key door, a sealed door with a switch, a trigger zone with an ambush, a teleporter
      const d = L.doors.filter((d) => !d.lk);
      if (d[0]) { d[0].lk = 4; GM.picks.push({ t: 'key', n: 1, x: x + 1, y, z: z + 1 }); }
      if (d[1]) { d[1].lk = 3; d[1].tg = 7; GM.objs.push({ t: 'sw', tg: 7, x: x - 1, y, z: z - 1, o: 0 }); }
      L.trg = [{ id: 8, x: x + 3, z: z + 3, r: 1.5, msg: 'AMBUSH' }]; GM.amb.push({ t: 'e', n: 0, tg: 8, tele: 1, x: x + 2, y, z }, { t: 'e', n: 0, tg: 8, tele: 1, x: x - 2, y, z });
      L.tps = [{ x: x + 3, y, z: z - 3, tx: x, ty: y, tz: z, yaw: 0 }];
    },
    // called before each update: the bot sets the inputs
    pre: (dt) => {
      if (!bot || G.st != 1) return;
      L.pads.length = 0;   // the bot walks: a jump pad on its path throws it back each time
      // target: key, then exit (boss floors: the boss, then the exit)
      // target: the objective of the floor (key, power cell, hive, boss), then the exit
      if ((bt -= dt) < 0 || !goal) {
        bt = .4;
        // what the bot can reach now (closed key doors, sealed doors and secret walls stop the flood)
        flood((pl.z | 0) * W + (pl.x | 0), FD);
        const at = (o) => FD[(o.z | 0) * W + (o.x | 0)], ok = (o) => o && at(o) >= 0;
        // the objective of the floor (key, power cell, hive, boss), then the exit
        goal = G.ar && GM.ents.find((e) => e.ar) || (GM.exitOpen() ? GM.exitP : G.boss && G.boss.im && GM.ents.find((o) => o.tp == 14) || G.boss || GM.picks.find((p) => p.t == 'cell' || p.t == 'key' && !p.n) || GM.ents.find((e) => e.tp == 10) || GM.exitP);
        if (!ok(goal)) {
          // gated: go to the nearest thing that opens the way: a key, a pickup or switch with a trigger, a trigger zone, a door of a key that the bot has
          const c = [...GM.picks.filter((p) => p.t == 'key' || p.tg), ...GM.objs.filter((o) => o.t == 'sw' && !o.o), ...(L.trg || []).filter((q) => !GM.fired[q.id])];
          for (const d of L.doors) if (d.lk > 3 && pl.keys >> d.lk - 3 & 1) for (const i of d.c) for (const j of [i + 1, i - 1, i + W, i - W]) if (FD[j] >= 0) c.push({ x: j % W + .5, z: (j / W | 0) + .5 });
          let b = 1e9;
          for (const o of c) if (ok(o) && at(o) < b) { b = at(o); goal = o; }
        }
        flood((goal.z | 0) * W + (goal.x | 0), BD);
      }
      const tg = goal;
      const ci = (pl.z | 0) * W + (pl.x | 0);
      let mx = tg.x - pl.x, mz = tg.z - pl.z;
      if (BD[ci] > 1) {
        let best = BD[ci], bj = -1;
        for (let q = 0; q < 4; q++) if (canStep(ci, q)) { const j = ci + DX[q] + DZ[q] * W; if (BD[j] >= 0 && BD[j] < best) { best = BD[j]; bj = j; } }
        if (bj >= 0) { mx = bj % W + .5 - pl.x; mz = (bj / W | 0) + .5 - pl.z; }
      }
      else if (BD[ci] < 0) {
        // on a ledge that the path field does not reach (a blast threw the bot there): step down to the nearest cell of the field
        let b = 1e9;
        for (let dz = -3; dz < 4; dz++) for (let dx = -3; dx < 4; dx++) {
          const j = ci + dx + dz * W, d = Math.hypot(dx, dz);
          if (BD[j] >= 0 && F[j] < pl.y + .4 && d < b) { b = d; mx = j % W + .5 - pl.x; mz = (j / W | 0) + .5 - pl.z; }
        }
      }
      const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
      // aim at the nearest enemy that sees the player
      let e = 0, bd = 40;
      for (const o of GM.ents) { const d = Math.hypot(o.x - pl.x, o.z - pl.z); if (o.los && d < bd && !o.im) { bd = d; e = o; } }
      if (e) {
        const h = AI.ET[e.tp][3] * .6;
        pl.yaw = Math.atan2(e.x - pl.x, pl.z - e.z); pl.pitch = Math.atan2(e.y + h - pl.y - 1.6, bd);
        if (L.boss && bd < 9) { mx = -mx; mz = -mz; }
        // best weapon with ammo
        for (let i = 5; i >= 0; i--) if (pl.own[i] && (!i || pl.am[GM.AT[i]] > 0) && !(i == 3 && bd < 6)) { GM.setW(i); break; }
      } else { pl.yaw = Math.atan2(mx, -mz); pl.pitch = 0; }
      IN.fire = e ? 1 : 0;
      const s = Math.sin(pl.yaw), c = Math.cos(pl.yaw);
      IN.f = mx * s - mz * c; IN.s = mx * c + mz * s; IN.j = 0;
      // press use at a switch (on and off, the core needs the edge)
      IN.use = GM.objs.some((o) => o.t == 'sw' && !o.o && Math.hypot(o.x - pl.x, o.z - pl.z) < 1.5) ? G.fr & 1 : 0;
    },
    // Material test room. swatch(): all materials on one wall (5 x 4 panels of 2 m, material 0 at the bottom left).
    // swatch(m): camera near material m. swatch(m, 1): material m on the floor and on a wall, low camera.
    swatch: (m, room) => {
      G.st = 0; D.hold = 1; G.ft = 99;
      document.getElementById('o').hidden = true;
      GM.ents.length = GM.picks.length = GM.bars.length = GM.shots.length = 0; FX.clear();
      F.fill(99); C.fill(-99); RR.fill(0); DI.fill(0); FL.fill(0);
      for (let z = 2; z < 24; z++) for (let x = 2; x < 24; x++) { F[z * W + x] = 0; C[z * W + x] = 10; }
      L.th = THEMES[0]; L.rooms = []; L.doors = []; L.sp = [];
      L.lights = [{ x: 8, y: 5.5, z: 11.5, r: 16, col: [1, .95, .88], f: 0 }, { x: 3, y: 1.2, z: 9, r: 10, col: [.3, .5, .9], f: 0 }];
      R.setLevel(custom(() => {
        if (room) { box(2, -1, 2, 24, 0, 24, m, 1, 8); box(2, 0, 3, 24, 9, 4, m, 1, 8); }
        else {
          box(2, -1, 2, 24, 0, 24, 0, 1, 8);
          for (let i = 0; i < NMAT; i++) { const x = 2.5 + i % 5 * 2.2, y = .2 + (i / 5 | 0) * 2.2; box(x, y, 3.8, x + 2, y + 2, 4, i); }
        }
      }));
      if (room) D.tp(8, 1.6, 9, .5, -.2);
      else if (m >= 0) D.tp(3.5 + m % 5 * 2.2, 1.2 + (m / 5 | 0) * 2.2, 6.6);
      else D.tp(8, 4.5, 11.2);
    },
    // Render test room (RENDER): open sky over the front half, a window in the north wall, a light shaft, a fan light.
    // th: theme index. fx: function (t) called each frame to draw extra things.
    scene: (th = 0, fx = 0) => {
      D.swatch(-1); D.fx = fx;
      L.th = THEMES[th]; L.sx = 12; L.sz = 20;
      for (let z = 2; z < 23; z++) for (let x = 2; x < 23; x++) { F[z * W + x] = 0; C[z * W + x] = 10; if (z < 12) FL[z * W + x] |= 64; }
      L.lights = [{ x: 12, y: 5.6, z: 17.5, r: 12, col: [1, .9, .75], f: 0, sh: 1 }, { x: 5, y: 5.5, z: 19, r: 9, col: [.6, .8, 1], f: 0, fan: 1 }, { x: 18, y: 3, z: 7, r: 10, col: L.th.l, f: 0 }];
      R.setLevel(custom(() => {
        box(2, -1, 2, 22, 0, 22, 4); box(2, 0, 1, 9, 10, 2, 0); box(15, 0, 1, 22, 10, 2, 0); box(9, 0, 1, 15, 1.3, 2, 6); box(9, 3.5, 1, 15, 10, 2, 0);
        box(2, 0, 22, 22, 10, 23, 1); box(22, 0, 2, 23, 10, 22, 2); box(1, 0, 2, 2, 10, 22, 1);
        box(2, 6, 12, 22, 6.3, 22, 16); box(11, 0, 15, 12, 6, 16, 6); box(5, 0, 17, 6.2, 1.2, 18.2, 9); box(11, 5.9, 17, 13, 6, 18, 8);
        box(16, 0, 14, 19, .4, 17, 3); box(4, 0, 4, 7, 2, 4.5, 2, .7);
      }));
      D.tp(12, 1.6, 21, 0, .15);
    },
    // the hall, 4 from the tower, 5 across the whole yard from the east wall. Enemies stand in sun and in shadow.
    yard: (th = 0, v = 0) => {
      D.swatch(-1);
      const T = L.th = THEMES[th], sl = Math.hypot(.35, .8, .5);
      L.sun = [.35 / sl, .8 / sl, .5 / sl]; L.sx = 57; L.sz = 45;
      const cells = (x0, z0, x1, z1, f, c, fl) => { for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { const i = z * W + x; F[i] = f; C[i] = c; FL[i] = fl; } };
      F.fill(99); C.fill(-99); FL.fill(0);
      cells(32, 20, 82, 70, 0, 60, 64); cells(8, 28, 31, 62, 0, 9, 0);
      cells(31, 42, 32, 48, 0, 5, 0); cells(31, 32, 32, 36, 2, 4.5, 0); cells(31, 54, 32, 58, 2, 4.5, 0);
      L.lights = [[14, 36], [14, 54], [24, 45]].map(([x, z], k) => ({ x, y: 8.3, z, r: 13, col: T.l, f: 0, sh: k == 2 }));
      L.lights.push({ x: 59.4, y: 3, z: 42.5, r: 8, col: T.l2, f: 0 });
      R.setLevel(custom(() => {
        box(32, -1, 19, 83, 0, 71, T.f[0]); box(7, -1, 27, 32, 0, 63, T.f[1]);
        // yard walls; the west wall is the hall wall with a doorway and windows
        box(31, 0, 19, 83, 7, 20, T.w[0]); box(31, 0, 70, 83, 7, 71, T.w[0]); box(82, 0, 20, 83, 7, 70, T.w[0]);
        box(31, 0, 20, 32, 7, 28, T.w[0]); box(31, 0, 62, 32, 7, 70, T.w[0]);
        for (const [z0, z1] of [[28, 32], [36, 42], [48, 54], [58, 62]]) box(31, 0, z0, 32, 9, z1, T.w[1]);
        for (const z0 of [32, 54]) { box(31, 0, z0, 32, 2, z0 + 4, T.w[1]); box(31, 4.5, z0, 32, 9, z0 + 4, T.w[1]); }
        box(31, 5, 42, 32, 9, 48, T.w[1]);
        // hall: walls, ceiling, two columns
        box(7, 0, 27, 31, 9, 28, T.w[1]); box(7, 0, 62, 31, 9, 63, T.w[1]); box(7, 0, 28, 8, 9, 62, T.w[1]); box(7, 9, 27, 32, 9.6, 63, T.c);
        box(18, 0, 38, 19, 9, 39, T.x); box(18, 0, 51, 19, 9, 52, T.x);
        // pillars with caps, tower, bridge on posts from the tower to the hall wall, crates
        for (let z = 28; z < 64; z += 8) { box(41.4, 0, z - .6, 42.6, 6, z + .6, T.x); box(41.2, 6, z - .8, 42.8, 6.4, z + .8, T.t); }
        box(60, 0, 40, 65, 15, 45, T.w[2]); box(59.8, 15, 39.8, 65.2, 15.5, 45.2, T.t);
        box(32, 6.6, 41.6, 60, 7, 43.4, T.t);
        for (const x of [38, 47, 54]) box(x - .25, 0, 42.25, x + .25, 6.6, 42.75, T.t);
        box(70, 0, 58, 72, 1.5, 60, 9); box(72.5, 0, 59, 74, 1.2, 60.5, 9); box(50, 0, 62, 53, 2, 63, 9); box(66, 0, 24, 80, 1.2, 32, T.f[1]);
      }));
      const cv = [[36, 1.7, 68, .7, .06], [66, 1.7, 28, 2.53, .5], [12, 1.7, 45, 1.571, -.05], [22, 2.5, 50, 1.01, -.3], [62, 16.7, 44, -.9, -.35], [81, 1.7, 45, -1.571, .02]][v];
      D.tp(...cv);
      D.fx = (t) => [[1, 50, 56], [3, 56, 30], [5, 70, 48], [7, 45, 41], [2, 36, 45]].forEach(([tp, x, z]) => {
        trs(M, MD.ID, x, 0, z, 0, t * .2 + x, 0);
        MD.enemy(tp, M, { t, w: 0, a: 0, h: 0, s: .3, c: EC[tp] });
      });
    },
    // Model viewer. kind: 'e' enemy, 'w' weapon, 'p' pickup, 'o' other prop. st: state overrides, st.yaw: view angle,
    // st.d: distance, st.anim: 1 = animate with time
    // st.v: list of overrides, one copy of the model for each, side by side (pose sheet); st.sp: spacing; st.m: backdrop material
    show: (kind, type, st = {}) => { if (kind == 'e') D.swatch(st.m ?? 2, 1); else D.swatch(-1); D.tp(8, 1.5, kind == 'e' ? 13 : 9); view = { kind, type, st }; },
    draw: (t) => {
      fr++;
      if (D.fx) D.fx(t);
      if (!view) return;
      const s = view.st || {}, c = R.cam, d = s.d || 2.6;
      R.light(c.x + 1, c.y + .5, c.z, 9, .5, .47, .42);
      if (view.kind == 'e') {
        const T = AI.ET[view.type], hy = T[3] * .55, v = s.v || [{}], n = v.length, sp = s.sp || T[2] * 2.4 + .8, dz = Math.max(d * (.5 + hy), n * sp * .45);
        c.y = s.cy ?? hy + .3; c.pitch = s.pitch ?? -.1;
        v.forEach((o, i) => {
          const q = Object.assign({}, s, o);
          trs(M, MD.ID, c.x + (i - (n - 1) / 2) * sp, q.fly ? 1 : 0, c.z - dz, 0, q.yaw ?? .5, 0);
          MD.enemy(view.type, M, Object.assign({ t, w: q.anim ? t * 6 : 0, a: q.anim ? Math.max(0, 1 - t % 1.5) : 0, h: 0, s: .3, c: EC[view.type] }, q));
        });
      } else if (view.kind == 'w') {
        trs(M, MD.ID, c.x, c.y, c.z, c.pitch, -c.yaw, 0);
        PR.weapon(view.type, M, s.k ?? (s.anim ? Math.max(0, 1 - t % 1 * 4) : 0), s.b ?? (s.anim ? t * 8 : 0), s.t ?? t, s.o);
      } else if (view.kind == 'p' || view.kind == 'o') {
        c.y = 1; c.pitch = -.2;
        trs(M, MD.ID, c.x, 0, c.z - (s.d || 1.8), 0, s.yaw ?? .5, 0);
        if (view.kind == 'p') PR.pickup(view.type, M, s.anim ? t : s.t || 0, s.n); else PR.prop(view.type, M, s.anim ? t : s.t || 0, s);
      }
    },
  };
}
