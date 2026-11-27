// Builds the static level mesh from the cell grid. Vertex: x,y,z, nx,ny,nz, material, ao.
import { W, F, C, RR, RD, FM, CM, WM, SM, FL, RM, DX, DZ, L, ef, TRIM, LAMP, HAZ, RUST, SCREEN, GUN } from './level.js';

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

// Pipe with 8 flat sides. ax 0: along x, 1: along z
function pipe(x, y, z, ax, len, r, m) {
  for (let i = 0; i < 8; i++) {
    const a = i * .7854, b = a + .7854, n = a + .3927, p = (q, t) => ax ? [x + Math.cos(q) * r, y + Math.sin(q) * r, z + t] : [x + t, y + Math.sin(q) * r, z + Math.cos(q) * r];
    quad(p(a, 0), p(b, 0), p(b, len), p(a, len), ax ? Math.cos(n) : 0, Math.sin(n), ax ? 0 : Math.cos(n), m, .9, .9, .9, .9);
  }
}

const at = (x, z) => x < 0 || z < 0 || x >= W || z >= W ? -1 : z * W + x;
const open = (i) => i >= 0 && F[i] < C[i];

// Wall face of cell (x,z) on side d, from y0 to y1
function wall(x, z, d, y0, y1, m, i) {
  if (y1 - y0 < .01) return;
  const nx = -DX[d], nz = -DZ[d];
  // the two ends of the edge
  let ax, az, bx, bz;
  if (d == 0) { ax = bx = x + 1; az = z; bz = z + 1; }
  else if (d == 2) { ax = bx = x; az = z; bz = z + 1; }
  else if (d == 1) { az = bz = z + 1; ax = x; bx = x + 1; }
  else { az = bz = z; ax = x; bx = x + 1; }
  // concave corners are darker
  const la = d % 2 ? at(x - 1, z) : at(x, z - 1), lb = d % 2 ? at(x + 1, z) : at(x, z + 1);
  const ca = !open(la) || F[la] > y0 + .3 ? .6 : 1, cb = !open(lb) || F[lb] > y0 + .3 ? .6 : 1;
  const bot = Math.abs(y0 - ef(i, d)) < .01 ? .5 : 1, top = Math.abs(y1 - C[i]) < .01 ? .65 : 1;
  const band = (p, q, o0, o1) => quad([ax, p, az], [bx, p, bz], [bx, q, bz], [ax, q, az], nx, 0, nz, m, o0 * ca, o0 * cb, o1 * cb, o1 * ca);
  if (y1 - y0 <= 1.5) band(y0, y1, bot, top);
  else { band(y0, y0 + .7, bot, 1); band(y0 + .7, y1 - .7, 1, 1); band(y1 - .7, y1, 1, top); }
}

// Builds a mesh from box() calls in fn. For debug views.
export function custom(fn) { v = []; fn(); const o = new Float32Array(v); v = 0; return o; }

