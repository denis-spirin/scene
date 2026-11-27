// Level generator. The world is a grid of 1 m cells. Each cell has a floor height and a ceiling height.
// A cell is solid when F >= C. Ramps (stairs) have a rise RR in direction RD.
import { rng } from './math.js';

// Material layers (order must agree with mats.glsl)
export const CONC = 0, BRICK = 1, PANEL = 2, TILE = 3, PLATE = 4, STONE = 5, TRIM = 6, HAZ = 7, LAMP = 8, CRATE = 9,
  DOOR = 10, TECH = 11, ROBOT = 12, GUN = 13, SLUDGE = 14, GRATE = 15, CEIL = 16, RUST = 17, SCREEN = 18, PLAIN = 19,
  CRACK = 20, HEX = 21, GREEBLE = 22, ORGANIC = 23, FROST = 24, LAVA = 25, CABLE = 26, SIGN = 27, NMAT = 28;

export const W = 96, N = W * W;
export const F = new Float32Array(N), C = new Float32Array(N), RR = new Float32Array(N);
export const RD = new Uint8Array(N), FM = new Uint8Array(N), CM = new Uint8Array(N), WM = new Uint8Array(N), SM = new Uint8Array(N);
export const FL = new Uint8Array(N);   // flags: 1 door, 2 sludge, 4 corridor, 8 keep clear, 16 used, 32 pit, 64 open sky
export const RM = new Uint8Array(N);   // room index, 255 = none
export const DI = new Uint8Array(N);   // door index + 1
export const DS = new Int16Array(N);   // walk distance from the start cell, -1 = not reachable
export const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];

// Themes (one for each sector): wall materials, floor, ceiling, corridor wall/floor, trim, light colour, accent light colour,
// fog colour, ambient, sky glow colour
export const THEMES = [
  { w: [BRICK, CONC, BRICK], f: [PLATE, TILE], c: CEIL, cw: CONC, cf: PLATE, t: TRIM, l: [1, .62, .3], l2: [.2, .6, 1], fog: [.035, .022, .015], amb: [.05, .042, .04], sky: [1, .5, .2], name: 'FOUNDRY' },
  { w: [PANEL, TECH, PANEL], f: [TILE, PLATE], c: CEIL, cw: PANEL, cf: GRATE, t: TRIM, l: [.6, .85, 1], l2: [1, .5, .2], fog: [.012, .022, .035], amb: [.035, .045, .06], sky: [.4, .7, 1], name: 'CRYO STACKS' },
  { w: [STONE, BRICK, RUST], f: [STONE, GRATE], c: STONE, cw: STONE, cf: STONE, t: RUST, l: [.55, 1, .5], l2: [1, .3, .8], fog: [.012, .028, .014], amb: [.035, .05, .035], sky: [.3, 1, .4], name: 'OVERGROWTH' },
  { w: [RUST, TECH, PANEL], f: [GRATE, PLATE], c: CEIL, cw: PANEL, cf: GRATE, t: RUST, l: [1, .28, .18], l2: [1, .8, .5], fog: [.03, .004, .006], amb: [.05, .02, .022], sky: [1, .15, .1], name: 'THE CORE' },
];

// Dynamic level data
// boss: 0 or the enemy type of the boss. obj: 0 key, 1 power cells, 2 hives, 3 boss. pads: jump pads. haz: hazards.
export const L = { rooms: [], doors: [], lights: [], sp: [], sx: 0, sy: 0, sz: 0, syaw: 0, th: THEMES[0], boss: 0, sec: 0, sub: 0, obj: 0, pads: [], haz: [], name: '' };

export const solid = (i) => F[i] >= C[i];
// Floor height of cell i at its edge in direction d
export const ef = (i, d) => RR[i] && RD[i] == d ? F[i] + RR[i] : F[i];
// Can an entity walk from cell i to its neighbour in direction d?
export function canStep(i, d) {
  const x = i % W + DX[d], z = (i / W | 0) + DZ[d];
  if (x < 0 || z < 0 || x >= W || z >= W) return 0;
  const j = z * W + x;
  if (solid(j) || RR[i] && (RD[i] ^ d) & 1 || RR[j] && (RD[j] ^ d) & 1) return 0;   // stairs: only along their axis
  const a = ef(i, d), b = ef(j, d + 2 & 3);
  return Math.abs(a - b) <= .3 && Math.min(C[i], C[j]) - Math.max(a, b) >= 1.9;
}

