// Weapons, alt fire, grenades, melee, projectiles, mines, the buddy drone, upgrades.
import { fh, ch } from './level.js';
import * as R from './render.js';
import * as MD from './models.js';
import * as PR from './props.js';
import * as FX from './fx.js';
import { m4, trs, scl, rng, clamp } from './math.js';
import { sfx } from './audio.js';
import { G, IN, pl, ents, bars, pools, ray, cyl, los, er, eh, hurt, damage, explode, crack, loadFloor } from './game.js';

const { sin, cos, min, max, hypot, sqrt, ceil } = Math, rnd = Math.random;
const M = m4(), M2 = m4();

export const WN = ['SIDEARM', 'SHOTGUN', 'PULSE RIFLE', 'LAUNCHER', 'LANCE', 'ARC CASTER'];
export const AT = [0, 1, 2, 3, 4, 2];          // ammo type of each weapon
export const AMAX = [0, 40, 240, 24, 20];      // by ammo type: shells, cells, rockets, slugs
// cooldown, damage, pellets, spread, camera kick, alt cooldown, alt ammo cost
const WP = [[.26, 16, 1, .006, .012, 0, 0], [.85, 9, 10, .075, .05, 1.3, 2], [.085, 12, 1, .018, .006, 1.5, 15], [.9, 110, 1, 0, .035, .7, 1], [1.2, 100, 1, 0, .06, 0, 0], [.07, 8, 1, 0, .002, 2, 25]];
// Projectile kinds (colour): 0 pulse bolt, 1 rocket, 2 enemy bolt, 3 enemy rocket, 4 grenade, 5 plasma orb, 6 mortar shell, 7 acid,
// 8 homing missile
export const SC = [[.4, .85, 1], [1, .55, .15], [1, .3, .08], [1, .5, .1], [.6, .8, .2], [.5, .7, 1], [1, .45, .1], [.4, 1, .2], [1, .22, .3]];
// Shot: x,y,z, vx,vy,vz, k kind, o 1 = from an enemy, d damage, l life, g gravity, r blast radius, b bounces, p pool [radius, life, damage]
export let shots = [], mines = [];
let fx, fy, fz, rx, rz, ux, uy, uz, mx, my, mz, pm = 0, pg = 0;

