// Enemies: type table, spawn, behaviour, telegraphs, drawing.
// Toolkit (one set of mechanisms for all types):
//   wind()  telegraphed attack: e.k rises 0..1 for w seconds, then the type's act(n) fires (optionally a burst of c shots)
//   e.m     mode with timer e.mt: 1 leap, 2 charge, 3 stunned, 6 beam sweep, 7 armour open; e.ut: side step / retreat timer
//   nav()   flow field until there is a free straight walk line (e.wl); keep() range keeping and strafing
//   leap(), shoot(), ring(), lob() (arc shot with a ground ring), seg() (beam/hitscan against the player)
//   warp() telegraphed spawn (core list tele), wave() shock rings on the ground
// Core shot fields used: g gravity, r blast radius, p [radius, life, damage] burning pool at the impact (k 6 fire, 7 acid)
import { W, FL, L, ch, fh } from './level.js';
import * as R from './render.js';
import * as MD from './models.js';
import * as FX from './fx.js';
import { m4, trs } from './math.js';
import { sfx } from './audio.js';
import { G, pl, ents, shots, tele, PD, ray, los, move, vert, blk, ground, damage, explode } from './game.js';

const { sin, cos, abs, min, max, hypot, atan2, sqrt, PI } = Math, rnd = Math.random;
const M = m4();

// hp, speed, radius, height, damage, attack range, cooldown, move factor during a telegraph or burst
export const ET = [
  [26, 5, .4, .7, 8, 4.5, 1.3, 0],         // 0 crawler (range: leap)
  [55, 2.6, .4, 1.8, 8, 18, 1.8, .3],      // 1 gunner
  [30, 4, .35, .7, 5, 15, 2.6, 1],         // 2 drone
  [200, 2.3, .45, 2.2, 22, 14, 1.4, 0],    // 3 brute (damage: charge)
  [1360, 2, 1.3, 3.5, 10, 40, 1.6, 0],     // 4 OVERSEER
  [18, 6.5, .35, .7, 40, 1.6, 1, .4],      // 5 bomber (damage: blast)
  [80, 2.2, .45, 1.8, 6, 16, 2.4, 0],      // 6 shieldbearer
  [45, 1.2, .4, 1.8, 30, 40, 4.5, 0],      // 7 sniper
  [65, 2, .45, 1.6, 18, 26, 4.2, 0],       // 8 mortar
  [40, 5, .4, 1.5, 16, 6, 2.5, .3],        // 9 stalker
  [160, 0, .7, 1.2, 0, 30, 5, 0],          // 10 hive
  [1700, 3, 1.3, 2.6, 15, 40, 1.4, 1],     // 11 WARDEN
  [2600, 3.2, 1.4, 1.8, 20, 40, 1.5, 0],   // 12 MATRIARCH
  [2600, 0, 1.8, 4, 9, 60, 1.6, 0],        // 13 THE CORE (damage: laser arm)
  [100, 0, .5, 2, 0, 0, 1, 0]];            // 14 pylon
export const isBoss = (tp) => tp == 4 || tp > 10 && tp < 14;
const FLY = (tp) => tp == 2 || tp == 11;
const PH = { 4: [.75, .5, .25], 11: [.5], 12: [.5], 13: [.66, .33] };   // boss phase thresholds (hp fraction)
const NAME = { 4: 'OVERSEER', 11: 'WARDEN', 12: 'MATRIARCH', 13: 'THE CORE' };
const ADDS = [[0, 0, 0, 1], [2, 2, 1, 6], [5, 5, 9, 7, 1]];         // waves of THE CORE by phase
const ECOL = 'f82 48f fd2 e21 889 f52 5cf c3e ab5 556 8e5 8bf da5 f33 69f';   // body tint of each type (hex digits r g b)
const FIRE = [1, .42, .08], ACID = [.35, 1, .12];
let waves = [];   // shock rings { x, y, z, r, v, m (max radius), d, h (hit done) }
let e, T, d, dx, dz, mx, mz, sp, face, dt, hzT = 0, lv;

// el: elite affix (0 none, 1 volatile, 2 shielded, 3 swift). Elites: 1.25x size (e.sz; e.r, e.hh = radius, height), 2.2x hp.
export function spawnEnemy(tp, x, y, z, st = 0, el = 0) {
  const T = ET[tp], s = el ? 1.25 : 1;
  const o = { tp, x, y: y + (FLY(tp) ? 1.2 : 0), z, yaw: rnd() * 6.28, hp: T[0] * (1 + (G.floor - 1) * .08) * (el ? 2.2 : 1), st, el, sl: 0, bn: 0, sh: 0, k: 0, sc: 0, cd: .5 + rnd(), a: 0, h: 0, w: 0, s: rnd(), c: [0, 1, 2].map((j) => parseInt(ECOL[tp * 4 + j], 16) / 15 * (.8 + rnd() * .3)), vy: 0, gnd: 1, lt: rnd() * .2, sz: s, r: T[2] * s, hh: T[3] * s, sd: 1, ft: 0, bp: 0, ph: 0, ac: 0, cl: +(tp == 9), im: tp == 11, sg: 0, aa: 0, wv: 6 };
  o.mh = o.hp;
  if (!FLY(tp) && blk(o.x, o.y, o.z, o.r, o.hh)) for (let k = 0; k < 8; k++) {
    const a = k * PI / 4, nx = x + cos(a) * .25, nz = z + sin(a) * .25;
    if (!blk(nx, o.y, nz, o.r, o.hh)) { o.x = nx; o.z = nz; break; }
  }
  if (tp == 6 || el == 2) o.sh = o.sm = tp == 6 ? 80 * s * s : o.mh * .4;
  ents.push(o);
  if (isBoss(tp)) {
    G.boss = o; G.bossName = NAME[tp];
    o.pts = (L.rooms.find((r) => r.k == 6) || {}).pts || [];
    if (tp == 11) for (const p of o.pts.slice(0, 3)) spawnEnemy(14, p.x, p.y, p.z);
  }
  return o;
}

