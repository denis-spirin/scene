// Game core: state, player, collision, damage, world systems (doors, arenas, shops, hazards, pickups, exit), drawing.
import { W, N, FL, RM, L, fh, ch, flood, gen } from './level.js';
import { buildMesh } from './mesh.js';
import * as R from './render.js';
import * as MD from './models.js';
import * as PR from './props.js';
import * as FX from './fx.js';
import { m4, trs, clamp, rng } from './math.js';
import { sfx, music, intensity, listener } from './audio.js';
import { ET, spawnEnemy, wake, enemies, drawEnemies, hit, died } from './ai.js';
import { AT, AMAX, WN, setW, weapons, projectiles, drawWeapons, resetW, shots } from './weap.js';
export * from './weap.js';

const { sin, cos, abs, min, max, hypot, sqrt, PI, ceil } = Math, rnd = Math.random;

// st: 0 title, 1 play, 2 upgrade, 3 dead, 4 pause, 5 victory
export const G = {
  seed: 1, floor: 1, st: 0, t: 0, time: 0, ft: 0, kills: 0, msg: '', mt: 0, shake: 0, hit: 0, crit: 0, kill: 0, dd: 0, dx: 0, dz: 0, pf: 0, fr: 0,
  noise: 0, heat: 0, boss: 0, bossName: '', god: 0, obj: '', prompt: '', combo: 1, ck: 0, ct: 0, score: 0, nums: [], rr: 25, up: 0, upn: 0,
  endless: 0, hard: 0, easy: 0, mod: 0, stop: 0, alarm: 0, ar: 0, sn: 0, snt: 0, dead: [], cfg: { fov: 1.25, vol: 1, mus: 1, inv: 0, shake: 1 },
};
export const IN = { f: 0, s: 0, j: 0, fire: 0, alt: 0, d: 0, c: 0, g: 0, m: 0, use: 0 };
export const pl = {};
// picks: pickups. bars: barrels. objs: chests and shop pedestals. pools: burning patches. tele: enemies that teleport in.
export let ents = [], picks = [], bars = [], objs = [], pools = [], tele = [], exitP = 0;
export let amb = [], fired = {};   // enemies that wait for a trigger to teleport in; triggers that have fired
export const PD = new Int16Array(N), seen = new Uint8Array(N);
const M = m4(), H = {}, rooms = {};
let pdT = 0, lastPc = 0, pj = 0, pu = 0;

export const say = (s) => { G.msg = s; G.mt = 3.5; };
// Floor modifiers (from floor 7): the rules of one floor change
export const MODS = ['', 'LOW GRAVITY', 'VOLATILE MACHINES', 'SCRAP RUSH', 'OVERCLOCK'];

export function newRun() {
  Object.assign(pl, {
    hp: 100, mh: 100, ar: 0, w: 0, own: [1, 0, 0, 0, 0, 0], am: [0, 0, 0, 0, 0], sc: 0, gr: 2, gm: 2, ups: [],
    dmg: 1, rate: 1, spd: 1, cap: 1, leech: 0, spl: 1, regen: 0, dj: 0, ph: 0, dcd: 1.2, fire: 0, cryo: 0, chain: 0, mag: 1, last: 0, adr: 0,
    crit: 2, vamp: 0, exe: 0, grr: 0, bud: 0, sw2: 0, mel: 1, capa: 1, luck: 1,
  });
  Object.assign(G, { floor: 1, kills: 0, time: 0, score: 0, rr: 25, endless: 0, combo: 1, ck: 0, upn: 0 });
  loadFloor();
}

export function loadFloor() {
  gen(G.seed, G.floor);
  R.setLevel(buildMesh());
  Object.assign(pl, {
    x: L.sx, y: L.sy, z: L.sz, vx: 0, vy: 0, vz: 0, yaw: L.syaw, pitch: 0, bob: 0, gnd: 1, keys: 0, cells: 0, ey: L.sy, hz: 0, hurt: 0, dc: 0, dt: 0,
    rk: 0, roll: 0, dip: 0, slu: 0, cj: 0, jb: 0, aj: 0, slt: 0, slc: 0, inv: 0, adt: 0, pt: 0, lo: 0, hb: 0, ls: [L.sx, L.sy, L.sz], bx: L.sx, by: L.sy + 2, bz: L.sz,
  });
  { const h = min(22, ch(L.sx, L.sz) - L.sy - 2.5); if (h > 5) Object.assign(pl, { y: L.sy + h, ey: L.sy + h, gnd: 0, vy: -4, fall: 1 }); }
  ents = []; picks = []; bars = []; objs = []; pools = []; tele = []; exitP = 0; seen.fill(0); FX.clear(); resetW();
  Object.assign(G, { boss: 0, bossName: '', ar: 0, alarm: 0, ft: 0, shake: 0, nums: [], prompt: '', dead: [] });
  amb = []; fired = {};
  Object.assign(R.cam, { alarm: 0, hurt: 0, warp: 0, roll: 0 });
  for (const k in rooms) delete rooms[k];
  for (const r of L.rooms) rooms[r.i] = r;
  for (const s of L.sp) {
    const o = { t: s.t, n: s.n, x: s.x, y: s.y, z: s.z, o: 0, yaw: s.yaw };
    o.tg = s.tg;
    if (s.t == 'e') { if (s.tele) amb.push(s); else { const e = spawnEnemy(s.n, s.x, s.y, s.z, 0, s.el); if (s.tg) e.dm = 1, e.tg = s.tg; } }
    else if (s.t == 'bar') bars.push({ x: s.x, y: s.y, z: s.z, hp: 15, f: 0 });
    else if (s.t == 'exit') exitP = s;
    else if (s.t == 'sw') objs.push(o);
    else if (s.t == 'chest' || s.t == 'shop') { o.c = [40, 40, 100][s.n] + G.floor * [8, 8, 20][s.n]; objs.push(o); }
    else picks.push(o);
  }
  // Which weapon a weapon pickup gives comes from the seed, so the arsenal differs from run to run.
  {
    const r = rng(G.seed + G.floor * 131), un = [1, 2, 3, 4, 5].filter((w) => !pl.own[w] && w < G.floor + 3);
    for (const p of picks) if (p.t == 'w' && un.length) p.n = un.splice(r() * un.length | 0, 1)[0];
    for (const p of picks) if (p.t == 'key' && !(p.n > 0 && p.n < 4)) p.n = 0;
    G.mod = G.floor > 6 && !L.boss ? 1 + r() * 4 | 0 : 0;
  }
  if (!L.sub && G.floor > 1) pl.hp = pl.mh;   // a new sector starts with a full repair
  for (const e of ents) if (e.tp == 10) { const r = rooms[RM[(e.z | 0) * W + (e.x | 0)]]; if (r && r.k == 1) e.rm = r; }
  pdT = 0; lastPc = (L.sz | 0) * W + (L.sx | 0);
  music(G.seed, G.floor, L.boss ? 1 : 0);
  objective();
  if (G.mod) say('MODIFIER // ' + MODS[G.mod]);
}

