// Level generator. The world is a grid of 1 m cells. Each cell has a floor height and a ceiling height.
// A cell is solid when F >= C. Ramps (stairs) have a rise RR in direction RD.
// A floor comes from a MASTER PLAN: a 6 x 6 map of 20 m slots, one letter = one room (yard, hall, arena, void ...), turned by one of
// 8 symmetries. Then a small set of operations builds it: carve rooms, structural styles (galleries, terraces), link rooms (arches,
// doors, stairs, canyons), set pieces, windows, pods (shop, secret, closets, pillboxes), gates (key doors, switches), encounters by
// enemy role, pickups and lights. Validation: the progression simulation (keys, triggers, doors) and the jump check.
import { rng } from './math.js';

const { abs, min, max, hypot, sin, cos, round, atan2, sqrt, ceil } = Math;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

// Material layers (order must agree with mats.glsl)
export const CONC = 0, BRICK = 1, PANEL = 2, TILE = 3, PLATE = 4, STONE = 5, TRIM = 6, HAZ = 7, LAMP = 8, CRATE = 9,
  DOOR = 10, TECH = 11, ROBOT = 12, GUN = 13, SLUDGE = 14, GRATE = 15, CEIL = 16, RUST = 17, SCREEN = 18, PLAIN = 19,
  CRACK = 20, HEX = 21, GREEBLE = 22, ORGANIC = 23, FROST = 24, LAVA = 25, CABLE = 26, SIGN = 27, NMAT = 28;

export const W = 128, N = W * W;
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
// (panels, pillars, tanks), pipes p, trench glow g, light l, accent light l2, fog (the ambient light follows it), sky glow, name,
// sun colour, exposure ex
export const THEMES = [
  [[BRICK, CONC, RUST], [PLATE, TILE], CEIL, CONC, PLATE, TRIM, RUST, RUST, LAMP, [1, .62, .3], [.25, .6, 1], [.035, .022, .015], [1, .5, .2], 'FOUNDRY', [1, .78, .55], 1],
  [[PANEL, FROST, TECH], [HEX, TILE], CEIL, PANEL, GRATE, TRIM, FROST, PLATE, LAMP, [.6, .85, 1], [.25, 1, .78], [.012, .022, .035], [.4, .7, 1], 'CRYO STACKS', [.75, .86, 1], .8],
  [[STONE, BRICK, ORGANIC], [STONE, GRATE], STONE, STONE, STONE, RUST, ORGANIC, ORGANIC, SLUDGE, [.8, 1, .62], [.75, .4, 1], [.012, .026, .016], [.5, .85, .55], 'OVERGROWTH', [.92, 1, .72], 1],
  [[PLATE, TECH, PANEL], [PLATE, GRATE, PLATE], CEIL, TECH, GRATE, TRIM, GREEBLE, CABLE, LAVA, [1, .28, .18], [.2, .85, 1], [.025, .012, .02], [.6, .17, .14], 'THE CORE', [.9, .76, .72], 1.15],
].map((v) => Object.fromEntries('w f c cw cf t x p g l l2 fog sky name sun ex'.split(' ').map((k, i) => [k, v[i]])));

// Dynamic level data
// boss: 0 or the enemy type of the boss. obj: 0 exit, 1 power cells, 2 hives, 3 boss. pads: jump pads. haz: hazards.
// trg: zone triggers. tps: teleporters. dec: tanks for the mesh {x, y, z, r, h}. plan: master plan index. sets: set pieces placed.
export const L = { rooms: [], doors: [], lights: [], sp: [], sx: 0, sy: 0, sz: 0, syaw: 0, th: THEMES[0], boss: 0, sec: 0, sub: 0, obj: 0, pads: [], haz: [], dec: [], trg: [], tps: [], sun: [0, 1, 0], name: '', plan: 0, sets: [] };

export const solid = (i) => F[i] >= C[i];
// Floor height of cell i at its edge in direction d
export const ef = (i, d) => RR[i] && RD[i] == d ? F[i] + RR[i] : F[i];
// Can an entity walk from cell i to its neighbour in direction d? Never into a pit or through a closed door with lk > 1.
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

// Breadth-first walk distance from cell s into DS (or into the given array). ok(i, d): may the walk step from i in direction d.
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

// Master plans: name, 6 x 6 slot map (rows, top first; lower case = optional room), rooms (letter, type, floor height), links.
// Room types: S start (open sky), X exit, Y yard (open sky), H hall (tall), R room, A arena hall (lockdown), F field (horde yard,
// lockdown), T terrace yard, C chasm (bridges over a pit or hazard), N canyon (narrow, open sky, tall walls), V void shaft,
// I island over a void (the exit), B boss arena, ? a boss approach (C, N or T).
// Link flags: o wide arch, d door, g gate (a door that prefers a key), s sealed shortcut (switch on the far side), k canyon (open sky),
// w windows between the two rooms.
export const PLANS = [
  ['HUB', '..X...|..Nn..|wAHHEe|.AHHE.|..S...|......', 'S S 1|H Y 0|N H 1.5|n R 2|A A 0|E R -1|X X 1.5|w R .5|e R -1.5', 'SH o|HN g|HA|HE k|NX d|Nn d|Aw d|Ee d'],
  ['RING', '.EAAF.|.DIIB.|.DIIB.|.GCCK.|..CC..|..S...', 'S S .5|C Y 0|G R 0|D H 1|E R 1.5|A H 2|F R 1.5|B A 1|K R .5|I I/J 2', 'SC o|CG k|GD|DE d|EA|AF|FB|BK|CK s|AI g'],
  ['ATRIUM', '..X...|.aUUb.|.LGGR.|.LGGR.|.cDDd.|..S...', 'S S 3.5|D R 3.5|G Ay 0|U R 3.5|L R 0|R H 0|X X 3.5|a R 3.5|b R 0|c R 0|d R 3.5', 'SD o|DG w|UG|LG|RG|UX g|aU d|bR|cL|dD|aL'],
  ['DESCENT', '..k...|S1122.|.6JJ3.|.6JJ3m|.5544.|......', 'S S .5|1 T 0|2 T -3|3 T -6|4 A -9|5 T -12|6 T -15|J J -18|k R 0|m R -6', 'S1 o|12 o|23|34 g|45|56 g|6J d|1k d|3m d'],
  ['FIELD', '.a.X.b|.FFFF.|.FFFF.|.FFFF.|.c.Hd.|...S..', 'S S 0|H Y 0|F F 0|X X 1|a R .5|b R .5|c R 0|d R 0', 'SH o|HF w|FX g|Fa|Fb|Fc k|Fd|Hc d'],
  ['FORTRESS', 'v.....|.YYYY.|.YKKYQ|.YKKY.|.YYYY.|u.S..w', 'S S 0|Y Y 0|K X 1|Q A 0|u R 0|v R .5|w R .5', 'SY o|YK gw|YQ k|Yu d|Yv d|Yw d'],
  ['GAUNTLET', 'SNNCC.|...CC.|.KHHa.|......|.YYYY.|.YYYYX', 'S S 0|N N 0|C C 0|H H -1|K R -1|a R 0|Y F -4|X X -4', 'SN o|NC d|CH g|Ca d|HK d|HY g|YX d'],
  ['ASSAULT', '......|..BB..|..BB..|..Q...|..S...|......', 'S S 0|Q ? 0|B B -2', 'SQ o|QB d'],
];
// plan weights for each sector (no boss plan)
const PW = [[3, 1, 2, 1, 3, 3, 2], [3, 3, 3, 2, 1, 1, 2], [2, 3, 1, 3, 3, 1, 2], [1, 3, 2, 3, 2, 2, 3]];

// The master plan of a floor: weighted by sector, never one of the plans of the last three normal floors. Boss floors: plan 7.
export function planOf(seed, floor) {
  const last = [];
  for (let f = 1; ; f++) {
    const b = (f - 1) % 3 == 2;
    let p = 7;
    if (!b) {
      const R = rng(seed * 7 + f * 977 | 0), w = PW[((f - 1) / 3 | 0) % 4].map((q, i) => last.includes(i) ? 0 : q);
      let s = R() * w.reduce((a, c) => a + c);
      p = w.findIndex((q) => (s -= q) < 0);
      last.unshift(p); last.length = min(last.length, 3);
    }
    if (f == floor) return p;
  }
}

export function gen(seed, floor) {
  const plan = planOf(seed, floor);
  for (let t = 0; t < 199; t++) if (build(rng(seed + floor * 7919 + t * 104729 | 0), floor, plan)) return t;
  return -1;
}

// enemy types for each role: [type, first floor, weight]. Floor 1: crawlers and gunners only, then one or two new types at a time.
const ROLE = {
  fod: [[0, 1, 4], [15, 2, 2], [5, 4, .9]],              // fodder packs in the open
  line: [[1, 1, 3], [2, 2, 2], [6, 4, 1.5]],             // ranged line troops behind cover
  tur: [[1, 1, 2], [2, 2, 1], [7, 5, 2.5], [8, 5, 2]],   // turrets on ledges
  hvy: [[1, 1, 1], [3, 4, 2], [17, 5, 2]],               // a heavy in the middle
  pri: [[1, 1, 1], [2, 2, 1], [16, 4, 3], [18, 7, 2.5]], // priority targets at the back
  flk: [[0, 1, 3], [15, 2, 2], [5, 4, .9], [9, 7, 2.5]], // flankers from closets and side doors
};
// encounter recipes: [role, min, max]
const REC = {
  pack: [['fod', 3, 5], ['line', 0, 1]],
  line: [['line', 2, 3], ['fod', 1, 3], ['pri', 0, 1]],
  nest: [['tur', 2, 3], ['line', 1, 2], ['fod', 2, 3]],
  guard: [['hvy', 1, 1], ['line', 1, 2], ['pri', 1, 1], ['fod', 0, 2]],
  horde: [['line', 1, 3], ['tur', 0, 2], ['hvy', 0, 1]],
  wave: [['fod', 6, 10], ['flk', 2, 3], ['line', 1, 2], ['hvy', 0, 1], ['pri', 0, 1]],
  amb: [['fod', 2, 4], ['flk', 1, 2]],
  few: [['line', 1, 2]],
  closet: [['flk', 2, 4]],
};
// placed enemies on a normal floor (arena waves come on top)
const BUDGET = [20, 30, 0, 38, 44, 0, 54, 60, 0, 72, 78];