export function wake(o, quiet) {
  if (o.st) return;
  o.st = 1; o.cd = .3 + rnd() * .7;
  if (!quiet) {
    sfx(isBoss(o.tp) ? 21 : 7, o.x, o.y, o.z, .7, 1.2);
    for (const q of ents) if (!q.st && hypot(q.x - o.x, q.z - o.z) < 8) wake(q, 1);
  }
}

// ---------- toolkit
const cell = (x, z) => (z | 0) * W + (x | 0);
const hgt = () => pl.y < e.y + e.hh * .8 && pl.y + 1.75 > e.y;
const touch = (x) => d < e.r + .3 + x && hgt();
const front = (c) => (sin(e.yaw) * dx - cos(e.yaw) * dz) / d > c;
const busy = () => e.wu > 0 || e.nb > 0 || e.m;
const ready = () => e.cd <= 0 && !busy(), can = () => ready() && e.los && d < T[5];
const fix = (o) => !ET[o.tp][1] || isBoss(o.tp) || o.m == 1;
const cnt = (tp, pa) => ents.filter((o) => o.hp > 0 && o.tp == tp && (!pa || o.pa == pa)).length;   // alive of type tp (from parent pa)
const snd = (i, v = 1, r = 1) => sfx(i, e.x, e.y + 1, e.z, v, r);
const dmg = (v) => damage(v, e.x, e.z), shake = (v) => G.shake = max(G.shake, v);
// damage from beams: at most once in 0.45 s
function ouch(v) { if (hzT <= 0) { hzT = .45; dmg(v); } }