// Upgrades: [name, text, rarity (0 common, 1 rare, 2 legendary), function, 1 = only one time]
export const UP = [
  ['PLATING', '+25 max health. Repair 50.', 0, () => { pl.mh += 25; pl.hp = min(pl.mh, pl.hp + 50); }],
  ['OVERCHARGE', '+15% weapon damage.', 0, () => pl.dmg += .15],
  ['RAPID CYCLER', '+12% fire rate.', 0, () => pl.rate += .12],
  ['SERVOS', '+12% move speed.', 0, () => pl.spd += .12],
  ['DEEP POCKETS', '+40% ammo capacity. Full ammo.', 0, () => { pl.cap += .4; for (let i = 1; i < 5; i++) pl.am[i] = AMAX[i] * pl.cap | 0; }],
  ['SCAVENGER', '+2 health for each kill.', 0, () => pl.leech += 2, 1],
  ['WARHEADS', '+30% blast radius and damage.', 0, () => pl.spl += .3],
  ['NANOWEAVE', 'Armour regenerates. +25 to its limit.', 0, () => pl.regen++],
  ['QUICK DASH', 'The dash recharges 40% faster.', 0, () => pl.dcd *= .6, 1],
  ['MAGNET', 'Larger pickup range. +50% scrap.', 0, () => pl.mag += 1.2, 1],
  ['BRAWLER', 'Melee damage +60%. Melee kills give armour.', 0, () => pl.mel += .6],
  ['BANDOLIER', '+1 grenade. Grenades recharge.', 0, () => { pl.gm++; pl.gr++; pl.grr = 1; }],
  ['MARKSMAN', 'Critical hits do +100% more.', 1, () => pl.crit++],
  ['LEECH ROUNDS', 'A critical shot repairs 3 health.', 1, () => pl.vamp += 3],
  ['INCENDIARY', 'Bullets set enemies on fire.', 1, () => pl.fire = 1, 1],
  ['CRYO CELLS', 'Pulse and arc hits slow enemies.', 1, () => pl.cryo = 1, 1],
  ['LAST STAND', '+50% damage below 35% health.', 1, () => pl.last = 1, 1],
  ['ADRENALINE', 'A kill gives 3 s of speed and fire rate.', 1, () => pl.adr = 1, 1],
  ['EXECUTIONER', 'Double damage to enemies below 30% health.', 1, () => pl.exe = 1, 1],
  ['CAPACITOR', 'Alt fire recharges 40% faster.', 1, () => pl.capa *= 1.4],
  ['LUCKY', '+50% drops. Shops cost 25% less.', 1, () => pl.luck += .5, 1],
  ['GLASS CORE', '+40% damage. -30 max health.', 1, () => { pl.dmg += .4; pl.mh = max(20, pl.mh - 30); pl.hp = min(pl.hp, pl.mh); }, 1],
  ['TWIN JETS', 'Jump again in the air.', 1, () => pl.dj = 1, 1],
  ['PHASE DASH', 'The dash goes through enemies and hurts them. No damage during the dash.', 2, () => pl.ph = 1, 1],
  ['CHAIN REACTION', 'Destroyed enemies explode.', 2, () => pl.chain = 1, 1],
  ['BUDDY', 'A drone that fights for you.', 2, () => pl.bud++],
  ['SECOND WIND', 'Return from destruction one time.', 2, () => pl.sw2++, 1],
];
// Three different upgrades for the upgrade screen. Rare and legendary upgrades come less often.
export function upChoices() {
  const r = rng(G.seed + G.floor * 977 + G.rr * 31 + G.upn * 7), a = [];
  for (let t = 0; a.length < 3 && t < 999; t++) {
    const i = r() * UP.length | 0, u = UP[i];
    if (!a.includes(i) && !(u[4] && pl.ups[i]) && r() < [1, .4, .12 + G.floor * .012][u[2]]) a.push(i);
  }
  return a;
}
// Pays for a new set of upgrade choices. Returns 0 when the player does not have the scrap.
export function reroll() {
  if (pl.sc < G.rr) return 0;
  pl.sc -= G.rr; G.rr += 15; sfx(30);
  return 1;
}
// Takes upgrade i from the upgrade screen, then continues: the next floor, or the same floor after an upgrade cache.
export function take(i) {
  UP[i][3](); pl.ups[i] = -~pl.ups[i]; sfx(20); G.upn++;
  if (!G.up) { G.floor++; loadFloor(); }
  G.up = 0; G.st = 1;
}
// After the victory screen: continue below floor 12.
export function endless() { G.endless = 1; G.floor++; loadFloor(); G.st = 1; }

export function resetW() {
  shots = []; mines = [];
  Object.assign(pl, { cd: 0, acd: 0, mc: 0, k: 0, sw: 1, ms: 0, ch: 0, zm: 0, bt: 0, grt: 12, sx: 0, sy: 0, lyaw: pl.yaw, lp: 0 });
}
export function setW(i) { if (pl.own[i] && i != pl.w) { pl.w = i; pl.sw = 1; pl.cd = max(pl.cd, .25); pl.ch = 0; } }

