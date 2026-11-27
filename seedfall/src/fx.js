// Effects: particles, tracer beams, decals, light flashes, debris.
import * as R from './render.js';
import { fh } from './level.js';
import { m4, trs, scl, mul } from './math.js';
import { ID } from './models.js';

const MP = 1500, ST = 15, pd = new Float32Array(MP * ST), rnd = Math.random, M = m4();
let pc = 0, beams = [], decs = [], fls = [], gibs = [], rings = [], wrecks = [], shells = [];

export function clear() { pd.fill(0); beams = []; decs = []; fls = []; gibs = []; rings = []; wrecks = []; shells = []; }

// a: 0 = additive, else alpha. grav > 0: falls and bounces. grav <= 0: floats with drag. puff: 1 = noise puff (fire, smoke).
export function spawn(x, y, z, vx, vy, vz, life, size, r, g, b, a = 0, grav = 0, puff = 0) {
  pd.set([x, y, z, vx, vy, vz, life, life, size, r, g, b, a, grav, puff], pc++ % MP * ST);
}
export function burst(n, x, y, z, sp, life, size, r, g, b, a, grav, uy = 0, puff = 0) {
  while (n--) {
    const u = rnd() * 2 - 1, p = rnd() * 6.283, q = Math.sqrt(1 - u * u), s = sp * (.25 + rnd() * .75);
    spawn(x, y, z, q * Math.cos(p) * s, u * s + uy, q * Math.sin(p) * s, life * (.5 + rnd() * .5), size * (.6 + rnd() * .8), r, g, b, a, grav, puff);
  }
}
export function beam(ax, ay, az, bx, by, bz, w, r, g, b, life) { beams.push([ax, ay, az, bx, by, bz, w, r, g, b, life, life]); }
export function decal(x, y, z, nx, ny, nz, s) { decs.push([x, y, z, nx, ny, nz, s, 25]); if (decs.length > 90) decs.shift(); }
export function flash(x, y, z, rad, r, g, b, life) { fls.push([x, y, z, rad, r, g, b, life, life]); }
export function gib(n, x, y, z, c) {
  while (n--) gibs.push({ x, y, z, vx: (rnd() - .5) * 9, vy: 2 + rnd() * 6, vz: (rnd() - .5) * 9, a: rnd() * 6, s: .05 + rnd() * .1, l: 2.5 + rnd() * 2, c });
}
export function boom(x, y, z, r) {
  // white core, fire balls, smoke that stays, sparks, a ring on the floor
  spawn(x, y, z, 0, 0, 0, .12, r * .7, 6, 4, 2, 0, -.01);
  burst(14, x, y, z, r * 2.2, .5, r * .6, 6, 3, 1, 0, -2, 0, 1);
  burst(8, x, y, z, r * 1.4, .8, r * .65, 1.2, .3, .05, 0, -3, 0, 1);
  burst(3, x, y + r * .3, z, r * .5, 2.6, r * 1.1, .014, .013, .012, .6, -1.5, 0, 1);
  // spark streaks
  for (let i = 0; i < 7; i++) { const u = rnd() * 6.283, v = rnd() * 1.2 - .2, l = r * (.8 + rnd() * .9); beam(x, y, z, x + Math.cos(u) * l, y + v * l, z + Math.sin(u) * l, .03, 5, 2.6, .8, .18); }
  burst(7, x, y, z, r * .8, 2.2, r * .55, .012, .011, .01, .7, -1.2, 0, 1);
  burst(26, x, y, z, r * 5, .9, .045, 5, 2.6, .8, 0, 13, 2);
  flash(x, y, z, r * 1.6, 2, .85, .25, .25);
  shells.push([x, y, z, r * 2, .15]);
  const f = fh(x, z);
  if (y - f < 1.5 && f < 90) { decal(x, f, z, 0, 1, 0, r * .6); ring(x, f + .05, z, r * 1.6, 1.5, .8, .3); }
}
// ring on the floor that grows to radius r
export function ring(x, y, z, r, cr, cg, cb) { rings.push([x, y, z, r, cr, cg, cb, .3]); }
// lightning: a chain of short beams with random offsets
export function arc(ax, ay, az, bx, by, bz) {
  let px = ax, py = ay, pz = az;
  for (let i = 1; i < 6; i++) {
    const f = i / 5, j = i < 5 ? .4 : 0, x = ax + (bx - ax) * f + (rnd() - .5) * j, y = ay + (by - ay) * f + (rnd() - .5) * j, z = az + (bz - az) * f + (rnd() - .5) * j;
    beam(px, py, pz, x, y, z, .022, 1.2, 2.2, 4.5, .09); px = x; py = y; pz = z;
  }
  flash(bx, by, bz, 3, .5, 1, 2, .08);
}
// Turns the parts of a model into debris. fn draws the model (it is not shown); (x,y,z) is the centre of the blast.
export function wreck(fn, x, y, z) {
  if (!R.grab) return gib(8, x, y, z, [.5, .5, .55]);
  for (const rec of R.grab(fn)) {
    const m = rec.slice(1, 17), dx = m[12] - x, dy = m[13] - y, dz = m[14] - z, l = Math.hypot(dx, dy, dz) + .3;
    m[12] = m[13] = m[14] = 0; rec[24] *= .12;
    wrecks.push({ rec, m, x: x + dx, y: y + dy, z: z + dz, vx: dx / l * 4 + rnd() * 3 - 1.5, vy: 2 + rnd() * 4 + dy / l * 2, vz: dz / l * 4 + rnd() * 3 - 1.5, a: 0, w: rnd() * 14 - 7, l: 5 + rnd() * 3, r: Math.max(.04, Math.min(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10])) / 2) });
    if (wrecks.length > 150) wrecks.shift();
  }
}
// wall impact
export function hit(x, y, z, nx, ny, nz, r, g, b) {
  burst(5, x, y, z, 4, .3, .035, r, g, b, 0, 10);
  spawn(x, y, z, nx, ny + .3, nz, .5, .12, .02, .018, .016, .3, -.3);
  decal(x, y, z, nx, ny, nz, .05 + rnd() * .04);
  flash(x, y, z, 2, r * .3, g * .3, b * .3, .08);
}