// Floor and ceiling height at a point. Closed doors are solid.
export function fh(x, z) {
  if (x < 0 || z < 0 || x >= W || z >= W) return 99;
  const i = (z | 0) * W + (x | 0);
  if (DI[i] && L.doors[DI[i] - 1].o < .75) return 99;
  if (!RR[i]) return F[i];
  const d = RD[i], fx = x % 1, fz = z % 1;
  return F[i] + RR[i] * Math.min(1, .125 + (d == 0 ? fx : d == 1 ? fz : d == 2 ? 1 - fx : 1 - fz));
}
export const ch = (x, z) => x < 0 || z < 0 || x >= W || z >= W ? -99 : C[(z | 0) * W + (x | 0)];

// Breadth-first walk distance from cell s into DS (or into the given array). Doors are open for this.
export function flood(s, out = DS) {
  out.fill(-1); out[s] = 0;
  const q = QU; let h = 0, t = 0; q[t++] = s;
  while (h < t) {
    const i = q[h++];
    for (let d = 0; d < 4; d++) if (canStep(i, d)) {
      const j = i + DX[d] + DZ[d] * W;
      if (out[j] < 0) { out[j] = out[i] + 1; q[t++] = j; }
    }
  }
  return t;
}
const QU = new Int32Array(N);

export function gen(seed, floor) {
  for (let t = 0; t < 99; t++) if (build(rng(seed + floor * 7919 + t * 104729 | 0), floor)) return;
}