// telegraph: attack n fires after w seconds (e.k rises 0..1); sound s at rate; c shots in a burst; rr: ground ring at (e.gx, e.gz)
function wind(n, w, rate = 1, c = 1, s = 26, rr = 0) {
  Object.assign(e, { wn: n, wu: w, wt: w, bc: c, rr, gx: e.x, gy: e.y, gz: e.z });
  snd(s, .8, rate);
}
// muzzle in world space
function muz(o) {
  const q = MD.MUZ[o.tp] || [0, .5, 0], s = o.sz, c = cos(o.yaw), n = sin(o.yaw);
  return [o.x + (c * q[0] - n * q[2]) * s, o.y + q[1] * s, o.z + (n * q[0] + c * q[2]) * s];
}
// bolt from the muzzle to the player (leads half of the player motion); ang: turn in xz; flat: horizontal ring bolt in direction ang;
// b: blast radius (rockets)
function shoot(v, k, dm, ang = 0, flat = 0, b = 0) {
  let [x, y, z] = muz(e), tx = pl.x - x, ty = pl.y + 1.1 - y, tz = pl.z - z;
  v *= G.hard ? 1.3 : 1;
  const tt = hypot(tx, ty, tz) / v * ((e.sc = -~e.sc) & 1 ? .5 : 1);
  tx += pl.vx * tt; tz += pl.vz * tt;
  if (flat) { tx = sin(ang); tz = -cos(ang); ty = 0; x = e.x; y = e.y + 1.1; z = e.z; }
  else { const c = cos(ang), s = sin(ang), t = tx * c - tz * s; tz = tx * s + tz * c; tx = t; }
  const l = hypot(tx, ty, tz) || 1;
  shots.push({ x, y, z, vx: tx / l * v, vy: ty / l * v, vz: tz / l * v, k, o: 1, d: dm, l: 5, r: b });
  flat || FX.flash(x, y, z, 4, 2.5, .8, .2, .08);
}
// ring of n flat bolts with two gaps; the shots of one burst share the gaps
function ring(n, v, dm) {
  if (e.nb == e.bc - 1) { e.gp = rnd() * n | 0; e.ga = rnd() * 6.28; }
  for (let q = 0; q < n; q++) if ((q - e.gp + n) % (n / 2) > 1) shoot(v, 2, dm, e.ga + q / n * 6.283, 1);
}
// arcing shot (k 6 shell, 7 acid) that lands on (tx,ty,tz) after about tm s (lower under low ceilings); ring marker of radius rr;
// b: blast radius, p: pool [radius, life, damage]
function lob(tx, ty, tz, tm, k, dm, b, p, rr) {
  const [x, y, z] = muz(e), g = 16;
  tm = max(.4, min(tm, sqrt(8 * max(0, ch((x + tx) / 2, (z + tz) / 2) - max(y, ty) - .5) / g)));
  shots.push({ x, y, z, vx: (tx - x) / tm, vy: (ty - y + g * tm * tm / 2) / tm, vz: (tz - z) / tm, k, o: 1, d: dm, l: tm + 1, g, r: b, p, tx, ty, tz, tr: rr });
}
// leap to (tx,tz): flight time tm, at most mxd metres; contact damage once (common code)
function leap(tx, tz, tm, mxd) {
  const ux = tx - e.x, uz = tz - e.z, l = hypot(ux, uz) || 1, s = min(l, mxd) / l / tm;
  Object.assign(e, { m: 1, mt: tm, vx: ux * s, vz: uz * s, vy: 10.5 * tm, gnd: 0, hd: 0, cx: ux / l, cz: uz / l });
}
// does the segment a-b touch the player? w: extra radius
function seg(ax, ay, az, bx, by, bz, w) {
  const ux = bx - ax, uz = bz - az, t = max(0, min(1, ((pl.x - ax) * ux + (pl.z - az) * uz) / (ux * ux + uz * uz || 1))), y = ay + (by - ay) * t;
  return hypot(pl.x - ax - ux * t, pl.z - az - uz * t) < .3 + w && y > pl.y - w && y < pl.y + 1.75 + w;
}
// end point of a ray from (x,y,z) in direction (ux,uy,uz) against the world, at most n metres
function hitw(x, y, z, ux, uy, uz, n) {
  const l = hypot(ux, uy, uz) || 1, t = ray(x, y, z, ux / l, uy / l, uz / l, n, 1).t;
  return [x + ux / l * t, y + uy / l * t, z + uz / l * t];
}
// telegraphed spawn (the core shows a ring for 1.2 s, then the enemy appears awake)
const warp = (n, p) => tele.push({ x: p.x, y: p.y, z: p.z, n, t: 1.2 });
const wave = (v, m, dm) => waves.push({ x: e.x, y: ground(e.x, e.z, .1), z: e.z, r: e.r, v, m, d: dm, h: 0 });
// spawn spot of a boss: a room point away from the player
function spot() {
  for (let i = 0; i < 9; i++) { const q = e.pts[rnd() * e.pts.length | 0]; if (q && hypot(q.x - pl.x, q.z - pl.z) > 6) return q; }
}
// free straight walk line to the player (centre and both sides): no wall, no pit, no step up > 0.35 m
function clear() {
  const n = d * 2 | 0, px = -dz / d * e.r, pz = dx / d * e.r;
  for (let o = -1; o < 2; o++) {
    let y = e.y;
    for (let s = 1; s <= n; s++) {
      const x = e.x + dx * s / n + px * o, z = e.z + dz * s / n + pz * o, f = fh(x, z);
      if (f > y + .35 || f < y - 1.5 || FL[cell(x, z)] & 32 || ch(x, z) < f + e.hh) return 0;
      y = f;
    }
  }
  return 1;
}
// path finding: the flow field PD (walk distance to the player), sampled one body size ahead in 8 directions
function nav() {
  const p = PD[cell(e.x, e.z)], l = max(1, e.r + .6);
  if (e.wl || p < 0) return;
  let b = p;
  for (let a = 0; a < 6.28; a += PI / 4) {
    const ux = cos(a), uz = sin(a), q = PD[cell(e.x + ux * l, e.z + uz * l)];
    if (q >= 0 && q < b && PD[cell(e.x + ux * .7, e.z + uz * .7)] >= 0) { b = q; mx = ux; mz = uz; }
  }
}
// keep the distance lo..hi: path to the player, back off, or strafe (side changes every 1.5..3.5 s)
function keep(lo, hi) {
  if (!e.los || d > hi) nav();
  else if (d < lo) { mx = -mx; mz = -mz; }
  else { if ((e.ft -= dt) < 0) { e.ft = 1.5 + rnd() * 2; e.sd = -e.sd; } const t = mx; mx = -mz * e.sd; mz = t * e.sd; sp *= .6; }
}
// flyers: hover a metres over the ground (at least at height b), under the ceiling
function hover(a, b) {
  const c = ch(e.x, e.z) - e.hh - .3, y = min(max(ground(e.x, e.z, e.r) + a, b), c);
  e.y = min(c, e.y + (y - e.y) * min(1, dt * 2.5));
}
function bomb() {
  const a = e.yaw + PI + rnd() - .5, x = e.x + sin(a) * (e.r + .8), z = e.z - cos(a) * (e.r + .8);
  if (!blk(x, e.y, z, .35, .7)) spawnEnemy(5, x, e.y, z, 1);
}
function adds() { if (ents.length < 10) for (const tp of ADDS[min(e.ph, 2)]) { const p = spot(); p && warp(tp, p); } }
const blast = (o) => explode(o.x, o.y + .4, o.z, 3.3, o.tp == 5 ? 40 : 30, 2);

