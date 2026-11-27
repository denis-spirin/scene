// Level generator. The world is a grid of 1 m cells. Each cell has a floor height and a ceiling height.
// A cell is solid when F >= C. Ramps (stairs) have a rise RR in direction RD.
import { rng } from './math.js';

const { abs, min, max, hypot, sin, cos, round, atan2 } = Math;

// Material layers (order must agree with mats.glsl)
export const CONC = 0, BRICK = 1, PANEL = 2, TILE = 3, PLATE = 4, STONE = 5, TRIM = 6, HAZ = 7, LAMP = 8, CRATE = 9,
  DOOR = 10, TECH = 11, ROBOT = 12, GUN = 13, SLUDGE = 14, GRATE = 15, CEIL = 16, RUST = 17, SCREEN = 18, PLAIN = 19,
  CRACK = 20, HEX = 21, GREEBLE = 22, ORGANIC = 23, FROST = 24, LAVA = 25, CABLE = 26, SIGN = 27, NMAT = 28;

export const W = 96, N = W * W;
export const F = new Float32Array(N), C = new Float32Array(N), RR = new Float32Array(N);
export const RD = new Uint8Array(N), FM = new Uint8Array(N), CM = new Uint8Array(N), WM = new Uint8Array(N), SM = new Uint8Array(N);
// flags: 1 door, 2 sludge/lava (damage), 4 corridor, 8 keep clear, 16 used, 32 pit, 64 open sky, 128 floor trench (mesh only)
export const FL = new Uint8Array(N);
export const RM = new Uint8Array(N);   // room index, 255 = none
export const DI = new Uint8Array(N);   // door index + 1
export const DS = new Int16Array(N);   // walk distance from the start cell, -1 = not reachable
export const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
const ST = [1, W, -1, -W];             // index step for each direction

// Themes (one for each sector): wall materials w, floor f, ceiling c, corridor wall cw / floor cf, trim t, structure accent x
// (panels, pillars, tanks), pipes p, trench glow g, light l, accent light l2, fog (the ambient light follows it), sky glow,
// room mix a: weights of [plain, pillared hall, atrium, sunken arena, catwalk over pit or sludge], exposure ex
export const THEMES = [
  [[BRICK, CONC, RUST], [PLATE, TILE], CEIL, CONC, PLATE, TRIM, RUST, RUST, LAMP, [1, .62, .3], [.25, .6, 1], [.035, .022, .015], [1, .5, .2], 'FOUNDRY', [3, 4, 1, 2, 3], 1],
  [[PANEL, FROST, TECH], [HEX, TILE], CEIL, PANEL, GRATE, TRIM, FROST, PLATE, LAMP, [.6, .85, 1], [1, .5, .2], [.012, .022, .035], [.4, .7, 1], 'CRYO STACKS', [4, 1, 4, 3, 1], .8],
  [[STONE, BRICK, ORGANIC], [STONE, GRATE], STONE, STONE, STONE, RUST, ORGANIC, ORGANIC, SLUDGE, [.8, 1, .62], [.75, .4, 1], [.012, .026, .016], [.5, .85, .55], 'OVERGROWTH', [6, 1, 1, 1, 3], 1],
  [[GREEBLE, TECH, GREEBLE], [GRATE, PLATE], GREEBLE, GREEBLE, GRATE, TRIM, GREEBLE, CABLE, LAVA, [1, .28, .18], [.2, .85, 1], [.04, .006, .008], [1, .15, .1], 'THE CORE', [2, 3, 1, 3, 3], 1.15],
].map((v) => Object.fromEntries('w f c cw cf t x p g l l2 fog sky name a ex'.split(' ').map((k, i) => [k, v[i]])));

// Dynamic level data
// boss: 0 or the enemy type of the boss. obj: 0 key, 1 power cells, 2 hives, 3 boss. pads: jump pads. haz: hazards.
// dec: tanks for the mesh {x, y, z, r, h}
export const L = { rooms: [], doors: [], lights: [], sp: [], sx: 0, sy: 0, sz: 0, syaw: 0, th: THEMES[0], boss: 0, sec: 0, sub: 0, obj: 0, pads: [], haz: [], dec: [], name: '' };

export const solid = (i) => F[i] >= C[i];
// Floor height of cell i at its edge in direction d
export const ef = (i, d) => RR[i] && RD[i] == d ? F[i] + RR[i] : F[i];
// Can an entity walk from cell i to its neighbour in direction d? Never into a pit or through a closed secret wall.
export function canStep(i, d) {
  const x = i % W + DX[d], z = (i / W | 0) + DZ[d];
  if (x < 0 || z < 0 || x >= W || z >= W) return 0;
  const j = z * W + x, o = DI[j] && L.doors[DI[j] - 1];
  if (solid(j) || FL[j] & 32 || o && o.lk > 1 && o.o < .75 || RR[i] && (RD[i] ^ d) & 1 || RR[j] && (RD[j] ^ d) & 1) return 0;   // stairs: only along their axis
  const a = ef(i, d), b = ef(j, d + 2 & 3);
  return abs(a - b) <= .3 && min(C[i], C[j]) - max(a, b) >= 1.9;
}

