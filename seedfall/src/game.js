// Game logic: player, weapons, enemies, projectiles, pickups, doors, progression.
import { W, N, F, FL, L, fh, ch, canStep, flood, gen, DX, DZ } from './level.js';
import { buildMesh } from './mesh.js';
import * as R from './render.js';
import * as MD from './models.js';
import * as FX from './fx.js';
import { m4, trs, scl, rng, clamp } from './math.js';
import { sfx, music, intensity, listener } from './audio.js';

const { sin, cos, abs, min, max, hypot, atan2, sqrt, PI } = Math, rnd = Math.random;

// st: 0 title, 1 play, 2 upgrade, 3 dead, 4 pause
export const G = { seed: 1, floor: 1, st: 0, t: 0, time: 0, kills: 0, msg: '', mt: 0, shake: 0, hit: 0, dd: 0, dx: 0, dz: 0, pf: 0, fr: 0, noise: 0, heat: 0, boss: 0, god: 0 };
export const IN = { f: 0, s: 0, j: 0, fire: 0, d: 0 };
export const pl = {};
export let ents = [], shots = [], picks = [], bars = [], exitP = 0;
export const PD = new Int16Array(N), seen = new Uint8Array(N);
const M = m4(), M2 = m4(), H = {};
let pdT = 0, lastPc = 0;

export const WN = ['PISTOL', 'SHOTGUN', 'PULSE RIFLE', 'LAUNCHER'];
// cooldown, damage, pellets, spread, kind (0 hitscan, 1 pulse, 2 rocket), camera kick
const WP = [[.26, 15, 1, .008, 0, .012], [.85, 9, 10, .075, 0, .05], [.085, 12, 1, .018, 1, .006], [.9, 110, 1, 0, 2, .035]];
export const AMAX = [0, 40, 240, 24];
// hp, speed, radius, height, damage, attack range, cooldown
const ET = [[26, 5, .4, .7, 7, 1.3, .8], [60, 2.6, .4, 1.8, 8, 16, 1.6], [26, 4, .35, .7, 4, 13, 2.3], [220, 2.3, .45, 2.2, 22, 1.9, 1.3], [1500, 2, 1.3, 3.5, 12, 60, 2.4]];
const ECOL = [[1, .5, .14], [.25, .5, 1], [1, .82, .15], [.9, .14, .1], [.5, .5, .6]];
const SC = [[.4, .85, 1], [1, .55, .15], [1, .3, .08], [1, .5, .1]];   // projectile colours

export const UP = [
  ['PLATING', '+25 max health. Full repair.', () => { pl.mh += 25; pl.hp = pl.mh; }],
  ['OVERCHARGE', '+20% weapon damage.', () => pl.dmg += .2],
  ['RAPID CYCLER', '+15% fire rate.', () => pl.rate += .15],
  ['SERVOS', '+10% move speed.', () => pl.spd += .1],
  ['DEEP POCKETS', '+50% ammo capacity. Full ammo.', () => { pl.cap += .5; for (let i = 1; i < 4; i++) pl.am[i] = AMAX[i] * pl.cap | 0; }],
  ['SCAVENGER', '+3 health for each kill.', () => pl.leech += 3],
  ['WARHEADS', '+30% blast radius and damage.', () => pl.spl += .3],
  ['NANOWEAVE', 'Armour regenerates to 50.', () => pl.regen++],
];
export function upChoices() {
  const r = rng(G.seed + G.floor * 977), a = [];
  while (a.length < 3) { const i = r() * UP.length | 0; if (!a.includes(i)) a.push(i); }
  return a;
}

export const say = (s) => { G.msg = s; G.mt = 3.5; };

export function newRun() {
  Object.assign(pl, { hp: 100, ar: 0, w: 0, own: [1, 0, 0, 0], am: [0, 0, 0, 0], mh: 100, dmg: 1, rate: 1, spd: 1, cap: 1, leech: 0, spl: 1, regen: 0 });
  G.floor = 1; G.kills = 0; G.time = 0;
  loadFloor();
}

export function loadFloor() {
  gen(G.seed, G.floor);
  R.setLevel(buildMesh());
  Object.assign(pl, { x: L.sx, y: L.sy, z: L.sz, vx: 0, vy: 0, vz: 0, yaw: L.syaw, pitch: 0, cd: 0, k: 0, bob: 0, gnd: 1, key: 0, ey: L.sy, sw: 1, hz: 0, hurt: 0, dc: 0, dt: 0 });
  ents = []; shots = []; picks = []; bars = []; exitP = 0; seen.fill(0); FX.clear(); G.boss = 0;
  for (const s of L.sp) {
    if (s.t[0] == 'e' && s.t[1] < 5) spawnEnemy(+s.t[1], s.x, s.y, s.z);
    else if (s.t == 'bar') bars.push({ x: s.x, y: s.y, z: s.z, hp: 15, f: 0 });
    else if (s.t == 'exit') exitP = s;
    else picks.push({ t: s.t, x: s.x, y: s.y, z: s.z });
  }
  pdT = 0; G.shake = 0; lastPc = (L.sz | 0) * W + (L.sx | 0);
  music(G.seed, G.floor);
  say(L.boss ? 'FLOOR ' + G.floor + ' // DESTROY THE OVERSEER' : 'FLOOR ' + G.floor + ' // FIND THE KEY');
}