const pmul = () => pl.dmg * (pl.last && pl.hp < pl.mh * .35 ? 1.5 : 1);
const rate = () => pl.rate * (pl.adt > 0 ? 1.25 : 1) * (G.mod == 4 ? 1.3 : 1);
const kick = (k) => { pl.rk += k; G.shake = max(G.shake, k * 5); };
const knock = (e, d) => { e.kx = (e.kx || 0) + fx * d; e.kz = (e.kz || 0) + fz * d; };
// view basis and the muzzle position of the current weapon
function aim() {
  const cy = cos(pl.yaw), sy = sin(pl.yaw), cp = cos(pl.pitch), sp = sin(pl.pitch), c = R.cam, q = PR.WMUZ[pl.w], qx = q[0] * 1.32, qy = q[1] * 1.32;
  fx = cp * sy; fy = sp; fz = -cp * cy; rx = cy; rz = sy; ux = -sy * sp; uy = cp; uz = cy * sp;
  mx = c.x + rx * qx + ux * qy - fx * q[2]; my = c.y + uy * qy - fy * q[2]; mz = c.z + rz * qx + uz * qy - fz * q[2];
}
// One hitscan line from the camera. pierce: goes through all enemies. k: damage kind. Returns 1 when it hits the world.
function line(dmg, spr, pierce, k, r, g, b, w, life = .07) {
  const a = rnd() * 6.283, s = spr * sqrt(rnd()), ox = cos(a) * s, oy = sin(a) * s, c = R.cam;
  let dx = fx + rx * ox + ux * oy, dy = fy + uy * oy, dz = fz + rz * ox + uz * oy;
  const il = 1 / hypot(dx, dy, dz); dx *= il; dy *= il; dz *= il;
  const h = ray(c.x, c.y, c.z, dx, dy, dz, 90, pierce), T = h.t, hw = h.w, he = h.e, hb = h.b, nx = h.nx, ny = h.ny, nz = h.nz;
  const hx = c.x + dx * T, hy = c.y + dy * T, hz = c.z + dz * T;
  const strike = (e, t) => { const y = c.y + dy * t; hurt(e, dmg * pmul() * (spr > .05 ? clamp(1.5 - t / 12, .5, 1) : 1), c.x + dx * t, y, c.z + dz * t, k, dx, dz, (y - e.y) / eh(e) > .78 && Math.abs((e.x - c.x) * dz - (e.z - c.z) * dx) < er(e) * .5 * hypot(dx, dz)); if (spr > .05) knock(e, .5); };
  for (const s of shots) if (s.hm) { const q = (s.x - c.x) * dx + (s.y - c.y) * dy + (s.z - c.z) * dz; if (q > 0 && q < T && hypot(c.x + dx * q - s.x, c.y + dy * q - s.y, c.z + dz * q - s.z) < .4) s.l = 0, s.dud = 1; }
  FX.beam(mx, my, mz, hx, hy, hz, w, r, g, b, life);
  if (pierce) { for (const e of ents) { const q = cyl(c.x, c.y, c.z, dx, dy, dz, e.x, e.y, e.z, er(e) + .1, eh(e)); if (q < T) strike(e, q); } }
  else if (he) strike(he, T);
  else if (hb) { hb.hp -= dmg * pmul(); FX.burst(4, hx, hy, hz, 4, .3, .04, 4, 2, .6, 0, 10); }
  if (hw) { FX.hit(hx, hy, hz, nx, ny, nz, r * 2.5, g * 2.2, b * 1.6); crack(hx, hz, dmg); }
  return hw;
}
// Projectile from the muzzle to the point under the crosshair.
function shot(k, v, d, o) {
  const c = R.cam, h = ray(c.x, c.y, c.z, fx, fy, fz, 90), tx = c.x + fx * h.t - mx, ty = c.y + fy * h.t - my, tz = c.z + fz * h.t - mz, tl = hypot(tx, ty, tz) || 1;
  shots.push(Object.assign({ x: mx, y: my, z: mz, vx: tx / tl * v, vy: ty / tl * v, vz: tz / tl * v, k, o: 0, d, l: 3 }, o));
}
const flash = (w) => { const k = SC[w == 2 || w == 5 ? 0 : w == 4 ? 4 : 1]; FX.flash(mx, my, mz, w == 2 ? 5 : 9, k[0] * 1.5, k[1] * 1.5, k[2] * 1.5, .07); pl.k = 1; G.noise = 1; };
function empty() {
  sfx(19); pl.cd = pl.acd = .3;
  for (const i of [2, 5, 1, 4, 3, 0]) if (pl.own[i] && (!i || pl.am[AT[i]] > 0)) { setW(i); break; }
}
function fire(w) {
  const P = WP[w], at = AT[w];
  if (w && pl.am[at] < 1) return empty();
  if (w) pl.am[at]--;
  pl.cd = P[0] / rate(); kick(P[4]); pl.lc = 0;
  if (w == 5) return arc();
  sfx(w == 4 ? 24 : w); flash(w);
  if (w < 2) { let hw = 0; for (let i = P[2]; i--;) hw |= line(P[1] * (w ? 1 : 1 + G.floor * .04), P[3], 0, 0, 1.6, 1.1, .5, .014); if (hw) sfx(5, mx + fx * 6, my + fy * 6, mz + fz * 6, .3); }
  else if (w == 4) line(P[1], 0, 1, 5, .8, 2, 4, .06, .35);
  else shot(w - 2, w < 3 ? 46 : 24, P[1] * pmul(), w < 3 ? 0 : { r: 4.2 * pl.spl });
}
function alt(w) {
  const P = WP[w], at = AT[w];
  if (pl.am[at] < P[6]) { sfx(19); pl.acd = .3; return; }
  pl.am[at] -= P[6]; pl.acd = P[5] / pl.capa; pl.cd = max(pl.cd, .3);
  if (w == 1) {
    // double blast: wide, pushes the player back (a jump when the aim is down)
    sfx(1, undefined, 0, 0, 1, .8); flash(w); kick(.12);
    for (let i = 22; i--;) line(9, .14, 0, 0, 1.6, 1.1, .5, .014);
    pl.vx -= fx * 9; pl.vz -= fz * 9; if (fy < -.3) { pl.vy = max(pl.vy, -fy * 9.5); pl.gnd = 0; }
  } else if (w == 2) { sfx(2, undefined, 0, 0, 1, .4); flash(w); kick(.04); shot(5, 9, 14 * pmul(), { l: 3.5, r: 3 }); }
  else if (w == 3) {
    // proximity mine: sticks where the aim line ends (max 7 m), or falls to the floor
    const c = R.cam, h = ray(c.x, c.y, c.z, fx, fy, fz, 7, 1), x = c.x + fx * h.t, z = c.z + fz * h.t;
    mines.push({ x, y: h.w ? c.y + fy * h.t : fh(x, z), z, t: .8 }); if (mines.length > 6) mines.shift();
    sfx(54); pl.k = .5;
  } else {
    // shock nova
    sfx(25, undefined, 0, 0, 1, .35); sfx(4, undefined, 0, 0, .5, 1.8); FX.ring(pl.x, pl.y + .1, pl.z, 7, .4, .7, 1.5); FX.flash(pl.x, pl.y + 1, pl.z, 10, 1, 2, 4, .25); G.shake = .5;
    for (const e of ents) {
      const d = hypot(e.x - pl.x, e.z - pl.z);
      if (d < 7 && los(pl.x, pl.y + 1.2, pl.z, e.x, e.y + eh(e) * .6, e.z)) { FX.arc(pl.x, pl.y + 1, pl.z, e.x, e.y + eh(e) * .6, e.z); hurt(e, 60 * pmul(), e.x, e.y + eh(e) * .6, e.z, 6, e.x - pl.x, e.z - pl.z); e.sl = 2.5; e.kx = (e.x - pl.x) / d * 6; e.kz = (e.z - pl.z) / d * 6; }
    }
  }
}
// arc caster: lightning to the enemy nearest to the aim line, then to 2 more
function arc() {
  const c = R.cam, done = [];
  let px = mx, py = my, pz = mz, d = WP[5][1] * pmul(), best = 0, bs = .96;
  sfx(25, undefined, 0, 0, .45, .9 + rnd() * .2); pl.k = .4; G.noise = 1;
  for (const e of ents) {
    const ty = e.y + eh(e) * .6, tx = e.x - c.x, tz = e.z - c.z, l = hypot(tx, ty - c.y, tz), s = (tx * fx + (ty - c.y) * fy + tz * fz) / l;
    if (l < 12 && s > bs && los(c.x, c.y, c.z, e.x, ty, e.z)) { bs = s; best = e; }
  }
  for (let n = 0; best && n < 3; n++) {
    const e = best, ey = e.y + eh(e) * .6;
    FX.arc(px, py, pz, e.x, ey, e.z); hurt(e, d, e.x, ey, e.z, 6, e.x - px, e.z - pz);
    d *= .7; done.push(e); px = e.x; py = ey; pz = e.z; best = 0;
    let bd = 6;
    for (const o of ents) { const q = hypot(o.x - px, o.z - pz); if (q < bd && o.hp > 0 && !done.includes(o)) { bd = q; best = o; } }
  }
  if (!done.length) { const h = ray(c.x, c.y, c.z, fx, fy, fz, 8, 1); FX.arc(mx, my, mz, c.x + fx * h.t, c.y + fy * h.t, c.z + fz * h.t); }
}

