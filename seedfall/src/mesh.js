// Builds the static level mesh from the cell grid. Vertex: x,y,z, nx,ny,nz, material, ao.
import { W, F, C, RR, RD, FM, CM, WM, SM, FL, RM, DI, DX, DZ, L, ef, canStep, flood, TRIM, LAMP, SCREEN, GUN, GRATE, CABLE, ORGANIC, SIGN, GREEBLE } from './level.js';

let v;
const AOF = [.45, .62, .82, 1];

// Quad a,b,c,d (loop order, each [x,y,z]) with normal n and one ao value for each corner
function quad(a, b, c, d, nx, ny, nz, m, A = 1, B = 1, Cc = 1, D = 1) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2];
  if ((uy * wz - uz * wy) * nx + (uz * wx - ux * wz) * ny + (ux * wy - uy * wx) * nz < 0) { let t = b; b = d; d = t; t = B; B = D; D = t; }
  const P = (p, o) => v.push(p[0], p[1], p[2], nx, ny, nz, m, o);
  if (A + Cc > B + D) { P(a, A); P(b, B); P(c, Cc); P(a, A); P(c, Cc); P(d, D); }
  else { P(b, B); P(c, Cc); P(d, D); P(b, B); P(d, D); P(a, A); }
}

// Axis-aligned box. m: material or array of 6 [+x,-x,+y,-y,+z,-z]. skip: bit mask of faces to omit.
export function box(x0, y0, z0, x1, y1, z1, m, ao = 1, skip = 0) {
  const M = (i) => m.length ? m[i] : m;
  if (!(skip & 1)) quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], 1, 0, 0, M(0), ao * .8, ao, ao, ao * .8);
  if (!(skip & 2)) quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], -1, 0, 0, M(1), ao * .8, ao, ao, ao * .8);
  if (!(skip & 4)) quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], 0, 1, 0, M(2), ao, ao, ao, ao);
  if (!(skip & 8)) quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, -1, 0, M(3), ao, ao, ao, ao);
  if (!(skip & 16)) quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, M(4), ao * .8, ao * .8, ao, ao);
  if (!(skip & 32)) quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], 0, 0, -1, M(5), ao * .8, ao * .8, ao, ao);
}

// Prism with n flat sides. ax 0: along x, 1: along z, 2: vertical
function pipe(x, y, z, ax, len, r, m, n = 8) {
  for (let i = 0; i < n; i++) {
    const a = i * 6.283 / n, b = a + 6.283 / n, h = a + 3.1416 / n, c = Math.cos(h), s = Math.sin(h);
    const p = (q, t) => ax > 1 ? [x + Math.cos(q) * r, y + t, z + Math.sin(q) * r] : ax ? [x + Math.cos(q) * r, y + Math.sin(q) * r, z + t] : [x + t, y + Math.sin(q) * r, z + Math.cos(q) * r];
    quad(p(a, 0), p(b, 0), p(b, len), p(a, len), ax ? c : 0, ax > 1 ? 0 : s, ax > 1 ? s : ax ? 0 : c, m, .9, .9, .9, .9);
  }
}

const at = (x, z) => x < 0 || z < 0 || x >= W || z >= W ? -1 : z * W + x;
const open = (i) => i >= 0 && F[i] < C[i];
// point on the wall side d of cell (x,z): u along the wall (0..1), w distance from the wall into the cell
const pt = (x, z, d, u, w, y) => d % 2 ? [x + u, y, d == 1 ? z + 1 - w : z + w] : [d ? x + w : x + 1 - w, y, z + u];
// box against the wall side d of cell (x,z): u0..u1 along the wall, w0..w1 from the wall, y0..y1. m2: material of the front face
function wb(x, z, d, u0, u1, w0, w1, y0, y1, m, m2, sk = 0) {
  const a = pt(x, z, d, u0, w0, y0), b = pt(x, z, d, u1, w1, y1), M = m2 == null ? m : [m, m, m, m, m, m];
  if (m2 != null) M[[1, 5, 0, 4][d]] = m2;
  box(Math.min(a[0], b[0]), y0, Math.min(a[2], b[2]), Math.max(a[0], b[0]), y1, Math.max(a[2], b[2]), M, 1, sk | [1, 16, 2, 32][d]);
}