function spawnEnemy(tp, x, y, z, st = 0) {
  const c = ECOL[tp].map((v) => v * (.8 + rnd() * .3));
  const e = { tp, x, y: y + (tp == 2 ? 1.2 : 0), z, yaw: rnd() * 6.28, hp: ET[tp][0] * (tp == 4 ? .5 + G.floor / 10 : 1 + (G.floor - 1) * .12), st, cd: .5 + rnd(), a: 0, h: 0, w: 0, s: rnd(), c, vy: 0, gnd: 1, los: 0, lt: rnd() * .2, bc: 0, cht: 0, cx: 0, cz: 0, ph: 0, sp: .75, t: 0 };
  e.mh = e.hp;
  if (tp == 4) G.boss = e;
  ents.push(e);
  return e;
}

// ---------- collision
function blk(x, y, z, r, h) {
  const n = r > .5 ? Math.ceil(r * 2) + 1 : 2;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const px = x - r + i * 2 * r / (n - 1), pz = z - r + j * 2 * r / (n - 1);
    if (fh(px, pz) > y + .3 || ch(px, pz) < y + h - .01) return 1;
  }
  return 0;
}
function move(o, dx, dz, r, h) {
  let b = 0;
  if (blk(o.x + dx, o.y, o.z, r, h)) b = 1; else o.x += dx;
  if (blk(o.x, o.y, o.z + dz, r, h)) b |= 2; else o.z += dz;
  return b;
}
const ground = (x, z, r) => max(fh(x - r, z - r), fh(x + r, z - r), fh(x - r, z + r), fh(x + r, z + r), fh(x, z));
// gravity + ground contact. Returns the landing speed when the entity lands.
function vert(o, dt, r, h) {
  const g = ground(o.x, o.z, r), was = o.gnd;
  let land = 0;
  o.vy -= 21 * dt; o.y += o.vy * dt;
  if (o.y <= g || was && o.vy <= 0 && o.y - g < .35) { if (!was) land = -o.vy; o.y = g; o.vy = 0; o.gnd = 1; } else o.gnd = 0;
  const c = min(ch(o.x - r, o.z - r), ch(o.x + r, o.z - r), ch(o.x - r, o.z + r), ch(o.x + r, o.z + r));
  if (o.y + h > c) { o.y = c - h; if (o.vy > 0) o.vy = 0; }
  return land;
}

// ray against a vertical cylinder. Returns distance or 1e9.
function cyl(ox, oy, oz, dx, dy, dz, cx, cy, cz, r, h) {
  const fx = ox - cx, fz = oz - cz, a = dx * dx + dz * dz, b = fx * dx + fz * dz, c = fx * fx + fz * fz - r * r;
  let t0 = 0, t1 = 1e9;
  if (a < 1e-6) { if (c > 0) return 1e9; }
  else { const d = b * b - a * c; if (d < 0) return 1e9; const s = sqrt(d); t0 = (-b - s) / a; t1 = (-b + s) / a; }
  if (abs(dy) > 1e-6) { let a0 = (cy - oy) / dy, a1 = (cy + h - oy) / dy; if (a0 > a1) { const t = a0; a0 = a1; a1 = t; } t0 = max(t0, a0); t1 = min(t1, a1); }
  else if (oy < cy || oy > cy + h) return 1e9;
  return t1 >= t0 && t1 > 0 ? max(t0, 0) : 1e9;
}
// Ray against the world and (optionally) the enemies and barrels. Result in H: t, w (hit world), e, b, normal.
function ray(ox, oy, oz, dx, dy, dz, mx, noEnt) {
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
    for (const e of ents) { const q = cyl(ox, oy, oz, dx, dy, dz, e.x, e.y, e.z, ET[e.tp][2] + .1, ET[e.tp][3]); if (q < H.t) { H.t = q; H.e = e; } }
    for (const b of bars) { const q = cyl(ox, oy, oz, dx, dy, dz, b.x, b.y, b.z, .36, 1.1); if (q < H.t) { H.t = q; H.b = b; H.e = 0; } }
  }
  return H;
}