export function weapons(dt) {
  for (const k of ['cd', 'acd', 'mc']) pl[k] -= dt;
  pl.k = max(0, pl.k - dt * 6); pl.sw = max(0, pl.sw - dt * 4); pl.ms = max(0, pl.ms - dt * 4);
  const w = pl.w, rdy = pl.sw <= 0 && pl.ms <= 0;
  pl.zm += ((w == 4 && IN.alt ? 1 : 0) - pl.zm) * min(1, dt * 10);
  aim();
  // melee: a short swing in front of the player. Opens secret walls. A melee kill drops health.
  if (IN.m && !pm && pl.mc < 0) {
    pl.mc = .65; pl.ms = 1; sfx(43); kick(-.03);
    for (const e of ents) {
      const tx = e.x - pl.x, tz = e.z - pl.z, d = hypot(tx, tz);
      if (d < 2.3 + er(e) && (tx * fx + tz * fz) / d > .45 && e.y < pl.y + 2 && e.y + eh(e) > pl.y) { hurt(e, 40 * pl.mel * pmul(), e.x, e.y + eh(e) * .6, e.z, 3, fx, fz); knock(e, 7); sfx(17, e.x, e.y, e.z); G.shake = .3; }
    }
    crack(pl.x + fx * 1.4, pl.z + fz * 1.4, 60);
  }
  pm = IN.m;
  // grenade
  if (IN.g && !pg && pl.gr > 0) { pl.gr--; sfx(43, undefined, 0, 0, .7, .7); shot(4, 16, 120 * pmul(), { g: 18, b: 1, l: 1.1, r: 4.5 * pl.spl }); shots[shots.length - 1].vy += 3.5; }
  pg = IN.g;
  if (pl.grr && pl.gr < pl.gm && (pl.grt -= dt) < 0) { pl.gr++; pl.grt = 12; }
  // sidearm alt: hold to charge, release for a piercing shot
  if (!w && IN.alt && rdy && pl.cd <= 0) { if (!pl.ch) sfx(26, undefined, 0, 0, .5, pl.capa); pl.ch = min(1, pl.ch + dt * pl.capa); }
  else if (pl.ch) {
    if (pl.ch > .3) { sfx(24, undefined, 0, 0, .8, 1.5); flash(4); kick(.05); line(16 * (1 + 4 * pl.ch), 0, 1, 5, 1.6, 1.3, .6, .04, .25); pl.cd = .4; }
    pl.ch = 0;
  } else if (IN.alt && rdy && pl.acd <= 0 && w && w != 4) alt(w);
  if (IN.fire && rdy && pl.cd <= 0 && !pl.ch) fire(w);
  // buddy drone: stays near the right shoulder, shoots the nearest enemy that it sees
  if (pl.bud) {
    const k = min(1, dt * 5);
    pl.bx += (pl.x + rx * .9 - pl.bx) * k; pl.by += (pl.ey + 2.1 + sin(G.t * 2) * .1 - pl.by) * k; pl.bz += (pl.z + rz * .9 - pl.bz) * k;
    if ((pl.bt -= dt) < 0) {
      let best = 0, bd = 18;
      for (const e of ents) { const d = hypot(e.x - pl.bx, e.z - pl.bz); if (d < bd && e.st && los(pl.bx, pl.by, pl.bz, e.x, e.y + eh(e) * .6, e.z)) { bd = d; best = e; } }
      pl.bt = best ? .6 / pl.bud : .25;
      if (best) { const ty = best.y + eh(best) * .6 - pl.by; shots.push({ x: pl.bx, y: pl.by, z: pl.bz, vx: (best.x - pl.bx) / bd * 40, vy: ty / bd * 40, vz: (best.z - pl.bz) / bd * 40, k: 0, o: 0, d: 16 * pmul(), l: 2 }); sfx(2, pl.bx, pl.by, pl.bz, .3, 1.7); }
    }
  }
}