// The exit opens when the objective of the floor is complete.
export const exitOpen = () => L.boss ? !G.boss : [!picks.some((p) => p.t == 'key' && !p.n), pl.cells > 2, !ents.some((e) => e.tp == 10)][L.obj];
const KEY = ['', 'RED', 'BLUE', 'YELLOW'];
// A trigger fires one time: its sealed doors open, its dormant enemies wake, its ambush enemies teleport in.
export function fire(id, msg) {
  if (!id || fired[id]) return;
  fired[id] = 1;
  for (const d of L.doors) if (d.tg == id) d.op = 1, d.lk = 0;
  for (const e of ents) if (e.tg == id) { e.dm = 0; wake(e, 1); }
  amb = amb.filter((s) => s.tg != id || (tele.push({ x: s.x, y: s.y, z: s.z, n: s.n, el: s.el, t: .6 + rnd() * .8 }), 0));
  if (msg) say(msg);
  sfx(31, undefined, 0, 0, .5, 1.3);
}
function objective() {
  G.obj = exitOpen() ? 'REACH THE EXIT' : L.boss ? 'DESTROY ' + (G.bossName[3] == ' ' ? '' : 'THE ') + G.bossName
    : [picks.some((p) => p.t == 'key' && !p.n) ? 'FIND THE KEY' : 'FIND THE EXIT', 'COLLECT 3 POWER CELLS', 'DESTROY THE HIVES'][L.obj];
}

// ---------- collision
export function blk(x, y, z, r, h) {
  const n = r > .5 ? ceil(r * 2) + 1 : 2;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const px = x - r + i * 2 * r / (n - 1), pz = z - r + j * 2 * r / (n - 1);
    if (fh(px, pz) > y + .3 || ch(px, pz) < y + h - .01) return 1;
  }
  return 0;
}
export function move(o, dx, dz, r, h) {
  let b = 0;
  if (blk(o.x + dx, o.y, o.z, r, h)) b = 1; else o.x += dx;
  if (blk(o.x, o.y, o.z + dz, r, h)) b |= 2; else o.z += dz;
  return b;
}
export const ground = (x, z, r) => max(fh(x - r, z - r), fh(x + r, z - r), fh(x - r, z + r), fh(x + r, z + r), fh(x, z));
// gravity + ground contact. Returns the landing speed when the entity lands.
export function vert(o, dt, r, h, gr = 21) {
  let g = ground(o.x, o.z, r), land = 0;
  const was = o.gnd;
  if (g > o.y + 1.5) g = o.y;   // inside a wall or a closed door: do not lift the entity
  o.vy -= gr * dt; o.y += o.vy * dt;
  if (o.y <= g || was && o.vy <= 0 && o.y - g < .35) { if (!was) land = -o.vy; o.y = g; o.vy = 0; o.gnd = 1; } else o.gnd = 0;
  // ceiling: only above open cells (a corner of a large entity can be in a wall cell)
  const cc = (x, z) => { const c = ch(x, z); return c > fh(x, z) ? c : 1e9; }, c = min(cc(o.x - r, o.z - r), cc(o.x + r, o.z - r), cc(o.x - r, o.z + r), cc(o.x + r, o.z + r));
  if (o.y + h > c) { o.y = c - h; if (o.vy > 0) o.vy = 0; }
  return land;
}

// ray against a vertical cylinder. Returns distance or 1e9.
export function cyl(ox, oy, oz, dx, dy, dz, cx, cy, cz, r, h) {
  const fx = ox - cx, fz = oz - cz, a = dx * dx + dz * dz, b = fx * dx + fz * dz, c = fx * fx + fz * fz - r * r;
  let t0 = 0, t1 = 1e9;
  if (a < 1e-6) { if (c > 0) return 1e9; }
  else { const d = b * b - a * c; if (d < 0) return 1e9; const s = sqrt(d); t0 = (-b - s) / a; t1 = (-b + s) / a; }
  if (abs(dy) > 1e-6) { let a0 = (cy - oy) / dy, a1 = (cy + h - oy) / dy; if (a0 > a1) { const t = a0; a0 = a1; a1 = t; } t0 = max(t0, a0); t1 = min(t1, a1); }
  else if (oy < cy || oy > cy + h) return 1e9;
  return t1 >= t0 && t1 > 0 ? max(t0, 0) : 1e9;
}
// size of an enemy: radius, height (elites are larger: e.sz)
export const er = (e) => ET[e.tp][2] * (e.sz || 1), eh = (e) => ET[e.tp][3] * (e.sz || 1);
// Ray against the world and (optionally) the enemies and barrels. Result in H: t, w (hit world), e, b, normal.
export function ray(ox, oy, oz, dx, dy, dz, mx, noEnt) {
  let t = 0, x, y, z;
  const sol = (q) => { x = ox + dx * q; y = oy + dy * q; z = oz + dz * q; return fh(x, z) > y || ch(x, z) < y; };
  for (; t < mx; t += .15) if (sol(t)) break;
  H.w = t < mx && t > 0; H.e = H.b = 0;
  if (H.w) {
    let a = t - .15, b = t;
    for (let i = 0; i < 6; i++) { const m = (a + b) / 2; if (sol(m)) b = m; else a = m; }
    sol(b); const x1 = x, y1 = y;
    sol(a);
    H.nx = H.ny = H.nz = 0;
    if (fh(x, z) > y1 || ch(x, z) < y1) H.ny = dy < 0 ? 1 : -1;
    else if (fh(x1, z) > y1 || ch(x1, z) < y1) H.nx = dx < 0 ? 1 : -1; else H.nz = dz < 0 ? 1 : -1;
    t = a;
  }
  H.t = min(t, mx);
  if (!noEnt) {
    for (const e of ents) { const q = cyl(ox, oy, oz, dx, dy, dz, e.x, e.y, e.z, er(e) + .1, eh(e)); if (q < H.t) { H.t = q; H.e = e; } }
    for (const b of bars) { const q = cyl(ox, oy, oz, dx, dy, dz, b.x, b.y, b.z, .36, 1.1); if (q < H.t) { H.t = q; H.b = b; H.e = 0; } }
  }
  return H;
}
// free line between two points (world only)
export const los = (x, y, z, tx, ty, tz) => { const l = hypot(tx - x, ty - y, tz - z) || 1; return !ray(x, y, z, (tx - x) / l, (ty - y) / l, (tz - z) / l, l, 1).w; };