function build(R, floor, plan) {
  const ri = (a, b) => a + R() * (b - a + 1) | 0, rf = (a, b) => a + R() * (b - a), pk = (a) => a[R() * a.length | 0];
  const wp = (a) => { let s = R() * a.reduce((p, q) => p + q); return a.findIndex((q) => (s -= q) < 0); };
  const sec = L.sec = ((floor - 1) / 3 | 0) % 4, boss = (L.sub = (floor - 1) % 3) == 2, th = L.th = THEMES[sec];
  L.boss = boss * [4, 11, 12, 13][sec]; L.name = th.name; L.plan = plan;
  L.obj = boss ? 3 : floor < 2 ? 0 : ri(0, 2);
  const sa = rf(0, 6.283), sl = hypot(.55, .78);
  L.sun = [cos(sa) * .55 / sl, .78 / sl, sin(sa) * .55 / sl];
  F.fill(99); C.fill(-99); RM.fill(255); [RR, FL, DI, RD].map((a) => a.fill(0));
  WM.fill(th.cw); SM.fill(th.t); FM.fill(th.cf); CM.fill(th.c);
  const rooms = L.rooms = [], doors = L.doors = [], lights = L.lights = [], sp = L.sp = [], pads = L.pads = [], haz = L.haz = [], dec = L.dec = [];
  const trg = L.trg = [], sets = L.sets = [], las = [], links = [];
  L.tps = [];
  const at = (i) => ({ x: i % W + .5, y: F[i], z: (i / W | 0) + .5 }), dc = (o, i) => hypot(o.x - i % W - .5, o.z - (i / W | 0) - .5), cell = (o) => (o.z | 0) * W + (o.x | 0);
  // light: fixture fx (mesh; 2 = none), wall side d, c2 colour (0 light, 1 accent, 2 sky, 3 warm), priority p (the lowest go first above 63)
  const lamp = (x, y, z, r, k, fx, d, c2, p) => lights[lights.push({ x, y, z, r, k, fx, d, c2, p }) - 1];
  const rect = (x0, z0, x1, z1, f) => { for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) f(z * W + x, x, z); };
  const each = (r, f) => rect(r.x, r.z, r.x1, r.z1, (i, x, z) => RM[i] == r.i && f(i, x, z));
  const set = (s) => sets.includes(s) || sets.push(s);
  let tgN = 0;

  // ---------- layout from the master plan
  const P = PLANS[plan], sym = ri(0, 7), map = P[1].split('|'), grid = [], RL = {};
  for (let v = 0; v < 6; v++) for (let u = 0; u < 6; u++) {
    let a = u, b = v;
    if (sym & 1) [a, b] = [b, a];
    if (sym & 2) a = 5 - a;
    if (sym & 4) b = 5 - b;
    grid[b * 6 + a] = map[v][u];
  }
  const ARENA = 'AFB', yardWall = [[7, 9], [6, 8], [6, 9], [8, 12]][sec];
  for (const s of P[2].split('|')) {
    let [l, t, y] = s.split(' ');
    if (t == '?') t = 'C/N/T';
    t = pk(t.split('/'));
    const yf = t[1] == 'y';
    t = t[0];
    const ss = [];
    grid.forEach((c, i) => c == l && ss.push(i));
    if (!ss.length || l > 'Z' && R() < .3) continue;
    const us = ss.map((q) => q % 6), vs = ss.map((q) => q / 6 | 0), u0 = min(...us), u1 = max(...us), v0 = min(...vs), v1 = max(...vs);
    const m = t == 'I' ? 1 : 'FYB'.includes(t) ? 2 : ri(2, 4);
    let x = 4 + 20 * u0 + m, z = 4 + 20 * v0 + m, x1 = 24 + 20 * u1 - m, z1 = 24 + 20 * v1 - m;
    const r = { l, t, y: +y, m, sl: new Set(ss), rect: ss.length == (u1 - u0 + 1) * (v1 - v0 + 1), dr: [], lk: [], k: 0, cut: 0, wm: pk(th.w), fm: pk(th.f), ch: 4.5 };
    if (t == 'S') { const w = ri(9, 11), h = ri(10, 12); x = x + x1 - w >> 1; z = z + z1 - h >> 1; x1 = x + w; z1 = z + h; r.sl = 0; }
    if (t == 'N') {   // canyon: narrow across the short side
      const q = ri(7, 9);
      if (x1 - x > z1 - z) { z = z + z1 - q >> 1; z1 = z + q; } else { x = x + x1 - q >> 1; x1 = x + q; }
      r.sl = 0;
    }
    Object.assign(r, { x, z, x1, z1 });
    r.sky = yf || 'SYFTNIJ'.includes(t) || t == 'B' && !(sec & 1) || 'XACR'.includes(t) && R() < (t == 'R' ? .2 + (sec == 2) * .2 : .4) || t == 'H' && R() < .2;
    r.wt = t == 'N' ? rf(12, 16) : rf(...yardWall);
    r.ch = t == 'H' || t == 'B' ? rf(7, 10) : 'ACX'.includes(t) ? rf(7, 9) : rf(4.2, 5.5);
    rooms.push(r); RL[l] = r;
  }
  // rooms: bounds, index, shapes (overgrowth: caves; round halls; cut corners)
  for (const r of rooms) {
    if (r.t == 'S') {   // the start room hugs the side of its slot that faces its first link partner
      const o = RL[P[3].split('|').find((q) => q[0] == r.l)[1]], u = (r.x - 4) / 20 | 0, v = (r.z - 4) / 20 | 0, w = r.x1 - r.x, h = r.z1 - r.z;
      const dx = o.x + o.x1 - r.x - r.x1, dz = o.z + o.z1 - r.z - r.z1;
      if (abs(dx) > abs(dz)) r.x = dx > 0 ? 24 + 20 * u - 2 - w : 6 + 20 * u; else r.z = dz > 0 ? 24 + 20 * v - 2 - h : 6 + 20 * v;
      r.x1 = r.x + w; r.z1 = r.z + h;
    }
    Object.assign(r, { w: r.x1 - r.x, h: r.z1 - r.z, cx: (r.x + r.x1) / 2, cz: (r.z + r.z1) / 2, i: rooms.indexOf(r) });
    const q = R();
    if (r.t == 'B') { if (sec & 1) r.rd = min(r.w, r.h) / 2 - .3; else if (sec == 2) { r.rd = min(r.w, r.h) / 2 - .3; r.nz = .1; } else r.cut = 5; }
    else if (r.rect && 'RHYAX'.includes(r.t)) {
      if (sec == 2 && q < .6) r.cave = r.w * r.h > 500 ? 1.6 : 1.1;
      else if (r.t == 'R' && abs(r.w - r.h) < 4 && q < .3) r.rd = min(r.w, r.h) / 2 - .3;
      else if (q < .3) r.cut = ri(2, 5);
    }
  }
  // is cell (x, z) inside room r (slot mask with margins, then the shape)
  const inside = (r, x, z) => {
    if (x < r.x || z < r.z || x >= r.x1 || z >= r.z1) return 0;
    if (r.sl && !r.rect) {
      const u = (x - 4) / 20 | 0, v = (z - 4) / 20 | 0, lx = x - 4 - 20 * u, lz = z - 4 - 20 * v, m = r.m, o = (a, b) => r.sl.has((v + b) * 6 + u + a);
      const L0 = lx < m, R0 = lx >= 20 - m, T0 = lz < m, B0 = lz >= 20 - m;
      if (!o(0, 0) || L0 && !o(-1, 0) || R0 && !o(1, 0) || T0 && !o(0, -1) || B0 && !o(0, 1)) return 0;
      if (L0 && T0 && !o(-1, -1) || R0 && T0 && !o(1, -1) || L0 && B0 && !o(-1, 1) || R0 && B0 && !o(1, 1)) return 0;
    }
    const u = x + .5 - r.cx, v = z + .5 - r.cz;
    if (r.rd) { const a = atan2(v, u); return hypot(u, v) < r.rd * (1 + (r.nz || 0) * (sin(3 * a + r.x) + .6 * sin(5 * a - r.z))); }
    return abs(u) + abs(v) < (r.w + r.h) / 2 - r.cut;
  };
  const carve = (r) => rect(r.x, r.z, r.x1, r.z1, (i, x, z) => {
    if (!inside(r, x, z)) return;
    F[i] = r.y; C[i] = r.sky ? r.y + 53 + r.wt : r.y + r.ch; FM[i] = r.fm; WM[i] = r.wm; RM[i] = r.i; FL[i] = r.sky ? 64 : 0; CM[i] = th.c;
  });
  rooms.map(carve);

  // ---------- small building operations
  const flat = (i, r) => RM[i] == r.i && !RR[i] && !(FL[i] & 43) && C[i] - F[i] > 2.4;
  // stairs, w wide: i = the cell next to the high side, d = uphill direction, n steps, y = top height (the cells at both ends stay clear)
  const stair = (i, d, n, y, w = 2) => rect(-1, 0, n + 1, w, (o, k, q) => { o = i - k * ST[d] + q * ST[d + 1 & 3]; FL[o] |= 8; if (k > -1 && k < n) { F[o] = y - (k + 1) * .5; RR[o] = .5; RD[o] = d; FM[o] = GRATE; SM[o] = th.t; } });
  const canStair = (i, d, n, w, y0) => { let ok = 1; rect(-1, 0, n + 1, w, (o, k, q) => { o = i - k * ST[d] + q * ST[d + 1 & 3]; ok &= RM[o] < 255 && !RR[o] && (k < 0 || F[o] == y0 && !(FL[o] & 41)); }); return ok; };
  // raised block of s x s cells on flat floor (h >= ceiling: solid)
  const block = (r, x, z, s, h, m, top = PLATE, t = s) => {
    let ok = x > 0, y;
    rect(x, z, x + s, z + t, (i) => { ok &= flat(i, r) && (y == null || F[i] == y); y = F[i]; });
    if (ok) rect(x, z, x + s, z + t, (i) => { F[i] = min(C[i], F[i] + h); SM[i] = m; FM[i] = top; FL[i] |= 8; });
    return ok;
  };
  const rp = (r, m, s = 0) => [ri(r.x + m, r.x1 - 1 - m - s), ri(r.z + m, r.z1 - 1 - m - s)];
  const pool = (r, x, z, rad, m) => each(r, (i, cx, cz) => { if (hypot(cx - x, cz - z) < rad && flat(i, r)) { F[i] -= .25; FM[i] = m; FL[i] |= m == LAVA ? 130 : 2; } });
  const tank = (r, x, z) => block(r, x, z, 2, 1.8, th.t, TRIM) && dec.push({ x: x + 1, y: F[z * W + x], z: z + 1, r: .8, h: r.sky ? 5 : min(r.ch - 2.4, 4.5) });
  const polar = (r, n, rad, f, o = 0) => { for (let k = 0; k < n; k++) { const a = k * 6.283 / n + o; f(r.cx + cos(a) * rad | 0, r.cz + sin(a) * rad | 0, a); } };
  const keep = (i, n) => rect(-n, -n, n + 1, n + 1, (j) => FL[i + j] |= 8);

  // ---------- structural styles (before the links, so doors attach at any level)
  // gallery: ledges gh high and 3 cells deep along the walls, stairs down from the first long one, jump pads under the others
  const padQ = [];
  const gallery = (r, gh) => {
    let st = 0;
    const cs = [], pq = padQ.length;
    for (let s = 0; s < 4; s++) {
      if (s && R() < .2) continue;
      const len = s % 2 ? r.w : r.h;
      // cell u along the wall, v from the wall
      const ci = (u, v) => s % 2 ? (s > 1 ? r.z + v : r.z1 - 1 - v) * W + r.x + u : (r.z + u) * W + (s ? r.x + v : r.x1 - 1 - v);
      const ok = (u) => [0, 1, 2].every((v) => flat(ci(u, v), r) && F[ci(u, v)] == r.y) && F[ci(u, -1)] > 90;
      for (let u = 0, e; u < len; u = e + 1) {
        for (e = u; e < len && ok(e); e++);
        const n = e - u, pu = u + e >> 1;
        if (n < 4) continue;
        rect(u, 0, e, 3, (i, q, v) => { i = ci(q, v); F[i] = r.y + gh; FM[i] = GRATE; SM[i] = th.x; cs.push(i); });
        if (n > 9 && st < 1 + (len > 30) && canStair(ci(u + 3, 3), s, gh * 2, 3, r.y)) { st++; stair(ci(u + 3, 3), s, gh * 2, r.y + gh, 3); continue; }
        // pad 3.5 m in front of the landing point
        const vy = gh < 3.2 ? 13 : 14, v = 3.5 / ((vy + sqrt(vy * vy - 42 * gh)) / 21), p = ci(pu, 5);
        padQ.push(() => [3, 4, 5, 6].every((q) => flat(ci(pu, q), r) && F[ci(pu, q)] == r.y) && pads.push({ ...at(p), vx: DX[s] * v, vy, vz: DZ[s] * v }) && rect(3, 0, 7, 1, (i, q) => keep(ci(pu, q), 0)));
      }
    }
    if (!st) { for (const i of cs) { F[i] = r.y; FM[i] = r.fm; } padQ.length = pq; return 0; }
    set('gallery'); return 1;
  };
  // terraces: the room falls in 2 or 3 bands along its long side, wide stairs between the bands, a drop with a railing elsewhere
  // (they fall towards the lowest linked room, so that the bottom band meets it)
  const terrace = (r) => {
    const nx = rooms.filter((o) => o.y < r.y && P[3].split('|').some((q) => q[0] == r.l && q[1] == o.l || q[1] == r.l && q[0] == o.l)).sort((a, b) => a.y - b.y)[0];
    const tx = nx ? nx.cx - r.cx : R() - .5, tz = nx ? nx.cz - r.cz : R() - .5, ax = nx ? abs(tx) > abs(tz) : r.w >= r.h, len = ax ? r.w : r.h, n = len > 30 ? 3 : 2;
    const dh = nx ? clamp(round((r.y - nx.y - .5) / (n - 1) * 2) / 2, 1, 3) : pk([1.5, 2, 2.5]), dir = (ax ? tx : tz) > 0, b0 = ax ? r.x : r.z;
    const band = (x, z) => { const t = ((ax ? x : z) - b0) * n / len | 0; return dir ? t : n - 1 - t; };
    each(r, (i, x, z) => { const k = band(x, z); F[i] = r.y - k * dh; if (k & 1) FM[i] = th.f[1]; });
    for (let k = 1; k < n; k++) {
      // the edge between band k-1 (high) and band k (low): stairs in the low band, uphill towards the high band
      let lo = -1;
      for (let u = b0; u < b0 + len; u++) if (band(u, u) == k && (lo < 0 || !dir)) lo = u;
      const d = ax ? (dir ? 2 : 0) : (dir ? 3 : 1), y = r.y - k * dh;
      let done = 0;
      for (let q = 0; q < 40 && done < 1 + (len > 20); q++) {
        const c = ri(ax ? r.z + 2 : r.x + 2, ax ? r.z1 - 6 : r.x1 - 6), i = ax ? c * W + lo : lo * W + c;
        if (canStair(i, d, dh * 2, 4, y) && F[i + ST[d]] == y + dh) { stair(i, d, dh * 2, y + dh, 4); done++; }
      }
      if (!done) return 0;
    }
    set('terraces'); return 1;
  };

  // ---------- links between rooms: an arch (no door object) or doors, through a thin wall (breach) or a corridor (brush path finding)
  const nb = new Uint8Array(N), dist = new Int16Array(N);
  const nbUpdate = () => {
    for (let i = 0; i < N; i++) {
      const x = i % W, z = i / W | 0;
      let b = x < 2 || z < 2 || x > W - 3 || z > W - 3;
      for (let a = -1; a < 2 && !b; a++) for (let c = -1; c < 2; c++) if (F[i + a * W + c] < 90) { b = 1; break; }
      nb[i] = b;
    }
  };
  // n wall cells on side s of room r from q along the wall: opening cells (in the wall), room cells behind them, their floor height.
  // 0 when the room edge there is not straight and flat or the wall is not solid rock.
  const opening = (r, s, q, n) => {
    const e = s & 1, c = [], b = [];
    let k0 = -1, y = null;
    for (let u = q; u < q + n; u++) {
      let k = 0, i = -1;
      for (; k < 9; k++) {
        const x = e ? u : s ? r.x + k : r.x1 - 1 - k, z = e ? (s == 1 ? r.z1 - 1 - k : r.z + k) : u;
        if (x < 2 || z < 2 || x > W - 3 || z > W - 3) return 0;
        i = z * W + x;
        if (RM[i] == r.i) break;
      }
      const o = i + ST[s];
      if (k > 8 || k0 >= 0 && k != k0 || F[o] < 90 || RR[i] || FL[i] & 43 || C[i] - F[i] < 2.6 || y != null && F[i] != y) return 0;
      k0 = k; y = F[i]; c.push(o); b.push(i);
    }
    return { s, c, b, y, r };
  };
  const mk = (d) => { d.i = doors.push(d); for (const c of d.c) DI[c] = d.i; };
  const mkd = (O, r, y, obj) => {
    const i = O.c[0], e = O.s & 1, n = O.c.length, d = { x: i % W + (e ? n / 2 : .5), z: (i / W | 0) + (e ? .5 : n / 2), y, ax: e, o: 0, c: O.c, s: O.s, r: r.i, lk: 0, w: n };
    r.dr.push(d);
    if (obj) mk(d);
    return d;
  };
  // stairs inside the room behind opening O: n half metre steps down from the opening height
  // (up: the opening is n steps lower than the room, the stairs climb into the room in a cut in the floor)
  const inroom = (O, n, go, up) => {
    let ok = 1;
    for (const b of O.b) for (let k = 0; k <= n; k++) { const i = b - k * ST[O.s]; ok &= RM[i] == O.r.i && F[i] == O.y && !RR[i] && !(FL[i] & 41); }
    if (ok && go) for (const b of O.b) for (let k = 0; k < n + 2; k++) {
      const i = b - k * ST[O.s];
      FL[i] |= 8;
      if (k >= n) continue;
      F[i] = up ? O.y - (n - k) * .5 : O.y + (n - k - 1) * .5; RR[i] = .5; RD[i] = up ? O.s + 2 & 3 : O.s; FL[i] |= 8; FM[i] = GRATE; SM[i] = th.t;
    }
    return ok;
  };
  const link = (a, b, f = '') => {
    const door = /[dgs]/.test(f) || ARENA.includes(a.t) || ARENA.includes(b.t), bw = f.includes('o') ? 5 : door ? ri(2, 3) : ri(3, 5), n = door ? 2 : bw;
    const sky = f.includes('k'), cc = bw > 3 ? rf(3.6, 4.4) : rf(3, 3.6), wt = rf(9, 13);
    nbUpdate();
    // a room inside the bounds of the other one (keep in a ring yard): the opening goes from the inner room, towards the start
    const inn = a.x <= b.x && a.x1 >= b.x1 && a.z <= b.z && a.z1 >= b.z1;
    if (inn) [a, b] = [b, a];
    const io = b.x <= a.x && b.x1 >= a.x1 && b.z <= a.z && b.z1 >= a.z1, tg = io ? RL.S : b;
    for (let t = 0; t < 50; t++) {
      const dx = tg.cx - a.cx, dz = tg.cz - a.cz, hz = abs(dx) * (t % 5 == 4 ? .3 : 1) < abs(dz), s = hz ? (dz > 0 ? 1 : 3) : (dx > 0 ? 0 : 2), e = s & 1;
      const jit = (R() - .5) * (4 + t * .6), lo = max(e ? a.x : a.z, e ? b.x : b.z) + 1, hi = min(e ? a.x1 : a.z1, e ? b.x1 : b.z1) - 1 - n;
      let A = 0, B = 0, path = null, mv = null, s0 = 0;
      // breach: an opening in the wall of a that looks straight at b across 6 cells of rock or less
      if (hi >= lo && (t < 25 || io)) {
        A = opening(a, s, clamp(round((lo + hi) / 2 + jit), lo, hi), n);
        if (A) {
          let j = 1;
          while (j < 8 && F[A.c[0] + j * ST[s]] > 90) j++;
          const bc = A.c.map((c) => c + j * ST[s]), p = e ? 1 : W;
          let ok = j < 8 && bc.every((c) => RM[c] == b.i && F[c] == F[bc[0]] && !RR[c] && !(FL[c] & 41) && C[c] - F[c] >= 2.6);
          for (let q = 1; q < j && ok; q++) for (let u = -1; u <= n; u++) ok &= F[A.c[0] + q * ST[s] + u * p] > 90;
          if (ok) {
            B = { s: s + 2 & 3, c: j > 1 ? bc.map((c) => c - ST[s]) : A.c, b: bc, y: F[bc[0]], r: b };
            path = [];
            for (let q = 1; q < j - 1; q++) for (const c of A.c) path.push(c + q * ST[s]);
          }
        }
        if (io && !path) continue;
      }
      if (!path) {
        // corridor: openings that face each other, then a bw x bw brush finds the way
        const ra = (r, o, s) => { const e = s & 1, l = e ? r.x : r.z, h = (e ? r.x1 : r.z1) - n; return clamp(round((e ? o.cx : o.cz) - n / 2 + jit), l + 1, h - 1); };
        A = opening(a, s, ra(a, b, s), n);
        if (!A) continue;
        const ax = A.c[0] % W, az = A.c[0] / W | 0, ex = ax - b.cx, ez = az - b.cz, sb = abs(ex) * (t % 3 == 2 ? .3 : 1) > abs(ez) ? (ex > 0 ? 0 : 2) : (ez > 0 ? 1 : 3);
        B = opening(b, sb, ra(b, { cx: ax, cz: az }, sb), n);
        if (!B) continue;
        const off = bw - n >> 1, anc = (O) => {
          const x = O.c[0] % W, z = O.c[0] / W | 0;
          return O.s == 0 ? (z - off) * W + x + 1 : O.s == 2 ? (z - off) * W + x - bw : O.s == 1 ? (z + 1) * W + x - off : (z - bw) * W + x - off;
        };
        const bok = (i) => { for (let q = 0; q < bw * bw; q++) if (nb[i + (q / bw | 0) * W + q % bw]) return 0; return 1; };
        s0 = anc(A);
        const s1 = anc(B);
        if (!bok(s0) || !bok(s1)) continue;
        flood(s1, dist, (i, d) => bok(i + ST[d]));
        if (dist[s0] < 0 || dist[s0] > 60) continue;
        let cur = s0, dir = A.s;
        mv = [];
        while (dist[cur]) { mv.push(dir = [dir, dir + 1 & 3, dir + 3 & 3, dir + 2 & 3].find((d) => dist[cur + ST[d]] == dist[cur] - 1)); cur += ST[dir]; }
      }
      // heights: stairs in straight runs of the corridor, the rest as stairs inside the lower room
      const cand = [];
      if (mv) for (let i = 1; i < mv.length - 1; i++) if (mv[i - 1] == mv[i] && mv[i] == mv[i + 1]) cand.push(i);
      // (all in the lower room, or split: the higher room gets a stair cut)
      const need = round((B.y - A.y) * 2), ns = min(abs(need), cand.length) * Math.sign(need), rem = need - ns, low = need > 0 ? A : B, hig = need > 0 ? B : A;
      let lr = abs(rem), hr = 0;
      if (lr && !inroom(low, lr)) { hr = lr >> 1; lr -= hr; if (!inroom(low, lr) || !inroom(hig, hr)) continue; }
      if (lr) inroom(low, lr, 1);
      if (hr) inroom(hig, hr, 1, 1);
      const ya = A.y + (need > 0 ? lr / 2 : -hr / 2) * (need ? 1 : 0), yb = B.y + (need < 0 ? lr / 2 : -hr / 2) * (need ? 1 : 0), w0 = ri(0, cand.length - abs(ns)), stp = new Set(cand.slice(w0, w0 + abs(ns)));
      let y = ya;
      const k = { a, b, f, cells: [] };
      const put = (i, st, d) => {
        F[i] = y; FL[i] = FL[i] & 8 | 4 | (sky ? 64 : 0); RR[i] = st ? .5 : 0; RD[i] = d; RM[i] = 255; k.cells.push(i);
        C[i] = sky ? y + 53 + wt : y + RR[i] + cc; FM[i] = th.cf; WM[i] = sky ? a.wm : th.cw; SM[i] = th.t;
      };
      if (mv) {
        let x = s0 % W, z = s0 / W | 0;
        rect(x, z, x + bw, z + bw, (i) => put(i));
        for (let i = 0; i < mv.length; i++) {
          const d = mv[i], st = stp.has(i), ex = d ? 0 : bw - 1, ez = d == 1 ? bw - 1 : 0, o = d % 2;
          x += DX[d]; z += DZ[d];
          let rd = d;
          if (st && need < 0) { y -= .5; rd = d + 2 & 3; }
          for (let q = 0; q < bw; q++) put((z + ez + (o ? 0 : q)) * W + x + ex + (o ? q : 0), st, rd);
          if (st && need > 0) y += .5;
          if (i == mv.length >> 1 && !sky) lamp(x + bw / 2, y + cc - .3, z + bw / 2, 8 + bw, .8, 3, o, 0, 2).cor = 1;
          if (i > 2 && i < mv.length - 3 && mv[i - 1] == d && mv[i + 1] == d && !st && !stp.has(i + 1) && !stp.has(i - 1)) {
            const lx = x + ex + (o ? 0 : .5), lz = z + ez + (o ? .5 : 0);
            las.push({ t: 0, x: lx, y: y + pk([.45, 1.15]), z: lz, x1: lx + o * bw, z1: lz + (1 - o) * bw, per: rf(2.4, 3.6), ph: rf(0, 3) });
          }
        }
      } else for (const c of path) { put(c); FL[c] &= ~64; C[c] = y + (door ? 2.8 : a.sky && b.sky ? 4.5 : cc); }
      // openings: door objects (both ends of a corridor; the arena end or the first end of a breach) or arches
      const share = A.c[0] == B.c[0], ends = share ? [[A, a, ya]] : [[A, a, ya], [B, b, yb]];
      for (const [O, r, oy] of ends) {
        const obj = door && (mv || share || ARENA.includes(r.t) || r == a && !ARENA.includes(b.t));
        for (const i of O.c) {
          F[i] = oy; FM[i] = obj ? TRIM : th.cf; WM[i] = r.wm; SM[i] = th.t; RR[i] = 0; RM[i] = 255; FL[i] = obj ? 1 : 4;
          C[i] = obj ? oy + 2.4 : door ? oy + 2.8 : oy + min(cc + (mv ? 0 : .6), C[O.b[0]] - oy - .01);
        }
        const d = mkd(O, r, oy, obj);
        if (share) b.dr.push(d);
        k[r == a ? 'da' : 'db'] = d;
      }
      if (share) k.db = k.da;
      a.lk.push(b); b.lk.push(a); links.push(k);
      if (sky) set('canyon');
      return k;
    }
    return 0;
  };

  // ---------- styles per room type and sector; structural ones first
  const pick = (r) => {
    const t = r.t, s = sec;
    if (t == 'T') return 'ter';
    const q = { Y: 'vats isl tower gal|isl tower gal isl|pool isl tower pool ter|lava tower isl lava', H: 'pil sunk gal chasm|gal pil sunk gal|pool sunk chasm pil|pil chasm cross gal', R: 'pil cross pool  vats|cross pil  gal|pool  pool cross|pil cross  lava' }[t];
    if (q) return pk(q.split('|')[s].split(' '));
    return { A: pk(['sunk', 'pil', 'isl', 'tower', 'gal']), F: 'isl', C: 'chasm', N: 'isl', X: 'exit', I: 'island', B: 'boss', J: 'tower' }[t] || '';
  };
  for (const r of rooms) {
    r.st = pick(r);
    if (plan == 2 && r.t == 'A') r.st = 'gal';
    if (r.st == 'pil' && (r.sky || r.w < 12 || r.h < 12)) r.st = r.sky ? 'isl' : '';
    if (r.st == 'gal' && (r.w < 14 || r.h < 14 || !r.sky && r.ch < 6.5)) r.st = 'isl';
    if (r.st == 'gal') gallery(r, r.sky || r.ch > 7.5 ? 3.5 : 3) || (r.st = 'isl');
    if (r.st == 'ter' && !terrace(r)) return 0;
  }

  // ---------- links of the plan
  for (const s of P[3].split('|')) {
    const [ab, f] = s.split(' '), a = RL[ab[0]], b = RL[ab[1]];
    if (a && b && !link(a, b, f)) return 0;
  }
  // keep clear: 2 cells around every opening
  for (const k of links) for (const d of [k.da, k.db]) for (const i of d.c) keep(i, 2);

  // ---------- set pieces inside the rooms
  const chasm = (r, kind, plat) => {
    const wk = new Uint8Array(N), box = (x0, z0, x1, z1) => rect(min(x0, x1) - 1, min(z0, z1) - 1, max(x0, x1) + 2, max(z0, z1) + 2, (i) => wk[i] = 1);
    const cx = r.cx | 0, cz = r.cz | 0;
    box(cx - plat, cz - plat, cx + plat, cz + plat);
    for (const d of r.dr) {
      const i = d.c[d.c.length >> 1] - ST[d.s], x = i % W, z = i / W | 0;
      if (d.s % 2) { box(x, z, x, cz); box(x, cz, cx, cz); } else { box(x, z, cx, z); box(cx, z, cx, cz); }
    }
    each(r, (i) => { if (RR[i]) wk[i] = 1; });
    // sludge: shallow, no lip (a player who falls in walks out). Pit and lava (glowing far below; the core brings back a player who
    // falls): a 0.6 m lip along the walkways.
    const pc = [], pm = new Uint8Array(N);
    each(r, (i) => {
      if (wk[i]) return;
      let n = 0;
      rect(-1, -1, 2, 2, (j) => n |= wk[i + j]);
      if (n && kind != 1) { F[i] += .6; FM[i] = th.t; SM[i] = th.x; }
      else { pc.push(i); pm[i] = 1; if (kind == 1) { F[i] -= .25; FM[i] = SLUDGE; FL[i] |= 2; } else { F[i] -= 30; FL[i] |= 32; if (kind) FM[i] = LAVA; } }
    });
    // turret ledges along two walls
    for (let s = 0, n = 0; s < 4 && n < 2; s++) if (R() < .6) {
      n++;
      each(r, (i) => { let g = 1; rect(-1, -1, 2, 2, (j) => g &= pm[i + j] || F[i + j] > 90); if (g && pm[i] && F[i + ST[s] * 2] > 90 && F[i + ST[s] * 3] > 90 && R() < .9) { F[i] = r.y + 2.6; FL[i] &= ~34; FM[i] = PLATE; SM[i] = th.x; } });
    }
    const o = at(pc.length ? pk(pc) : cz * W + cx);
    lamp(o.x, r.y + (kind == 1 ? .8 : -5), o.z, 14, 1.4, 2, 0, kind == 2 ? 3 : kind ? 0 : 1, 1);
    set(plat > 3 ? 'island' : 'bridge');
  };
  const pillars = (r) => {
    const s = r.w * r.h > 500 ? 2 : 1, st = s == 2 ? ri(6, 7) : ri(4, 5);
    for (let z = r.z + 3; z < r.z1 - 3 - s; z += st) for (let x = r.x + 3; x < r.x1 - 3 - s; x += st) block(r, x, z, s, 99, sec == 3 ? GREEBLE : sec ? th.x : CONC);
    set('pillars');
  };
  // cover islands: low walls, tall blocks, crate stacks, hop-up platforms, slim pillars
  const islands = (r) => {
    const n = r.w * r.h / 75 | 0, P = [];
    for (let t = 0; t < n * 8 && P.length < n; t++) {
      const [x, z] = rp(r, 3), k = ri(0, 4), ax = R() < .5, l = ri(3, 5);
      if (P.some((p) => hypot(p[0] - x, p[1] - z) < 7)) continue;
      let ok = 0;
      if (k == 0) ok = block(r, x, z, ax ? l : 1, 1.1, th.x, th.t, ax ? 1 : l);
      if (k == 1) ok = block(r, x, z, 2, 2.6, th.x, th.t) & block(r, x + 2, z, ax ? 2 : 1, 1.1, th.x, th.t, ax ? 1 : 2);
      if (k == 2) { ok = 1; for (let g = ri(3, 6), i = z * W + x; g--; i += pk(ST)) if (flat(i, r)) { F[i] += R() < .3 ? 2 : 1; FM[i] = SM[i] = CRATE; FL[i] |= 8; } }
      if (k == 3) ok = block(r, x, z, 4, 1.2, th.x, PLATE);
      if (k == 4) ok = block(r, x, z, 1, 4, th.t, TRIM);
      if (ok) P.push([x, z]);
    }
    set('cover islands');
  };
  const sunken = (r) => {
    const x0 = r.x + 4, x1 = r.x1 - 4, z0 = r.z + 4, z1 = r.z1 - 4, s0 = ri(0, 3);
    rect(x0, z0, x1, z1, (i) => { if (flat(i, r)) { F[i] -= 1.5; FM[i] = th.f[1]; } });
    for (const s of [s0, s0 + 2 & 3]) {
      const i = (s == 1 ? z1 - 1 : s == 3 ? z0 : z0 + z1 >> 1) * W + (s == 0 ? x1 - 1 : s == 2 ? x0 : x0 + x1 >> 1);
      if (F[i] == F[i + ST[s]] - 1.5) stair(i, s, 3, F[i] + 1.5, 3);
    }
    set('big stairs');
  };
  // tower: a raised platform with stairs (sniper tower; the exit platform)
  const tower = (r, h = 3) => {
    const s = ri(6, 8), x0 = (r.cx | 0) - (s >> 1), z0 = (r.cz | 0) - (s >> 1), y = F[z0 * W + x0];
    let ok = 1;
    rect(x0 - 1, z0 - 1, x0 + s + 1, z0 + s + 1, (i) => ok &= flat(i, r) && F[i] == y);
    if (!ok) return 0;
    rect(x0, z0, x0 + s, z0 + s, (i) => { F[i] = y + h; FM[i] = PLATE; SM[i] = th.x; FL[i] |= 8; });
    let ns = 0;
    for (let q = ri(0, 3), n = 0; n < 4 && ns < 2; n++, q++) {
      const d = q & 3, m = s >> 1, c = (d == 1 ? z0 + s : d == 3 ? z0 - 1 : z0 + m) * W + (d == 0 ? x0 + s : d == 2 ? x0 - 1 : x0 + m);
      if (canStair(c, d + 2 & 3, h * 2, 2, y)) { stair(c, d + 2 & 3, h * 2, y + h); ns++; }
    }
    if (!ns) { rect(x0, z0, x0 + s, z0 + s, (i) => F[i] = y); return 0; }
    r.tw = [x0 + s / 2, y + h, z0 + s / 2];
    set('tower'); return 1;
  };
  const vats = (r) => {
    const ax = r.w > r.h, n = ((ax ? r.w : r.h) - 8) / 5 | 0, o = ri(-2, 2);
    for (let k = 0; k < n; k++) tank(r, ax ? r.x + 4 + k * 5 : (r.cx | 0) + o, ax ? (r.cz | 0) + o : r.z + 4 + k * 5);
    set('vats');
  };
  const lava = (r) => {
    const ax = r.w > r.h;
    for (let k = 0; k < 2; k++) {
      const p = (ax ? r.x : r.z) + round((ax ? r.w : r.h) * (k + 1) / 3), g = ri(3, (ax ? r.h : r.w) - 6);
      each(r, (i, x, z) => { const u = ax ? x : z, v = (ax ? z : x) - (ax ? r.z : r.x); if ((u == p || u == p + 1) && (v < g || v > g + 3) && flat(i, r)) { F[i] -= .25; FM[i] = LAVA; FL[i] |= 130; } });
    }
    set('lava channels');
  };
  // alcoves: carve 2 cells behind the wall of cells i and i + p (side d)
  const niche = (i, d, c) => {
    const s = ST[d], p = ST[d + 1 & 3], x = i % W, z = i / W | 0;
    let ok = x > 3 && z > 3 && x < W - 4 && z < W - 4 && F[i] == F[i + p] && !RR[i] && !RR[i + p] && C[i] == C[i + p] && RM[i] == RM[i + p];
    rect(-1, 1, 3, 4, (j, a, b) => ok &= F[i + b * s + a * p] > 90);
    if (ok) for (const o of [i + s, i + s + p]) { F[o] = F[i]; C[o] = c; FM[o] = FM[i]; WM[o] = th.x; RM[o] = RM[i]; FL[o] = 0; CM[o] = TRIM; }
    return ok;
  };
  const cross = (r) => {
    let n = 0;
    for (let t = 0; t < 60 && n < 6; t++) {
      const [x, z] = rp(r, 0), i = z * W + x, d = ri(0, 3);
      if (flat(i, r) && C[i] - F[i] > 3 && niche(i, d, F[i] + 2.6)) { n++; (r.al = r.al || []).push(i + ST[d]); }
    }
    if (n > 2) set('crossfire alcoves');
  };
  // a reward on a 1 m pedestal in a ring of sludge or lava (a jump gets up)
  const pedestal = (r, m) => {
    for (let t = 0; t < 30; t++) {
      const [x, z] = rp(r, 5), c = z * W + x;
      let ok = 1;
      rect(x - 3, z - 3, x + 4, z + 4, (i) => ok &= flat(i, r) && F[i] == F[c]);
      if (!ok) continue;
      rect(x - 2, z - 2, x + 3, z + 3, (i, a, b) => { if (abs(a - x) + abs(b - z) < 4) { F[i] -= .25; FM[i] = m; FL[i] |= m == LAVA ? 138 : 10; } });
      F[c] += 1.25; FM[c] = TRIM; SM[c] = th.t; FL[c] = FL[c] & ~130 | 8;
      r.ped = c;
      set('reward pedestal'); return 1;
    }
  };
  const exitDais = (r) => {
    const cx = r.cx | 0, cz = r.cz | 0;
    let ok = 1;
    rect(cx - 3, cz - 3, cx + 4, cz + 4, (i) => ok &= flat(i, r) && F[i] == F[cz * W + cx]);
    if (!ok) return 0;
    const y = F[cz * W + cx];
    rect(cx - 2, cz - 2, cx + 3, cz + 3, (i) => { F[i] = y + .25; FM[i] = PLATE; SM[i] = TRIM; FL[i] |= 8; });
    for (const [a, b] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) { const i = (cz + b) * W + cx + a; F[i] = min(C[i], y + 4.5); SM[i] = th.t; FM[i] = TRIM; FL[i] |= 8; }
    r.ex = cz * W + cx;
    return 1;
  };

  // caves: the walls of the room erode into an irregular shape (not near doors)
  for (const r of rooms) if (r.cave) each(r, (i, x, z) => {
    const e = min(x - r.x, r.x1 - 1 - x, z - r.z, r.z1 - 1 - z);
    if (!(FL[i] & 8) && !RR[i] && e < r.cave * (1.3 + sin(x * .45 + z * .21 + r.x) + .6 * sin(z * .7 - x * .33)) - .5) { F[i] = 99; C[i] = -99; RM[i] = 255; FL[i] = 0; }
  });
  for (const r of rooms) {
    const s = r.st;
    if (s == 'chasm') chasm(r, sec == 2 ? 1 : sec == 3 ? 2 : R() < .3 ? 1 : 0, 2);
    if (s == 'island') chasm(r, sec == 3 && R() < .5 ? 2 : 0, 4);
    if (s == 'pil') pillars(r);
    if (s == 'isl' || s == 'ter') islands(r);
    if (s == 'sunk') sunken(r);
    if (s == 'tower') { if (!tower(r, r.t == 'J' ? 4 : 3) && r.t == 'J') return 0; islands(r); }
    if (s == 'vats') { vats(r); islands(r); }
    if (s == 'lava') { lava(r); pedestal(r, LAVA); islands(r); }
    if (s == 'pool') { for (let k = 0; k < r.w * r.h / 250 + 1; k++) pool(r, ...rp(r, 4), rf(2, 4), sec == 3 ? LAVA : SLUDGE); pedestal(r, sec == 3 ? LAVA : SLUDGE); islands(r); set('pools'); }
    if (s == 'cross') cross(r);
    if (s == 'exit' && !exitDais(r)) return 0;
    if (s == 'boss') {
      // open sky over the whole arena (overseer, matriarch) or a wide oculus with a lit rim (warden, core)
      if (!r.sky) each(r, (i, x, z) => { if (hypot(x + .5 - r.cx, z + .5 - r.cz) < 12) { C[i] = r.y + r.ch + 55.5; FL[i] |= 64; } });
      keep(cell({ x: r.cx, z: r.cz }), 4);
      const k = min(r.w, r.h) / 34;
      // rings of stamps [count, radius, angle, size, height (-1 tank, -2 pool, -3 lava channel), material]: low cover, slim pillars
      for (const [n, rad, o, s, h, m] of [[[8, 9, .39, 1, 4, TRIM], [10, 13, 0, 2, 1.4, CRATE], [4, 14.5, .785, 2, -1]], [[6, 11, .52, 2, 1.1, FROST], [6, 7, 0, 1, 4, TRIM], [6, 14, 0, 2, -1]],
        [[3, 9, 1, 2.6, -2, SLUDGE], [7, 12, 2, 2, 1.5, STONE], [5, 6.5, 0, 1, .6, STONE]], [[8, 9, .39, 1, 4, GREEBLE], [8, 0, 0, 0, -3], [8, 13, 0, 2, 1.3, TRIM]]][sec])
        polar(r, n, rad * k, (x, z, a) => h < -2 ? rect(11, 0, 31, 1, (i, d) => pool(r, r.cx + cos(a) * d / 2 | 0, r.cz + sin(a) * d / 2 | 0, .5, LAVA)) : h < -1 ? pool(r, x, z, s, m) : h < 0 ? tank(r, x - 1, z - 1) : block(r, x - (s >> 1), z - (s >> 1), s, h, m, sec == 2 ? ORGANIC : TRIM), o);
    }
  }

  // ---------- windows: void shafts and flagged links look through long window walls (a mullion every 4th cell)
  const glaze = (a, b, kmax = 8) => {
    let n = 0;
    for (let s = 0; s < 4; s++) each(a, (i) => {
      if (F[i] >= C[i] - 1.9 || FL[i] & 41 || RR[i] || F[i + ST[s]] < 90) return;
      let k = 1;
      while (k < kmax && F[i + k * ST[s]] > 90) k++;
      const j = i + k * ST[s];
      if (RM[j] != b.i || (s & 1 ? i % W : i / W | 0) % 4 == 0) return;
      const vd = FL[j] & 32, y = (vd ? F[i] : max(F[i], F[j])) + 1.3;
      if (!vd && (F[j] >= C[j] - 1.9 || FL[j] & 8)) return;
      for (let q = 1; q < k; q++) {
        const c = i + q * ST[s];
        if (q > 1 && vd) { F[c] = F[j]; C[c] = C[j]; FL[c] = FL[j]; WM[c] = WM[j]; }
        else { F[c] = y; C[c] = y + 1.2; FM[c] = CM[c] = SM[c] = TRIM; WM[c] = WM[i]; }
      }
      n++;
    });
    return n;
  };
  for (const v of rooms) if (v.st == 'island' || v.t == 'J') for (const r of rooms) if (r != v && glaze(r, v) > 3) set('windows');
  for (const k of links) if (k.f && k.f.includes('w')) { glaze(k.a, k.b); glaze(k.b, k.a); set('windows'); }

  // ---------- validation: every room and opening can be reached on foot when all doors are open
  const s0 = cell({ x: RL.S.cx, z: RL.S.cz });
  const allOpen = () => doors.map((d) => d.o = d.lk == 2 ? 0 : 1), opn = () => { allOpen(); flood(s0); };
  // floor pockets that a player could drop into but not leave (corners between galleries) fill up to the floor next to them
  let filled = 0;
  for (let it = 0, ch = 1; it < 8 && ch; it++) {
    doors.map((d) => d.o = 1); flood(s0); ch = 0;
    for (let i = W; i < N - W; i++) if (DS[i] < 0 && F[i] < C[i] - 1.9 && !(FL[i] & 34) && F[i] < 90) for (const s of ST) {
      const j = i + s;
      if (DS[j] >= 0 && F[j] + RR[j] > F[i] + .3 && F[j] < F[i] + 12 && RM[j] == RM[i]) { F[i] = F[j] + RR[j]; FM[i] = RR[j] ? th.t : FM[j]; SM[i] = SM[j]; RR[i] = 0; DS[i] = DS[j] + 1; ch = 1; filled++; break; }
    }
  }
  // what is left (cave pockets beside stairs) becomes a block to hop on
  doors.map((d) => d.o = 1); flood(s0);
  for (let i = W; i < N - W; i++) if (DS[i] < 0 && F[i] < C[i] - 1.9 && !(FL[i] & 34) && F[i] < 90 && ST.some((s) => DS[i + s] >= 0 && F[i] <= F[i + s] + RR[i + s] + .3)) { F[i] += 1.25; FM[i] = TRIM; SM[i] = th.x; FL[i] |= 8; filled += 4; }
  if (filled > 60) return 0;
  padQ.map((f) => f());
  opn();
  for (const r of rooms) if (!r.dr.length || !r.dr.every((d) => d.c.every((c) => DS[c] >= 0))) return 0;

  // ---------- pods: small rooms in the wall of a room, joined by n opening cells (door objects; lk for the door objects)
  const pod = (h, w, dp, n = 2, lk = 0, ch = 3.4, obj = 1) => {
    nbUpdate();
    for (let t = 0; t < 70; t++) {
      const s = ri(0, 3), e = s & 1, q = e ? ri(h.x + 1, h.x1 - 1 - n) : ri(h.z + 1, h.z1 - 1 - n), O = opening(h, s, q, n);
      if (!O || DS[O.b[0]] < 0) continue;
      const ox = O.c[0] % W, oz = O.c[0] / W | 0, a0 = (e ? ox : oz) - ri(1, w - n - 1);
      const x0 = e ? a0 : s ? ox - dp : ox + 1, z0 = e ? (s == 1 ? oz + 1 : oz - dp) : a0, x1 = e ? a0 + w : x0 + dp, z1 = e ? z0 + dp : a0 + w;
      let ok = x0 > 2 && z0 > 2 && x1 < W - 3 && z1 < W - 3;
      if (ok) rect(x0, z0, x1, z1, (i) => ok &= !nb[i]);
      if (!ok) continue;
      const r = { t: 'P', x: x0, z: z0, x1, z1, w: x1 - x0, h: z1 - z0, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, y: O.y, ch, sky: 0, dr: [], lk: [h], k: 0, cut: 0, wm: th.x, fm: pk(th.f), i: rooms.length, host: h, O };
      rooms.push(r); h.lk.push(r);
      carve(r);
      for (const i of O.c) { F[i] = O.y; C[i] = O.y + 2.4; FL[i] = obj ? 1 : 4; FM[i] = TRIM; WM[i] = h.wm; }
      r.ds = [];
      for (let k = 0; k < n; k += obj ? 2 : n) { const d = mkd({ ...O, c: obj ? O.c.slice(k, k + 2) : O.c }, h, O.y, obj); d.lk = lk; r.dr.push(d); r.ds.push(d); }
      for (const d of r.ds) for (const c of d.c) keep(c, 1);
      opn();
      r.en = r.ds[0]; r.d = DS[O.b[0]];
      return r;
    }
  };
  // windows in the wall between a pod and its host (pillbox slits; secret loot that can be seen)
  const slits = (r, n) => {
    const O = r.O, p = O.s & 1 ? 1 : W;
    let k = 0;
    for (let u = -6; u < 8 && k < n; u++) {
      const c = O.c[0] + u * p;
      if (F[c] > 90 && RM[c - ST[O.s]] == r.host.i && RM[c + ST[O.s]] == r.i && !(FL[c - ST[O.s]] & 1) && (u < -1 || u > 2)) { F[c] = O.y + 1.3; C[c] = O.y + 2.5; FM[c] = CM[c] = SM[c] = TRIM; k++; }
    }
    return k;
  };

  // ---------- room kinds
  const r0 = RL.S, ex = rooms.find((r) => 'XIBJ'.includes(r.t));
  r0.k = 4;
  for (const r of rooms) if (ARENA.includes(r.t) && r.t != 'B') { r.k = 1; r.big = r.w * r.h > 900; }
  if (boss) RL.B.k = 6; else ex.k = 5;
  const arenas = rooms.filter((r) => r.k == 1);
  if (!boss && !arenas.length) return 0;
  // room depth (walk distance from the start, all doors open) and the entrance of each room
  opn();
  for (const r of rooms) {
    let d = 1e4;
    each(r, (i) => { if (DS[i] >= 0 && DS[i] < d) d = DS[i]; });
    r.d = d; r.df = 0;
    each(r, (i) => { if (DS[i] > r.df) r.df = DS[i]; });
    r.en = r.dr.reduce((a, q) => DS[q.c[0]] >= 0 && (!a || DS[q.c[0]] < DS[a.c[0]]) ? q : a, 0) || { x: r.cx, z: r.cz };
  }
  const free = (i) => DS[i] >= 0 && !(FL[i] & 186) && !RR[i] && C[i] - F[i] > 2.4 && !DI[i];
  const cellsOf = (r, f) => { const c = []; each(r, (i) => free(i) && (!f || f(i)) && c.push(i)); return c; };
  const spot = (r, f) => { const c = cellsOf(r, f); if (c.length) { const i = pk(c); FL[i] |= 16; return at(i); } };
  const spread = (r, n, p = [], d = 3.5, f) => { for (let s; p.length < n && (s = spot(r, (i) => (!f || f(i)) && p.every((q) => dc(q, i) > d)));) p.push(s); return p; };
  // roomy: no wall or block next to the cell (big enemies such as hives stand on their neighbours too)
  const roomy = (i) => { let ok = 1; rect(-1, -1, 2, 2, (j) => ok &= F[i + j] < F[i] + .4 && !(FL[i + j] & 32)); return ok; };
  const near = (s, d) => (i) => dc(s, i) < d, far = (s, d) => (i) => dc(s, i) > d;
  const put = (t, s, n, o) => s && sp[sp.push(Object.assign(s, { t, n }, o)) - 1];
  // arena spots: spread, at least half more than 8 m from every door (waves come in from the far edges)
  const dfar = (r, d) => (i) => r.dr.every((q) => dc(q, i) > d);
  if (boss) {
    const r = RL.B;
    r.pts = [];
    // WARDEN: the first 3 spots are the pylons, 120 degrees apart
    if (sec == 1) polar(r, 3, 9, (x, z, a, i = z * W + x) => free(i) && (FL[i] |= 16) && r.pts.push(at(i)), .5);
    if (sec == 1 && r.pts.length < 3 || spread(r, 16, r.pts, 3.5, dfar(r, 5)).length < 12) return 0;
    sp.push({ t: 'e', n: L.boss, x: r.cx, y: r.y, z: r.cz });
    if (!put('exit', spot(r, far({ x: r.cx, z: r.cz }, 6)))) return 0;
    for (const t of 'hp hp ar gr a a a'.split(' ')) put(t, spot(r), ri(1, 4));
    for (const t of 'hp ar gr a a a'.split(' ')) put(t, spot(r0), ri(1, 4));
    put('shop', spot(r0, roomy), 0);
    for (const r of rooms) if (r.t != 'S' && r.t != 'B') for (let n = ri(2, 4); n--;) put('e', spot(r, far(r.en, 5)), pk(floor > 6 ? [1, 2, 6, 7] : [0, 1, 2]));
    set('boss approach');
  } else {
    const ec = ex.ex != null ? ex.ex : ex.tw ? cell({ x: ex.tw[0], z: ex.tw[2] }) : cellsOf(ex, roomy).sort((a, b) => dc({ x: ex.cx, z: ex.cz }, a) - dc({ x: ex.cx, z: ex.cz }, b))[0];
    if (ec == null || !put('exit', at(ec))) return 0;
    FL[ec] |= 16;
    set('exit landmark');
  }

  // ---------- gates: lock a door on the way to target room T, the key (or a switch) goes in a room before it; that room is the next T
  const reachable = (q) => { flood(s0); return DS[q] >= 0; };
  const gates = [];
  let T = ex;
  const ng = boss ? 0 : floor < 2 ? 1 : ri(1 + (floor > 4), min(3, 2 + (floor > 3)));
  for (let g = 0; g < ng; g++) {
    const tc = cellsOf(T)[0];
    if (tc == null) break;
    const cand = [];
    opn();
    const dd = Int16Array.from(DS);
    for (const k of links) {
      const d = [k.da, k.db].filter((d) => DI[d.c[0]] && !d.lk && dd[d.c[0]] >= 0).sort((p, q) => dd[p.c[0]] - dd[q.c[0]])[0];
      if (!d || gates.some((q) => q.d == d)) continue;
      allOpen(); d.lk = 9; d.o = 0;
      if (!reachable(tc)) {
        // rooms in front of this gate and the gates before, farther than the gate, that can hold the key
        for (const q of gates) q.d.o = 0;
        flood(s0);
        const fr = rooms.filter((r) => r.k != 4 && r.k != 2 && r.k != 3 && cellsOf(r, roomy).length && r.df > dd[d.c[0]] && !gates.some((q) => q.K == r));
        if (fr.length) cand.push([d, fr, (k.f.includes('g') ? 100 : 0) + dd[d.c[0]] / 10 + R() * 5]);
      }
      d.lk = 0;
    }
    if (!cand.length) break;
    const [d, fr] = cand.sort((p, q) => q[2] - p[2])[0];
    // key room: prefer dead ends and far rooms
    const K = fr.sort((p, q) => (q.lk.length < 2) * 30 + q.d / 8 - (p.lk.length < 2) * 30 - p.d / 8 + R() * 8 - 4)[0];
    allOpen(); d.lk = 9; d.o = 0;
    for (const q of gates) q.d.o = 0;
    flood(s0);
    const sw = floor > 1 && R() < .3, s = spot(K, roomy);
    if (!s) return 0;
    if (sw) { d.lk = 3; d.tg = ++tgN; put('sw', s, 0, { tg: tgN }); }
    else { d.lk = 4; put('key', s, 0); }
    gates.push({ d, K, s, sw });
    T = K;
    // windows from the room in front of the gate into the area behind it
    const lk = links.find((k) => k.da == d || k.db == d);
    if (lk && glaze(lk.a, lk.b, 5) + glaze(lk.b, lk.a, 5)) set('windows onto the next area');
    set(sw ? 'switch gate' : 'key door');
  }
  // key numbers in the order the player finds them: 1 red, 2 blue, 3 yellow
  const keyed = gates.filter((g) => !g.sw).reverse();
  keyed.forEach((g, n) => { g.d.lk = 4 + n; g.s.n = n + 1; });
  if (!boss && floor > 1 && !gates.length) return 0;
  // teleporters: from a far key room back to the near side of its gate (one way)
  for (const g of gates) {
    const d = g.d;
    allOpen(); for (const q of gates) q.d.o = 0; flood(s0);
    const t = [d.c[0] - 3 * ST[d.s], d.c[0] + 3 * ST[d.s]].find(free);
    allOpen(); flood(cell(g.s));
    if (t == null || DS[d.c[0]] < 110) continue;
    const s = spot(g.K, far(g.s, 4));
    if (!s) continue;
    const o = at(t);
    L.tps.push({ x: s.x, y: s.y, z: s.z, tx: o.x, ty: o.y, tz: o.z, yaw: atan2(d.x - o.x, o.z - d.z) });
    FL[t] |= 16;
    set('teleporter');
  }
  // sealed shortcuts: the door at the first room opens with a switch on the far side
  opn();
  for (const k of links) if (k.f && k.f.includes('s') && DI[k.da.c[0]] && !k.da.lk) {
    const c = k.cells.filter(free), s = spot(k.b, near(k.db, 7)) || c.length && at(pk(c));
    if (s) { k.da.lk = 3; k.da.tg = ++tgN; put('sw', s, 0, { tg: tgN }); set('shortcut'); }
  }
  opn();

  // ---------- pods: shop, secret room, closets, pillboxes
  const big = rooms.filter((r) => r.t != 'S' && r.st != 'island' && r.k != 1);
  if (!boss) {
    if (floor > 1) {
      let sh;
      for (const h of big) if (sh = pod(h, 8, 6, 3, 0, 3.6, 0)) break;
      if (!sh) return 0;
      sh.k = 2;
      // three pedestals in a row against the back wall, facing the entrance
      const O = sh.O, p = O.s & 1 ? 1 : W, b = O.c[0] + 5 * ST[O.s];
      for (let n = 0; n < 3; n++) { const i = b + (n * 2 - 1) * p; if (RM[i] != sh.i) return 0; put('shop', at(i), n); FL[i] |= 16; }
      lamp(sh.cx, sh.y + 3, sh.cz, 7, 1.1, 0, 0, 3, 4);
      set('shop');
    }
    let sr;
    for (const h of big.slice().sort(() => R() - .5)) if (sr = pod(h, 6, 5, 2, 2)) break;
    if (!sr) return 0;
    sr.k = 3;
    if (slits(sr, 2)) set('visible secret');
  }

  // ---------- encounters by role
  const nE = () => sp.filter((s) => s.t == 'e').length;
  let jug = 0;
  const type = (role) => {
    const p = ROLE[role].filter((q) => q[1] <= floor);
    let t = p[wp(p.map((q) => q[2]))][0];
    if (t == 17 && jug++ >= (floor < 7 ? 2 : floor < 10 ? 3 : 4)) t = 3;
    return t;
  };
  const elite = () => ({ el: floor > 3 && R() < min(.3, (floor - 3) * .04) ? ri(1, 3) : 0 });
  const perch = (r) => { const c = []; each(r, (i) => F[i] >= (r.en.y ?? r.y) + 1.9 && !(FL[i] & 186) && !RR[i] && C[i] - F[i] > 2.4 && !DI[i] && c.push(i)); return c; };
  const wallc = (i) => ST.some((s) => F[i + s] > 90), cover = (i) => ST.some((s) => F[i + s] > F[i] + .8 && F[i + s] < 90);
  // places recipe rec in room r. o: extra fields (tg, tele); cs: candidate cells (far edges for waves)
  const enc = (r, rec, o = {}, cs) => {
    const en = r.en, md = max(r.w, r.h), sc = .8 + min(floor, 14) * .05;
    let placed = 0;
    for (const [role, a, b] of REC[rec]) {
      for (let n = round(rf(a, b + .99) * sc - .3); n-- > 0;) {
        const t = type(role), k = t == 15 ? ri(5, 8) : t == 5 ? 2 : 1;
        n -= k - 1 >> 1;   // a pack uses up part of the slots
        let s;
        if (cs) s = cs.length && at(cs.splice(R() * cs.length | 0, 1)[0]);
        else if (role == 'tur') { const c = perch(r); s = c.length ? at(pk(c)) : spot(r, far(en, md * .5)); }
        else s = spot(r, role == 'fod' ? (i) => roomy(i) && dc(en, i) > 7 : role == 'line' ? (i) => cover(i) && dc(en, i) > 6 : role == 'hvy' ? (i) => roomy(i) && dc({ x: r.cx, z: r.cz }, i) < max(4, md / 6) : role == 'pri' ? far(en, md * .6) : (i) => r.dr.some((d) => d != en && dc(d, i) < 6));
        s = s || spot(r, far(en, 5)) || spot(r);
        if (!s) break;
        for (let q = 0; q < k; q++) {
          const c = q ? spot(r, near(s, 3.5)) : s;
          if (c) { put('e', q ? c : { x: s.x, y: s.y, z: s.z }, t, { ...elite(), ...o }); placed++; FL[cell(c)] |= 16; }
        }
      }
    }
    return placed;
  };
  if (!boss) {
    const budget = BUDGET[floor - 1] || 76 + (floor - 11) * 3, ord = rooms.filter((r) => r.t != 'P' && r.k != 4).sort((a, b) => a.d - b.d);
    // objective items: in arenas and in the farthest rooms with a fight
    if (L.obj) {
      const og = [...arenas, ...ord.filter((r) => !r.k && r.st != 'island').reverse()];
      for (let i = 0; i < 3; i++) {
        const r = og[i % og.length], s = spot(r, roomy);
        if (!s) return 0;
        put(L.obj == 1 ? 'cell' : 'e', s, 10);
        r.need = 1;
      }
    }
    for (const g of gates) g.K.need = 1;
    // a teleport ambush at every key from floor 2; a monster closet that opens with it
    for (const g of gates.slice(0, floor < 2 ? 0 : floor < 5 ? 1 : 2)) {
      const id = g.s.tg = g.sw ? g.s.tg : ++tgN, K = g.K;
      const cs = cellsOf(K, (i) => dc(g.s, i) > 4 && dc(g.s, i) < 10 && roomy(i));
      enc(K, 'amb', { tg: id, tele: 1 }, cs);
      const cl = pod(K, 6, 3, 4, 3, 3);
      if (cl) {
        for (const d of cl.ds) d.tg = id;
        cl.k = 7;
        enc(cl, 'closet', { tg: id }, cellsOf(cl));
        set('monster closet');
      }
      set('teleport ambush');
    }
    // hordes: big open yards wake when the player reaches the middle; the wave teleports in at the far edges
    for (const r of ord) if (r.sky && r.k != 1 && r.w * r.h > 800 && floor > 1 && r.st != 'island') {
      const id = ++tgN, cs = cellsOf(r, (i) => dc(r.en, i) > max(r.w, r.h) * .55 && roomy(i));
      if (cs.length < 10) continue;
      const zc = cellsOf(r, roomy).sort((a, b) => dc({ x: r.cx, z: r.cz }, a) - dc({ x: r.cx, z: r.cz }, b))[0];
      if (zc == null) continue;
      trg.push({ id, x: zc % W + .5, z: (zc / W | 0) + .5, r: min(r.w, r.h) / 4, msg: 'INCOMING' });
      enc(r, 'wave', { tg: id, tele: 1 }, cs);
      set('horde');
      break;
    }
    for (const r of arenas) {
      r.pts = spread(r, r.big ? 12 : 8, [], r.big ? 6 : 4, dfar(r, 9));
      spread(r, min(r.big ? 18 : 14, r.pts.length * 2), r.pts, 3.5, dfar(r, 3));
      if (r.pts.length < (r.big ? 16 : 12)) return 0;
    }
    // the rest of the budget: recipes chosen by the room (rooms that need a guard first; some rooms stay quiet)
    for (const r of [...ord.filter((r) => r.need), ...ord.filter((r) => !r.need).sort(() => R() - .5), ...ord.slice().reverse()]) {
      if (nE() >= budget && !r.need) break;
      if (r.done && !(nE() < budget * .85)) continue;
      r.done = 1;
      if (!r.need && R() < .2) continue;
      const a = r.w * r.h, hi = perch(r).length > 4;
      const rec = nE() >= budget ? 'few' : r.k == 1 ? 'line' : a > 800 ? 'horde' : hi && R() < .7 ? 'nest' : a > 250 ? pk(['line', 'guard', 'pack', 'guard']) : pk(['pack', 'line']);
      enc(r, rec);
      if (rec == 'horde') enc(r, 'pack');
    }
    // pillboxes: small bunkers with slits that look over a yard, line troops inside
    for (const h of big.filter((r) => r.sky && r.w * r.h > 500).slice(0, 2)) {
      const pb = pod(h, 7, 5, 2, 0, 3);
      if (pb && slits(pb, 4) > 1) { pb.k = 8; for (let n = ri(2, 3); n--;) put('e', spot(pb), type('line'), elite()); set('pillbox'); }
    }
    // trim to 25% over the budget: take enemies from crowded rooms (never hives)
    for (let t = 0; t < 400 && nE() > budget * 1.25; t++) {
      const k = R() * sp.length | 0, e = sp[k];
      if (e.t == 'e' && e.n != 10 && sp.filter((q) => q.t == 'e' && RM[cell(q)] == RM[cell(e)]).length > 3) sp.splice(k, 1);
    }
    // weapon of the floor: early, in a room before the first gate
    const wn = [0, 1, 2, 0, 3, 4, 0, 5][floor] || (R() < .15 ? ri(1, 5) : 0);
    if (wn) {
      let s;
      for (const r of ord.slice(0, 4)) if (s = spot(r, roomy)) break;
      if (!s) return 0;
      put('w', s, wn);
    }
    // pickups for the fights: health, ammo, armour near the walls of rooms with enemies; chests in dead ends; grenades; barrels
    for (const r of rooms) {
      const ne = sp.filter((s) => s.t == 'e' && RM[cell(s)] == r.i).length;
      if (!ne && r.k != 1) continue;
      for (let n = ceil(ne / 5) + (r.k == 1) * 2; n--;) put(pk(['hp', 'hp', 'a', 'a', 'ar']), spot(r, (i) => wallc(i)) || spot(r), ri(1, 4));
      if (r.lk.length < 2 && r.t != 'P' && R() < .6) put('chest', r.al && free(r.al[0]) ? at(r.al[0]) : spot(r, (i) => wallc(i)));
      if (r.ped) put(pk(['ar', 'gr', 'hp']), at(r.ped), 2);
      if (ne > 3) put('bar', spot(r, (i) => far(r.en, 8)(i) && cover(i)) || spot(r, far(r.en, 8)));
    }
    for (let i = ri(1, 2); i--;) put('gr', spot(pk(ord.slice(0, 6))) || spot(r0));
    put('a', spot(r0), 1);
    // secret room: an upgrade cache every second floor, else a chest with armour
    const sr = rooms.find((r) => r.k == 3);
    doors.map((d) => d.o = 1); flood(s0);
    if (floor % 2) { put('chest', spot(sr)); put('ar', spot(sr)); } else put('up', spot(sr));
    opn();
    // hazards from floor 3: lasers across corridors, flame vents in rooms
    if (floor > 2) {
      for (let i = min(3, floor - 2); i-- && las.length;) haz.push(...las.splice(R() * las.length | 0, 1));
      for (const r of ord) if (r.k < 2 && R() < .35) { const s = spot(r, roomy); s && haz.push({ t: 1, ...s, per: rf(2.5, 4), ph: rf(0, 3) }); }
    }
  }
  // ---------- progression check: the exit and every objective must be reachable in order; no jump skips a gate
  const STG = new Int16Array(N);
  const fired = new Set();
  let keys = 0;
  STG.fill(-1);
  for (let it = 0; it < 20; it++) {
    for (const d of doors) d.o = d.lk > 3 ? keys >> d.lk - 3 & 1 : d.lk == 3 ? +fired.has(d.tg) : 0;
    flood(s0);
    for (let i = 0; i < N; i++) if (DS[i] >= 0 && STG[i] < 0) STG[i] = it;
    let chg = 0;
    for (const s of sp) if (s.t != 'e' && DS[cell(s)] >= 0) {
      if (s.t == 'key' && !(keys >> s.n & 1)) { keys |= 1 << s.n; chg = 1; }
      if (s.tg && !fired.has(s.tg)) { fired.add(s.tg); chg = 1; }
    }
    for (const q of trg) if (!fired.has(q.id)) rect(q.x - q.r | 0, q.z - q.r | 0, q.x + q.r + 1 | 0, q.z + q.r + 1 | 0, (i) => { if (!fired.has(q.id) && DS[i] >= 0 && dc(q, i) < q.r) { fired.add(q.id); chg = 1; } });
    if (!chg) break;
  }
  doors.map((d) => d.o = 0);
  for (const s of sp) if ((s.t == 'exit' || s.t == 'cell' || s.t == 'key' || s.t == 'sw' || s.t == 'e' && s.n == 10) && DS[cell(s)] < 0) return 0;
  // jump check: from an edge cell no jump or drop (run 7.2 m/s, jump 7.4 m/s up, a dash) lands in a cell of a later stage
  for (let i = W; i < N - W; i++) if (STG[i] >= 0 && ST.some((s) => F[i + s] < F[i] - .9 || F[i + s] < 90 && F[i + s] > F[i] + .3)) {
    const x = i % W, z = i / W | 0;
    for (let b = -13; b <= 13; b++) for (let a = -13; a <= 13; a++) {
      const j = i + b * W + a, h = F[i] - F[j];
      if (x + a < 1 || x + a > W - 2 || z + b < 1 || z + b > W - 2 || STG[j] <= STG[i] || h < -1.35 || FL[j] & 34) continue;
      const d = hypot(a, b), tt = (7.4 + sqrt(55 + 42 * max(0, h))) / 21;
      if (d > 7.2 * tt + 2.5) continue;
      let ok = 0;
      for (let q = 1; q < d * 2 && !ok; q++) { const k = (z + .5 + b * q / d / 2 | 0) * W + (x + .5 + a * q / d / 2 | 0); ok = F[k] > F[i] + 1.5 || C[k] - max(F[k], min(F[i], F[j])) < 1.8 || DI[k] && doors[DI[k] - 1].lk > 1; }
      if (!ok) return 0;
    }
  }

  // ---------- light wells: void shafts in the rock between the spaces, seen through windows
  nbUpdate();
  for (let t = 0, n = 0; t < 60 && n < 3; t++) {
    const w = ri(3, 8), h = ri(3, 8), x0 = ri(3, W - w - 4), z0 = ri(3, W - h - 4), win = [];
    let ok = 1, lo = 99;
    rect(x0 - 1, z0 - 1, x0 + w + 1, z0 + h + 1, (i, x, z) => {
      const ex = x < x0 || x >= x0 + w, ez = z < z0 || z >= z0 + h, k = i + ST[x < x0 ? 2 : x >= x0 + w ? 0 : z < z0 ? 3 : 1];
      if (F[i] < 90 || !(ex || ez) && nb[i]) ok = 0;
      if (ex != ez && F[k] < C[k] - 2.4 && !RR[k] && !(FL[k] & 41) && STG[k] >= 0 && RM[k] < 255) { win.push([i, k]); lo = min(lo, F[k]); }
    });
    if (!ok || win.length < 2) continue;
    rect(x0, z0, x0 + w, z0 + h, (i) => { F[i] = lo - 30; C[i] = lo + 46; FL[i] = 96; WM[i] = th.w[0]; });
    lamp(x0 + w / 2, lo - 3, z0 + h / 2, 12, 1.3, 2, 0, 1, 1);
    for (const [j, k] of win) if (R() < .7) { F[j] = F[k] + 1.3; C[j] = F[j] + 1.1; FM[j] = CM[j] = SM[j] = TRIM; WM[j] = WM[k]; }
    n++;
  }

  // ---------- start: open sky, at the back of the start room, looking through the opening into the main space
  const so = r0.dr[0], cand = [];
  each(r0, (i) => { if (free(i) && !(FL[i] & 16) && FL[i] & 64) cand.push(i); });
  let best = 0, bi = -1, by = 0;
  for (const i of cand) {
    const p = at(i), yaw = atan2(so.x - p.x, p.z - so.z), dx = sin(yaw), dz = -cos(yaw);
    let l = 0;
    for (; l < 60; l += .5) { const k = cell({ x: p.x + dx * l, z: p.z + dz * l }); if (F[k] >= C[k] - 1.9 || F[k] > p.y + 1.5 || F[k] > 90) break; }
    if (l > best) { best = l; bi = i; by = yaw; }
  }
  if (bi < 0 || best < 15) return 0;
  L.sx = bi % W + .5; L.sz = (bi / W | 0) + .5; L.sy = F[bi]; L.syaw = by;

  // ---------- room lights (63 at most): indoor rooms get ceiling panels or hanging lamps spread over the room; open-sky rooms are lit
  // by the sun (RENDER): a soft sky fill and lamps on the walls for accents. Accent colour in shops, secrets, arenas, exits.
  let shafts = 0, fans = 0;
  for (const r of rooms) {
    const a = r.w * r.h, tall = r.ch > 5.5, acc = r.k == 3 || r.k == 1 || r.k == 5 || r.k == 7, k = acc || r.k > 3 ? 1.15 : pk([.8, 1, 1.15]);
    if (r.sky) {
      lamp(r.cx, r.y + 9, r.cz, min(26, 9 + sqrt(a) * .45), .8, 2, 0, 2, 3).sh = a > 300 && shafts++ < 4 ? 3 : 0;
      const wl = cellsOf(r, (i) => wallc(i));
      for (let n = a > 700 ? 2 : a > 200 ? 1 : 0; n-- && wl.length;) {
        const i = pk(wl), d = ST.findIndex((s) => F[i + s] > 90), o = at(i);
        lamp(o.x + DX[d] * .35, o.y + 2.6, o.z + DZ[d] * .35, 9, 1, 1, d, acc ? 1 : 3, 2);
      }
    } else {
      spread(r, clamp(round(a / 130), 1, 4), [], 6).map((o, j) => {
        const l = lamp(o.x, tall ? o.y + min(r.ch - 1.6, 5.2) : C[cell(o)] - .45, o.z, 7 + min(r.ch, 8) + sqrt(a) * .12, k, tall * 4, 0, sec == 3 ? j % 2 : acc && j % 2, 3);
        l.f = R() < .08 && rf(1, 9); l.sh = !j && tall && shafts++ < 4; l.fan = !j && r.k == 1 && fans++ < 2;
      });
    }
  }
  const eo = sp.find((s) => s.t == 'exit');
  lamp(eo.x, eo.y + 4.5, eo.z, 10, 1.3, 2, 0, 1, 5).sh = 2;
  lights.sort((a, b) => b.p - a.p).splice(63);
  for (const l of lights) l.col = [th.l, th.l2, th.sky, [1, .62, .35]][l.c2 | 0].map((c) => c * l.k * (.9 + R() * .2));
  for (const r of rooms) delete r.O;
  return 1;
}