export function projectiles(dt) {
  for (const s of shots) {
    const n = ceil(hypot(s.vx, s.vy, s.vz) * dt / .35) || 1, q = dt / n, sol = (x, y, z) => fh(x, z) > y || ch(x, z) < y;
    let hitE = 0, hit = 0;
    s.vy -= (s.g || 0) * dt;
    if (s.hm) {
      // homing: turn the velocity towards the player, at most hm radians in each second
      const v = hypot(s.vx, s.vy, s.vz), tx = pl.x - s.x, ty = pl.y + 1 - s.y, tz = pl.z - s.z, tl = hypot(tx, ty, tz) || 1,
        a = Math.acos(clamp((s.vx * tx + s.vy * ty + s.vz * tz) / v / tl, -1, 1)), k = a > 1e-3 ? min(1, s.hm * dt / a) : 0;
      s.vx += (tx / tl * v - s.vx) * k; s.vy += (ty / tl * v - s.vy) * k; s.vz += (tz / tl * v - s.vz) * k;
      const w = v / (hypot(s.vx, s.vy, s.vz) || 1); s.vx *= w; s.vy *= w; s.vz *= w;
    }
    for (let i = 0; i < n && !hit; i++) {
      const px = s.x, py = s.y, pz = s.z;
      s.x += s.vx * q; s.y += s.vy * q; s.z += s.vz * q;
      if (sol(s.x, s.y, s.z)) {
        if (s.b) {
          // bounce: find the axis of the contact
          if (sol(px, s.y, pz)) { s.vy *= -.45; s.vx *= .7; s.vz *= .7; } else if (sol(s.x, py, pz)) s.vx *= -.5; else s.vz *= -.5;
          if (hypot(s.vx, s.vy, s.vz) > 2) sfx(27, s.x, s.y, s.z, .5);
        } else hit = 1;
        s.x = px; s.y = py; s.z = pz;
      } else if (s.o) { if (hypot(pl.x - s.x, pl.z - s.z) < .42 && s.y > pl.y && s.y < pl.y + (pl.slt > 0 ? 1 : 1.8)) hit = 2; }
      else for (const e of ents) if (hypot(e.x - s.x, e.z - s.z) < er(e) + .18 && s.y > e.y - .15 && s.y < e.y + eh(e) + .15) { hit = 1; hitE = e; break; }
      for (const b of bars) if (hypot(b.x - s.x, b.z - s.z) < .5 && s.y < b.y + 1.2 && s.y > b.y) { hit = 1; if (!s.o) b.hp -= s.d; }
    }
    const k = SC[s.k];
    // plasma orb: zaps the enemies near its path
    if (s.k == 5 && (s.zt = (s.zt || 0) - dt) < 0) {
      s.zt = .15;
      for (const e of ents) if (hypot(e.x - s.x, e.y + eh(e) * .5 - s.y, e.z - s.z) < 4.5) { FX.arc(s.x, s.y, s.z, e.x, e.y + eh(e) * .6, e.z); hurt(e, s.d, e.x, e.y + eh(e) * .6, e.z, 6, s.vx, s.vz); }
    }
    if (hit || (s.l -= dt) <= 0) {
      s.l = 0;
      if (s.dud) FX.boom(s.x, s.y, s.z, .8);
      else if (s.r) explode(s.x, s.y, s.z, s.r, s.d * (s.k == 5 ? 3 : s.o ? 1 : pl.spl), s.o ? 0 : 1);
      else {
        FX.burst(6, s.x, s.y, s.z, 4, .3, .05, k[0] * 3, k[1] * 3, k[2] * 3, 0, 8);
        FX.flash(s.x, s.y, s.z, 3.5, k[0] * 2, k[1] * 2, k[2] * 2, .12);
        if (hitE) hurt(hitE, s.d, s.x, s.y, s.z, 1, s.vx, s.vz); else if (hit == 2) damage(s.d, s.x - s.vx, s.z - s.vz); else sfx(5, s.x, s.y, s.z, .25);
      }
      if (s.p) pools.push({ x: s.x, y: fh(s.x, s.z), z: s.z, r: s.p[0], l: s.p[1], d: s.p[2], c: k });
    } else if (s.r || s.g) FX.spawn(s.x, s.y, s.z, (rnd() - .5), (rnd() - .5), (rnd() - .5), .5, .16, .02, .018, .016, .35, -.5);
  }
  shots = shots.filter((s) => s.l > 0);
  // mines: armed after 0.8 s, then an enemy that comes near sets them off
  mines = mines.filter((m) => {
    if ((m.t -= dt) > 0 || !ents.some((e) => hypot(e.x - m.x, e.y + eh(e) / 2 - m.y, e.z - m.z) < 2.4 + er(e))) return 1;
    explode(m.x, m.y + .2, m.z, 4.5 * pl.spl, 130 * pmul() * pl.spl, 1);
  });
}