// Floor and ceiling height at a point. Closed doors are solid.
export function fh(x, z) {
  if (x < 0 || z < 0 || x >= W || z >= W) return 99;
  const i = (z | 0) * W + (x | 0);
  if (DI[i] && L.doors[DI[i] - 1].o < .75) return 99;
  if (!RR[i]) return F[i];
  const d = RD[i], fx = x % 1, fz = z % 1;
  return F[i] + RR[i] * min(1, .125 + (d == 0 ? fx : d == 1 ? fz : d == 2 ? 1 - fx : 1 - fz));
}
export const ch = (x, z) => x < 0 || z < 0 || x >= W || z >= W ? -99 : C[(z | 0) * W + (x | 0)];

// Breadth-first walk distance from cell s into DS (or into the given array). Doors are open for this, closed secret walls
// are not. ok(i, d): may the walk step from i in direction d.
export function flood(s, out = DS, ok = canStep) {
  out.fill(-1); out[s] = 0;
  const q = QU; let h = 0, t = 0; q[t++] = s;
  while (h < t) {
    const i = q[h++];
    for (let d = 0; d < 4; d++) if (ok(i, d)) {
      const j = i + ST[d];
      if (out[j] < 0) { out[j] = out[i] + 1; q[t++] = j; }
    }
  }
  return t;
}
const QU = new Int32Array(N);

export function gen(seed, floor) {
  for (let t = 0; t < 199; t++) if (build(rng(seed + floor * 7919 + t * 104729 | 0), floor)) return;
}

// enemy pool: [type, first floor, weight]. Stalkers (9) come from the corridors, hives (10) are placed on their own.
const POOL = [[0, 1, 3], [1, 1, 3], [2, 2, 2], [5, 2, 1.2], [6, 4, 1.4], [3, 4, 1], [7, 5, 1], [8, 5, 1]];