// ---------- behaviour of each type: BH = movement and the choice of attack, AC(n) = attack n (-1 landed after a leap, -2 boss phase)
const BH = [
  // 0 crawler: swarm; crouch 0.32 s, then a 4.6 m leap through the player
  () => {
    nav();
    if (d > 3) { const w = sin(G.t * 3 + e.s * 9) * .5; mx -= mz * w; mz += mx * w; }
    if (ready() && d < T[5] && e.wl && hgt()) wind(0, .32, 1.5, 1, 43);
  },
  // 1 gunner: keeps 6-12 m and strafes; 0.35 s muzzle glow, then a bolt
  () => { keep(6, 12); if (can()) wind(0, .35, 2.8); },
  // 2 drone: flies at 5-9 m, strafes; 0.4 s charge, then 3 bolts
  () => {
    keep(5, 9);
    hover(1.3, pl.y + .8);
    if (can()) wind(0, .4, 2.4, 3);
  },
  // 3 brute: 0.6 s roar, then a charge at 3.8x speed (a wall stuns it 1.5 s); 0.45 s wind-up swipe at close range
  () => {
    if (e.m == 2) {
      mx = e.cx; mz = e.cz; sp *= 3.8; face = 0;
      if (touch(.5)) { dmg(T[4]); pl.vx += e.cx * 11; pl.vz += e.cz * 11; pl.vy = 4; pl.gnd = 0; e.m = 0; e.cd = 1.6; snd(17, 1, .6); }
    } else if (!e.m) {
      nav();
      if (ready()) { if (touch(1.6)) wind(1, .45, .7, 1, 43); else if (e.wl && d > 4 && d < T[5]) wind(0, .6, .45, 1, 7); }
    }
  },
  // 4 OVERSEER: walker; bolt rings with gaps (ground ring telegraph), rocket volleys;
  // at 75/50/25 % it calls crawlers and is shielded until they are dead (at most 10 s)
  () => {
    if (e.im && (ents.length < 2 && !tele.length || (e.vt -= dt) < 0)) e.im = 0;
    if (!e.los || d > 11) nav(); else sp *= d > 6 ? .4 : 0;
    if (ready()) ++e.ac % 2 ? wind(0, .6, 1.5, e.ph > 1 ? 2 : 1, 26, 3) : wind(1, .8, 1.1);
  },
  // 5 bomber: rolls at the player, beeps faster; 0.5 s fuse at 1.6 m, then explodes (also when killed)
  () => {
    nav();
    if ((e.bp -= dt) < 0) { e.bp = max(.08, min(.7, d / 10)); snd(36, .6, 1.6 - e.bp); e.k = 1; }
    else if (!e.wu) e.k = max(0, e.k - dt * 6);
    if (!e.wu && touch(1)) wind(0, .5, 2, 1, 36);
  },
  // 6 shieldbearer: front shield, turns slowly; advances to 5-7 m, 0.45 s charge, then 3 bolts
  () => {
    if (!e.los || d > 7) nav(); else sp *= d > 5 ? .4 : 0;
    if (can()) wind(0, .45, 2.2, 3);
  },
  // 7 sniper: aim laser 1.2 s (tracks with a lag and a lead, locks for the last 0.25 s), then a heavy hitscan shot; relocates
  () => {
    if (e.ut > 0) face = 0;
    else if (e.los && d < 8) { mx = -mx; mz = -mz; }
    else if (!e.los) nav(); else sp = 0;
    if (e.wu > 0) {
      // laggy tracking, then a snap to the predicted point when it locks (last 0.25 s)
      const q = muz(e), s = e.wu > .3 ? min(1, dt * 6) : 1;
      if (e.wu > .25) { e.ax += (pl.x + pl.vx * .25 - e.ax) * s; e.ay += (pl.y + 1.2 - e.ay) * s; e.az += (pl.z + pl.vz * .25 - e.az) * s; }
      [e.bx, e.by, e.bz] = hitw(q[0], q[1], q[2], e.ax - q[0], e.ay - q[1], e.az - q[2], 60);
    } else if (can()) { wind(0, 1.2, 1, 1, 34); e.ax = pl.x; e.ay = pl.y; e.az = pl.z; }
  },
  // 8 mortar: keeps 12-20 m; 0.45 s, then a shell over cover to the player's spot (ground ring), burning patch 4 s
  () => { keep(12, 20); if (ready() && d < T[5] && (e.los || d < 20)) wind(0, .45, .7); },
  // 9 stalker: cloaked approach; decloaks 0.5 s, leaps, retreats visible, cloaks again
  () => {
    e.cl = max(0, min(1, e.cl + (e.ut > 0 || e.m || e.wu > 0 ? -dt * 2.2 : dt * 1.2)));
    nav(); if (ready() && d < T[5] && e.wl && hgt()) wind(0, .5, 1.3, 1, 52);
  },
  // 10 hive: pulses 0.9 s, then a crawler (every 5 s, at most 4 alive)
  () => { if (ready() && cnt(0, e) < 4 && e.sc < 6) wind(0, .9, .6); },
  // 11 WARDEN: flying; immune while its pylons live (12 s vulnerable, then new pylons); beam sweeps, bolt fans, drones
  () => {
    e.im = cnt(14) > 0;
    if (!e.im && e.vt > 0 && (e.vt -= dt) <= 0) for (const p of e.pts.slice(0, 3)) warp(14, p);
    if (e.m == 6 || e.wu > 0 && !e.wn) {
      const a = e.m == 6 ? e.sa + e.sd * (1 - e.mt / 1.4) * (2 + e.ph * .6) : e.sa, q = muz(e), x = e.x + sin(a) * e.sr, z = e.z - cos(a) * e.sr;
      [e.bx, e.by, e.bz] = hitw(q[0], q[1], q[2], x - q[0], ground(x, z, .1) - q[1], z - q[2], 40);
      if (e.m == 6) { sp *= .2; if (seg(q[0], q[1], q[2], e.bx, e.by, e.bz, .15)) ouch(T[4]); }
    }
    if (!e.m) {
      keep(8, 14);
      if (ready()) {
        const c = e.ac++ % 3;
        if (!c) { wind(0, 1, 1, 1, 34); e.sa = atan2(dx, -dz) - e.sd * (1 + e.ph * .3); e.sr = d + 3; }
        else c < 2 || cnt(2) > 1 ? wind(1, .5, 2, e.ph + 1) : wind(2, .9, 1.2, 1, 21);
      }
    }
    hover(2.4, 0);
  },
  // 12 MATRIARCH: leap with a landing ring and a shock ring, then 1.2 s stagger (double damage); acid spit (pools), lays bombers;
  // half damage unless staggered; faster below 50 %
  () => {
    if (e.m) return;
    keep(4, 10);
    if (e.wu > .3 && !e.wn) { e.gx = pl.x; e.gy = ground(pl.x, pl.z, .1); e.gz = pl.z; }
    else if (ready()) {
      const c = e.ac++ % 4;
      c & 1 ? wind(2, .5, 1.6) : !c || cnt(5) > 3 ? wind(0, .8, 1.6, 1, 21, 2.5) : wind(3, .7, .8);
    }
  },
  // 13 THE CORE: rotating laser arms (2, then 4); armour opens (1.2 s telegraph) for a volley and 4 s of full damage; waves
  () => {
    if (!e.wu) e.k = +(e.m == 7);
    e.aa += dt * (.45 + e.ph * .12) * (e.ph & 1 ? -1 : 1); e.w = e.aa;
    e.arms = [];
    for (let q = 0; q < (e.ph ? 4 : 2); q++) {
      const k = q & e.ph > 0, a = e.aa + q * PI / (e.ph ? 2 : 1), y = e.y + (k ? 1.35 : .5), ux = sin(a), uz = -cos(a), x = e.x + ux * e.r, z = e.z + uz * e.r, b = hitw(x, y, z, ux, 0, uz, k ? 6 : 16);
      e.arms.push([x, y, z, ...b]);
      if (seg(x, y, z, b[0], b[1], b[2], .08)) ouch(T[4]);
    }
    if (ready()) wind(0, 1.2, .8, 3);
    if ((e.wv -= dt) < 0) { e.wv = 24; adds(); }
  },
  // 14 pylon: static shield generator
  () => { },
];
const AC = [
  (n) => n ? e.cd = 1 + rnd() * .6 : leap(pl.x + dx / d * .8, pl.z + dz / d * .8, .42, 4.6),
  (n) => n || (shoot(22, 2, T[4]), snd(16, .7)),
  (n) => n || (shoot(19, 2, T[4], (rnd() - .5) * .24), snd(16, .5, 1.5)),
  (n) => {
    if (n > 0) { if (d < 2.7 && hgt() && front(.3)) { dmg(15); snd(17, 1, .6); } }
    else if (!n) { e.m = 2; e.mt = 1.3; e.cx = dx / d; e.cz = dz / d; }
  },
  (n) => {
    if (n == -2) { e.im = 1; e.vt = 10; for (let q = 0; q < 3 + e.ph; q++) { const p = spot(); p && warp(0, p); } }
    else if (!n) { ring(16 + e.ph * 2, 12, T[4]); snd(16, 1, .6); }
    else if (n == 1) { for (let q = -1; q < 2 + (e.ph > 2); q++) shoot(14, 3, 20, q * .2, 0, 3); snd(3); }
    e.cd = 1.7 - e.ph * .25;
  },
  (n) => n || (e.hp = 0, blast(e)),
  (n) => n || (shoot(20, 2, T[4], (rnd() - .5) * .1), snd(16, .6, .8)),
  (n) => {
    if (n) return;
    const q = muz(e), s = rnd() < .5 ? 1 : -1;
    if (seg(q[0], q[1], q[2], e.bx, e.by, e.bz, .1)) dmg(T[4]);
    FX.beam(q[0], q[1], q[2], e.bx, e.by, e.bz, .05, 3, .5, .3, .25);
    FX.flash(e.bx, e.by, e.bz, 3, 3, .5, .2, .15);
    sfx(35, q[0], q[1], q[2]);
    e.ut = 1.2 + rnd(); e.ux = -dz / d * s; e.uz = dx / d * s;
  },
  (n) => n || (lob(pl.x, ground(pl.x, pl.z, .1), pl.z, 1.2, 6, T[4], 2.6, [1.7, 4, 4], 2.4), snd(37)),
  (n) => n == -1 ? (e.ut = 1.6, e.ux = -dx / d, e.uz = -dz / d) : n || leap(pl.x + pl.vx * .2, pl.z + pl.vz * .2, .38, 7),
  (n) => {
    const x = e.x + mx * (e.r + .6), z = e.z + mz * (e.r + .6);
    if (!n && !blk(x, e.y, z, .4, .7)) { Object.assign(spawnEnemy(0, x, e.y, z, 1), { pa: e, nr: 1 }); e.sc++; FX.burst(14, x, e.y + .4, z, 4, .5, .05, .6, 1.4, .3, 0, 8); snd(38, .6, 1.3); }
  },
  (n) => {
    if (n == -2 || n == 2) for (let q = 0; q < 2 + !n; q++) { const p = spot(); p && warp(2, p); }
    else if (!n) { e.m = 6; e.mt = 1.4; snd(41, 1, .8); }
    else if (n == 1) { for (let q = -2; q < 3; q++) shoot(12, 2, 8, q * .2 + (e.nb & 1) * .1); snd(16, 1, .7); }
    e.cd = 1.5 - e.ph * .4;
  },
  (n) => {
    if (n == -1) { wave(10, 10, 15); if (touch(.6)) dmg(30); shake(.8); snd(4, 1, .5); FX.burst(20, e.x, e.y + .2, e.z, 6, .8, .12, .3, .3, .25, .5, 4); e.m = 3; e.mt = 1.2; }
    else if (!n) leap(e.gx, e.gz, .9, 16);
    else if (n == 2) { for (let q = -1; q < 2; q++) { const x = pl.x - dz / d * q * 2.4 + pl.vx * .3, z = pl.z + dx / d * q * 2.4 + pl.vz * .3; lob(x, ground(x, z, .1), z, .9, 7, 8, 0, [1.2, 5, 4], 1.2); } snd(16, 1, .5); }
    else for (let q = 0; q < 2 + e.ph + (n < -1); q++) bomb();
  },
  (n) => {
    if (n == -2) { wave(9, 16, 15); adds(); }
    else if (!n) {
      if (e.nb == 2) { e.m = 7; e.mt = 4; }
      ring(20, 10, 8); snd(16, 1, .5);
      e.cd = 9 - e.ph;
    }
  },
  () => { },
];