export function drawWeapons(t, dt) {
  const c = R.cam;
  for (const s of shots) {
    const k = SC[s.k], q = s.k == 5 ? .45 + sin(t * 30) * .05 : s.r ? .22 : .13;
    trs(M, MD.ID, s.x, s.y, s.z, t * 9, t * 7);
    if (s.k == 4) PR.prop('gren', M, t);
    else { scl(M2, M, q, q, q); R.inst(1, M2, k[0], k[1], k[2], 19, 0, .5, 1, 7); R.part(s.x, s.y, s.z, q * 2.5, k[0], k[1], k[2], 0); }
    R.light(s.x, s.y, s.z, s.r ? 6 : 3.5, k[0] * 1.6, k[1] * 1.6, k[2] * 1.6);
  }
  for (const m of mines) { trs(M, MD.ID, m.x, m.y, m.z); PR.prop('mine', M, t, { on: m.t < 0 }); }
  if (pl.bud) { trs(M, MD.ID, pl.bx, pl.by, pl.bz, 0, -pl.yaw); PR.prop('bud', M, t); R.light(pl.bx, pl.by, pl.bz, 2.5, .2, .6, 1); }
  if (G.st == 1 || G.st == 4) {
    // sway: the weapon lags behind the view
    const k = min(1, dt * 10);
    pl.sx += (clamp((pl.yaw - pl.lyaw) * 1.2, -.04, .04) - pl.sx) * k; pl.sy += (clamp((pl.pitch - pl.lp) * 1.2, -.04, .04) - pl.sy) * k;
    pl.lyaw = pl.yaw; pl.lp = pl.pitch;
    trs(M, MD.ID, c.x, c.y, c.z, c.pitch, -c.yaw, 0);
    trs(M, M, 0, -pl.sw * .3, 0, -pl.sw * .5);
    PR.weapon(pl.w, M, pl.k, pl.bob, t, { c: pl.ch, sx: pl.sx, sy: pl.sy, m: pl.ms, z: pl.zm });
    // muzzle flash: additive spikes from the muzzle (one forward, three to the sides) and a soft glow
    if (pl.k > .8 && pl.w != 5) {
      const g = SC[pl.w == 2 ? 0 : pl.w == 4 ? 4 : 1], sp = (l, a, w) => {
        const ca = cos(a) * l, sa = sin(a) * l, f = a < 0 ? l : l * .25;
        R.part(mx, my, mz, w, g[0] * 3, g[1] * 2, g[2] * 1.2, 0, mx + fx * f + rx * ca + ux * sa, my + fy * f + uy * sa, mz + fz * f + rz * ca + uz * sa, 2);
      };
      sp(.3 + rnd() * .15, -1, .035);
      for (let i = 0; i < 3; i++) sp(.1 + rnd() * .1, rnd() * 6.283, .02);
      R.part(mx, my, mz, .16, g[0] * 1.5, g[1], g[2] * .6, 0);
    }
  }
}