// ---------- damage
export function damage(d, x, z) {
  if (G.god || G.st != 1 || pl.inv > 0) return;
  d *= (G.hard ? 1.35 : G.easy ? .6 : 1) * (G.mod == 4 ? 1.3 : 1) * (1 + (G.floor - 1) * .04) * (1 + (G.floor > 12) * .15 * ((G.floor - 1) / 12 | 0));
  pl.rgt = 3;
  const a = min(pl.ar, d * .6); pl.ar -= a; pl.hp -= d - a;
  pl.hurt = max(pl.hurt, min(1, .3 + d / 25)); G.shake = max(G.shake, min(.6, d / 20)); pl.roll += (rnd() - .5) * min(.1, d / 150); sfx(9);
  if (x != null) { G.dx = x; G.dz = z; G.dd = 1; }
  if (pl.hp <= 0) {
    if (pl.sw2) {
      pl.sw2--; pl.hp = pl.mh / 2; pl.inv = 2; say('SECOND WIND'); sfx(47); FX.ring(pl.x, pl.y + .1, pl.z, 6, .4, 1, .6);
      for (const e of ents) if (hypot(e.x - pl.x, e.z - pl.z) < 7) hurt(e, 60, e.x, e.y + 1, e.z, 2, e.x - pl.x, e.z - pl.z);
    } else { pl.hp = 0; G.st = 3; sfx(22); }
  }
}
// damage number at a point (joins the last number of the same enemy when it is fresh)
function num(e, x, y, z, v, c) {
  if (e.nm && e.nm.t < .3) { e.nm.v += v; e.nm.c |= c; return; }
  G.nums.push(e.nm = { x, y, z, v, c, t: 0 }); if (G.nums.length > 24) G.nums.shift();
}
// scrap shards that fly out and then to the player
export function scrap(x, y, z, v) {
  for (let n = clamp(v / 4 | 0, 1, 7), i = n; i--;) picks.push({ t: 'sc', v: ceil(v / n), x, y, z, vx: rnd() * 6 - 3, vy: 3 + rnd() * 3, vz: rnd() * 6 - 3, l: 30 });
}
export const drop = (x, z, t, n) => picks.push({ t, n, x, y: ground(x, z, .2), z });
// k: damage kind (see hit() in ai.js). (dx,dz): direction of the shot. cr: critical hit.
export function hurt(e, d, x, y, z, k = 0, dx = 0, dz = 0, cr = 0) {
  if (e.hp <= 0) return;
  if (e.rm && !e.rm.st) return say('SHIELDED // ENTER THE ROOM');
  if (pl.exe && e.hp < e.mh * .3) d *= 2;
  d = hit(e, d * (cr ? pl.crit : 1), x, y, z, k, dx, dz);
  wake(e);
  if (d <= 0) return;
  e.hp -= d; e.h = .5;
  num(e, x, y, z, d, cr);
  FX.burst(cr ? 9 : 5, x, y, z, 5, .35, .04, 4, cr ? 3.5 : 2, .6, 0, 10);
  sfx(cr ? 28 : 6, x, y, z, .5);
  G.hit = .15; if (cr) { G.crit = .25; if (!pl.lc) pl.hp = min(pl.mh, pl.hp + pl.vamp); pl.lc = 1; }
  if (!k && pl.fire) e.bn = 3;
  if ((k == 1 || k == 6) && pl.cryo) e.sl = 1.5;
  if (e.hp <= 0) kill(e, k);
}
function kill(e, k) {
  const cy = e.y + eh(e) / 2, boss = e == G.boss, c0 = G.combo;
  G.kills++; G.kill = .3; G.ck++; G.ct = 1; G.combo = 1 + min(4, G.ck >> 1);
  if (G.combo > c0) sfx(51, undefined, 0, 0, .6, .8 + G.combo * .1);
  if (!e.nr) G.score += e.mh * G.combo * (1 + G.floor / 4) | 0;
  pl.hp = min(pl.mh, pl.hp + pl.leech); if (pl.adr) pl.adt = 3;
  G.stop = boss ? .3 : e.mh > 150 ? .07 : G.stop;
  sfx(8, e.x, cy, e.z, 1, boss ? .5 : 1);
  FX.boom(e.x, cy, e.z, er(e) * 2.2);
  e.h = e.a = 0;
  FX.wreck(() => { trs(M, MD.ID, e.x, e.y, e.z, 0, -e.yaw, 0); MD.enemy(e.tp, M, e); }, e.x, cy, e.z);
  if (k == 3) pl.ar = min(100, pl.ar + (pl.mel > 1 ? 15 : 0));
  if (!boss && !e.nr && e.tp != 10 && e.tp != 14) G.dead.push({ tp: e.tp, x: e.x, y: e.y, z: e.z, el: e.el, t: 25 });
  if (e.nr) { }   // from a hive or rebuilt: no reward
  else if (scrap(e.x, cy, e.z, (boss ? 150 : e.mh / 20 + 1) * (.85 + G.combo * .15) * (pl.mag > 1 ? 1.5 : 1) * (G.mod == 3 ? 2 : 1)), k == 3 && rnd() < .35) drop(e.x, e.z, 'hp', 1);
  else if (rnd() < .28 * pl.luck) {
    // drop what the player needs: health when low, else ammo for an owned weapon, else armour
    const a = [1, 2, 3, 4].filter((i) => pl.own.some((o, w) => o && AT[w] == i) && pl.am[i] < AMAX[i] * pl.cap * .6);
    pl.hp < pl.mh * .5 && rnd() < .6 ? drop(e.x, e.z, 'hp') : a.length && rnd() < .75 ? drop(e.x, e.z, 'a', a[rnd() * a.length | 0]) : drop(e.x, e.z, 'ar');
  }
  if (pl.chain) explode(e.x, cy, e.z, 2.8, 35, 3);
  if (G.mod == 2 && !boss) explode(e.x, cy, e.z, 3, 30, 2);
  died(e);
  if (boss) {
    G.boss = 0; G.shake = 2; tele = []; pl.mh += 10; pl.hp += 10; say(G.bossName + ' DESTROYED // EXIT OPEN'); for (let i = 0; i < 6; i++) FX.boom(e.x + rnd() * 4 - 2, e.y + rnd() * 3, e.z + rnd() * 4 - 2, 2.5);
    for (const o of ents) if (o != e) hurt(o, 1e4, o.x, o.y + 1, o.z, 2);
  }
}
// Damage to a secret wall near a point. Opens it when its strength is gone.
export function crack(x, z, d) {
  for (const o of L.doors) if (o.lk == 2 && !o.op && hypot(o.x - x, o.z - z) < 1.6 && (o.hp = (o.hp || 60) - d) <= 0) {
    o.op = o.o = 1; sfx(46); say('SECRET FOUND'); G.score += 500; FX.gib(14, o.x, o.y + 1.2, o.z, [.5, .5, .5, 20]); FX.boom(o.x, o.y + 1.2, o.z, 1.6);
  }
}
// who: 0 enemy blast (hurts the player), 1 player blast (hurts enemies, the player less), 2 neutral (barrel, bomber: hurts all)
export function explode(x, y, z, r, d, who) {
  FX.boom(x, y, z, r);
  sfx(4, x, y, z);
  const pd = hypot(pl.x - x, pl.y + .9 - y, pl.z - z);
  G.shake = max(G.shake, clamp(1.6 - pd / 9, 0, 1.2));
  const vis = (tx, ty, tz) => los(x, y + .1, z, tx, ty, tz);
  if (who < 3 && pd < r && vis(pl.x, pl.y + .9, pl.z)) { damage(d * (1 - pd / r) * (who == 1 ? .35 : who ? .5 : 1), x, z); pl.vx += (pl.x - x) / (pd + .5) * 6; pl.vz += (pl.z - z) / (pd + .5) * 6; pl.vy += 3; }
  if (who) for (const e of ents) { const cy = e.y + eh(e) / 2, q = max(0, hypot(e.x - x, cy - y, e.z - z) - er(e)); if (q < r && vis(e.x, cy, e.z)) hurt(e, d * (1 - q / r), e.x, cy, e.z, 2, e.x - x, e.z - z); }
  for (const b of bars) if (b.hp > 0 && hypot(b.x - x, b.y - y, b.z - z) < r && vis(b.x, b.y + .6, b.z)) { b.hp = 0; b.f = .1 + rnd() * .2; }
  if (who) crack(x, z, d);
  if (who == 1) for (const s of shots) if (s.hm && hypot(s.x - x, s.y - y, s.z - z) < r) s.l = 0, s.dud = 1;
}