// ---------- damage
function damage(d, x, z) {
  if (G.god || G.st != 1) return;
  const a = min(pl.ar, d * .6); pl.ar -= a; pl.hp -= d - a;
  pl.hurt = max(pl.hurt, min(1, .3 + d / 25)); G.shake = max(G.shake, min(.6, d / 20)); sfx(9);
  if (x != null) { G.dx = x; G.dz = z; G.dd = 1; }
  if (pl.hp <= 0) { pl.hp = 0; G.st = 3; sfx(22); }
}
function wake(e, quiet) {
  if (e.st) return;
  e.st = 1; e.cd = .3 + rnd() * .7;
  if (!quiet) {
    sfx(e.tp == 4 ? 21 : 7, e.x, e.y, e.z, .7, [1.4, 1, 1.6, .6, .5][e.tp]);
    for (const o of ents) if (!o.st && hypot(o.x - e.x, o.z - e.z) < 8) wake(o, 1);
  }
}
function hurt(e, d, x, y, z) {
  if (e.hp <= 0) return;
  e.hp -= d; e.h = 1; wake(e);
  FX.burst(5, x, y, z, 5, .35, .04, 4, 2, .6, 0, 10);
  sfx(6, x, y, z, .5);
  G.hit = .15;
  if (e.hp <= 0) {
    const T = ET[e.tp], cy = e.y + T[3] / 2;
    G.kills++; pl.hp = min(pl.mh, pl.hp + pl.leech);
    sfx(8, e.x, cy, e.z, 1, e.tp == 4 ? .5 : 1);
    FX.boom(e.x, cy, e.z, T[2] * 2.2);
    FX.gib(e.tp == 4 ? 40 : 7 + T[2] * 8 | 0, e.x, cy, e.z, e.c);
    if (e.tp == 4) { G.boss = 0; G.shake = 2; say('OVERSEER DESTROYED // EXIT OPEN'); for (let i = 0; i < 6; i++) FX.boom(e.x + rnd() * 4 - 2, e.y + rnd() * 3, e.z + rnd() * 4 - 2, 2.5); }
    else if (rnd() < .35) { const o = ['hp', 'ar', 'a1', 'a2', 'a3'].filter((t, i) => i < 2 || pl.own[i - 1]); picks.push({ t: o[rnd() * o.length | 0], x: e.x, y: ground(e.x, e.z, .2), z: e.z }); }
  }
}
// who: 0 enemy rocket (hurts the player), 1 player rocket (hurts enemies, player less), 2 barrel (hurts all)
function explode(x, y, z, r, d, who) {
  FX.boom(x, y, z, r);
  sfx(4, x, y, z);
  const pd = hypot(pl.x - x, pl.y + .9 - y, pl.z - z);
  G.shake = max(G.shake, clamp(1.6 - pd / 9, 0, 1.2));
  const vis = (tx, ty, tz) => { const l = hypot(tx - x, ty - y - .1, tz - z) || 1; return !ray(x, y + .1, z, (tx - x) / l, (ty - y - .1) / l, (tz - z) / l, l, 1).w; };
  if (pd < r && vis(pl.x, pl.y + .9, pl.z)) { damage(d * (1 - pd / r) * (who == 1 ? .4 : who ? .7 : 1), x, z); pl.vx += (pl.x - x) / (pd + .5) * 6; pl.vz += (pl.z - z) / (pd + .5) * 6; pl.vy += 3; }
  if (who) for (const e of ents) { const T = ET[e.tp], q = max(0, hypot(e.x - x, e.y + T[3] / 2 - y, e.z - z) - T[2]); if (q < r && vis(e.x, e.y + T[3] / 2, e.z)) hurt(e, d * (1 - q / r), e.x, e.y + T[3] / 2, e.z); }
  for (const b of bars) if (b.hp > 0 && hypot(b.x - x, b.z - z) < r) { b.hp = 0; b.f = .1 + rnd() * .2; }
}