export function buildMesh() {
  v = [];
  const th = L.th;
  for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
    const i = z * W + x;
    if (!open(i)) continue;
    const f = F[i], c = C[i], rr = RR[i];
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
    // ceiling
    quad([x, c, z], [x + 1, c, z], [x + 1, c, z + 1], [x, c, z + 1], 0, -1, 0, CM[i], ao(-1, -1, 1), ao(1, -1, 1), ao(1, 1, 1), ao(-1, 1, 1));
    // walls
    for (let d = 0; d < 4; d++) {
      const j = at(x + DX[d], z + DZ[d]), a0 = ef(i, d);
      if (j < 0 || F[j] > 90) { wall(x, z, d, a0, c, WM[i], i); continue; }
      const nf = ef(j, d + 2 & 3);
      if (nf > a0 + .01) wall(x, z, d, a0, Math.min(nf, c), SM[j], i);
      if (C[j] < c - .01 && F[j] < C[j]) wall(x, z, d, Math.max(C[j], a0), c, FL[j] & 1 ? TRIM : WM[i], i);
    }
  }

  // --- decoration (no collision; all of it is thinner than the player radius)
  for (const r of L.rooms) {
    const y0 = r.y, y1 = r.y + r.ch;
    // pilasters along the walls
    const pil = (x, z, d) => {
      const i = at(x, z), j = at(x + DX[d], z + DZ[d]);
      if (F[i] != y0 || RR[i] || FL[i] & 8 || F[j] < 90) return;
      const t = .16, w = .28, cx = x + .5, cz = z + .5;
      if (d == 0) box(x + 1 - t, y0, cz - w, x + 1, y1, cz + w, th.t, .9, 1 | 4 | 8);
      if (d == 2) box(x, y0, cz - w, x + t, y1, cz + w, th.t, .9, 2 | 4 | 8);
      if (d == 1) box(cx - w, y0, z + 1 - t, cx + w, y1, z + 1, th.t, .9, 16 | 4 | 8);
      if (d == 3) box(cx - w, y0, z, cx + w, y1, z + t, th.t, .9, 32 | 4 | 8);
    };
    // skirting and cornice along the walls, base and cap on the pillars
    const edge = (x, z, d) => {
      const i = at(x, z);
      if (F[at(x + DX[d], z + DZ[d])] < 90) return;
      for (const [a, b, w, sk] of [[y0, y0 + .16, .06, 8], [y1 - .13, y1, .13, 4]]) {
        if (sk == 8 && (F[i] != y0 || RR[i])) continue;
        if (d == 0) box(x + 1 - w, a, z, x + 1, b, z + 1, th.t, .85, sk | 1 | 16 | 32);
        if (d == 2) box(x, a, z, x + w, b, z + 1, th.t, .85, sk | 2 | 16 | 32);
        if (d == 1) box(x, a, z + 1 - w, x + 1, b, z + 1, th.t, .85, sk | 16 | 1 | 2);
        if (d == 3) box(x, a, z, x + 1, b, z + w, th.t, .85, sk | 32 | 1 | 2);
      }
    };
    for (let x = r.x; x < r.x1; x++) { edge(x, r.z, 3); edge(x, r.z1 - 1, 1); }
    for (let z = r.z; z < r.z1; z++) { edge(r.x, z, 2); edge(r.x1 - 1, z, 0); }
    for (let z = r.z; z < r.z1; z++) for (let x = r.x; x < r.x1; x++) {
      const i = z * W + x;
      if (F[i] >= C[i]) { box(x - .1, y0, z - .1, x + 1.1, y0 + .3, z + 1.1, TRIM, .85, 8); box(x - .1, y1 - .3, z - .1, x + 1.1, y1, z + 1.1, TRIM, .75, 4); }
    }
    for (let x = r.x + 2; x < r.x1 - 1; x += 3) { pil(x, r.z, 3); pil(x, r.z1 - 1, 1); }
    for (let z = r.z + 2; z < r.z1 - 1; z += 3) { pil(r.x, z, 2); pil(r.x1 - 1, z, 0); }
    // ceiling beams across the short axis
    if (r.w >= 8 && r.h >= 8) {
      const bw = .22, bh = .38;
      if (r.w > r.h) for (let x = r.x + 2; x < r.x1 - 1; x += 4) box(x + .5 - bw, y1 - bh, r.z, x + .5 + bw, y1, r.z1, RUST, .8, 4 | 16 | 32);
      else for (let z = r.z + 2; z < r.z1 - 1; z += 4) box(r.x, y1 - bh, z + .5 - bw, r.x1, y1, z + .5 + bw, RUST, .8, 4 | 1 | 2);
    }
    // door frames, on the room side
    for (const d of r.dr) {
      const s = d.s, t = .14, f = .2, h = 2.4;
      if (s % 2 == 0) {
        const x = s ? r.x : r.x1 - t, xa = x, xb = x + t;
        box(xa, y0, d.z - 1 - f, xb, y0 + h + f, d.z - 1, TRIM, 1, 8 | (s ? 2 : 1));
        box(xa, y0, d.z + 1, xb, y0 + h + f, d.z + 1 + f, TRIM, 1, 8 | (s ? 2 : 1));
        box(xa, y0 + h, d.z - 1, xb, y0 + h + f, d.z + 1, TRIM, 1, 16 | 32 | (s ? 2 : 1));
      } else {
        const z = s == 1 ? r.z1 - t : r.z, za = z, zb = z + t;
        box(d.x - 1 - f, y0, za, d.x - 1, y0 + h + f, zb, TRIM, 1, 8 | (s == 1 ? 16 : 32));
        box(d.x + 1, y0, za, d.x + 1 + f, y0 + h + f, zb, TRIM, 1, 8 | (s == 1 ? 16 : 32));
        box(d.x - 1, y0 + h, za, d.x + 1, y0 + h + f, zb, TRIM, 1, 1 | 2 | (s == 1 ? 16 : 32));
      }
    }
  }
  // corridors: pipes below the ceiling along the east and south walls
  for (let z = 1; z < W - 1; z++) for (let x = 1; x < W - 1; x++) {
    const i = z * W + x;
    if (!(FL[i] & 4) || RR[i] || FL[i] & 1) continue;
    const y = C[i] - .32;
    if (F[i + 1] > 90) { pipe(x + .8, y, z, 1, 1, .1, RUST); pipe(x + .86, y - .24, z, 1, 1, .05, GUN); }
    if (F[i + W] > 90) { pipe(x, y, z + .8, 0, 1, .1, RUST); pipe(x, y - .24, z + .86, 0, 1, .05, GUN); }
    // light strips in the west and north walls
    if ((x + z) % 3 == 0) {
      if (F[i - 1] > 90) box(x, F[i] + 1.2, z + .15, x + .03, F[i] + 1.3, z + .85, LAMP, 1, 2);
      if (F[i - W] > 90) box(x + .15, F[i] + 1.2, z, x + .85, F[i] + 1.3, z + .03, LAMP, 1, 32);
    }
  }
  // rooms: screens on the walls
  for (const r of L.rooms) {
    const scr = (x, z, d) => {
      const i = at(x, z), y = r.y + 1.15;
      if (F[i] != r.y || RR[i] || FL[i] & 8 || F[at(x + DX[d], z + DZ[d])] < 90 || (x * 7 + z * 13 + r.i * 5) % 9) return;
      if (d == 0) box(x + .94, y, z + .08, x + 1, y + .62, z + .92, [TRIM, SCREEN, TRIM, TRIM, TRIM, TRIM], 1, 1);
      if (d == 2) box(x, y, z + .08, x + .06, y + .62, z + .92, [SCREEN, TRIM, TRIM, TRIM, TRIM, TRIM], 1, 2);
      if (d == 1) box(x + .08, y, z + .94, x + .92, y + .62, z + 1, [TRIM, TRIM, TRIM, TRIM, TRIM, SCREEN], 1, 16);
      if (d == 3) box(x + .08, y, z, x + .92, y + .62, z + .06, [TRIM, TRIM, TRIM, TRIM, SCREEN, TRIM], 1, 32);
    };
    for (let x = r.x; x < r.x1; x++) { scr(x, r.z, 3); scr(x, r.z1 - 1, 1); }
    for (let z = r.z; z < r.z1; z++) { scr(r.x, z, 2); scr(r.x1 - 1, z, 0); }
  }
  // light fixtures
  for (const l of L.lights) if (!l.nofix) {
    const s = l.cor ? .3 : .45, y = l.y + (l.cor ? .4 : .55);
    box(l.x - s, y - .12, l.z - s, l.x + s, y, l.z + s, [TRIM, TRIM, TRIM, LAMP, TRIM, TRIM], 1, 4);
  }
  const out = new Float32Array(v);
  v = 0;
  return out;
}