// ---------- arenas: a room locks, waves teleport in, the room opens when all are dead
const MIX = [0, 0, 1, 1, 2, 5, 5, 3, 6, 6, 7, 8, 9, 9];
function wave(a) {
  a.w++;
  for (let n = (2 + a.w + G.floor / 2) * (a.r.big ? 2.2 : 1) | 0; n--;) {
    const far = a.r.pts.filter((p) => hypot(p.x - pl.x, p.z - pl.z) > 6), ps = far.length ? far : a.r.pts, p = ps[rnd() * ps.length | 0];
    tele.push({ x: p.x, y: p.y, z: p.z, n: MIX[rnd() * min(MIX.length, 2 + G.floor * 1.5) | 0], el: G.floor > 3 && rnd() < .1 ? 1 + rnd() * 3 | 0 : 0, t: .8 + rnd() * .6, r: a.r });
  }
  sfx(38, pl.x, pl.y, pl.z);
}
function arena(pc) {
  const r = rooms[RM[pc]], a = G.ar;
  if (r && r.k == 1 && !r.st && pl.x > r.x + .4 && pl.x < r.x1 - .4 && pl.z > r.z + .4 && pl.z < r.z1 - .4) {
    r.st = 1; G.ar = { r, w: 0, n: G.floor > 6 ? 3 : 2 }; G.alarm = 1; sfx(31); say('LOCKDOWN // SURVIVE');
    for (const d of r.dr) if (!d.lk) d.lk = 1;
    for (const e of ents) if (e.x > r.x && e.x < r.x1 && e.z > r.z && e.z < r.z1) { e.ar = r; wake(e, 1); }
    wave(G.ar);
  } else if (a && !tele.length && !ents.some((e) => e.ar == a.r)) {
    if (a.w < a.n) wave(a);
    else {
      G.ar = G.alarm = 0; a.r.st = 2; sfx(55); say('ROOM CLEAR'); G.score += 300 * G.floor;
      for (const d of a.r.dr) if (d.lk == 1) d.lk = 0;
      scrap(pl.x, pl.y + 1, pl.z, 15 + G.floor * 5); drop(a.r.pts[0].x, a.r.pts[0].z, 'hp'); drop(a.r.pts[1].x, a.r.pts[1].z, 'gr');
    }
  }
}