function build(R, floor) {
  const ri = (a, b) => a + R() * (b - a + 1) | 0, rf = (a, b) => a + R() * (b - a), pk = (a) => a[R() * a.length | 0];
  const wp = (a) => { let s = R() * a.reduce((p, q) => p + q); return a.findIndex((q) => (s -= q) < 0); };
  const sec = L.sec = ((floor - 1) / 3 | 0) % 4, boss = (L.sub = (floor - 1) % 3) == 2;
  const th = THEMES[sec];
  L.th = th; L.boss = boss * [4, 11, 12, 13][sec]; L.name = th.name;
  L.obj = boss ? 3 : floor < 2 ? 0 : ri(0, 2);
  F.fill(99); C.fill(-99); RM.fill(255); [RR, FL, DI].map((a) => a.fill(0));
  WM.fill(th.cw); SM.fill(th.t); FM.fill(th.cf); CM.fill(th.c);
  const blk = new Uint8Array(N), rooms = [], doors = L.doors = [], lights = L.lights = [], sp = L.sp = [], pads = L.pads = [], haz = L.haz = [], dec = L.dec = [], las = [];
  const S = boss ? 64 : min(94, 56 + floor * 4);
  const at = (i) => ({ x: i % W + .5, y: F[i], z: (i / W | 0) + .5 }), dc = (o, i) => hypot(o.x - i % W - .5, o.z - (i / W | 0) - .5), cell = (o) => (o.z | 0) * W + (o.x | 0), ctr = (r) => cell({ x: r.cx, z: r.cz });
  // light: fixture fx (mesh; 2 = none), wall side d, c2 accent colour, priority p (the lowest go first when there are more than 63)
  const lamp = (x, y, z, r, k, fx, d, c2, p) => lights[lights.push({ x, y, z, r, k, fx, d, c2, p }) - 1];
  const rect = (x0, z0, x1, z1, f) => { for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) f(z * W + x, x, z); };

  // --- plan rooms. Room 1 is the vista room (open sky), the last one is the secret room (k 3).
  const want = boss ? 2 : 9 + min(floor, 4);
  for (let t = 0; t < 900 && rooms.length < want; t++) {
    const n = rooms.length, sr = !boss && n == want - 1, a = boss ? n * 5 : n == 1 ? pk([2, 4]) : n && !sr ? wp(th.a) : 0;
    const [lo, hi] = boss ? [8 + n * 21, 8 + n * 21] : !n ? [7, 9] : sr ? [5, 6] : [[6, 12], [10, 15], [12, 16], [13, 16], [10, 14]][a].map((q) => max(q, n < 4 ? 11 : 0));
    const w = ri(lo, hi), h = ri(lo, hi), x = ri(3, S - w - 3), z = ri(3, S - h - 3);
    if (rooms.some((r) => x < r.x1 + 5 && x + w + 5 > r.x && z < r.z1 + 5 && z + h + 5 > r.z)) continue;
    const r = { x, z, w, h, x1: x + w, z1: z + h, cx: x + w / 2, cz: z + h / 2, y: 0, k: sr * 3, a, sky: n < 2 > boss, cut: 0,
      ch: [3 + (w * h > 80) + R(), rf(4.5, 6), rf(8, 10), rf(4.5, 5.5), rf(5, 7), 7][a], wm: pk(th.w), fm: pk(th.f), lk: [], dr: [] };
    // shapes: circle (with noise: caves in the overgrowth), cut corners, L
    const q = a < 2 && n && !sr ? R() : 1;
    if (a > 4 && sec || sec == 2 && q < .5) { r.rd = a > 4 ? 14.3 : min(w, h) / 2 - .3; r.nz = sec == 2 ? .12 : 0; }
    else if (a > 4 || q < .3) r.cut = a > 4 ? 6 : ri(2, 4); else if (q < .5 && w > 9 && h > 9) r.lq = ri(0, 3);
    rooms.push(r);
  }
  if (rooms.length < want) return 0;
  for (const r of rooms) rect(r.x - 1, r.z - 1, r.x1 + 1, r.z1 + 1, (i) => blk[i] = 1);

  const inside = (r, x, z) => {
    const u = x + .5 - r.cx, v = z + .5 - r.cz, a = atan2(v, u);
    return r.rd ? hypot(u, v) < r.rd * (1 + r.nz * (sin(3 * a + r.x) + .6 * sin(5 * a - r.z)))
      : abs(u) + abs(v) < (r.w + r.h) / 2 - r.cut && !(r.lq >= 0 && (r.lq & 1 ? u : -u) > 0 && (r.lq & 2 ? v : -v) > 0);
  };
  const carve = (r, k) => {
    r.ok = 1; r.i = k;
    rect(r.x, r.z, r.x1, r.z1, (i, x, z) => { if (inside(r, x, z)) { F[i] = r.y; C[i] = r.y + (r.sky ? 60 : r.ch); FM[i] = r.fm; WM[i] = r.wm; RM[i] = k; if (r.sky) FL[i] |= 64; } });
  };

  // --- corridor from room a to room b. fixed: both room heights are already set. m: b is the secret room (secret wall at a)
  // door spot on the side of r that faces o: door cells c, brush start b (top-left cell of the bw x bw corridor brush)
  const doorSpot = (r, o, bw) => {
    for (let t = 0; t < 30; t++) {
      const dx = o.cx - r.cx, dz = o.cz - r.cz, s = (abs(dx) > abs(dz)) != (t > 20) ? (dx > 0 ? 0 : 2) : (dz > 0 ? 1 : 3), e = s % 2, p = e ? 1 : W;
      const q = e ? ri(r.x + 1, r.x1 - 3) : ri(r.z + 1, r.z1 - 3), ix = e ? q : s ? r.x : r.x1 - 1, iz = e ? (s == 1 ? r.z1 - 1 : r.z) : q, c = iz * W + ix + ST[s];
      const off = (k) => k > 0 ? 2 : k < 0 ? -1 - bw : 0;
      // door cells must be free, with free cells on both sides along the wall, and open room cells behind them
      if (FL[c - p] & 1 || FL[c] & 1 || FL[c + p] & 1 || FL[c + 2 * p] & 1 || !inside(r, ix, iz) || !inside(r, ix + e, iz + 1 - e)) continue;
      return { s, c: [c, c + p], b: (iz + off(DZ[s])) * W + ix + off(DX[s]) };
    }
  };
  const dist = new Int16Array(N);
  const mk = (d) => DI[d.c[0]] || d.c.map((i, k) => DI[i] = k ? doors.length : doors.push(d));
  const link = (a, b, fixed, m) => {
    const bw = boss || m || R() < .65 ? 2 : 3, cc = pk([2.7, 3.1, 3.6]), c2 = m || R() < .3;
    const bok = (i) => {
      const x = i % W, z = i / W | 0;
      if (x < 1 || z < 1 || x > W - 2 - bw || z > W - 2 - bw) return 0;
      for (let q = 0; q < bw * bw; q++) if (blk[i + (q / bw | 0) * W + q % bw]) return 0;
      return 1;
    };
    const da = doorSpot(a, b, bw), db = doorSpot(b, a, bw);
    if (!da || !db || !bok(da.b) || !bok(db.b)) return 0;
    // BFS from the goal over brush positions, then the path: prefer to continue in the same direction
    flood(db.b, dist, (i, d) => bok(i + ST[d]));
    let cur = da.b, dir = da.s;
    if (dist[cur] < 0 || dist[cur] > 70) return 0;
    const mv = [];
    while (dist[cur]) { mv.push(dir = [dir, dir + 1 & 3, dir + 3 & 3, dir + 2 & 3].find((d) => dist[cur + ST[d]] == dist[cur] - 1)); cur += ST[dir]; }
    // stairs: only inside straight runs
    const n = mv.length, cand = [];
    for (let i = 1; i < n - 1; i++) if (mv[i - 1] == mv[i] && mv[i] == mv[i + 1]) cand.push(i);
    let s;
    if (fixed) { s = round((b.y - a.y) * 2); if (abs(s) > cand.length) return 0; }
    else {
      s = boss || R() < .25 ? 0 : ri(1, min(5, cand.length)) * (R() < .5 ? -1 : 1);
      if (abs(a.y + s / 2) > 3.5) s = -s;
    }
    const w0 = ri(0, cand.length - abs(s)), stair = new Set(cand.slice(w0, w0 + abs(s)));
    // carve
    let y = a.y, x = da.b % W, z = da.b / W | 0;
    const put = (x, z, st, d) => {
      const i = z * W + x;
      rect(-1, -1, 2, 2, (j) => blk[i + j] = 1);
      F[i] = y; FL[i] |= 4; RR[i] = st ? .5 : 0; RD[i] = d;
      C[i] = y + RR[i] + cc; FM[i] = th.cf; WM[i] = th.cw; SM[i] = th.t;
    };
    // 3 wide corridors: a lit trench with a grate along the middle
    const tr = [], trench = () => tr.push((z + 1) * W + x + 1);
    rect(x, z, x + bw, z + bw, (i, x, z) => put(x, z));
    trench();
    for (let i = 0; i < n; i++) {
      const d = mv[i], st = stair.has(i), ex = d ? 0 : bw - 1, ez = d == 1 ? bw - 1 : 0, o = d % 2;
      x += DX[d]; z += DZ[d];
      let rd = d;
      if (st && s < 0) { y -= .5; rd = d + 2 & 3; }
      for (let q = 0; q < bw; q++) put(x + ex + (o ? q : 0), z + ez + (o ? 0 : q), st, rd);
      if (st && s > 0) y += .5;
      trench();
      if (i % 8 == 4 && !st || st && !stair.has(i - 1)) lamp(x + bw / 2, y + cc - .3, z + bw / 2, 8.5, .8, 3, o, c2, 2).cor = 1;
      if (i > 2 && i < n - 3 && mv[i - 1] == d && mv[i + 1] == d && !st && !stair.has(i + 1) && !m) {
        // straight: laser across the corridor (hazard candidate)
        const lx = x + ex + (o ? 0 : .5), lz = z + ez + (o ? .5 : 0);
        las.push({ t: 0, x: lx, y: y + pk([.45, 1.15]), z: lz, x1: lx + o * bw, z1: lz + (1 - o) * bw, per: rf(2.4, 3.6), ph: rf(0, 3) });
      }
    }
    // (not next to stairs: the ramp would be a step of more than 0.3 m from the trench)
    if (bw > 2) for (const c of tr) if (![0, ...ST].some((s) => RR[c + s])) { F[c] -= .25; FM[c] = GRATE; FL[c] |= 128; }
    if (!b.ok) { b.y = y; carve(b, rooms.indexOf(b)); }
    // door cells. Secret room: a secret wall at a, an open arch at b.
    const slab = boss || R() < .8;
    for (const [dd, r, e] of [[da, a, 0], [db, b, 1]]) {
      for (const i of dd.c) { F[i] = r.y; C[i] = r.y + 2.4; FL[i] |= 1; FM[i] = TRIM; WM[i] = r.wm; }
      const i = dd.c[0], d = { x: i % W + (dd.s % 2 ? 1 : .5), z: (i / W | 0) + (dd.s % 2 ? .5 : 1), y: r.y, ax: dd.s % 2, o: 0, c: dd.c, s: dd.s, r: r.i, lk: m && !e ? 2 : 0 };
      r.dr.push(d);
      if (m ? !e : slab) mk(d);
    }
    a.lk.push(b); b.lk.push(a);
    return 1;
  };

  // --- connect: grow a tree from room 0, then add some loops, then hang the secret room on the nearest room
  const main = rooms.filter((r) => !r.k), sr = rooms.find((r) => r.k), rd2 = (a, b) => hypot(a.cx - b.cx, a.cz - b.cz);
  carve(rooms[0], 0);
  for (; ;) {
    const pairs = [];
    for (const a of main) if (a.ok) for (const b of main) if (!b.ok) pairs.push([rd2(a, b), a, b]);
    if (!pairs.sort((p, q) => p[0] - q[0]).slice(0, 12).some(([, a, b]) => link(a, b))) break;
  }
  let loops = 0;
  for (const a of main) for (const b of main)
    if (a.ok && b.ok && a.i < b.i && loops < 3 && !a.lk.includes(b) && rd2(a, b) < 30 && R() < .6) loops += link(a, b, 1);
  if (sr) { main.filter((r) => r.ok).sort((p, q) => rd2(p, sr) - rd2(q, sr)).slice(0, 4).some((a) => link(a, sr, 0, 1) && (a.hs = 1)); if (!sr.ok) return 0; }
  const live = L.rooms = rooms.filter((r) => r.ok), r0 = live[0];
  if (live.length < (boss ? 2 : 7)) return 0;

  // --- keep-clear zones: in front of doors, and the start point
  const keep = (i, n) => rect(-n, -n, n + 1, n + 1, (j) => FL[i + j] |= 8);
  for (const r of live) for (const d of r.dr) for (const i of d.c) keep(i, 2);
  L.sx = (r0.cx | 0) + .5; L.sz = (r0.cz | 0) + .5;
  const s0 = cell({ x: L.sx, z: L.sz });
  keep(s0, 1);

  // --- room architecture (real cells: collision uses only the height field)
  const flat = (i, r) => RM[i] == r.i && F[i] == r.y && !RR[i] && !(FL[i] & 8);
  const each = (r, f) => rect(r.x, r.z, r.x1, r.z1, (i, x, z) => RM[i] == r.i && f(i, x, z));
  // stairs, 2 wide: i = the cell next to the high side, d = uphill direction, n steps, y = top height
  // (the cells at both ends stay clear of props)
  const stair = (i, d, n, y) => rect(-1, 0, n + 1, 2, (o, k, q) => { o = i - k * ST[d] + q * ST[d + 1 & 3]; FL[o] |= 8; if (k > -1 && k < n) { F[o] = y - (k + 1) * .5; RR[o] = .5; RD[o] = d; FM[o] = GRATE; SM[o] = th.t; } });
  // solid or raised block of s x s cells (h >= ceiling: solid)
  const block = (r, x, z, s, h, m, top = PLATE) => {
    let ok = x >= 0;
    rect(x, z, x + s, z + s, (i) => ok &= flat(i, r));
    if (ok) rect(x, z, x + s, z + s, (i) => { F[i] = min(C[i], r.y + h); SM[i] = m; FM[i] = top; FL[i] |= 8; });
    return ok;
  };
  // a flat s x s spot that touches a wall (for props), as the top-left cell
  const nook = (r, s) => {
    for (let t = 0; t < 40; t++) {
      const [x, z] = rp(r, 0, s - 1);
      let ok = 1, wl = 0;
      rect(x, z, x + s, z + s, (i) => { ok &= flat(i, r); for (const d of ST) wl |= F[i + d] > 90; });
      if (ok && wl) return [x, z];
    }
    return [];
  };
  const pool = (r, x, z, rad, m) => each(r, (i, cx, cz) => { if (hypot(cx - x, cz - z) < rad && flat(i, r)) { F[i] -= .25; FM[i] = m; FL[i] |= m == LAVA ? 130 : 2; } });
  const tank = (r, x, z) => block(r, x, z, 2, 1.8, HAZ, th.t) && dec.push({ x: x + 1, y: r.y + 1.8, z: z + 1, r: .8, h: min(r.ch - 2.4, 4.5) });
  const rp = (r, m, s = 0) => [ri(r.x + m, r.x1 - 1 - m - s), ri(r.z + m, r.z1 - 1 - m - s)];
  const polar = (r, n, rad, f, o = 0) => { for (let k = 0; k < n; k++) { const a = k * 6.283 / n + o; f(r.cx + cos(a) * rad | 0, r.cz + sin(a) * rad | 0, a); } };

  for (const r of live) {
    const a = r.a, cx = r.cx | 0, cz = r.cz | 0;
    if (a == 1) {                                         // pillared hall
      const st = ri(3, 4);
      for (let z = r.z + 2; z < r.z1 - 3; z += st) for (let x = r.x + 2; x < r.x1 - 3; x += st) block(r, x, z, 1, 99, sec ? th.x : CONC);
    }
    // atrium: a ring of galleries at +3 m along the walls (gaps at doors), with stairs and jump pads (pads last: their flight path must stay clear).
    // pad 3.5 m from the landing point; vy 13 gives a 4 m apex; flight time down to +3 m: (13 + sqrt(169 - 126)) / 21 = .931 s
    const pf = [], v = 3.76;
    if (a == 2) for (let s = 0; s < 4; s++) {
      const len = s % 2 ? r.w : r.h;
      // cell u along the wall, v from the wall
      const ci = (u, v) => s % 2 ? (s > 1 ? r.z + v : r.z1 - 1 - v) * W + r.x + u : (r.z + u) * W + (s ? r.x + v : r.x1 - 1 - v);
      const ok = (u) => [0, 1, 2].every((v) => flat(ci(u, v), r));
      for (let u = 0, e; u < len; u = e + 1) {
        for (e = u; e < len && ok(e); e++);
        const n = e - u, pu = u + e >> 1, p = ci(pu, 4);
        if (n < 3) continue;
        rect(u, 0, e, 2, (i, q, v) => { i = ci(q, v); F[i] = r.y + 3; FM[i] = GRATE; SM[i] = th.x; });
        // the first long gallery gets stairs down into the hall, the others a jump pad
        const o = at(ci(pu, 0));
        lamp(o.x + DX[s] * .35, o.y + 2.3, o.z + DZ[s] * .35, 8, .9, 1, s, 1, 1.5);
        if (n > 7 && !r.sw) { r.sw = 1; stair(ci(u + 4, 2), s, 6, r.y + 3); continue; }
        pf.push(() => [2, 3, 4, 5].every((v) => flat(ci(pu, v), r)) && pads.push({ ...at(p), vx: DX[s] * v, vy: 13, vz: DZ[s] * v }) && rect(2, 0, 6, 1, (i, v) => keep(ci(pu, v), 0)));
      }
    }
    pf.map((f) => f());
    if (a == 3) {                                         // sunken arena (1.5 m), stairs down on two opposite sides
      const x0 = r.x + 3, x1 = r.x1 - 3, z0 = r.z + 3, z1 = r.z1 - 3, s0 = ri(0, 3);
      rect(x0, z0, x1, z1, (i) => { if (flat(i, r)) { F[i] -= 1.5; FM[i] = th.f[1]; } });
      for (const s of [s0, s0 + 2 & 3]) stair((s == 1 ? z1 - 1 : s == 3 ? z0 : z0 + z1 >> 1) * W + (s == 0 ? x1 - 1 : s == 2 ? x0 : x0 + x1 >> 1), s, 3, r.y);
    }
    if (a == 4) {                                         // catwalk: walkways from every door to a centre platform over a pit or sludge
      const wk = new Uint8Array(N), sl = R() < .35, pc = [], box = (x0, z0, x1, z1) => rect(min(x0, x1), min(z0, z1), max(x0, x1) + 2, max(z0, z1) + 2, (i) => wk[i] = 1);
      box(cx - 2, cz - 2, cx, cz);
      for (const d of r.dr) {
        const i = d.c[0] - ST[d.s], x = i % W, z = i / W | 0;
        if (d.s % 2) { box(x, z, x, cz - 1); box(x, cz - 1, cx - 1, cz - 1); } else { box(x, z, cx - 1, z); box(cx - 1, z, cx - 1, cz - 1); }
      }
      // a 0.6 m hazard lip along the walkways: no step and no blast gets over it, a jump can
      each(r, (i) => { if (!wk[i]) { let n = 0; rect(-1, -1, 2, 2, (j) => n |= wk[i + j]); if (n) { F[i] += .6; FM[i] = HAZ; } else { pc.push(i); if (sl) { F[i] -= .7; FM[i] = SLUDGE; FL[i] |= 2; } else { F[i] -= 30; FL[i] |= 32; } } } });
      const o = at(pk(pc));
      lamp(o.x, r.y - (sl ? .3 : 5), o.z, 12, 1.4, 2, 0, !sl, 1);
    }
    if (a > 4) {                                          // boss arenas, open sky over the centre
      each(r, (i, x, z) => { if (hypot(x + .5 - r.cx, z + .5 - r.cz) < 5) { C[i] = r.y + 60; FL[i] |= 64; } });
      keep(cz * W + cx, 4);
      // OVERSEER: pillared foundry hall with vats. WARDEN: round cryo hall, low cover, tanks on the rim.
      // MATRIARCH: cave with sludge pools and rocks. THE CORE: reactor hall, ring of pillars, lava channels
      // rings of stamps [count, radius, angle, size, height (-1 tank, -2 pool, -3 lava channel), material]
      for (const [n, rad, o, s, h, m] of [[[8, 7.5, .39, 2, 99, BRICK], [12, 12, 0, 1, 99, RUST], [4, 10.5, .785, 2, -1]], [[6, 11, .52, 2, 1.1, FROST], [6, 12.4, 0, 2, -1]],
        [[3, 8, 1, 2.6, -2, SLUDGE], [7, 10.5, 2, 2, 2.2, STONE], [5, 6.5, 0, 1, .6, STONE]], [[8, 9, .39, 2, 99, GREEBLE], [8, 0, 0, 0, -3]]][sec])
        polar(r, n, rad, (x, z, a) => h < -2 ? rect(11, 0, 25, 1, (i, d) => pool(r, r.cx + cos(a) * d / 2 | 0, r.cz + sin(a) * d / 2 | 0, .5, LAVA)) : h < -1 ? pool(r, x, z, s, m) : h < 0 ? tank(r, x - 1, z - 1) : block(r, x - (s >> 1), z - (s >> 1), s, h, m, sec == 2 ? ORGANIC : TRIM), o);
    }
    if (a < 4 && a != 2 && r.k != 3) {
      if (a < 2 && R() < (r.rd ? .6 : .25)) pool(r, ...rp(r, 3), rf(1.5, 2.5), sec == 3 ? LAVA : SLUDGE);
      // props against the walls: tanks / vats, machine blocks; crate stacks as cover
      for (let q = r.ch > 4.4 ? ri(0, 2) : 0; q--;) tank(r, ...nook(r, 2));
      for (let q = ri(0, r.rd ? 5 : 2); q--;) block(r, ...nook(r, 1), 1, pk([1.2, 2]), th.x, r.rd ? ORGANIC : PLATE);
      for (let q = r.w * r.h / 30 | 0; q-- > 0;) {
        let [x, z] = rp(r, 1), i = z * W + x;
        for (let g = ri(1, 3); g--; i += pk(ST)) if (flat(i, r)) { F[i] += R() < .25 ? 2 : 1; FM[i] = SM[i] = CRATE; FL[i] |= 8; }
      }
    }
  }

  // --- alcoves in room walls: carve 2 cells behind the wall of cells i and i + p (side d)
  const niche = (i, d, c) => {
    const s = ST[d], p = ST[d + 1 & 3], x = i % W, z = i / W | 0;
    let ok = x > 2 && z > 2 && x < W - 3 && z < W - 3 && F[i] == F[i + p] && !RR[i] && !RR[i + p] && F[i] < C[i] && C[i] == C[i + p] && RM[i] == RM[i + p];
    rect(-1, 1, 3, 3, (j, a, b) => ok &= F[i + b * s + a * p] > 90);
    if (ok) for (const o of [i + s, i + s + p]) { F[o] = F[i]; C[o] = c; FM[o] = FM[i]; WM[o] = th.x; RM[o] = RM[i]; FL[o] = FL[i] & 4; CM[o] = TRIM; }
    return ok;
  };
  for (const r of live) if (r.a < 5) for (let t = 0, n = ri(0, 2); t < 30 && n; t++) {
    const [x, z] = rp(r, 0), i = z * W + x, d = ri(0, 3), o = at(i + ST[d]);
    if (flat(i, r) && C[i] - F[i] > 3 && !(FL[i] & 64) && niche(i, d, F[i] + 2.6)) {
      n--; r.al = i + ST[d];
      lamp(o.x + DX[d + 1 & 3] * .5 + DX[d] * .3, F[i] + 2.1, o.z + DZ[d + 1 & 3] * .5 + DZ[d] * .3, 5, .9, 1, d, 1, 1);
    }
  }

  // --- light wells: void shafts (pit + open sky) between the spaces, seen through windows
  let vista = 1;   // the start room is open to the sky on every floor
  for (let t = 0; t < 80 && vista < 4; t++) {
    const w = ri(3, 9), h = ri(3, 9), x0 = ri(2, W - w - 3), z0 = ri(2, W - h - 3), win = [];
    let ok = 1, lo = 99;
    rect(x0 - 1, z0 - 1, x0 + w + 1, z0 + h + 1, (i, x, z) => {
      const ex = x < x0 || x >= x0 + w, ez = z < z0 || z >= z0 + h, e = ex || ez, k = i + ST[x < x0 ? 2 : x >= x0 + w ? 0 : z < z0 ? 3 : 1];
      if (F[i] < 90 || !e && blk[i]) ok = 0;
      // ring cell (not a corner) with a walkable cell behind it
      if (ex != ez && F[k] < C[k] - 2.4 && !RR[k] && !(FL[k] & 33)) { win.push([i, k]); lo = min(lo, F[k]); }
    });
    if (!ok || !win.length) continue;
    rect(x0, z0, x0 + w, z0 + h, (i) => { F[i] = lo - 30; C[i] = lo + 60; FL[i] = 96; WM[i] = th.w[0]; });
    lamp(x0 + w / 2, lo - 3, z0 + h / 2, 12, 1.3, 2, 0, 1, 1);
    for (const [j, k] of win) if (R() < .6) { F[j] = F[k] + 1.3; C[j] = F[j] + 1.1; FM[j] = CM[j] = SM[j] = TRIM; WM[j] = WM[k]; vista++; }
  }

  // --- validate: every room and door must be reachable on foot (secret walls open for this pass)
  doors.map((d) => d.o = d.lk);
  flood(s0);
  doors.map((d) => d.o = 0);
  const free = (i) => DS[i] >= 0 && !(FL[i] & 186) && !RR[i] && C[i] - F[i] > 2.4;
  // random free reachable flat cell in room r that passes test f (r.i = 255: corridors). Marks the cell as used.
  const spot = (r, f) => {
    const c = [];
    rect(r.x, r.z, r.x1, r.z1, (i) => RM[i] == r.i && free(i) && (!f || f(i)) && c.push(i));
    if (c.length) { const i = pk(c); FL[i] |= 16; return at(i); }
  };
  for (const r of live) {
    if (r.dr.some((d) => d.c.some((c) => DS[c] < 0))) return 0;
    const s = spot(r);
    if (!s) return 0;
    r.d = DS[cell(s)];
  }
  const put = (t, s, n, o) => s && sp.push(Object.assign(s, { t, n }, o));
  const add = (t, r, n, f) => put(t, f && spot(r, f) || spot(r), n);
  const spread = (r, n, p = [], d = 3.5) => { for (let s; p.length < n && (s = spot(r, (i) => p.every((q) => dc(q, i) > d)));) p.push(s); return p; };
  // roomy: no wall or block next to the cell (big enemies such as hives stand on their neighbours too)
  const roomy = (i) => { let ok = 1; rect(-1, -1, 2, 2, (j) => ok &= F[i + j] < F[i] + .4); return ok; };
  const near = (s, d) => (i) => dc(s, i) < d, any = (t, a, n) => a.concat(order).some((r) => add(t, r, n));

  // --- room kinds and contents. See the spawn list in the specification: { t, n, x, y, z }
  r0.k = 4;
  const order = live.filter((r) => !r.k).sort((a, b) => b.d - a.d), ar = [];
  if (boss) {
    const r = live[1];
    r.k = 6; r.pts = [];
    // WARDEN: the first 3 spots are the pylons, 120 degrees apart
    if (sec == 1) polar(r, 3, 8, (x, z, a, i = z * W + x) => free(i) && (FL[i] |= 16) && r.pts.push(at(i)), .5);
    if (sec == 1 && r.pts.length < 3 || spread(r, 15, r.pts).length < 12) return 0;
    sp.push({ t: 'e', n: L.boss, x: r.cx, y: r.y, z: r.cz });
    if (!add('exit', r)) return 0;
    for (const t of 'hp hp ar gr a a a'.split(' ')) add(t, r, ri(1, 4));
    for (const t of 'hp ar gr a a a'.split(' ')) add(t, r0, ri(1, 4));
    add('shop', r0, 0);
  } else {
    // arenas (lockdown fights): the farthest big rooms; every entrance gets a slab door
    for (const r of order) if (ar.length < 1 + (floor > 3) && !r.hs && r.w > 9 && r.h > 9) {
      r.pts = spread(r, 14);
      if (r.pts.length > 11) { r.k = 1; ar.push(r); r.dr.map(mk); }
    }
    const ex = order.find((r) => !r.k), sh = order.filter((r) => !r.k && r != ex).sort((a, b) => a.w * a.h - b.w * b.h)[0];
    if (!ar[0] || !ex || !sh) return 0;
    ex.k = 5;
    if (!add('exit', ex)) return 0;
    // shop (from floor 2): three pedestals in a row in a small, quiet room
    if (floor > 1) { sh.k = 2; for (let n = 0; n < 3; n++) if (!put('shop', spot(sh, (i) => i == ctr(sh) - 1 + n * 2) || spot(sh), n)) return 0; }
    // objective: in the arenas first, then in the farthest rooms that have a fight
    const og = [...ar, ...order.filter((r) => !r.k || r.k == 5)];
    for (let i = 0, o; i < (L.obj ? 3 : 1); i++) if (o = og[i % og.length], !put(['key', 'cell', 'e'][L.obj], spot(o, roomy), 10) || !add('e', o, ri(0, 1))) return 0;
    const wn = [0, 1, 2, 0, 3, 4, 0, 5][floor] || (R() < .15 ? ri(1, 5) : 0);
    if (wn) any('w', order.slice(order.length >> 1), wn);
    // enemies: groups with barrels; snipers up high or far from the door, mortars behind cover, bombers in threes
    const mix = POOL.map((q) => q[1] <= floor ? q[2] : 0);
    for (const r of live) if (!r.k || r.k == 1 || r.k == 5) {
      let n = min(9, round(r.w * r.h / 50 * (.7 + min(floor, 14) * .05) * (r.k == 1 ? .6 : r.k == 5 ? .7 : 1) + R()));
      const g = at(ctr(r)), d0 = r.dr[0];
      if (n > 2) put('bar', spot(r, near(g, 3)));
      while (n-- > 0) {
        const t = POOL[wp(mix)][0], o = { el: floor > 3 && R() < min(.3, (floor - 3) * .04) ? ri(1, 3) : 0 };
        const f = t == 7 ? (i) => F[i] > r.y + 1 || dc(d0, i) > 8 : t == 8 ? (i) => ST.some((s) => F[i + s] > F[i] + .9) : near(g, 4);
        for (let k = t == 5 ? 3 : 1; k--;) put('e', spot(r, f) || spot(r), t, o);
        if (t == 5) n--;
      }
      for (let n = ri(1, 2); n--;) add(pk(['hp', 'hp', 'ar', 'a', 'a']), r, ri(1, 4));
      // dead ends hold a chest (in the alcove when there is one)
      if (r.lk.length < 2 && R() < .6) put('chest', r.al && free(r.al) ? at(r.al) : spot(r));
    }
    for (let i = ri(1, 2); i--;) any('gr', [pk(order)]);
    if (floor > 4 && L.obj != 2 && R() < .5) put('e', spot(ex, roomy), 10);
    // stalkers wait in dark corridors (from floor 7)
    for (let i = floor > 6 ? ri(1, 3) : 0; i--;) put('e', spot({ x: 0, z: 0, x1: W, z1: W, i: 255 }, (i) => FL[i] & 4 && DS[i] > 12 && lights.every((l) => dc(l, i) > 4)), 9);
    // secret room: an upgrade cache every second floor, else a chest with armour
    if (floor % 2) { add('chest', sr); add('ar', sr); } else add('up', sr);
    // hazards from floor 3: lasers across corridors, flame vents in rooms
    if (floor > 2) {
      for (let i = min(3, floor - 2); i-- && las.length;) haz.push(...las.splice(R() * las.length | 0, 1));
      for (const r of live) if (r.k < 2 && R() < .5) { const s = spot(r); s && haz.push({ t: 1, ...s, per: rf(2.5, 4), ph: rf(0, 3) }); }
    }
    add('a', r0, 1);
  }

  // --- room lights: fixtures spread over the room; tall rooms get hanging lamps, open-sky rooms up-lights;
  // accent colour in the shop, the secret room and every second light of arenas and the exit room
  let shafts = 0, fans = 0;
  for (const r of live) {
    const tall = r.ch > 5.5 || r.sky, k = r.k % 5 == 1 || r.k > 3 ? 1.15 : pk([.7, 1, 1.15]);
    spread(r, max(2, round(r.w * r.h / 55)), [], 5).map((o, j) => {
      const c = !j, l = lamp(o.x, tall ? o.y + 4.8 : C[cell(o)] - .45, o.z, 7 + min(r.ch, 7), k, tall * 4, 0, r.k == 2 || r.k == 3 || r.k % 4 == 1 && j % 2, 3);
      l.f = R() < .08 && rf(1, 9); l.sh = c && tall && shafts++ < 3; l.fan = c && (r.sky || r.a > 4) && fans++ < 2;
    });
    // daylight from the shaft above open-sky rooms: a wide light shaft in the sky colour
    if (r.sky || r.a > 4) lamp(r.cx, r.y + 8.5, r.cz, 16, 1.4, 2, 0, 2, 4).sh = 3;
  }
  lights.sort((a, b) => b.p - a.p).splice(63);
  for (const l of lights) l.col = [th.l, th.l2, th.sky][l.c2 | 0].map((c) => c * l.k * (.9 + R() * .2));

  // start: look through the first door
  L.sy = F[s0]; L.syaw = atan2(r0.dr[0].x - L.sx, L.sz - r0.dr[0].z);
  return 1;
}
