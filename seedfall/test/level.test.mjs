// Level generator contracts: a floor can always be completed on foot, encounters are guarded, and a seed always gives the same floor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gen, L, W, F, C, RR, FL, DS, DI, RM, flood, canStep, fh, ch } from '../src/level.js';

const cell = (o) => (o.z | 0) * W + (o.x | 0);
const snapshot = () => JSON.stringify([Array.from(F), Array.from(C), Array.from(RR), Array.from(FL), L.sp, L.lights, L.pads, L.haz, L.sx, L.sz]);
const WEAPON = { 1: 1, 2: 2, 4: 3, 5: 4, 7: 5 };

// Jump pad arc with the player physics: 4 corner probes (radius .3), step-up .3, height 1.75, gravity 21.
// Returns the floor height where the player lands, or -99 when the arc hits a wall or the ceiling.
function arc(p) {
  let x = p.x, y = p.y + .01, z = p.z, vy = p.vy;
  const r = .3, dt = 1 / 120, hits = (x, y, z) => [[-r, -r], [r, -r], [-r, r], [r, r]].some(([a, b]) => fh(x + a, z + b) > y + .3 || ch(x + a, z + b) < y + 1.75);
  for (let t = 0; t < 4; t += dt) {
    const nx = x + p.vx * dt, nz = z + p.vz * dt;
    if (hits(nx, y, nz)) return -99;
    x = nx; z = nz; vy -= 21 * dt; y += vy * dt;
    const g = Math.max(...[[-r, -r], [r, -r], [-r, r], [r, r]].map(([a, b]) => fh(x + a, z + b)));
    if (vy < 0 && y <= g) return FL[cell({ x, z })] & 34 ? -99 : g;
    if (Math.min(...[[-r, -r], [r, -r], [-r, r], [r, r]].map(([a, b]) => ch(x + a, z + b))) < y + 1.75) return -99;
  }
  return -99;
}

test('every floor can be completed on foot and its encounters are guarded', () => {
  for (let seed = 1; seed <= 40; seed++) for (let floor = 1; floor <= 12; floor++) {
    const id = `seed ${seed} floor ${floor}`;
    gen(seed * 7717, floor);
    // on foot: secret walls closed (canStep refuses them), no pads, pits refused
    flood(cell({ x: L.sx, z: L.sz }));
    const exit = L.sp.find((s) => s.t == 'exit');
    assert.ok(exit && DS[cell(exit)] >= 0, id + ': exit must be reachable');
    if (L.boss) {
      assert.ok(L.sp.some((s) => s.t == 'e' && s.n == L.boss), id + ': boss floor must have a boss');
      const r = L.rooms.find((r) => r.k == 6);
      assert.ok(r && r.pts.length >= 12 && r.pts.every((p) => DS[cell(p)] >= 0), id + ': boss arena spots');
      if (L.boss == 11) for (let i = 0; i < 3; i++) assert.ok(Math.hypot(r.pts[i].x - r.pts[(i + 1) % 3].x, r.pts[i].z - r.pts[(i + 1) % 3].z) > 10, id + ': pylon spots apart');
      if (L.boss == 13) for (let z = -4; z <= 4; z++) for (let x = -4; x <= 4; x++) if (x * x + z * z <= 16) {
        const i = cell({ x: r.cx + x, z: r.cz + z });
        assert.ok(F[i] == r.y && C[i] - F[i] > 5, id + ': clear ring around the core');
      }
    } else {
      const need = L.sp.filter((s) => [s.t == 'key', s.t == 'cell', s.t == 'e' && s.n == 10][L.obj]);
      assert.ok(need.length >= (L.obj ? 3 : 1), id + ': objective items');
      for (const o of need) assert.ok(DS[cell(o)] >= 0, id + ': objective must be reachable');
      // objective items: in an arena or in a room with a fight
      for (const o of need.slice(0, L.obj ? 3 : 1)) {
        const r = L.rooms.find((r) => r.i == RM[cell(o)]);
        assert.ok(r && (r.k == 1 || L.sp.some((s) => s.t == 'e' && s.n != 10 && RM[cell(s)] == r.i)), id + ': objective is guarded');
      }
      assert.ok(L.sp.some((s) => s.t == 'key' || s.t == 'cell') || L.obj == 2);
      if (WEAPON[floor]) assert.ok(L.sp.some((s) => s.t == 'w' && s.n == WEAPON[floor]), id + ': weapon of the floor');
      assert.ok(L.sp.filter((s) => s.t == 'gr').length >= 1, id + ': grenades');
      // arenas: slab doors on every entrance, 12+ spots
      const ar = L.rooms.filter((r) => r.k == 1);
      assert.ok(ar.length >= 1, id + ': arena');
      for (const r of ar) {
        assert.ok(r.pts.length >= 12, id + ': arena spots');
        for (const d of r.dr) assert.ok(L.doors.includes(d) && DI[d.c[0]], id + ': arena entrances are slab doors');
      }
      // shop: 3 pedestals in a quiet room
      if (floor > 1) {
        const sh = L.rooms.find((r) => r.k == 2), ped = L.sp.filter((s) => s.t == 'shop');
        assert.ok(sh && ped.map((s) => s.n).join() == '0,1,2' && ped.every((s) => RM[cell(s)] == sh.i), id + ': shop');
        assert.ok(!L.sp.some((s) => s.t == 'e' && RM[cell(s)] == sh.i), id + ': the shop is safe');
      }
      // secret room: only through its secret wall
      const sr = L.rooms.find((r) => r.k == 3), sd = L.doors.filter((d) => d.lk == 2);
      assert.ok(sr && sd.length == 1, id + ': secret room and wall');
      const loot = L.sp.filter((s) => RM[cell(s)] == sr.i);
      assert.ok(loot.length && loot.every((s) => DS[cell(s)] < 0), id + ': secret room is closed');
      sd[0].o = 1; flood(cell({ x: L.sx, z: L.sz })); sd[0].o = 0;
      assert.ok(loot.every((s) => DS[cell(s)] >= 0), id + ': secret room opens');
      flood(cell({ x: L.sx, z: L.sz }));
      // start room is calm
      assert.ok(!L.sp.some((s) => s.t == 'e' && RM[cell(s)] == L.rooms[0].i), id + ': calm start');
    }
    for (const r of L.rooms) for (const d of r.dr) for (const c of d.c) assert.ok(DS[c] >= 0 || d.lk == 2 || r.k == 3, id + ': door must be reachable');
    for (const s of L.sp) {
      const i = cell(s);
      assert.ok(F[i] < C[i] - 1.9 && !(FL[i] & 34) && !RR[i] && Math.abs(F[i] - s.y) < .01, id + ': ' + s.t + ' must not be in a wall, pit, sludge or on stairs');
    }
    // big enemies (hives) stand on their neighbour cells too: no wall or block next to them
    for (const s of L.sp.filter((s) => s.t == 'e' && s.n == 10)) for (const d of [1, -1, W, -W, W + 1, W - 1, 1 - W, -1 - W]) assert.ok(F[cell(s) + d] < s.y + .4, id + ': hive next to a wall');
    for (const p of L.pads) {
      const g = arc(p);
      assert.ok(g >= p.y + 2, id + ': pad lands on a high walkable floor (' + g + ')');
    }
    for (const h of L.haz) assert.ok(F[cell(h)] < C[cell(h)], id + ': hazard in the open');
    assert.ok(L.lights.length > 0 && L.lights.length <= 63, id + ': light count ' + L.lights.length);
    assert.ok(L.lights.filter((l) => l.fan).length <= 2, id + ': fans');
    for (const l of L.lights) assert.ok(F[cell(l)] < C[cell(l)], id + ': light in the open');
    // a vista: open sky somewhere on the floor
    assert.ok(FL.some((f) => f & 64), id + ': open sky');
  }
});