// ---------- weapons
export function setW(i) { if (pl.own[i] && i != pl.w) { pl.w = i; pl.sw = 1; pl.cd = max(pl.cd, .25); } }
function fire() {
  const w = pl.w, [cd, dmg, n, spr, kind, kick] = WP[w];
  if (w && pl.am[w] < 1) {
    sfx(19); pl.cd = .3;
    for (const i of [2, 1, 0]) if (pl.own[i] && (!i || pl.am[i] > 0)) { setW(i); break; }
    return;
  }
  if (w) pl.am[w]--;
  pl.cd = cd / pl.rate; pl.k = 1; G.noise = 1; sfx(w); pl.pitch += kick; G.shake = max(G.shake, kick * 5);
  const cy = cos(pl.yaw), sy = sin(pl.yaw), cp = cos(pl.pitch), sp = sin(pl.pitch);
  const fx = cp * sy, fy = sp, fz = -cp * cy, ux = -sy * sp, uy = cp, uz = cy * sp, c = R.cam;
  const q = MD.WMUZ[w], qx = q[0] * 1.32, qy = q[1] * 1.32;
  const mx = c.x + cy * qx + ux * qy - fx * q[2], my = c.y + uy * qy - fy * q[2], mz = c.z + sy * qx + uz * qy - fz * q[2];
  const col = SC[kind ? kind - 1 : 1];
  FX.flash(mx, my, mz, kind == 1 ? 5 : 9, col[0] * 1.5, col[1] * 1.5, col[2] * 1.5, .07);
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.283, s = spr * sqrt(rnd()), ox = cos(a) * s, oy = sin(a) * s;
    let dx = fx + cy * ox + ux * oy, dy = fy + uy * oy, dz = fz + sy * ox + uz * oy;
    const il = 1 / hypot(dx, dy, dz); dx *= il; dy *= il; dz *= il;
    const h = ray(c.x, c.y, c.z, dx, dy, dz, 90), hx = c.x + dx * h.t, hy = c.y + dy * h.t, hz = c.z + dz * h.t;
    if (!kind) {
      FX.beam(mx, my, mz, hx, hy, hz, .014, 1.6, 1.1, .5, .07);
      if (h.e) hurt(h.e, dmg * pl.dmg, hx, hy, hz);
      else if (h.b) { h.b.hp -= dmg; FX.burst(4, hx, hy, hz, 4, .3, .04, 4, 2, .6, 0, 10); }
      else if (h.w) { FX.hit(hx, hy, hz, h.nx, h.ny, h.nz, 4, 2.4, .8); if (i < 2) sfx(5, hx, hy, hz, .4); }
    } else {
      // aim the projectile from the muzzle to the point under the crosshair
      const tx = hx - mx, ty = hy - my, tz = hz - mz, tl = hypot(tx, ty, tz) || 1, v = kind == 1 ? 46 : 24;
      shots.push({ x: mx, y: my, z: mz, vx: tx / tl * v, vy: ty / tl * v, vz: tz / tl * v, k: kind - 1, o: 0, d: dmg * pl.dmg, l: 3 });
    }
  }
}
// enemy projectile from its muzzle towards the player (lead: part of the player velocity)
function bolt(e, v, k, d, ang = 0, flat = 0) {
  const q = MD.MUZ[e.tp], cy = cos(e.yaw), sy = sin(e.yaw);
  const x = e.x + cy * q[0] - sy * q[2], z = e.z + sy * q[0] + cy * q[2];
  let y = e.y + q[1] + (e.tp == 2 ? .35 : 0);
  let tx = pl.x - x, ty = pl.y + 1.1 - y, tz = pl.z - z;
  const tt = hypot(tx, ty, tz) / v * .7;
  tx += pl.vx * tt; tz += pl.vz * tt;
  if (flat) { tx = sin(ang); tz = -cos(ang); ty = 0; y = e.y + 1.1; }
  else if (ang) { const c = cos(ang), s = sin(ang), t = tx * c - tz * s; tz = tx * s + tz * c; tx = t; }
  const tl = hypot(tx, ty, tz) || 1;
  shots.push({ x, y, z, vx: tx / tl * v, vy: ty / tl * v, vz: tz / tl * v, k, o: 1, d, l: 5 });
  FX.flash(x, y, z, 4, 2.5, .8, .2, .08);
  e.a = 1;
}