export function step(dt) {
  for (let k = 0; k < MP * ST; k += ST) {
    let l = pd[k + 6]; if (l <= 0) continue;
    l = pd[k + 6] = l - dt;
    const gr = pd[k + 13], a = pd[k + 12], f = Math.max(l / pd[k + 7], 0);
    pd[k + 4] -= gr * dt;
    pd[k] += pd[k + 3] * dt; pd[k + 1] += pd[k + 4] * dt; pd[k + 2] += pd[k + 5] * dt;
    if (gr > 0) { if (pd[k + 4] < 0 && pd[k + 1] < fh(pd[k], pd[k + 2]) + .03) { pd[k + 4] *= -.4; pd[k + 3] *= .6; pd[k + 5] *= .6; } }
    else { const d = 1 - Math.min(1, dt * 2.5); pd[k + 3] *= d; pd[k + 4] *= d; pd[k + 5] *= d; }
    const s = pd[k + 8] * (gr > 0 ? .4 + f * .6 : 1.8 - f), q = a ? a * f : f * f;
    if (pd[k + 14]) R.part(pd[k], pd[k + 1], pd[k + 2], s, pd[k + 9] * q, pd[k + 10] * q, pd[k + 11] * q, a ? q : 0, 1 - f, k * .013, 0, 5);
    else R.part(pd[k], pd[k + 1], pd[k + 2], s, pd[k + 9] * q, pd[k + 10] * q, pd[k + 11] * q, a ? q : 0);
  }
  beams = beams.filter((b) => {
    const f = b[10] / b[11]; R.part(b[0], b[1], b[2], b[6], b[7] * f, b[8] * f, b[9] * f, 0, b[3], b[4], b[5], 2);
    return (b[10] -= dt) > 0;
  });
  for (const d of decs) { R.part(d[0], d[1], d[2], d[6], 0, 0, 0, .8 * Math.min(1, d[7] / 4), d[3], d[4], d[5], 1); d[7] -= dt; }
  while (decs.length && decs[0][7] <= 0) decs.shift();
  fls = fls.filter((l) => {
    const f = l[7] / l[8]; R.light(l[0], l[1], l[2], l[3], l[4] * f, l[5] * f, l[6] * f, 1);
    return (l[7] -= dt) > 0;
  });
  // shock shell of an explosion (grows for 0.15 s)
  shells = shells.filter((g) => {
    const f = g[4] / .15; R.part(g[0], g[1], g[2], g[3] * (1.1 - f), 1.5 * f, .9 * f, .5 * f, 0, 0, 0, 0, 3);
    return (g[4] -= dt) > 0;
  });
  rings = rings.filter((g) => {
    const f = g[7] / .3; R.part(g[0], g[1], g[2], g[3] * (1 - f) + .1, g[4] * f, g[5] * f, g[6] * f, 0, 0, 1, 0, 4);
    return (g[7] -= dt) > 0;
  });
  wrecks = wrecks.filter((g) => {
    g.vy -= 20 * dt; g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
    const f = fh(g.x, g.z);
    if (f > g.y + .4) { g.x -= g.vx * dt; g.z -= g.vz * dt; g.vx *= -.4; g.vz *= -.4; }
    else if (g.y < f + g.r) { g.y = f + g.r; g.vy *= -.3; g.vx *= .6; g.vz *= .6; g.w *= .5; if (g.vy < 1.2) g.vy = g.w = 0; }
    g.a += g.w * dt;
    if (g.l < 1) g.y -= dt * .25;
    g.rec.set(mul(M, trs(M, ID, g.x, g.y, g.z, g.a * .7, g.a, 0), g.m), 1);
    R.put(g.rec);
    return (g.l -= dt) > 0;
  });
  gibs = gibs.filter((g) => {
    g.vy -= 20 * dt; g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
    const f = fh(g.x, g.z);
    if (f > g.y + .4) { g.x -= g.vx * dt; g.z -= g.vz * dt; g.vx *= -.5; g.vz *= -.5; }
    else if (g.y < f + g.s / 2) { g.y = f + g.s / 2; g.vy *= -.35; g.vx *= .7; g.vz *= .7; if (g.vy < 1) g.vy = 0; }
    if (g.vy) g.a += dt * 9;
    scl(M, trs(M, ID, g.x, g.y, g.z, g.a, g.a * .7, 0), g.s, g.s * .6, g.s * 1.4);
    R.inst(0, M, g.c[0], g.c[1], g.c[2], g.c[3] || 12);
    return (g.l -= dt) > 0;
  });
}
