// Effects: particles, tracer beams, decals, light flashes, debris.
import * as R from './render.js';
import { fh } from './level.js';
import { m4, trs, scl } from './math.js';
import { ID } from './models.js';

const MP = 1500, ST = 14, pd = new Float32Array(MP * ST), rnd = Math.random, M = m4();
let pc = 0, beams = [], decs = [], fls = [], gibs = [];

export function clear() { pd.fill(0); beams = []; decs = []; fls = []; gibs = []; }

// a: 0 = additive, else alpha. grav > 0: falls and bounces. grav <= 0: floats with drag.
export function spawn(x, y, z, vx, vy, vz, life, size, r, g, b, a = 0, grav = 0) {
  pd.set([x, y, z, vx, vy, vz, life, life, size, r, g, b, a, grav], pc++ % MP * ST);
}
export function burst(n, x, y, z, sp, life, size, r, g, b, a, grav, uy = 0) {
  while (n--) {
    const u = rnd() * 2 - 1, p = rnd() * 6.283, q = Math.sqrt(1 - u * u), s = sp * (.25 + rnd() * .75);
    spawn(x, y, z, q * Math.cos(p) * s, u * s + uy, q * Math.sin(p) * s, life * (.5 + rnd() * .5), size * (.6 + rnd() * .8), r, g, b, a, grav);
  }
}
export function beam(ax, ay, az, bx, by, bz, w, r, g, b, life) { beams.push([ax, ay, az, bx, by, bz, w, r, g, b, life, life]); }
export function decal(x, y, z, nx, ny, nz, s) { decs.push([x, y, z, nx, ny, nz, s, 25]); if (decs.length > 90) decs.shift(); }
export function flash(x, y, z, rad, r, g, b, life) { fls.push([x, y, z, rad, r, g, b, life, life]); }
export function gib(n, x, y, z, c) {
  while (n--) gibs.push({ x, y, z, vx: (rnd() - .5) * 9, vy: 2 + rnd() * 6, vz: (rnd() - .5) * 9, a: rnd() * 6, s: .05 + rnd() * .1, l: 2.5 + rnd() * 2, c });
}
export function boom(x, y, z, r) {
  spawn(x, y, z, 0, 0, 0, .13, r * .8, 5, 2.2, .5, 0, -.01);
  burst(20, x, y, z, r * 2.4, .6, r * .24, 2.8, 1.3, .32, 0, -2);
  burst(7, x, y, z, r * .9, 1.3, r * .4, .007, .0065, .006, .5, -1);
  burst(30, x, y, z, r * 5, .9, .045, 5, 2.6, .8, 0, 13, 2);
  flash(x, y, z, r * 2.4, 3.6, 1.5, .4, .4);
  const f = fh(x, z);
  if (y - f < 1.5 && f < 90) decal(x, f, z, 0, 1, 0, r * .6);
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
    R.part(pd[k], pd[k + 1], pd[k + 2], s, pd[k + 9] * q, pd[k + 10] * q, pd[k + 11] * q, a ? q : 0);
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
