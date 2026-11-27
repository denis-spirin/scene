// Enemies: type table, spawn, behaviour, drawing.
import { W, canStep, ch, DX, DZ } from './level.js';
import * as R from './render.js';
import * as MD from './models.js';
import * as FX from './fx.js';
import { m4, trs } from './math.js';
import { sfx } from './audio.js';
import { G, pl, ents, shots, PD, ray, move, vert, blk, ground, damage } from './game.js';

const { sin, cos, abs, min, max, hypot, atan2, PI } = Math, rnd = Math.random;
const M = m4();

// hp, speed, radius, height, damage, attack range, cooldown
export const ET = [[26, 5, .4, .7, 7, 1.3, .8], [60, 2.6, .4, 1.8, 8, 16, 1.6], [26, 4, .35, .7, 4, 13, 2.3], [220, 2.3, .45, 2.2, 22, 1.9, 1.3], [1500, 2, 1.3, 3.5, 12, 60, 2.4],
  // placeholders for the new types (see the specification): 5 bomber, 6 shieldbearer, 7 sniper, 8 mortar, 9 stalker, 10 hive, 11..13 bosses, 14 pylon
  [20, 6, .35, .7, 7, 1.3, .8], [90, 2.2, .4, 1.8, 8, 16, 1.6], [50, 1, .4, 1.8, 20, 30, 3], [70, 2, .4, 1.8, 10, 20, 3], [40, 6, .4, .7, 12, 1.3, .8],
  [120, 0, .7, 1.2, 0, 0, 5], [1700, 2, 1.3, 3.5, 12, 60, 2.4], [1900, 2, 1.3, 3.5, 12, 60, 2.4], [2600, 0, 1.3, 3.5, 12, 60, 2.4], [150, 0, .5, 2, 0, 0, 1]];
// behaviour of each type (placeholder): 0 crawler, 1 gunner, 2 drone, 3 brute, 4 boss, 5 static
const BH = [0, 1, 2, 3, 4, 0, 1, 1, 1, 0, 5, 4, 4, 4, 5];
export const isBoss = (tp) => tp == 4 || tp > 10 && tp < 14;
const ECOL = [[1, .5, .14], [.25, .5, 1], [1, .82, .15], [.9, .14, .1], [.5, .5, .6], [1, .3, .1], [.3, .8, 1], [.8, .2, .9], [.6, .7, .3], [.3, .3, .35], [.5, .9, .3], [.5, .7, 1], [.4, .9, .4], [1, .2, .2], [.4, .6, 1]];

// el: elite affix (0 none, 1 volatile, 2 shielded, 3 swift)
export function spawnEnemy(tp, x, y, z, st = 0, el = 0) {
  const c = ECOL[tp].map((v) => v * (.8 + rnd() * .3));
  const e = { tp, x, y: y + (BH[tp] == 2 ? 1.2 : 0), z, yaw: rnd() * 6.28, hp: ET[tp][0] * (isBoss(tp) ? .5 + G.floor / 10 : 1 + (G.floor - 1) * .12) * (el ? 2.2 : 1), st, el, sl: 0, bn: 0, sh: 0, k: 0, cd: .5 + rnd(), a: 0, h: 0, w: 0, s: rnd(), c, vy: 0, gnd: 1, los: 0, lt: rnd() * .2, bc: 0, cht: 0, cx: 0, cz: 0, ph: 0, sp: .75, t: 0 };
  e.mh = e.hp;
  if (isBoss(tp)) G.boss = e;
  ents.push(e);
  return e;
}

export function wake(e, quiet) {
  if (e.st) return;
  e.st = 1; e.cd = .3 + rnd() * .7;
  if (!quiet) {
    sfx(isBoss(e.tp) ? 21 : 7, e.x, e.y, e.z, .7, [1.4, 1, 1.6, .6, .5][BH[e.tp]]);
    for (const o of ents) if (!o.st && hypot(o.x - e.x, o.z - e.z) < 8) wake(o, 1);
  }
}