// ---------- update
export function update(dt) {
  if (G.stop > 0) { G.stop -= dt; dt *= .06; }
  G.t += dt; G.time += dt; G.ft += dt; G.fr++;
  G.mt -= dt; G.hit -= dt; G.crit -= dt; G.kill -= dt; G.dd -= dt * 1.2; G.pf = max(0, G.pf - dt * 3); G.shake = max(0, G.shake - dt * 3.5);
  if ((G.ct -= dt / 4) < 0) G.combo = 1, G.ck = 0;
  if ((G.snt -= dt) < 0) G.sn = 0;   // scrap picked up in a row plays a rising scale
  for (const n of G.nums) n.t += dt, n.y += dt * .8;
  G.nums = G.nums.filter((n) => n.t < .9);
  const c = R.cam;

  // --- player movement
  const spd = 7.2 * pl.spd * (pl.adt > 0 ? 1.25 : 1);
  let wx = sin(pl.yaw) * IN.f + cos(pl.yaw) * IN.s, wz = -cos(pl.yaw) * IN.f + sin(pl.yaw) * IN.s;
  const wl = hypot(wx, wz);
  { const q = spd / max(1, wl); wx *= q; wz *= q; }   // an analog stick can give less than full speed
  for (const k of ['dc', 'dt', 'inv', 'adt', 'pt', 'slt', 'slc', 'cj', 'jb', 'hz']) pl[k] -= dt;
  // dash: a short burst in the move direction
  if (IN.d && pl.dc < 0 && wl) {
    pl.dc = pl.dcd; pl.dt = .17; pl.vx = wx * 2.8; pl.vz = wz * 2.8; sfx(44, undefined, 0, 0, .5);
    if (pl.ph) pl.inv = .3;
  }
  if (pl.ph && pl.dt > 0) for (const e of ents) if (!e.dh && hypot(e.x - pl.x, e.z - pl.z) < er(e) + .9) { e.dh = 1; hurt(e, 45, e.x, e.y + 1, e.z, 7, pl.vx, pl.vz); }
  if (pl.dt <= 0) for (const e of ents) e.dh = 0;
  // slide: low and fast, keeps its direction
  if (IN.c && pl.slc < 0 && pl.gnd && wl) { pl.slt = .6; pl.slc = 1.1; pl.vx = wx * 1.7; pl.vz = wz * 1.7; sfx(53, undefined, 0, 0, .5); }
  const k = min(1, dt * (pl.dt > 0 || pl.pt > 0 ? .6 : pl.slt > 0 ? 1.2 : pl.gnd ? 11 : 2.6));
  pl.vx += (wx - pl.vx) * k; pl.vz += (wz - pl.vz) * k;
  // jump: buffered, with a short grace time after an edge; a second jump in the air with the upgrade
  if (pl.gnd) pl.cj = .1, pl.aj = 0;
  if (IN.j && !pj) pl.jb = .12;
  pj = IN.j;
  if (pl.jb > 0 && (pl.cj > 0 || pl.dj && !pl.aj)) {
    if (pl.cj <= 0) { pl.aj = 1; sfx(45, undefined, 0, 0, .5); FX.ring(pl.x, pl.y, pl.z, 1, .5, .7, 1); }
    pl.vy = 7.4; pl.gnd = 0; pl.jb = pl.cj = 0;
  }
  // jump pads
  for (const p of L.pads) if (pl.pt < 0 && hypot(p.x - pl.x, p.z - pl.z) < .7 && abs(p.y - pl.y) < .5) {
    pl.vx = p.vx; pl.vy = p.vy; pl.vz = p.vz; pl.gnd = 0; pl.pt = .6; pl.cj = 0; sfx(39); FX.ring(p.x, p.y + .1, p.z, 1.5, .3, .8, 1);
  }
  // teleporters, zone triggers
  for (const p of L.tps || []) if (pl.pt < 0 && hypot(p.x - pl.x, p.z - pl.z) < .7 && abs(p.y - pl.y) < 1) {
    FX.ring(p.x, p.y + .1, p.z, 2, .5, 1, 2); pl.x = p.tx; pl.y = pl.ey = p.ty; pl.z = p.tz; pl.yaw = p.yaw ?? pl.yaw; pl.vx = pl.vz = 0; pl.pt = 1; pl.ls = [p.tx, p.ty, p.tz];
    sfx(38); G.pf = 1; FX.ring(p.tx, p.ty + .1, p.tz, 2, .5, 1, 2);
  }
  for (const q of L.trg || []) if (hypot(q.x - pl.x, q.z - pl.z) < q.r) fire(q.id, q.msg);
  G.dead = G.dead.filter((q) => (q.t -= dt) > 0);
  move(pl, pl.vx * dt, pl.vz * dt, .3, 1.75);
  const land = vert(pl, dt, .3, 1.75, G.mod == 1 ? 11 : 21);
  if (land > 6) { sfx(15, undefined, 0, 0, min(1, land / 12)); G.shake = max(G.shake, land / 25); pl.dip = min(.25, land / 50); }
  if (land && pl.fall) { pl.fall = 0; G.shake = .9; sfx(4, undefined, 0, 0, .35, .6); FX.ring(pl.x, pl.y + .05, pl.z, 5, 1, .8, .5); FX.burst(14, pl.x, pl.y + .2, pl.z, 4, 1.2, .5, .02, .018, .016, .5, -1, 0, 1); }
  pl.ey = abs(pl.y - pl.ey) > 1.2 || !pl.gnd ? pl.y : pl.ey + (pl.y - pl.ey) * min(1, dt * 16);
  const sp2 = hypot(pl.vx, pl.vz);
  if (pl.gnd && sp2 > 1 && pl.slt < 0) { const b = pl.bob; pl.bob += sp2 * dt * 1.75; if ((b / PI | 0) != (pl.bob / PI | 0)) sfx(14, undefined, 0, 0, .35, (pl.ft ^= 1) ? .9 : 1.1); }
  pl.pitch = clamp(pl.pitch, -1.5, 1.5);
  pl.hurt = max(0, pl.hurt - dt * 4);
  if ((pl.rgt -= dt) < 0 && pl.ar < 25 + 25 * pl.regen && pl.regen) pl.ar += dt * 3;
  const pc = (pl.z | 0) * W + (pl.x | 0);
  // sludge, pits
  if (FL[pc] & 2 && pl.gnd) { if (pl.hz < 0) { pl.hz = .5; damage(6); G.pf = .6; } if ((pl.slu += dt) > 2.5) pl.y = -99; } else pl.slu = 0;
  if (pl.y < pl.ls[1] - 9) { pl.x = pl.ls[0]; pl.y = pl.ey = pl.ls[1]; pl.z = pl.ls[2]; pl.vx = pl.vy = pl.vz = 0; pl.inv = 0; damage(15); pl.inv = 1; say('RECOVERED FROM THE VOID'); }
  // low health
  pl.lo = clamp(1 - pl.hp / 35, 0, 1);
  if (pl.lo && (pl.hb -= dt) < 0) { pl.hb = .9; sfx(50, undefined, 0, 0, pl.lo); }

  // --- camera
  pl.rk *= 1 - min(1, dt * 9); pl.dip *= 1 - min(1, dt * 7);
  pl.roll += (-IN.s * .022 * min(1, sp2 / 4) - pl.roll) * min(1, dt * 8);
  const sh = G.shake * G.cfg.shake * .03;
  c.x = pl.x; c.z = pl.z; c.y = pl.ey + 1.6 + sin(pl.bob * 2) * .03 * min(1, sp2 / 5) - pl.dip - (pl.slt > 0 ? .55 * min(1, pl.slt * 6, (.6 - pl.slt) * 12) : 0);
  c.fov = G.cfg.fov * (1 - pl.zm * .62) + max(0, pl.dt) * .9 + max(0, pl.slt) * .15;
  c.yaw = pl.yaw + (rnd() - .5) * sh; c.pitch = pl.pitch + pl.rk + (rnd() - .5) * sh;
  c.roll = pl.roll + (rnd() - .5) * sh * .5;
  c.hurt = max(pl.hurt, pl.lo * (.35 + .15 * sin(G.t * 7))); c.warp = max(0, pl.dt * 4, pl.pt); c.alarm += (G.alarm - c.alarm) * min(1, dt * 2);
  listener(c.x, c.y, c.z, c.yaw);

  // --- weapons
  G.noise = 0;
  weapons(dt);

  // --- flow field towards the player, map exploration, last safe place, objective text
  if ((pdT -= dt) < 0 && pl.gnd) {
    pdT = .25;
    if (flood(pc, PD) < 30) flood(lastPc, PD); else { lastPc = pc; if (!(FL[pc] & 34)) pl.ls = [pl.x, pl.y, pl.z]; }
    for (let i = 0; i < N; i++) if (PD[i] >= 0 && PD[i] < 13) seen[i] = 1;
    objective();
  }
  arena(pc);

  // --- doors. lk: 1 locked by an arena, 2 secret wall (opens when broken), 3 sealed (opens by its trigger), 4-6 key door.
  // op: stays open
  for (const d of L.doors) {
    let near = hypot(pl.x - d.x, pl.z - d.z) < 2.7 && abs(pl.y - d.y) < 2.5;
    if (near && d.lk > 3) {
      if (pl.keys >> d.lk - 3 & 1) { say(KEY[d.lk - 3] + ' DOOR OPEN'); d.lk = 0; sfx(12); }
      else if (!d.w) { d.w = 1; sfx(23); say('NEEDS THE ' + KEY[d.lk - 3] + ' KEY'); }
    } else if (!near) d.w = 0;
    // a locked door stays open while something is in the doorway
    let block = hypot(pl.x - d.x, pl.z - d.z) < 1.3;
    for (const e of ents) if (e.st) { const q = hypot(e.x - d.x, e.z - d.z); if (q < 2.4) near = 1; if (q < 1.2 + er(e)) block = 1; }
    const o = d.o;
    d.o = clamp(o + (d.op || near && !d.lk || block && d.lk == 1 ? dt : -dt) * 2.6, d.lk == 2 ? d.op | 0 : 0, 1);
    if (o != d.o && (o == 0 || o == 1)) sfx(13, d.x, d.y + 1, d.z, .6);
  }

  // --- enemies: teleport in, burn, slow, behaviour
  tele = tele.filter((s) => {
    FX.spawn(s.x + rnd() - .5, s.y + rnd() * 2, s.z + rnd() - .5, 0, 2, 0, .4, .06, .6, 1.5, 3);
    R.part(s.x, s.y + .05, s.z, 1.2 - s.t, .3, .8, 1.5, 0, 0, 1, 0, 4);
    if ((s.t -= dt) > 0) return 1;
    const e = spawnEnemy(s.n, s.x, s.y, s.z, 1, s.el); e.ar = s.r; e.nr = s.nr;
    FX.flash(s.x, s.y + 1, s.z, 6, 1, 2.5, 4, .25); FX.ring(s.x, s.y + .1, s.z, 2, .3, .8, 1.5);
  });
  for (const e of ents) {
    e.sl -= dt;
    if (e.y < pl.ls[1] - 20) hurt(e, 1e5, e.x, e.y, e.z, 2);   // fell into a pit
    if (e.kx || e.kz) { if (ET[e.tp][1]) move(e, e.kx * dt, e.kz * dt, er(e), eh(e)); e.kx *= 1 - min(1, dt * 8); e.kz *= 1 - min(1, dt * 8); }
    if (e.bn > 0) {
      e.bn -= dt; FX.spawn(e.x, e.y + eh(e) * rnd(), e.z, rnd() - .5, 1.5, rnd() - .5, .4, .12, 3, 1.2, .2);
      if ((e.bk = (e.bk || 0) - dt) < 0) { e.bk = .33; hurt(e, 7, e.x, e.y + eh(e) * .6, e.z, 4); }
    }
  }
  const heat = enemies(dt);
  ents = ents.filter((e) => e.hp > 0);
  G.heat += (min(1, heat / 4) - G.heat) * min(1, dt * .8);
  intensity(G.heat);

  // --- projectiles, mines
  projectiles(dt);
  ents = ents.filter((e) => e.hp > 0);

  // --- barrels
  for (const b of bars) if (b.hp <= 0) {
    if (!b.f) b.f = .01;
    b.f -= dt;
    FX.spawn(b.x, b.y + 1.1, b.z, rnd() - .5, 2, rnd() - .5, .3, .15, 3, 1.4, .3);
    if (b.f <= 0) { b.x1 = 1; explode(b.x, b.y + .6, b.z, 4.4, 95, 2); FX.gib(6, b.x, b.y + .6, b.z, [.8, .25, .1, 17]); }
  }
  bars = bars.filter((b) => !b.x1);
  ents = ents.filter((e) => e.hp > 0);

  // --- burning patches
  pools = pools.filter((p) => {
    if (rnd() < dt * 25) FX.spawn(p.x + (rnd() - .5) * p.r * 1.6, p.y + .1, p.z + (rnd() - .5) * p.r * 1.6, 0, 1 + rnd(), 0, .5, .12 + rnd() * .1, p.c[0] * 3, p.c[1] * 3, p.c[2] * 3);
    R.part(p.x, p.y + .04, p.z, p.r, p.c[0], p.c[1], p.c[2], 0, 0, 1, 0, 4);
    R.light(p.x, p.y + .5, p.z, p.r * 2.5, p.c[0], p.c[1], p.c[2]);
    if (pl.hz < 0 && hypot(p.x - pl.x, p.z - pl.z) < p.r && abs(pl.y - p.y) < 1) { pl.hz = .4; damage(p.d, p.x, p.z); }
    return (p.l -= dt) > 0;
  });

  // --- hazards: 0 laser beam (on for 60% of its period), 1 flame vent (burst of 0.8 s)
  for (const h of L.haz) {
    const ph = (G.t + h.ph) % h.per;
    if (!h.t) {
      const on = ph < h.per * .6, dx = h.x1 - h.x, dz = h.z1 - h.z, l = dx * dx + dz * dz, u = clamp(((pl.x - h.x) * dx + (pl.z - h.z) * dz) / l, 0, 1);
      h.on = on ? 1 : ph > h.per - .5 ? .15 : 0;
      if (on && pl.hz < 0 && hypot(pl.x - h.x - dx * u, pl.z - h.z - dz * u) < .35 && h.y > pl.y && h.y < pl.y + 1.75) { pl.hz = .4; damage(14, pl.x - dz, pl.z + dx); sfx(41); }
    } else {
      const on = ph < .8;
      h.on = on ? 1 : ph > h.per - .6 ? .15 : 0;
      if (on) {
        if (ph < dt * 1.5) sfx(42, h.x, h.y, h.z);
        if (pl.hz < 0 && hypot(pl.x - h.x, pl.z - h.z) < .8 && pl.y < h.y + 2.4 && pl.y > h.y - .5) { pl.hz = .3; damage(10, h.x, h.z); }
        for (const e of ents) if (hypot(e.x - h.x, e.z - h.z) < .9 && abs(e.y - h.y) < 1) e.bn = 2;
      }
    }
  }

  if (G.st != 1) return;

  // --- pickups
  picks = picks.filter((p) => {
    const d = hypot(p.x - pl.x, p.z - pl.z), t = p.t, n = p.n, cap = (i) => AMAX[i] * pl.cap | 0;
    if (t == 'sc') {
      // scrap: falls, bounces, then flies to the player
      if ((p.l -= dt) < 0) return 0;
      if (d < 4 * pl.mag && p.l < 29.5) { const s = 60 * dt / (d + .3); p.vx += (pl.x - p.x) * s; p.vy += (pl.y + 1 - p.y) * s; p.vz += (pl.z - p.z) * s; p.vx *= .9; p.vz *= .9; p.vy *= .9; }
      else p.vy -= 18 * dt;
      p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
      const g = fh(p.x, p.z);
      if (g > p.y + .5) { p.x -= p.vx * dt; p.z -= p.vz * dt; p.vx *= -.5; p.vz *= -.5; }
      else if (p.y < g + .15) { p.y = g + .15; p.vy = abs(p.vy) * .4; p.vx *= .8; p.vz *= .8; }
      if (d > .8 || abs(p.y - pl.y - .8) > 1.4) return 1;
      pl.sc += p.v; sfx(29, undefined, 0, 0, .5, 2 ** (min(G.sn++, 14) / 12)); G.snt = .6;
      return 0;
    }
    if (d > .9 * pl.mag || abs(p.y - pl.y) > 1.6) return 1;
    if (t == 'key' || t == 'cell') { const r = rooms[RM[(p.z | 0) * W + (p.x | 0)]]; if (r && r.k == 1 && !r.st) return 1; }
    if (t == 'hp') { if (pl.hp >= pl.mh) return 1; pl.hp = min(pl.mh, pl.hp + (n == 1 ? 10 : 25)); say(n == 1 ? '+10 HEALTH' : '+25 HEALTH'); }
    else if (t == 'ar') { if (pl.ar >= 100) return 1; pl.ar = min(100, pl.ar + 30); say('+30 ARMOUR'); }
    else if (t == 'gr') { if (pl.gr >= pl.gm) return 1; pl.gr++; say('+1 GRENADE'); }
    else if (t == 'key') { pl.keys |= 1 << n; say(n ? KEY[n] + ' KEY' : 'KEY ACQUIRED // FIND THE EXIT'); sfx(12); }
    else if (t == 'cell') { pl.cells++; say('POWER CELL ' + pl.cells + ' / 3'); sfx(12); }
    else if (t == 'up') { G.up = 1; G.st = 2; sfx(11); }
    else if (t == 'a' || pl.own[n]) {
      // ammo (a weapon that the player has already gives ammo)
      const a = t == 'a' ? n : AT[n];
      if (pl.am[a] >= cap(a)) return 1;
      pl.am[a] = min(cap(a), pl.am[a] + [0, 8, 50, 4, 5][a] * (t == 'a' ? 1 : 2)); say('+' + ['', 'SHELLS', 'CELLS', 'ROCKETS', 'SLUGS'][a]);
    } else { const a = AT[n]; pl.am[a] = min(cap(a), pl.am[a] + [0, 12, 80, 6, 8][a]); pl.own[n] = 1; setW(n); say(WN[n] + ' ACQUIRED // RIGHT MOUSE: ALT FIRE'); sfx(11); }
    if (t == 'hp' || t == 'ar' || t == 'gr' || t == 'a') sfx(10);
    fire(p.tg);
    G.pf = 1;
    return 0;
  });

  // --- chests and shop pedestals
  G.prompt = '';
  const use = IN.use && !pu; pu = IN.use;
  let no = 0, nd = 1.7;
  for (const o of objs) { const d = hypot(o.x - pl.x, o.z - pl.z); if (d < nd && abs(o.y - pl.y) < 1.5 && (o.t == 'chest' || !o.o)) { nd = d; no = o; } }
  for (const o of objs) {
    const near = o == no;
    if (o.t == 'chest') {
      if (near && !o.o) { o.o = .01; sfx(40, o.x, o.y, o.z); scrap(o.x, o.y + .8, o.z, 20 + G.floor * 4); drop(o.x + (ground(o.x + .8, o.z, .2) - o.y < .5 ? .8 : -.8), o.z, rnd() < .5 ? 'ar' : 'a', 1 + rnd() * 4 | 0); }
      if (o.o) o.o = min(1, o.o + dt * 3);
    } else if (o.t == 'sw') {
      if (near && !o.o) { G.prompt = 'USE THE SWITCH'; if (use) { o.o = 1; sfx(30); fire(o.tg, 'A DOOR OPENS'); } }
    } else if (near && !o.o) {
      const c = ceil(o.c * (pl.luck > 1 ? .75 : 1));
      G.prompt = ['REPAIR +60', 'FULL AMMO', 'UPGRADE'][o.n] + '  ' + c;
      if (use) {
        if (pl.sc < c || !o.n && pl.hp >= pl.mh) { sfx(23); say(pl.sc < c ? 'NOT ENOUGH SCRAP' : 'NO REPAIR NECESSARY'); }
        else {
          pl.sc -= c; sfx(30); o.c = o.c * 1.6 | 0;
          if (!o.n) pl.hp = min(pl.mh, pl.hp + 60);
          else if (o.n < 2) pl.own.map((w, i) => w && i && (pl.am[AT[i]] = AMAX[AT[i]] * pl.cap | 0));
          else { o.o = 1; G.up = 1; G.st = 2; }
        }
      }
    }
  }

  // --- exit
  if (exitP) {
    const d = hypot(exitP.x - pl.x, exitP.z - pl.z);
    if (d < 1 && abs(exitP.y - pl.y) < 1) {
      if (exitOpen()) { G.score += 1000 * G.floor; G.st = G.floor == 12 && !G.endless ? 5 : 2; G.st > 2 ? music(G.seed, 12, 2) : sfx(18); }
      else if (!exitP.w) { exitP.w = 1; say('LOCKED // ' + G.obj); sfx(23); }
    } else if (d > 2) exitP.w = 0;
  }
}