// Wall face of cell (x,z) on side d, from y0 to y1
function wall(x, z, d, y0, y1, m, i) {
  if (y1 - y0 < .01) return;
  const nx = -DX[d], nz = -DZ[d];
  // the two ends of the edge
  const a = pt(x, z, d, 0, 0, 0), b = pt(x, z, d, 1, 0, 0), ax = a[0], az = a[2], bx = b[0], bz = b[2];
  // concave corners are darker
  const la = d % 2 ? at(x - 1, z) : at(x, z - 1), lb = d % 2 ? at(x + 1, z) : at(x, z + 1);
  const ca = !open(la) || F[la] > y0 + .3 ? .6 : 1, cb = !open(lb) || F[lb] > y0 + .3 ? .6 : 1;
  // open sky: the wall ends at C - 53 (yards: 6-9 m, canyons: 12-16 m) under a coping; above it plain structure fades into the
  // haze over 14 m (material + 32, ao = 1 - height in the band / 14 m); the megashaft backdrop is above it
  // (only above outer walls: a thin wall with open space behind it, such as a keep in a yard, ends at its coping)
  const s = FL[i] & 64 ? C[i] - 53 : 99;
  if (y1 > s) {
    const a = Math.max(y0, s), b = Math.min(y1, s + 14), A = 1 - (a - s) / 14, B = 1 - (b - s) / 14;
    let thin = 0;
    for (let k = 2; k < 7; k++) { const j = at(x + DX[d] * k, z + DZ[d] * k); thin |= j >= 0 && F[j] < 90; }
    if (!thin) quad([ax, a, az], [bx, a, bz], [bx, b, bz], [ax, b, az], nx, 0, nz, L.th.c + 32, A, A, B, B);
    if ((y1 = a) - y0 < .01) return;
    if (y1 - y0 > 2) wb(x, z, d, 0, 1, 0, .28, y1 - .3, y1, L.th.t);
  }
  const bot = Math.abs(y0 - ef(i, d)) < .01 ? .5 : 1, top = Math.abs(y1 - C[i]) < .01 ? .65 : 1;
  const band = (p, q, o0, o1, mm = m) => quad([ax, p, az], [bx, p, bz], [bx, q, bz], [ax, q, az], nx, 0, nz, mm, o0 * ca, o0 * cb, o1 * cb, o1 * ca);
  // THE CORE: a 1 m machine band at the base of room walls
  if (y1 - y0 <= 1.5) band(y0, y1, bot, top);
  else { band(y0, y0 + .7, bot, 1, L.sec == 3 && RM[i] < 255 && bot < 1 ? GREEBLE : m); band(y0 + .7, y1 - .7, 1, 1); band(y1 - .7, y1, 1, top); }
}

// Builds a mesh from box() calls in fn. For debug views.
export function custom(fn) { v = []; fn(); const o = new Float32Array(v); v = 0; return o; }