function build(R, floor) {
  const ri = (a, b) => a + R() * (b - a + 1) | 0;   // integer in [a,b]
  const sec = L.sec = ((floor - 1) / 3 | 0) % 4, boss = (L.sub = (floor - 1) % 3) == 2;
  const th = L.th = THEMES[sec];
  L.boss = boss ? [4, 11, 12, 13][sec] : 0; L.name = th.name; L.pads = []; L.haz = [];
  L.obj = boss ? 3 : floor < 2 ? 0 : ri(0, 2);
  F.fill(99); C.fill(-99); RR.fill(0); FL.fill(0); RM.fill(255); DI.fill(0);
  WM.fill(th.cw); SM.fill(th.t); FM.fill(th.cf); CM.fill(th.c);
  const blk = new Uint8Array(N);
  const rooms = L.rooms = [], doors = L.doors = [], lights = L.lights = [], sp = L.sp = [];
  const S = boss ? 60 : Math.min(W - 2, 52 + floor * 5);

  // --- plan rooms
  const want = boss ? 2 : 6 + Math.min(floor, 8);
  for (let t = 0; t < 400 && rooms.length < want; t++) {
    let w = ri(6, 15), h = ri(6, 15);
    if (boss) w = h = rooms.length ? 28 : 8;
    const x = ri(3, S - w - 3), z = ri(3, S - h - 3);
    if (rooms.some((r) => x < r.x1 + 5 && x + w + 5 > r.x && z < r.z1 + 5 && z + h + 5 > r.z)) continue;
    rooms.push({ x, z, w, h, x1: x + w, z1: z + h, cx: x + w / 2, cz: z + h / 2, y: 0, ok: 0, k: 0, ch: 3 + (w * h > 80 ? 1 + R() * 1.5 : R() * .8), wm: th.w[ri(0, 2)], fm: th.f[ri(0, 1)], lk: [] });
  }
  if (rooms.length < (boss ? 2 : 5)) return 0;
  for (const r of rooms) for (let z = r.z - 1; z <= r.z1; z++) for (let x = r.x - 1; x <= r.x1; x++) blk[z * W + x] = 1;

  const carveRoom = (r, k) => {
    r.ok = 1; r.i = k;
    if (boss && k) r.ch = 6.5;
    for (let z = r.z; z < r.z1; z++) for (let x = r.x; x < r.x1; x++) {
      const i = z * W + x; F[i] = r.y; C[i] = r.y + r.ch; FM[i] = r.fm; WM[i] = r.wm; RM[i] = k;
    }
  };

  // --- corridor from room a to room b. fixed: both room heights are already set.
  const doorSpot = (r, o) => {
    for (let t = 0; t < 12; t++) {
      const dx = o.cx - r.cx, dz = o.cz - r.cz;
      const s = (Math.abs(dx) > Math.abs(dz)) != (t > 7) ? (dx > 0 ? 0 : 2) : (dz > 0 ? 1 : 3);
      let c, bx, bz;
      if (s % 2 == 0) { const q = ri(r.z + 1, r.z1 - 3), wx = s ? r.x - 1 : r.x1; c = [q * W + wx, (q + 1) * W + wx]; bx = s ? wx - 2 : wx + 1; bz = q; }
      else { const q = ri(r.x + 1, r.x1 - 3), wz = s == 1 ? r.z1 : r.z - 1; c = [wz * W + q, wz * W + q + 1]; bx = q; bz = s == 1 ? wz + 1 : wz - 2; }
      // door cells must be free, with free cells on both sides along the wall
      const st = s % 2 ? 1 : W;
      if (FL[c[0] - st] & 1 || FL[c[0]] & 1 || FL[c[1]] & 1 || FL[c[1] + st] & 1) continue;
      return { s, c, bx, bz };
    }
  };
  const bok = (x, z) => x > 0 && z > 0 && x < W - 2 && z < W - 2 && !(blk[z * W + x] | blk[z * W + x + 1] | blk[z * W + W + x] | blk[z * W + W + x + 1]);
  const dist = new Int16Array(N);
  const link = (a, b, fixed) => {
    const da = doorSpot(a, b), db = doorSpot(b, a);
    if (!da || !db || !bok(da.bx, da.bz) || !bok(db.bx, db.bz)) return 0;
    // BFS from the goal over brush positions
    dist.fill(-1);
    const g = db.bz * W + db.bx, s0 = da.bz * W + da.bx;
    let h = 0, t = 0; QU[t++] = g; dist[g] = 0;
    while (h < t) {
      const i = QU[h++];
      for (let d = 0; d < 4; d++) {
        const x = i % W + DX[d], z = (i / W | 0) + DZ[d], j = z * W + x;
        if (dist[j] < 0 && bok(x, z)) { dist[j] = dist[i] + 1; QU[t++] = j; }
      }
    }
    if (dist[s0] < 0 || dist[s0] > 70) return 0;
    // path: prefer to continue in the same direction
    const mv = []; let cur = s0, dir = da.s;
    while (dist[cur]) {
      let nd = -1;
      for (const d of [dir, dir + 1 & 3, dir + 3 & 3, dir + 2 & 3]) {
        const j = cur + DX[d] + DZ[d] * W;
        if (dist[j] == dist[cur] - 1) { nd = d; break; }
      }
      mv.push(dir = nd); cur += DX[nd] + DZ[nd] * W;
    }
    // stairs: only inside straight runs
    const n = mv.length, cand = [];
    for (let i = 1; i < n - 1; i++) if (mv[i - 1] == mv[i] && mv[i] == mv[i + 1]) cand.push(i);
    let s;
    if (fixed) { s = Math.round((b.y - a.y) * 2); if (Math.abs(s) > cand.length) return 0; }
    else {
      s = R() < .7 ? ri(1, Math.min(4, cand.length)) * (R() < .5 ? -1 : 1) : 0;
      if (Math.abs(a.y + s / 2) > 3) s = -s;
      if (boss) s = 0;
    }
    const w0 = ri(0, cand.length - Math.abs(s)), stair = new Set(cand.slice(w0, w0 + Math.abs(s)));
    // carve
    let y = a.y; const cells = [];
    const put = (x, z, st, d) => {
      const i = z * W + x; cells.push(i);
      F[i] = y; FL[i] |= 4; RR[i] = 0;
      if (st) { RR[i] = .5; RD[i] = d; }
      C[i] = y + RR[i] + 2.7; FM[i] = th.cf; WM[i] = th.cw; SM[i] = th.t;
    };
    let x = da.bx, z = da.bz;
    put(x, z); put(x + 1, z); put(x, z + 1); put(x + 1, z + 1);
    for (let i = 0; i < n; i++) {
      const d = mv[i], st = stair.has(i);
      x += DX[d]; z += DZ[d];
      let rd = d;
      if (st && s < 0) { y -= .5; rd = d + 2 & 3; }
      if (d == 0) { put(x + 1, z, st, rd); put(x + 1, z + 1, st, rd); }
      if (d == 2) { put(x, z, st, rd); put(x, z + 1, st, rd); }
      if (d == 1) { put(x, z + 1, st, rd); put(x + 1, z + 1, st, rd); }
      if (d == 3) { put(x, z, st, rd); put(x + 1, z, st, rd); }
      if (st && s > 0) y += .5;
      if (i % 7 == 3 && !st) lights.push({ x: x + 1, y: y + 2.3, z: z + 1, r: 7.5, k: .55, f: R() < .12 ? 1 + R() * 9 : 0, cor: 1 });
    }
    for (const i of cells) for (let dz = -1; dz < 2; dz++) for (let dx = -1; dx < 2; dx++) blk[i + dz * W + dx] = 1;
    if (!b.ok) { b.y = y; carveRoom(b, rooms.indexOf(b)); }
    // door cells
    const slab = R() < .8;
    for (const [dd, r] of [[da, a], [db, b]]) {
      for (const i of dd.c) { F[i] = r.y; C[i] = r.y + 2.4; FL[i] |= 1; FM[i] = TRIM; WM[i] = r.wm; if (slab) DI[i] = doors.length + 1; }
      const i = dd.c[0];
      const d = { x: i % W + (dd.s % 2 ? 1 : .5), z: (i / W | 0) + (dd.s % 2 ? .5 : 1), y: r.y, ax: dd.s % 2, o: 0, c: dd.c, s: dd.s, r: r.i, lk: 0 };
      r.dr = r.dr || []; r.dr.push(d);
      if (slab) doors.push(d);
    }
    a.lk.push(b); b.lk.push(a);
    return 1;
  };

  // --- connect: grow a tree from room 0, then add some loops
  carveRoom(rooms[0], 0);
  for (; ;) {
    const pairs = [];
    for (const a of rooms) if (a.ok) for (const b of rooms) if (!b.ok) pairs.push([Math.hypot(a.cx - b.cx, a.cz - b.cz), a, b]);
    pairs.sort((p, q) => p[0] - q[0]);
    let done = 0;
    for (const [, a, b] of pairs.slice(0, 12)) if (link(a, b)) { done = 1; break; }
    if (!done) break;
  }
  let loops = 0;
  for (const a of rooms) for (const b of rooms)
    if (a.ok && b.ok && a.i < b.i && loops < 3 && !a.lk.includes(b) && Math.hypot(a.cx - b.cx, a.cz - b.cz) < 30 && R() < .6) loops += link(a, b, 1);
  const live = L.rooms = rooms.filter((r) => r.ok);
  if (live.length < (boss ? 2 : 5)) return 0;

  // --- keep-clear zones: in front of doors, and the start point
  const keep = (i, n) => { for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) FL[i + dz * W + dx] |= 8; };
  for (const r of live) for (const d of r.dr) for (const i of d.c) keep(i, 2);
  const r0 = live[0];
  L.sx = r0.cx | 0; L.sz = r0.cz | 0; L.sx += .5; L.sz += .5; L.sy = r0.y;
  keep((L.sz | 0) * W + (L.sx | 0), 1);
  if (boss) keep((live[1].cz | 0) * W + (live[1].cx | 0), 4);

  // --- room features
  const flat = (i, r) => F[i] == r.y && !RR[i] && !(FL[i] & 8);
  for (const r of live) {
    const k = boss ? (r.i ? 1 : 0) : ri(0, 5);
    const big = r.w >= 10 && r.h >= 10;
    if ((k == 1 || k == 4) && r.w >= 9 && r.h >= 9) {            // pillars
      const st = boss ? 6 : ri(3, 4);
      for (let z = r.z + 2; z < r.z1 - 2; z += st) for (let x = r.x + 2; x < r.x1 - 2; x += st) {
        const i = z * W + x;
        if (flat(i, r) && (boss ? Math.hypot(x - r.cx, z - r.cz) > 8 : 1)) { F[i] = C[i]; SM[i] = boss ? TECH : r.wm == CONC ? BRICK : CONC; FL[i] |= 8; }
      }
    }
    if (k == 2 && big) {                                         // raised platform with stairs
      const hh = R() < .5 ? .5 : 1, em = R() < .4 ? HAZ : TRIM, x0 = r.x + 3, x1 = r.x1 - 3, z0 = r.z + 3, z1 = r.z1 - 3;
      for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) { const i = z * W + x; F[i] += hh; FM[i] = GRATE; SM[i] = em; }
      const zc = (z0 + z1) / 2 - 1 | 0, xc = (x0 + x1) / 2 - 1 | 0;
      const stairs = (x, z, d, ix, iz) => {       // (x,z): outer cell, d: uphill, (ix,iz): step to the inner cell
        for (let q = 0; q < 2; q++) {
          const o = (z + (d % 2 ? 0 : q)) * W + x + (d % 2 ? q : 0);
          F[o] = r.y; RR[o] = .5; RD[o] = d; SM[o] = TRIM; FM[o] = GRATE; keep(o - ix - iz * W, 1); FL[o] |= 8;
          if (hh > .5) { const p = o + ix + iz * W; F[p] = r.y + .5; RR[p] = .5; RD[p] = d; FL[p] |= 8; }
        }
      };
      const side = ri(0, 3);
      for (let q = 0; q < 2; q++) {
        const s = side + q * 2 & 3;
        if (s == 0) stairs(x1, zc, 2, -1, 0); if (s == 2) stairs(x0 - 1, zc, 0, 1, 0);
        if (s == 1) stairs(xc, z1, 3, 0, -1); if (s == 3) stairs(xc, z0 - 1, 1, 0, 1);
      }
      r.plat = 1;
    }
    if (k == 3 && r.w >= 8 && r.h >= 8 && r.i) {                 // sludge pool
      const w = ri(3, r.w - 5), h = ri(3, r.h - 5), x0 = ri(r.x + 2, r.x1 - 2 - w), z0 = ri(r.z + 2, r.z1 - 2 - h);
      let ok = 1;
      for (let z = z0; z < z0 + h; z++) for (let x = x0; x < x0 + w; x++) if (!flat(z * W + x, r)) ok = 0;
      if (ok) {
        for (let z = z0; z < z0 + h; z++) for (let x = x0; x < x0 + w; x++) { const i = z * W + x; F[i] -= .25; FM[i] = SLUDGE; FL[i] |= 2 | 8; }
        lights.push({ x: x0 + w / 2, y: r.y + .9, z: z0 + h / 2, r: 6 + w / 2, k: .7, f: 0, col: [.25, 1, .2], nofix: 1 });
      }
    }
    // crates
    for (let q = boss ? 10 : r.w * r.h / (k == 5 ? 12 : 28) | 0; q-- > 0;) {
      let i = ri(r.z, r.z1 - 1) * W + ri(r.x, r.x1 - 1);
      for (let g = ri(1, 3); g--;) {
        if (i >= 0 && RM[i] == r.i && flat(i, r)) { F[i] += R() < .25 ? 2 : 1; FM[i] = SM[i] = CRATE; FL[i] |= 8; }
        i += [1, -1, W, -W][ri(0, 3)];
      }
    }
    // lights
    const nx = Math.max(1, Math.round(r.w / 9)), nz = Math.max(1, Math.round(r.h / 9));
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
      let x = r.x + (a + .5) * r.w / nx | 0, z = r.z + (b + .5) * r.h / nz | 0;
      if (solid(z * W + x)) x++;
      if (solid(z * W + x)) z++;
      lights.push({ x: x + .5, y: r.y + r.ch - .55, z: z + .5, r: Math.min(15, Math.max(9, Math.max(r.w / nx, r.h / nz) * 1.25 + r.ch)), k: 1, f: R() < .1 ? 1 + R() * 9 : 0 });
    }
  }
  if (lights.length > 63) {       // drop corridor lights first
    lights.sort((a, b) => (a.cor | 0) - (b.cor | 0)); lights.length = 63;
  }
  for (const l of lights) l.col = l.col || th.l.map((c) => c * l.k * (.9 + R() * .2));

  L.sy = F[(L.sz | 0) * W + (L.sx | 0)];
  // --- validate: every room and door must be reachable on foot
  flood((L.sz | 0) * W + (L.sx | 0));
  const spot = (r, far) => {      // random free reachable flat cell in room r
    for (let t = 0; t < 60; t++) {
      const x = ri(r.x + 1, r.x1 - 2), z = ri(r.z + 1, r.z1 - 2), i = z * W + x;
      if (DS[i] > (far || 0) && !(FL[i] & (16 | 8 | 2)) && !RR[i] && C[i] - F[i] > 2.5) { FL[i] |= 16; return { x: x + .5, y: F[i], z: z + .5 }; }
    }
  };
  for (const r of live) {
    for (const d of r.dr) if (DS[d.c[0]] < 0 || DS[d.c[1]] < 0) return 0;
    r.d = DS[(r.cz | 0) * W + (r.cx | 0)];
    if (r.d < 0) { const s = spot(r); if (!s) return 0; r.d = DS[(s.z | 0) * W + (s.x | 0)]; }
  }
  const add = (t, r, n) => { const s = spot(r); if (s) sp.push(Object.assign(s, { t, n })); return s; };

  // --- contents. See the spawn list in the specification: { t, n, x, y, z }
  const order = live.slice(1).sort((a, b) => b.d - a.d);
  r0.k = 4;
  if (boss) {
    const r = live[1];
    r.k = 6; r.pts = [];
    sp.push({ t: 'e', n: L.boss, x: r.cx, y: r.y, z: r.cz });
    if (!add('exit', r)) return 0;
    for (let i = 0; i < 14; i++) { const s = spot(r); if (s) r.pts.push(s); }
    for (const t of ['hp', 'hp', 'ar']) add(t, r);
    for (const n of [1, 2, 2, 3, 3, 4]) add('a', r, n);
    add('hp', r0); add('ar', r0);
    for (const n of [1, 2, 3, 4]) add('a', r0, n);
  } else {
    if (!add('exit', order[1])) return 0;
    if (L.obj == 0 && !add('key', order[0])) return 0;
    if (L.obj) for (let i = 0; i < 3; i++) if (!add(L.obj < 2 ? 'cell' : 'e', order[i * 2 % order.length], 10)) return 0;
    const wp = { 1: 1, 2: 2, 4: 3, 5: 4, 7: 5 }[floor] || (R() < .5 ? ri(1, Math.min(5, floor)) : 0);
    if (wp) add('w', order[2 % order.length], wp);
    for (const r of live) {
      const area = r.w * r.h;
      if (r.i) {
        let n = Math.round(area / 48 * (.6 + floor * .16) + R() * .8);
        while (n-- > 0) {
          const q = R() * Math.min(floor + 1, 9);
          add('e', r, q < 1.6 ? 0 : q < 3 ? 1 : q < 4.2 ? 2 : q < 5.2 ? 3 : ri(0, 3));
        }
        for (let n = ri(1, 2); n--;) { const q = ri(0, 7); q < 3 ? add('hp', r) : q < 4 ? add('ar', r) : add('a', r, q - 3); }
      }
      for (let n = area > 60 ? ri(0, 3) : ri(0, 1); n--;) add('bar', r);
    }
    add('a', r0, 1);
  }
  // start direction: the longest open view
  let far = 0;
  for (let a = 0; a < 16; a++) {
    const an = a * .3927, dx = Math.sin(an), dz = -Math.cos(an);
    let d = 0;
    for (; d < 40; d += .5) { const i = (L.sz + dz * d | 0) * W + (L.sx + dx * d | 0); if (F[i] >= C[i] || F[i] > r0.y + .9) break; }
    if (d > far) { far = d; L.syaw = an; }
  }
  return 1;
}