// Hook: called by the core for each hit on enemy o, before the damage is applied. Returns the damage that goes through.
// k: 0 hitscan, 1 pulse bolt, 2 blast, 3 melee, 4 burn, 5 lance, 6 arc. (x,y,z): hit point. (dx,dz): direction of the shot.
export function hit(o, v, x, y, z, k, dx, dz) {
  if (o.tp == 13 && o.m != 7) v *= .2;
  if (o.tp == 12 && o.m != 3) v *= .5;
  if (o.m == 3 || o.tp == 5 && k == 2) v *= o.m == 3 ? 2 : 3;   // stunned brute; bombers are volatile (chain reactions)
  if (o.tp == 9) o.cl *= .3;
  // shields: immune (boss with pylons / adds), the shieldbearer's front shield stops hitscan, pulse and lance from the front,
  // an elite overshield stops all
  if (o.im || o.sh > 0 && (o.tp != 6 || (k < 2 || k == 5) && dx * sin(o.yaw) - dz * cos(o.yaw) < -.5 * hypot(dx, dz))) {
    const a = o.im ? v : min(o.sh, v);
    o.sh -= o.im ? 0 : a; v -= a; o.sg = o.tp == 6 ? 5 : 3;
    sfx(o.sh || o.im ? 32 : 33, x, y, z);
    FX.flash(x, y, z, 2, .3, .6, 1.5, .08);
    if (!o.sh && !o.im) FX.burst(20, x, y, z, 6, .5, .05, .4, 1, 3, 0, 6);
  } else if (o.tp != 6) o.sg = 3;
  return v;
}
// Hook: called by the core when enemy o dies (after the common death effects).
export function died(o) {
  if (o.tp == 5 || o.el == 1) blast(o);
  if (o.tp == 14 && !cnt(14) && G.boss) { G.boss.vt = 8; sfx(33, o.x, o.y, o.z, 1, .6); shake(.5); }
  if (isBoss(o.tp)) for (const q of ents) if (q.hp > 0) { q.hp = 0; FX.boom(q.x, q.y + q.hh / 2, q.z, q.r * 2); }
}