// ---------- update
export function update(dt) {
  G.t += dt; G.time += dt; G.fr++;
  G.mt -= dt; G.hit -= dt; G.dd -= dt * 1.2; G.pf = max(0, G.pf - dt * 3); G.shake = max(0, G.shake - dt * 3.5);
  const c = R.cam;

  // --- player movement
  const spd = 6.2 * pl.spd;
  let wx = sin(pl.yaw) * IN.f + cos(pl.yaw) * IN.s, wz = -cos(pl.yaw) * IN.f + sin(pl.yaw) * IN.s;
  const wl = hypot(wx, wz);
  if (wl) { wx *= spd / wl; wz *= spd / wl; }
  // dash: a short burst in the move direction
  pl.dc -= dt; pl.dt -= dt;
  if (IN.d && pl.dc < 0 && wl) { pl.dc = 1.2; pl.dt = .17; pl.vx = wx * 2.8; pl.vz = wz * 2.8; sfx(13, undefined, 0, 0, .35, 2.2); }
  const k = min(1, dt * (pl.dt > 0 ? 1 : pl.gnd ? 11 : 2.2));
  pl.vx += (wx - pl.vx) * k; pl.vz += (wz - pl.vz) * k;
  if (pl.gnd && IN.j) { pl.vy = 7.4; pl.gnd = 0; }
  move(pl, pl.vx * dt, pl.vz * dt, .3, 1.75);
  const land = vert(pl, dt, .3, 1.75);
  if (land > 6) { sfx(15, undefined, 0, 0, min(1, land / 12)); G.shake = max(G.shake, land / 25); }
  pl.ey = abs(pl.y - pl.ey) > 1.2 || !pl.gnd ? pl.y : pl.ey + (pl.y - pl.ey) * min(1, dt * 16);
  const sp2 = hypot(pl.vx, pl.vz);
  if (pl.gnd && sp2 > 1) { const b = pl.bob; pl.bob += sp2 * dt * 1.75; if ((b / PI | 0) != (pl.bob / PI | 0)) sfx(14, undefined, 0, 0, .35); }
  pl.pitch = clamp(pl.pitch, -1.5, 1.5);
  pl.hurt = max(0, pl.hurt - dt * 4);
  pl.ar = pl.ar < 50 * min(1, pl.regen) ? pl.ar + dt * pl.regen * 1.5 : pl.ar;
  const pc = (pl.z | 0) * W + (pl.x | 0);
  // sludge
  pl.hz -= dt;
  if (FL[pc] & 2 && pl.gnd && pl.hz < 0) { pl.hz = .5; damage(6); G.pf = .6; }

  // --- camera
  c.x = pl.x; c.z = pl.z; c.y = pl.ey + 1.6 + sin(pl.bob * 2) * .03 * min(1, sp2 / 5);
  c.fov = 1.25 + max(0, pl.dt) * .9;
  c.yaw = pl.yaw + (rnd() - .5) * G.shake * .03; c.pitch = pl.pitch + (rnd() - .5) * G.shake * .03;
  listener(c.x, c.y, c.z, c.yaw);

  // --- weapon
  pl.cd -= dt; pl.k = max(0, pl.k - dt * 6); pl.sw = max(0, pl.sw - dt * 4);
  G.noise = 0;
  if (IN.fire && pl.cd <= 0 && pl.sw <= 0) fire();

  // --- flow field towards the player, map exploration
  if ((pdT -= dt) < 0 && pl.gnd) {
    pdT = .25;
    if (flood(pc, PD) < 30) flood(lastPc, PD); else lastPc = pc;
    for (let i = 0; i < N; i++) if (PD[i] >= 0 && PD[i] < 13) seen[i] = 1;
  }

  // --- doors
  for (const d of L.doors) {
    let near = hypot(pl.x - d.x, pl.z - d.z) < 2.7 && abs(pl.y - d.y) < 2.5;
    for (const e of ents) if (e.st && hypot(e.x - d.x, e.z - d.z) < 2.4) near = 1;
    const o = d.o;
    d.o = clamp(o + (near ? dt : -dt) * 2.6, 0, 1);
    if (o != d.o && (o == 0 || o == 1)) sfx(13, d.x, d.y + 1, d.z, .6);
  }

  // --- enemies
  let heat = 0;
  const pcy = pl.y + 1.1;
  for (let i = 0; i < ents.length; i++) {
    const e = ents[i], T = ET[e.tp], r = T[2], h = T[3];
    if (e.hp <= 0) continue;
    e.t = G.t; e.h = max(0, e.h - dt * 5); e.a = max(0, e.a - dt * 2.5); e.cd -= dt;
    const dx = pl.x - e.x, dz = pl.z - e.z, d = hypot(dx, dz) || .01, ey = e.y + h * .8;
    if ((e.lt -= dt) < 0) { e.lt = .12 + rnd() * .06; const dd = hypot(dx, pcy - ey, dz); e.los = dd < 45 && !ray(e.x, ey, e.z, dx / dd, (pcy - ey) / dd, dz / dd, dd, 1).w; }
    const ci = (e.z | 0) * W + (e.x | 0);
    if (!e.st) {
      if (e.los && d < 22 || G.noise && PD[ci] >= 0 && PD[ci] < 26) wake(e);
      if (e.tp != 2) vert(e, dt, r, h);
      continue;
    }
    heat++;
    // desired direction
    let mx = dx / d, mz = dz / d, sp = T[1], face = 1;
    if (!(e.los && d < 14 || e.tp == 4 || PD[ci] < 0)) {
      let best = PD[ci], bj = -1;
      for (let q = 0; q < 4; q++) if (canStep(ci, q)) { const j = ci + DX[q] + DZ[q] * W; if (PD[j] >= 0 && PD[j] < best) { best = PD[j]; bj = j; } }
      if (bj >= 0) { const tx = bj % W + .5 - e.x, tz = (bj / W | 0) + .5 - e.z, tl = hypot(tx, tz) || 1; mx = tx / tl; mz = tz / tl; face = 0; }
    }
    const side = e.s < .5 ? 1 : -1, touch = d < r + .3 + .4 && pl.y < e.y + h && pl.y + 1.75 > e.y;
    if (e.tp == 0) {
      const wv = sin(G.t * 3 + e.s * 9) * .5; mx += -mz * wv; mz += mx * wv;
      if (d < T[5] && abs(pl.y - e.y) < 1.3 && e.cd <= 0) { damage(T[4], e.x, e.z); e.a = 1; e.cd = T[6]; sfx(17, e.x, e.y, e.z); }
      if (d < .9) sp = 0;
    } else if (e.tp == 1) {
      if (e.los && d < T[5]) {
        if (d < 5) { mx = -mx; mz = -mz; } else if (d < 10) { const t = mx; mx = -mz * side; mz = t * side; sp *= .5; } else sp *= .7;
        if (e.cd <= 0) { bolt(e, 14, 2, T[4]); e.cd = T[6] * (.8 + rnd() * .5); sfx(16, e.x, e.y, e.z, .7); }
      }
    } else if (e.tp == 2) {
      if (e.los) { const tg = d > 8 ? 1 : d < 5 ? -1 : 0, t = mx; mx = mx * tg - mz * side * .7; mz = mz * tg + t * side * .7; }
      const ty = min(ground(e.x, e.z, r) + 1.3 + sin(G.t * 2 + e.s * 9) * .3, ch(e.x, e.z) - 1);
      e.y += ((e.los && d < 12 ? max(ty, pl.y + .8 - (d > 6 ? 0 : .5)) : ty) - e.y) * min(1, dt * 2.5);
      e.y = min(e.y, ch(e.x, e.z) - .9);
      if (e.los && d < T[5] && e.cd <= 0) { bolt(e, 17, 2, T[4]); e.cd = ++e.bc % 3 ? .15 : T[6]; sfx(16, e.x, e.y, e.z, .5, 1.5); }
    } else if (e.tp == 3) {
      if (e.cht > 0) {
        e.cht -= dt; mx = e.cx; mz = e.cz; sp *= 3.8; face = 0;
        if (d < r + .5) { damage(T[4], e.x, e.z); pl.vx += e.cx * 11; pl.vz += e.cz * 11; pl.vy = 4; pl.gnd = 0; e.cht = 0; e.cd = 1.4; sfx(17, e.x, e.y, e.z, 1, .6); }
      } else if (e.los && d > 3.5 && d < 13 && e.cd <= 0) { e.cht = 1.1; e.cx = mx; e.cz = mz; e.a = 1; sfx(7, e.x, e.y, e.z, 1, .45); }
      else if (d < T[5] && e.cd <= 0) { damage(T[4] * .7, e.x, e.z); e.a = 1; e.cd = T[6]; sfx(17, e.x, e.y, e.z, 1, .6); }
      if (d < 1.2 && e.cht <= 0) sp = 0;
    } else {
      if (d < 7) sp = 0;
      if (e.cd <= 0) {
        e.ph = (e.ph + 1) % 3; e.cd = T[6] * (e.hp < e.mh / 2 ? .65 : 1);
        if (e.ph < 2) { for (let q = 0; q < 14; q++) bolt(e, 9, 2, T[4], q / 14 * 6.283 + e.ph * .22 + G.t, 1); sfx(16, e.x, e.y, e.z, 1, .6); }
        else { for (let q = -1; q < 2; q++) bolt(e, 15, 3, 30, q * .2); sfx(3, e.x, e.y, e.z); }
      }
      if (e.hp < e.mh * e.sp) { e.sp -= .25; sfx(21, e.x, e.y, e.z); for (let q = 0; q < 6; q++) { const sx = e.x + cos(q * 1.05) * 2.6, sz = e.z + sin(q * 1.05) * 2.6; if (!blk(sx, e.y, sz, .4, .7)) spawnEnemy(G.floor > 5 ? 2 : 0, sx, e.y, sz, 1); } }
    }
    const ml = hypot(mx, mz) || 1, bl = move(e, mx / ml * sp * dt, mz / ml * sp * dt, r, h);
    if (bl && e.cht > 0) { e.cht = 0; e.cd = 1; G.shake = max(G.shake, .3); FX.burst(8, e.x + e.cx * r, e.y + 1, e.z + e.cz * r, 4, .5, .05, 3, 2, 1, 0, 10); }
    if (sp) e.w += sp * dt * (e.tp ? 2.4 : 5);
    if (e.tp != 2) vert(e, dt, r, h);
    // turn
    const ty = face ? atan2(dx, -dz) : atan2(mx, -mz);
    let da = (ty - e.yaw) % 6.2832; if (da > PI) da -= 6.2832; if (da < -PI) da += 6.2832;
    e.yaw += da * min(1, dt * (e.tp == 4 ? 3 : 9));
    // keep apart
    if (touch && e.cht <= 0) { const p = (r + .7 - d); if (!blk(e.x - dx / d * p, e.y, e.z - dz / d * p, r, h)) { e.x -= dx / d * p; e.z -= dz / d * p; } }
    for (let j = i + 1; j < ents.length; j++) {
      const o = ents[j], ox = o.x - e.x, oz = o.z - e.z, od = hypot(ox, oz) || .01, p = (r + ET[o.tp][2] - od) / 2;
      if (p > 0 && abs(o.y - e.y) < 1.5) {
        const px = ox / od * p, pz = oz / od * p;
        if (!blk(e.x - px, e.y, e.z - pz, r, h)) { e.x -= px; e.z -= pz; }
        if (o.st && !blk(o.x + px, o.y, o.z + pz, ET[o.tp][2], ET[o.tp][3])) { o.x += px; o.z += pz; }
      }
    }
  }
  ents = ents.filter((e) => e.hp > 0);
  G.heat += (min(1, heat / 4) - G.heat) * min(1, dt * .8);
  intensity(G.heat);

  // --- projectiles
  for (const s of shots) {
    const n = Math.ceil(hypot(s.vx, s.vy, s.vz) * dt / .35);
    let hitE = 0, hit = 0;
    for (let i = 0; i < n && !hit; i++) {
      const px = s.x, py = s.y, pz = s.z;
      s.x += s.vx * dt / n; s.y += s.vy * dt / n; s.z += s.vz * dt / n;
      if (fh(s.x, s.z) > s.y || ch(s.x, s.z) < s.y) { hit = 1; s.x = px; s.y = py; s.z = pz; }
      else if (s.o) { if (hypot(pl.x - s.x, pl.z - s.z) < .42 && s.y > pl.y && s.y < pl.y + 1.8) hit = 2; }
      else {
        for (const e of ents) if (hypot(e.x - s.x, e.z - s.z) < ET[e.tp][2] + .18 && s.y > e.y - .15 && s.y < e.y + ET[e.tp][3] + .15) { hit = 1; hitE = e; break; }
        for (const b of bars) if (hypot(b.x - s.x, b.z - s.z) < .5 && s.y < b.y + 1.2 && s.y > b.y) { hit = 1; b.hp -= s.d; }
      }
    }
    const col = SC[s.k];
    if (hit || (s.l -= dt) <= 0) {
      s.l = 0;
      if (s.k == 1) explode(s.x, s.y, s.z, 4.2 * pl.spl, s.d * pl.spl, 1);
      else if (s.k == 3) explode(s.x, s.y, s.z, 3, s.d, 0);
      else {
        FX.burst(6, s.x, s.y, s.z, 4, .3, .05, col[0] * 3, col[1] * 3, col[2] * 3, 0, 8);
        FX.flash(s.x, s.y, s.z, 3.5, col[0] * 2, col[1] * 2, col[2] * 2, .12);
        if (hitE) hurt(hitE, s.d, s.x, s.y, s.z); else if (hit == 2) damage(s.d, s.x - s.vx, s.z - s.vz); else sfx(5, s.x, s.y, s.z, .25);
      }
    } else if (s.k & 1) FX.spawn(s.x, s.y, s.z, (rnd() - .5), (rnd() - .5), (rnd() - .5), .5, .16, .02, .018, .016, .35, -.5);
  }
  shots = shots.filter((s) => s.l > 0);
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

  if (G.st != 1) return;

  // --- pickups
  picks = picks.filter((p) => {
    if (hypot(p.x - pl.x, p.z - pl.z) > .9 || abs(p.y - pl.y) > 1.6) return 1;
    const t = p.t, n = +t[1], cap = (i) => AMAX[i] * pl.cap | 0;
    if (t == 'hp') { if (pl.hp >= pl.mh) return 1; pl.hp = min(pl.mh, pl.hp + 25); say('+25 HEALTH'); }
    else if (t == 'ar') { if (pl.ar >= 100) return 1; pl.ar = min(100, pl.ar + 30); say('+30 ARMOUR'); }
    else if (t == 'key') { pl.key = 1; say('KEY ACQUIRED // FIND THE EXIT'); sfx(12); }
    else if (t[0] == 'a') { if (pl.am[n] >= cap(n)) return 1; pl.am[n] = min(cap(n), pl.am[n] + [0, 8, 40, 4][n]); say('+' + ['', 'SHELLS', 'CELLS', 'ROCKETS'][n]); }
    else { pl.am[n] = min(cap(n), pl.am[n] + [0, 12, 80, 6][n]); if (!pl.own[n]) { pl.own[n] = 1; setW(n); } say(WN[n] + ' ACQUIRED'); sfx(11); }
    if (t[0] != 'w' && t != 'key') sfx(10);
    G.pf = 1;
    return 0;
  });

  // --- exit
  if (exitP) {
    const d = hypot(exitP.x - pl.x, exitP.z - pl.z), open = L.boss ? !G.boss : pl.key;
    if (d < 1 && abs(exitP.y - pl.y) < 1) {
      if (open) { G.st = 2; sfx(18); }
      else if (!exitP.w) { exitP.w = 1; say(L.boss ? 'LOCKED // DESTROY THE OVERSEER' : 'LOCKED // FIND THE KEY'); sfx(23); }
    } else if (d > 2) exitP.w = 0;
  }
}