// ---------- draw
const PCOL = { hp: [.1, .8, .2], ar: [.2, .4, 1], key: [1, .7, .1], cell: [1, .7, .1], up: [1, .3, 1], gr: [.6, .8, .2] }, KCOL = [0, [1, .15, .1], [.2, .45, 1], [1, .85, .1]];
export function draw(t, dt) {
  const c = R.cam, fx = sin(c.yaw), fz = -cos(c.yaw);
  R.light(c.x - fx * .4, c.y + .5, c.z - fz * .4, 6.5, .28, .25, .22, 2);
  c.flash = [.55, 1, .7, G.pf * .1]; c.gt = G.st ? G.ft : 99;
  // dust in the air near the camera, sparks from broken lights
  if (dt) {
    const k = L.th.l;
    FX.spawn(c.x + rnd() * 16 - 8, c.y + rnd() * 3 - 1.6, c.z + rnd() * 16 - 8, rnd() * .2 - .1, rnd() * .1 - .05, rnd() * .2 - .1, 5, .012 + rnd() * .012, k[0] * .12, k[1] * .12, k[2] * .12, 0, -.01);
    for (const l of L.lights) if (l.f && rnd() < dt * .4 && hypot(l.x - c.x, l.z - c.z) < 25) { FX.burst(7, l.x, l.y + .3, l.z, 3, 1.1, .035, 5, 3, 1, 0, 9); sfx(5, l.x, l.y, l.z, .5, 1.6); }
  }
  for (const d of L.doors) if (!d.op) { trs(M, MD.ID, d.x, d.y + d.o * 2.3, d.z, 0, d.ax ? 0 : PI / 2, 0); PR.prop('door', M, t, d); }
  drawEnemies(t);
  for (const p of picks) {
    trs(M, MD.ID, p.x, p.y, p.z); PR.pickup(p.t, M, t + p.x, p.n);
    const k = p.t == 'key' && KCOL[p.n] || PCOL[p.t];
    if (k) R.light(p.x, p.y + .6, p.z, 2.6, k[0], k[1], k[2]);
  }
  for (const b of bars) { trs(M, MD.ID, b.x, b.y, b.z); PR.prop('bar', M, t); }
  for (const o of objs) {
    trs(M, MD.ID, o.x, o.y, o.z, 0, o.yaw || 0); PR.prop(o.t, M, t, o);
    if (o.t == 'shop' && !o.o) R.light(o.x, o.y + 1.3, o.z, 3, .3, .8, 1);
    if (o.t == 'sw') R.light(o.x, o.y + 1.1, o.z, 2.5, o.o ? .2 : 1, o.o ? 1 : .15, .05);
  }
  for (const p of L.pads) { trs(M, MD.ID, p.x, p.y, p.z, 0, Math.atan2(p.vx, p.vz)); PR.prop('pad', M, t); R.light(p.x, p.y + .4, p.z, 3, .2, .7, 1.2); }
  for (const p of L.tps || []) { trs(M, MD.ID, p.x, p.y, p.z); PR.prop('tp', M, t); R.light(p.x, p.y + .8, p.z, 4, .3, .9, 1.4); }
  for (const h of L.haz) {
    trs(M, MD.ID, h.x, h.t ? h.y : h.y - .5, h.z); PR.prop(h.t ? 'vent' : 'las', M, t, h);
    if (h.t) {
      if (h.on == 1 && dt) for (let i = 0; i < 3; i++) FX.spawn(h.x + rnd() * .4 - .2, h.y + .1, h.z + rnd() * .4 - .2, rnd() - .5, 6 + rnd() * 3, rnd() - .5, .35, .25, 4, 1.6, .3);
      if (h.on) R.light(h.x, h.y + .8, h.z, 5, 2 * h.on, .8 * h.on, .2 * h.on);
    } else {
      trs(M, MD.ID, h.x1, h.y - .5, h.z1); PR.prop('las', M, t, h);
      if (h.on) { R.part(h.x, h.y, h.z, .03 + h.on * .03, 3 * h.on, .3 * h.on, .2 * h.on, 0, h.x1, h.y, h.z1, 2); R.light((h.x + h.x1) / 2, h.y, (h.z + h.z1) / 2, 3, h.on, .1 * h.on, .05 * h.on); }
    }
  }
  if (exitP) {
    const on = exitOpen();
    trs(M, MD.ID, exitP.x, exitP.y, exitP.z); PR.prop('exit', M, t, { on });
    // beacon: a light that turns around the pad
    R.light(exitP.x + cos(t * 3) * 1.6, exitP.y + 1.4, exitP.z + sin(t * 3) * 1.6, 6.5, on ? .2 : 1.6, on ? 1.8 : .2, on ? .6 : .1);
  }
  drawWeapons(t, dt);
  FX.step(dt);
}