// Behaviour of all enemies for one step. Returns the number of awake enemies.
export function enemies(step) {
  dt = step; hzT -= dt;
  if (lv != L.rooms) { lv = L.rooms; waves = []; }
  waves = waves.filter((w) => {
    w.r += w.v * dt;
    if (!w.h && abs(hypot(pl.x - w.x, pl.z - w.z) - w.r) < .6 && pl.y < w.y + .45) { w.h = 1; damage(w.d, w.x, w.z); }
    return w.r < w.m;
  });
  let heat = 0;
  for (let i = 0; i < ents.length; i++) {
    e = ents[i]; T = ET[e.tp];
    if (e.hp <= 0) continue;
    // speed and attack rate: slow, swift elite, enraged matriarch; attack rate also: difficulty, +2.5 % for each floor
    const r = e.r, h = e.hh, fly = FLY(e.tp), slow = e.sl > 0 ? .5 : 1, P = PH[e.tp], q = slow * (e.el == 3 ? 1.4 : 1) * (e.tp == 12 && e.ph ? 1.3 : 1), ft = T[1] ? r : .3;
    e.t = G.t; e.h = max(0, e.h - dt * 12); e.a = max(0, e.a - dt * 2.5);
    e.cd -= dt * q * (G.hard ? 1.3 : 1) * (1 + min(G.floor, 16) * .025);
    e.mt -= dt;
    dx = pl.x - e.x; dz = pl.z - e.z; d = hypot(dx, dz) || .01;
    if ((e.lt -= dt) < 0) {
      e.lt = .12 + rnd() * .06;
      e.los = d < 45 && los(e.x, e.y + h * .8, e.z, pl.x, pl.y + 1.1, pl.z);
      e.wl = e.los && (fly || d < 30 && clear());
    }
    if (!e.st) {
      const p = PD[cell(e.x, e.z)];
      if (e.los && d < 22 || G.noise && p >= 0 && p < 26) wake(e);
      if (!fly) vert(e, dt, ft, h);
      continue;
    }
    heat++;
    if (e.sm && (e.sg -= dt) < 0) e.sh = min(e.sm, e.sh + e.sm * dt / 2);
    if (P && e.hp < e.mh * P[e.ph]) { e.ph++; snd(47); G.shake = 1; G.alarm = 1; AC[e.tp](-2); }
    mx = dx / d; mz = dz / d; face = e.los;
    sp = T[1] * q;
    // telegraph, then the attack (and the rest of a burst, 0.13 s apart)
    if (e.wu > 0) { face = 1; e.k = 1 - e.wu / e.wt; if ((e.wu -= dt * slow) <= 0) { e.wu = e.k = 0; e.nb = e.bc; e.bt = 0; } }
    if (e.nb > 0 && (e.bt -= dt) <= 0) { e.nb--; e.bt = .13; e.a = 1; e.cd = T[6] * (.8 + rnd() * .5); AC[e.tp](e.wn); }
    // modes 2..7 end after their timer; stunned (3): no move, e.sn for the model
    if (e.m > 1 && e.mt < 0) e.m = 0;
    e.sn = e.m == 3 && e.mt / 1.5;
    BH[e.tp]();
    if (e.m == 3) sp = 0;
    if (e.wu > 0 || e.nb > 0) sp *= T[7];
    if (e.m == 1) {
      // leap: ballistic, contact damage once
      move(e, e.vx * dt, e.vz * dt, r, h);
      if (!e.hd && touch(.4)) { e.hd = 1; dmg(T[4]); snd(17); }
      vert(e, dt, r, h);
      if (e.gnd && e.mt < 0 || e.mt < -1.5) { e.m = 0; AC[e.tp](-1); }
      mx = e.cx; mz = e.cz; face = 0;
    } else {
      // walk: wall sliding, never into a pit; when fully blocked, go sideways for a moment
      if ((e.ut -= dt) > 0 && e.m != 2) { mx = e.ux; mz = e.uz; }
      const l = hypot(mx, mz) || 1, s = sp * dt;
      mx /= l; mz /= l;
      const b = s && (!fly && FL[cell(e.x + mx * (r + .3), e.z + mz * (r + .3))] & 32 ? 3 : move(e, mx * s, mz * s, r, h));
      if (b && e.m == 2) { e.m = 3; e.mt = 1.5; shake(.4); snd(15, 1, .5); FX.burst(10, e.x + mx * r, e.y + 1, e.z + mz * r, 4, .5, .05, 3, 2, 1, 0, 10); }
      if (b == 3) { e.ut = .4 + rnd() * .4; e.sd = -e.sd; e.ux = -mz * e.sd; e.uz = mx * e.sd; }
      e.w += s * (h < 1 ? 5 : 2.4) / e.sz;
      if (!fly) vert(e, dt, ft, h);   // static enemies: small foot (no standing on a pillar next to it)
    }
    // turn (the shieldbearer slowly)
    const da = (((face ? atan2(dx, -dz) : atan2(mx, -mz)) - e.yaw) % 6.2832 + 9.4248) % 6.2832 - PI;
    e.yaw += e.tp == 6 ? max(-1.5 * dt, min(1.5 * dt, da)) : da * min(1, dt * (isBoss(e.tp) ? 3 : 9));
    // keep apart from the player (static enemies and bosses push the player) and from each other
    const fe = fix(e);
    if (d < r + .7 && hgt() && e.m != 2) {
      const p = r + .7 - d, ux = dx / d * p, uz = dz / d * p;
      if (fe) { if (!blk(pl.x + ux, pl.y, pl.z + uz, .3, 1.75)) { pl.x += ux; pl.z += uz; } }
      else if (!blk(e.x - ux, e.y, e.z - uz, r, h)) { e.x -= ux; e.z -= uz; }
    }
    for (let j = i + 1; j < ents.length; j++) {
      const o = ents[j], ox = o.x - e.x, oz = o.z - e.z, od = hypot(ox, oz) || .01, p = (r + o.r - od) / 2, fo = fix(o);
      if (p > 0 && abs(o.y - e.y) < 1.5 && !(fe && fo)) {
        const px = ox / od * p, pz = oz / od * p, a = fe ? 0 : 1 + fo, c = fo ? 0 : 1 + fe;
        if (!blk(e.x - px * a, e.y, e.z - pz * a, r, h)) { e.x -= px * a; e.z -= pz * a; }
        if (!blk(o.x + px * c, o.y, o.z + pz * c, o.r, o.hh)) { o.x += px * c; o.z += pz * c; }
      }
    }
  }
  return heat;
}