// ---------- draw
export function draw(t, dt) {
  const c = R.cam, fx = sin(c.yaw), fz = -cos(c.yaw);
  R.light(c.x - fx * .4, c.y + .5, c.z - fz * .4, 6.5, .28, .25, .22, 2);
  c.flash = pl.hurt > G.pf * .4 ? [1, .05, .02, pl.hurt * .24] : [.55, 1, .7, G.pf * .25];
  // dust in the air near the camera, sparks from broken lights
  if (dt) {
    const k = L.th.l;
    FX.spawn(c.x + rnd() * 16 - 8, c.y + rnd() * 3 - 1.6, c.z + rnd() * 16 - 8, rnd() * .2 - .1, rnd() * .1 - .05, rnd() * .2 - .1, 5, .012 + rnd() * .012, k[0] * .5, k[1] * .5, k[2] * .5, 0, -.01);
    // steam from the corridor pipes
    for (const l of L.lights) if (l.cor && (l.x * 7 | 0) % 3 == 0 && rnd() < dt * 12 && hypot(l.x - c.x, l.z - c.z) < 22) FX.spawn(l.x + .7, l.y, l.z + .7, rnd() * .6 - .3, -1.6 - rnd(), rnd() * .6 - .3, 1.3, .1 + rnd() * .1, .05, .05, .05, .22, -.6);
    for (const l of L.lights) if (l.f && rnd() < dt * .4 && hypot(l.x - c.x, l.z - c.z) < 25) { FX.burst(7, l.x, l.y + .3, l.z, 3, 1.1, .035, 5, 3, 1, 0, 9); sfx(5, l.x, l.y, l.z, .5, 1.6); }
  }
  for (const d of L.doors) { trs(M, MD.ID, d.x, d.y + d.o * 2.3, d.z, 0, d.ax ? 0 : PI / 2, 0); MD.prop('door', M, t); }
  for (const e of ents) {
    const dx = e.x - c.x, dz = e.z - c.z;
    if (dx * dx + dz * dz > 4900 || dx * fx + dz * fz < -3) continue;
    trs(M, MD.ID, e.x, e.y + (e.tp == 2 ? .35 : 0), e.z, 0, -e.yaw, 0);
    MD.enemy(e.tp, M, e);
    R.part(e.x, ground(e.x, e.z, .1), e.z, ET[e.tp][2] * 1.5, 0, 0, 0, .6, 0, 1, 0, 1);
  }
  for (const p of picks) {
    trs(M, MD.ID, p.x, p.y, p.z); MD.pickup(p.t, M, t + p.x);
    const k = p.t == 'hp' ? [.1, .8, .2] : p.t == 'key' ? [1, .7, .1] : p.t == 'ar' ? [.2, .4, 1] : [.6, .5, .4];
    R.light(p.x, p.y + .6, p.z, 2.6, k[0], k[1], k[2]);
  }
  for (const b of bars) { trs(M, MD.ID, b.x, b.y, b.z); MD.prop('bar', M, t); }
  if (exitP) {
    const on = L.boss ? !G.boss : pl.key;
    trs(M, MD.ID, exitP.x, exitP.y, exitP.z); MD.prop('exit', M, t, { on });
    // beacon: a light that turns around the pad
    R.light(exitP.x + cos(t * 3) * 1.6, exitP.y + 1.4, exitP.z + sin(t * 3) * 1.6, 6.5, on ? .2 : 1.6, on ? 1.8 : .2, on ? .6 : .1);
  }
  for (const s of shots) {
    const k = SC[s.k], q = s.k & 1 ? .22 : .13;
    scl(M2, trs(M, MD.ID, s.x, s.y, s.z), q, q, q);
    R.inst(1, M2, k[0], k[1], k[2], 19, 0, .5, 1, 7);
    R.light(s.x, s.y, s.z, s.k & 1 ? 6 : 3.5, k[0] * 1.6, k[1] * 1.6, k[2] * 1.6);
    R.part(s.x, s.y, s.z, q * 2.5, k[0], k[1], k[2], 0);
  }
  if (G.st == 1 || G.st == 4) {
    trs(M, MD.ID, c.x, c.y, c.z, c.pitch, -c.yaw, 0);
    trs(M, M, 0, -pl.sw * .3, 0, -pl.sw * .5);
    MD.weapon(pl.w, M, pl.k, pl.bob, t);
    if (pl.k > .7) {
      const q = MD.WMUZ[pl.w], k = SC[WP[pl.w][4] ? WP[pl.w][4] - 1 : 1], s = .05 + rnd() * .05;
      scl(M2, trs(M2, M, q[0], q[1], q[2]), s, s, s * 2);
      R.inst(1, M2, k[0], k[1], k[2], 19, 0, .5, 1, 4, 1);
    }
  }
  FX.step(dt);
}