// walk with the player physics from the centre of cell i to the centre of its neighbour j (probes at +-.3, step-up .3)
function walk(i, j) {
  let x = i % W + .5, z = (i / W | 0) + .5;
  const dx = (j % W - i % W) / 40, dz = ((j / W | 0) - (i / W | 0)) / 40, g = (x, z) => Math.max(fh(x - .3, z - .3), fh(x + .3, z - .3), fh(x - .3, z + .3), fh(x + .3, z + .3));
  for (let k = 0; k < 40; k++) {
    const y = g(x, z);
    if (g(x + dx, z + dz) > y + .3) return 0;
    x += dx; z += dz;
  }
  return 1;
}

test('the physics can walk every stair and trench step that path finding uses', () => {
  for (let seed = 1; seed <= 40; seed++) for (const floor of [1, 2, 4, 5, 7, 8, 10, 11]) {
    gen(seed * 7717, floor);
    for (let i = W; i < W * W - W; i++) if (RR[i] || FL[i] & 128) for (let d = 0; d < 4; d++) {
      const j = i + [1, W, -1, -W][d];
      if (canStep(i, d)) assert.ok(walk(i, j) && walk(j, i), `seed ${seed} floor ${floor}: step ${i % W},${i / W | 0} dir ${d}`);
    }
  }
});

// from cell j, can the physics walk (or drop) back to a cell that path finding reaches?
function escape(j) {
  const seen = new Set([j]), q = [j];
  while (q.length && seen.size < 200) {
    const i = q.shift();
    if (DS[i] >= 0) return 1;
    for (const d of [1, W, -1, -W]) if (!seen.has(i + d) && F[i + d] < C[i + d] - 1.9 && walk(i, i + d)) { seen.add(i + d); q.push(i + d); }
  }
  return 0;
}

test('no traps: every cell the physics can walk into from a reachable cell is reachable for path finding', () => {
  for (let seed = 1; seed <= 40; seed++) for (const floor of [1, 2, 4, 5, 7, 8, 10, 11]) {
    gen(seed * 7717, floor);
    flood(cell({ x: L.sx, z: L.sz }));
    for (let i = W; i < W * W - W; i++) if (DS[i] >= 0) for (const d of [1, W, -1, -W]) {
      const j = i + d;
      if (DS[j] < 0 && F[j] < C[j] - 1.9 && !(FL[j] & 34) && walk(i, j)) assert.ok(escape(j), `seed ${seed} floor ${floor}: trap at ${j % W},${j / W | 0}`);
    }
  }
});

test('path finding refuses pits and closed secret walls', () => {
  gen(5 * 7717, 2);
  let pits = 0, walls = 0;
  for (let i = W; i < W * W - W; i++) for (let d = 0; d < 4; d++) {
    const j = i + [1, W, -1, -W][d];
    if (FL[j] & 32 && canStep(i, d)) pits++;
    if (DI[j] && L.doors[DI[j] - 1].lk == 2 && canStep(i, d)) walls++;
  }
  assert.equal(pits, 0);
  assert.equal(walls, 0);
});

test('the same seed gives the same floor, another seed gives another floor', () => {
  gen(1234, 3); const a = snapshot();
  gen(99, 1);
  gen(1234, 3); const b = snapshot();
  gen(1235, 3); const c = snapshot();
  assert.equal(a, b);
  assert.notEqual(a, c);
});