// Draws the enemies (models, blob shadows) and the telegraphs: charge glows, aim lasers, ground rings, shields, beams.
export function drawEnemies(t) {
  const c = R.cam, fx = sin(c.yaw), fz = -cos(c.yaw), fl = .6 + sin(t * 25) * .4;
  for (const o of ents) {
    const dx = o.x - c.x, dz = o.z - c.z, s = o.sz, q = muz(o), k = o.nb > 0 ? 1 : o.k;
    if (dx * dx + dz * dz < 4900 && dx * fx + dz * fz > -3 - o.r) {
      trs(M, MD.ID, o.x, o.y, o.z, 0, -o.yaw, 0);
      MD.enemy(o.tp, M, o);   // the model scales itself by e.sz
      R.part(o.x, ground(o.x, o.z, .1), o.z, o.r * 1.5, 0, 0, 0, .85, 0, 1, 0, 1);
    }
    // charge glow at the muzzle
    if (o.wu > 0 || o.nb > 0) { R.part(q[0], q[1], q[2], .08 + .3 * k, 2.5 * k, .8 * k, .2 * k, 0); R.light(q[0], q[1], q[2], 1.5 + 3 * k, 2 * k, .6 * k, .15 * k, 1); }
    // ground ring of a telegraph (stomp, landing spot)
    if (o.rr && (o.wu > 0 || o.m == 1)) R.part(o.gx, o.gy + .05, o.gz, o.rr * (o.m == 1 ? 1 : .6 + .4 * o.k), 1.6 * fl, .3 * fl, .1 * fl, 0, 0, 1, 0, 4);
    // sniper aim laser (locked: brighter and blinking), warden beam (thin line = telegraph, wide = sweep)
    if (o.tp == 7 && o.wu > 0 || o.tp == 11 && (o.m == 6 || o.wu > 0 && !o.wn)) {
      const b = o.m == 6 ? 1 : o.wu < .25 ? fl * 1.5 : .3 + o.k * .5;
      R.part(q[0], q[1], q[2], o.m == 6 ? .12 : o.wu < .25 ? .03 : .015, 3 * b, .2 * b, .1 * b, 0, o.bx, o.by, o.bz, 2);
    }
    // laser arms of the core
    if (o.arms) for (const a of o.arms) { R.part(a[0], a[1], a[2], .07, 3, .35, .12, 0, a[3], a[4], a[5], 2); R.light(a[3], a[4], a[5], 2.5, 2, .3, .1); }
    // pylon link beam to the boss, immune shell
    const b = G.boss;
    if (o.tp == 14 && b) R.part(o.x, o.y + o.hh, o.z, .04 + .02 * fl, .4, 1.2, 2.5, 0, b.x, b.y + b.hh * .6, b.z, 2);
    if (o.im) R.part(o.x, o.y + o.hh * .55, o.z, o.hh * .9, .1, .25, .6, 0, 0, 0, 0, 3);
    // shields: front disc of the shieldbearer, shell around an elite
    const f = o.sh / o.sm, u = o.tp == 6 && .7 * s;
    if (f > 0) R.part(o.x + sin(o.yaw) * u, o.y + o.hh / 2, o.z - cos(o.yaw) * u, u || o.hh * .5 + .2, .1 * f, .3 * f, .8 * f, 0, 0, 0, 0, 3);
  }
  // lob target rings, shock rings
  for (const s of shots) if (s.tr) { const k = s.k > 6 ? ACID : FIRE; R.part(s.tx, s.ty + .06, s.tz, s.tr, k[0] * 1.5 * fl, k[1] * 1.5 * fl, k[2] * 1.5 * fl, 0, 0, 1, 0, 4); }
  for (const w of waves) R.part(w.x, w.y + .06, w.z, w.r, 2.5, .8, .3, 0, 0, 1, 0, 4);
}