// enemy projectile from its muzzle towards the player (lead: part of the player velocity)
function bolt(e, v, k, d, ang = 0, flat = 0) {
  const q = MD.MUZ[e.tp], cy = cos(e.yaw), sy = sin(e.yaw);
  const x = e.x + cy * q[0] - sy * q[2], z = e.z + sy * q[0] + cy * q[2];
  let y = e.y + q[1] + (BH[e.tp] == 2 ? .35 : 0);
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

// Hook: called by the core for each hit on enemy e, before the damage is applied. Returns the damage that goes through.
// k: 0 hitscan, 1 pulse bolt, 2 blast, 3 melee, 4 burn, 5 lance, 6 arc. (x,y,z): hit point. (dx,dz): direction of the shot (unit, xz).
export function hit(e, d, x, y, z, k, dx, dz) { return d; }
// Hook: called by the core when enemy e dies (after the common death effects).
export function died(e) { }

// Behaviour of all enemies for one step. Returns the number of awake enemies.
export function enemies(dt) {
  let heat = 0;
  const pcy = pl.y + 1.1;
  for (let i = 0; i < ents.length; i++) {
    const e = ents[i], T = ET[e.tp], r = T[2], h = T[3], bh = BH[e.tp];
    if (e.hp <= 0) continue;
    e.t = G.t; e.h = max(0, e.h - dt * 5); e.a = max(0, e.a - dt * 2.5); e.cd -= dt;
    const dx = pl.x - e.x, dz = pl.z - e.z, d = hypot(dx, dz) || .01, ey = e.y + h * .8;
    if ((e.lt -= dt) < 0) { e.lt = .12 + rnd() * .06; const dd = hypot(dx, pcy - ey, dz); e.los = dd < 45 && !ray(e.x, ey, e.z, dx / dd, (pcy - ey) / dd, dz / dd, dd, 1).w; }
    const ci = (e.z | 0) * W + (e.x | 0);
    if (!e.st) {
      if (e.los && d < 22 || G.noise && PD[ci] >= 0 && PD[ci] < 26) wake(e);
      if (bh != 2) vert(e, dt, r, h);
      continue;
    }
    heat++;
    // desired direction
    let mx = dx / d, mz = dz / d, sp = T[1], face = 1;
    if (!(e.los && d < 14 || bh == 4 || PD[ci] < 0)) {
      let best = PD[ci], bj = -1;
      for (let q = 0; q < 4; q++) if (canStep(ci, q)) { const j = ci + DX[q] + DZ[q] * W; if (PD[j] >= 0 && PD[j] < best) { best = PD[j]; bj = j; } }
      if (bj >= 0) { const tx = bj % W + .5 - e.x, tz = (bj / W | 0) + .5 - e.z, tl = hypot(tx, tz) || 1; mx = tx / tl; mz = tz / tl; face = 0; }
    }
    const side = e.s < .5 ? 1 : -1, touch = d < r + .3 + .4 && pl.y < e.y + h && pl.y + 1.75 > e.y;
    if (bh == 5) sp = 0;
    else if (bh == 0) {
      const wv = sin(G.t * 3 + e.s * 9) * .5; mx += -mz * wv; mz += mx * wv;
      if (d < T[5] && abs(pl.y - e.y) < 1.3 && e.cd <= 0) { damage(T[4], e.x, e.z); e.a = 1; e.cd = T[6]; sfx(17, e.x, e.y, e.z); }
      if (d < .9) sp = 0;
    } else if (bh == 1) {
      if (e.los && d < T[5]) {
        if (d < 5) { mx = -mx; mz = -mz; } else if (d < 10) { const t = mx; mx = -mz * side; mz = t * side; sp *= .5; } else sp *= .7;
        if (e.cd <= 0) { bolt(e, 14, 2, T[4]); e.cd = T[6] * (.8 + rnd() * .5); sfx(16, e.x, e.y, e.z, .7); }
      }
    } else if (bh == 2) {
      if (e.los) { const tg = d > 8 ? 1 : d < 5 ? -1 : 0, t = mx; mx = mx * tg - mz * side * .7; mz = mz * tg + t * side * .7; }
      const ty = min(ground(e.x, e.z, r) + 1.3 + sin(G.t * 2 + e.s * 9) * .3, ch(e.x, e.z) - 1);
      e.y += ((e.los && d < 12 ? max(ty, pl.y + .8 - (d > 6 ? 0 : .5)) : ty) - e.y) * min(1, dt * 2.5);
      e.y = min(e.y, ch(e.x, e.z) - .9);
      if (e.los && d < T[5] && e.cd <= 0) { bolt(e, 17, 2, T[4]); e.cd = ++e.bc % 3 ? .15 : T[6]; sfx(16, e.x, e.y, e.z, .5, 1.5); }
    } else if (bh == 3) {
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
    if (sp) e.w += sp * dt * (bh ? 2.4 : 5);
    if (bh != 2) vert(e, dt, r, h);
    // turn
    const ty = face ? atan2(dx, -dz) : atan2(mx, -mz);
    let da = (ty - e.yaw) % 6.2832; if (da > PI) da -= 6.2832; if (da < -PI) da += 6.2832;
    e.yaw += da * min(1, dt * (bh == 4 ? 3 : 9));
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
  return heat;
}

// Draws the enemies (models, blob shadows).
export function drawEnemies(t) {
  const c = R.cam, fx = sin(c.yaw), fz = -cos(c.yaw);
  for (const e of ents) {
    const dx = e.x - c.x, dz = e.z - c.z;
    if (dx * dx + dz * dz > 4900 || dx * fx + dz * fz < -3) continue;
    trs(M, MD.ID, e.x, e.y + (BH[e.tp] == 2 ? .35 : 0), e.z, 0, -e.yaw, 0);
    MD.enemy(e.tp, M, e);
    R.part(e.x, ground(e.x, e.z, .1), e.z, ET[e.tp][2] * 1.5, 0, 0, 0, .6, 0, 1, 0, 1);
  }
}