export function buildMesh() {
  v = [];
  const th = L.th, RO = [], h = (x, z, k) => (x * 7 + z * 13 + k * 5) % 11;
  for (const r of L.rooms) RO[r.i] = r;
  // cells the player can reach (on foot from the start, or from a jump pad landing): they get railings at drops
  // (all doors open except secret walls)
  const RC = new Int16Array(W * W), T = new Int16Array(W * W);
  for (const d of L.doors) d.o = d.lk == 2 ? 0 : 1;
  flood((L.sz | 0) * W + (L.sx | 0), RC);
  for (const d of L.doors) d.o = 0;
  for (const p of L.pads) { flood((p.z + p.vz * .93 | 0) * W + (p.x + p.vx * .93 | 0), T); T.forEach((d, i) => d < 0 || RC[i] >= 0 || (RC[i] = 32000)); }

  // decoration on the wall side d of open cell i (the neighbour is solid rock)
  const side = (x, z, d, i, f, c, top) => {
    const r = RO[RM[i]], u = d % 2 ? x : z, cor = FL[i] & 4, k = h(x, z, d);
    if (c - f < 2 || FL[i] & 33) return;
    // chamfer between wall and ceiling
    if (!(FL[i] & 64)) quad(pt(x, z, d, 0, 0, c - .35), pt(x, z, d, 1, 0, c - .35), pt(x, z, d, 1, .35, c), pt(x, z, d, 0, .35, c), -DX[d] * .7, -.7, -DZ[d] * .7, th.t, .7, .7, .8, .8);
    if (RR[i]) return;
    // skirting, or roots in the overgrowth
    if (L.sec == 2 && k < 4) pipe(...pt(x, z, d, 0, .12, f + .08), d % 2 ? 0 : 1, 1, .12, ORGANIC, 6);
    else wb(x, z, d, 0, 1, 0, .06, f, f + .16, th.t, null, 8);
    if (L.sec == 2 && k == 7) pipe(...pt(x, z, d, .5, .1, f), 2, top - f, .07 + (x % 3) * .03, ORGANIC, 6);
    if (cor) {
      // ribs: posts on both walls, a beam across the ceiling from the west / north wall
      if (u % 3 == 0) {
        wb(x, z, d, .35, .65, 0, .18, f, c, th.t, null, 8);
        if (d > 1) { let n = 0; while (open(at(x + n * DX[d + 2 & 3], z + n * DZ[d + 2 & 3])) && FL[at(x + n * DX[d + 2 & 3], z + n * DZ[d + 2 & 3])] & 4 && n < 4) n++; wb(x, z, d, .35, .65, 0, n, c - .25, c, th.t, null, 4); }
      }
      // pipes and cables under the ceiling along the east and south walls
      if (d < 2) { pipe(...pt(x, z, d, 0, .2, c - .32), 1 - d, 1, .1, th.p); pipe(...pt(x, z, d, 0, .12, c - .56), 1 - d, 1, .05, d ? GUN : CABLE); }
      return;
    }
    if (!r) return;
    const tall = top - f > 5.5;
    if (u % 3 == 0) wb(x, z, d, .22, .78, 0, .16, f, top - .35, th.t, null, 8);
    else {
      // panels, screens, vents
      if (r.i % 2) wb(x, z, d, .06, .94, 0, L.sec == 2 ? .1 + k * .02 : .04, f + .45, f + 2.7, th.x, null, 0);
      if (k == 3) wb(x, z, d, .08, .92, 0, .07, f + 1.15, f + 1.77, TRIM, SCREEN);
      if (k == 9) wb(x, z, d, .2, .8, 0, .05, f + .25, f + .6, GRATE);
    }
    // shop: wayfinding strips around the kiosk
    if (r.k == 2) wb(x, z, d, 0, 1, 0, .04, f + 2.3, f + 2.55, SIGN);
    if (tall) pipe(...pt(x, z, d, 0, .45, f + 5.2), d % 2 ? 0 : 1, 1, .28, th.p);
  };

  for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
    const i = z * W + x;
    if (!open(i)) continue;
    const f = F[i], c = C[i], rr = RR[i], sky = FL[i] & 64, top = sky ? c - 53 : c;
    // ambient occlusion level for one corner
    const occ = (j, up) => j < 0 || (up ? !open(j) || C[j] < c - .3 : F[j] > f + rr + .3) ? 1 : 0;
    const ao = (cx, cz, up) => {
      const a = occ(at(x + cx, z), up), b = occ(at(x, z + cz), up), d = occ(at(x + cx, z + cz), up);
      return AOF[a && b ? 0 : 3 - a - b - d];
    };
    // floor
    if (!rr) quad([x, f, z], [x + 1, f, z], [x + 1, f, z + 1], [x, f, z + 1], 0, 1, 0, FM[i], ao(-1, -1), ao(1, -1), ao(1, 1), ao(-1, 1));
    else {
      const d = RD[i], ns = 4;
      for (let k = 0; k < ns; k++) {
        const t0 = k / ns, t1 = (k + 1) / ns, y0 = f + rr * t0, y1 = f + rr * t1;
        // run along the uphill axis
        const lo = d < 2 ? t0 : 1 - t1, hi = d < 2 ? t1 : 1 - t0, e = d < 2 ? lo : hi;
        if (d % 2 == 0) {
          quad([x + lo, y1, z], [x + hi, y1, z], [x + hi, y1, z + 1], [x + lo, y1, z + 1], 0, 1, 0, FM[i], .9, .9, .9, .9);
          quad([x + e, y0, z], [x + e, y1, z], [x + e, y1, z + 1], [x + e, y0, z + 1], -DX[d], 0, 0, SM[i], .6, .85, .85, .6);
        } else {
          quad([x, y1, z + lo], [x + 1, y1, z + lo], [x + 1, y1, z + hi], [x, y1, z + hi], 0, 1, 0, FM[i], .9, .9, .9, .9);
          quad([x, y0, z + e], [x, y1, z + e], [x + 1, y1, z + e], [x + 1, y0, z + e], 0, 0, -DZ[d], SM[i], .6, .85, .85, .6);
        }
        // side faces where the neighbour floor is lower
        for (const s of [d + 1 & 3, d + 3 & 3]) {
          const j = at(x + DX[s], z + DZ[s]);
          if (!open(j)) continue;
          const nf = Math.max(ef(j, s + 2 & 3), f);
          if (y1 < nf + .01) continue;
          if (s % 2) { const zz = z + (s == 1 ? 1 : 0); quad([x + lo, nf, zz], [x + hi, nf, zz], [x + hi, y1, zz], [x + lo, y1, zz], 0, 0, DZ[s], SM[i], .7, .7, 1, 1); }
          else { const xx = x + (s == 0 ? 1 : 0); quad([xx, nf, z + lo], [xx, nf, z + hi], [xx, y1, z + hi], [xx, y1, z + lo], DX[s], 0, 0, SM[i], .7, .7, 1, 1); }
        }
      }
    }
    // ceiling (none under the open sky), with beams in rooms of normal height
    if (!sky) {
      quad([x, c, z], [x + 1, c, z], [x + 1, c, z + 1], [x, c, z + 1], 0, -1, 0, CM[i], ao(-1, -1, 1), ao(1, -1, 1), ao(1, 1, 1), ao(-1, 1, 1));
      const r = RO[RM[i]];
      if (r && r.w > 7 && r.h > 7 && c == r.y + r.ch && r.ch < 6.5) {
        if (x % 4 == 2) box(x + .38, c - .36, z, x + .62, c, z + 1, th.p, .8, 4 | 16 | 32);
        if (z % 4 == 2) box(x, c - .24, z + .4, x + 1, c, z + .6, th.t, .8, 1 | 2 | 4);
      }
    }
    // walls
    for (let d = 0; d < 4; d++) {
      const j = at(x + DX[d], z + DZ[d]), a0 = ef(i, d);
      if (j < 0 || F[j] > 90) { wall(x, z, d, a0, c, WM[i], i); side(x, z, d, i, f, c, top); continue; }
      const nf = ef(j, d + 2 & 3);
      if (nf > a0 + .01) wall(x, z, d, a0, Math.min(nf, c), FL[i] & 128 && !(FL[j] & 128) ? th.g : nf - a0 > 3.1 ? WM[i] : SM[j], i);
      if (C[j] < c - .01 && F[j] < C[j]) wall(x, z, d, Math.max(C[j], a0), c, FL[j] & 1 && !(DI[j] && L.doors[DI[j] - 1].lk) ? TRIM : WM[i], i);
      // window: frame and grille on the room side
      if (c - f < 1.5 && open(j) && F[j] < f - 1 && !(FL[j] & 32)) {
        for (const u of [0, .88]) wb(x, z, d, u, u + .12, -.07, .25, f - .1, c + .1, TRIM);
        for (const y of [f - .12, c]) wb(x, z, d, 0, 1, -.09, .25, y, y + .12, TRIM);
        wb(x, z, d, .47, .53, .08, .12, f, c, GUN);
      }
      // railing where the floor drops by 0.9 m or more
      if (!rr && RC[i] >= 0 && open(j) && F[j] < f - .9) {
        wb(x, z, d, 0, 1, .03, .08, f + .95, f + 1.02, TRIM);
        wb(x, z, d, 0, 1, .04, .07, f + .5, f + .54, GUN);
        wb(x, z, d, 0, .06, .02, .09, f, f + .95, GUN, null, 4);
      }
    }
  }

  // door and arch frames on the room side of the opening (key doors: a heavy frame with a sign band; none on sealed and secret doors)
  for (const r of L.rooms) for (const d of r.dr) if (d.lk < 2 || d.lk > 3) {
    const c0 = d.c[0], cx = c0 % W, cz = c0 / W | 0, n = d.c.length, hh = Math.min(C[c0] - d.y, 4.6), kd = d.lk > 3;
    // the side of the opening that faces room r
    const s = RM[c0 - DX[d.s] - DZ[d.s] * W] == r.i ? d.s : d.s + 2 & 3;
    const t = kd ? .3 : .14, f = kd ? .34 : .2, p = s & 1, e = (s == 0 ? cx : s == 2 ? cx + 1 : s == 1 ? cz : cz + 1) + (s < 2 ? -t : 0), a = p ? cx : cz;
    const B = (u0, u1, y0, y1, m) => p ? box(u0, y0, e, u1, y1, e + t, m, 1, 8) : box(e, y0, u0, e + t, y1, u1, m, 1, 8);
    B(a - f, a, d.y, d.y + hh + f, TRIM); B(a + n, a + n + f, d.y, d.y + hh + f, TRIM); B(a, a + n, d.y + hh, d.y + hh + f, TRIM);
    if (kd) B(a + .1, a + n - .1, d.y + hh + f, d.y + hh + f + .22, SIGN);
  }

  // tanks and vats (on their collision base) with glowing bands and a feed pipe to the ceiling
  for (const { x, y, z, r, h: hh } of L.dec) {
    const c = C[(z | 0) * W + (x | 0)];
    pipe(x, y, z, 2, hh, r, th.x, 12);
    for (const q of [0, hh * .55, hh - .14]) pipe(x, y + q, z, 2, .14, r + .04, q && q < hh - 1 ? th.g : TRIM, 12);
    box(x - r * .7, y + hh, z - r * .7, x + r * .7, y + hh + .1, z + r * .7, TRIM, 1, 8);
    if (c - y < 12) pipe(x, y + hh, z, 2, c - y - hh, .14, GUN, 6);
  }
  // wayfinding: chevrons on the corridor walls along the walk from the exit back to the start, pointing to the exit
  const ex = L.sp.find((s) => s.t == 'exit');
  for (const d of L.doors) d.o = d.lk == 2 ? 0 : 1;
  for (let i = (ex.z | 0) * W + (ex.x | 0), n = 0, j; RC[i] > 0; i = j, n++) {
    j = i;
    for (let d = 0; d < 4; d++) if (canStep(i + DX[d] + DZ[d] * W, d + 2 & 3) && RC[i + DX[d] + DZ[d] * W] == RC[i] - 1) j = i + DX[d] + DZ[d] * W;
    if (j == i) break;
    const x = i % W, z = i / W | 0, e = j - i, y = F[i] + 1.35;
    if (FL[i] & 4 && !RR[i] && n % 6 == 3) for (let d = 0; d < 4; d++) if (F[i + DX[d] + DZ[d] * W] > 90 && (d % 2 ? e * e == 1 : e * e == W * W)) {
      const s = d % 2 ? -e : -e / W;
      wb(x, z, d, .04, .96, 0, .03, y, y + .4, SIGN);
      for (let a = .14; a < .8; a += .26) {
        const P = (u, yy) => pt(x, z, d, s > 0 ? u : 1 - u, .035, y + .2 + yy);
        for (const g of [1, -1]) quad(P(a, .12 * g), P(a + .08, .12 * g), P(a + .2, 0), P(a + .12, 0), -DX[d], 0, -DZ[d], LAMP);
      }
      break;
    }
  }
  for (const d of L.doors) d.o = 0;

  // light fixtures: 0 ceiling panel, 1 wall cage lamp, 2 none, 3 strip, 4 hanging lamp (from the sky too)
  for (const l of L.lights) {
    const c = C[(l.z | 0) * W + (l.x | 0)], fx = l.fx | 0, x = l.x, y = l.y, z = l.z;
    if (fx == 0) box(x - .45, c - .12, z - .45, x + .45, c, z + .45, [TRIM, TRIM, TRIM, LAMP, TRIM, TRIM], 1, 4);
    if (fx == 1) {
      const d = l.d, ox = DX[d] * .2, oz = DZ[d] * .2;
      box(x - .11, y - .16, z - .11, x + .11, y + .16, z + .11, LAMP, 1);
      box(x + ox - .06, y - .03, z + oz - .06, x + ox * 1.6 + .06, y + .03, z + oz * 1.6 + .06, GUN);
      box(x - .14, y + .16, z - .14, x + .14, y + .22, z + .14, GUN);
    }
    if (fx == 3) { const a = l.d ? .06 : .9, b = l.d ? .9 : .06; box(x - a, c - .08, z - b, x + a, c, z + b, LAMP, 1, 4); }
    if (fx == 4) {
      box(x - .02, y + .1, z - .02, x + .02, c, z + .02, CABLE, 1, 4 | 8);
      box(x - .32, y, z - .32, x + .32, y + .14, z + .32, [GUN, GUN, GUN, LAMP, GUN, GUN]);
    }
  }
  const out = new Float32Array(v);
  v = 0;
  return out;
}
