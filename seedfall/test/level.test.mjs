// Level generator contracts: every floor can be completed in the right order, encounters are guarded, a seed always gives the
// same floor, and the design goals (open spaces, yards, varied master plans, gates) are measured so that they cannot regress.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gen, L, W, N, F, C, RR, FL, DS, DI, RM, flood, canStep, fh, ch, PLANS } from '../src/level.js';

const cell = (o) => (o.z | 0) * W + (o.x | 0);
const snapshot = () => JSON.stringify([Array.from(F), Array.from(C), Array.from(RR), Array.from(FL), L.sp, L.lights, L.pads, L.haz, L.trg, L.sx, L.sz]);
const WEAPON = { 1: 1, 2: 2, 4: 3, 5: 4, 7: 5 };
const SEEDS = 40, FLOORS = 12, ST = [1, W, -1, -W];
const walkable = (i) => F[i] < C[i] - 1.9 && !(FL[i] & 34) && F[i] < 90;

// Progression with the rules of the core: start with no keys and no triggers; repeat: flood with the doors that are open now
// (key doors with their key, sealed doors whose trigger fired; secret walls stay closed), take the keys and fire the triggers of
// the pickups and switches in reach and of the zones in reach. Returns the stage of every cell (-1 never) and the final state.
function progress() {
  const stage = new Int16Array(N).fill(-1), fired = new Set(), s0 = cell({ x: L.sx, z: L.sz });
  let keys = 0;
  const doorsNow = () => { for (const d of L.doors) d.o = d.lk > 3 ? keys >> d.lk - 3 & 1 : d.lk == 3 ? +fired.has(d.tg) : 0; };
  for (let it = 0; it < 30; it++) {
    doorsNow();
    flood(s0);
    for (let i = 0; i < N; i++) if (DS[i] >= 0 && stage[i] < 0) stage[i] = it;
    let chg = 0;
    for (const s of L.sp) if (s.t != 'e' && DS[cell(s)] >= 0) {
      if (s.t == 'key' && !(keys >> s.n & 1)) { keys |= 1 << s.n; chg = 1; }
      if (s.tg && !fired.has(s.tg)) { fired.add(s.tg); chg = 1; }
    }
    for (const q of L.trg) if (!fired.has(q.id)) for (let i = 0; i < N; i++) if (DS[i] >= 0 && Math.hypot(i % W + .5 - q.x, (i / W | 0) + .5 - q.z) < q.r) { fired.add(q.id); chg = 1; break; }
    if (!chg) break;
  }
  return { stage, fired, keys, s0, doorsNow };
}

// share of the walkable floor that lies in a space at least 10 m wide: a disc of 10 m diameter that holds the cell fits between
// the walls (rock; pits, blocks and pillars are part of a space)
function wideShare(reach) {
  const R2 = 25, off = [];
  for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) if (a * a + b * b < R2) off.push([a, b]);
  const ctr = new Uint8Array(N);
  for (let z = 5; z < W - 5; z++) for (let x = 5; x < W - 5; x++) { const i = z * W + x; if (F[i] < 90 && off.every(([a, b]) => F[i + b * W + a] < 90)) ctr[i] = 1; }
  let n = 0, w = 0;
  for (let z = 5; z < W - 5; z++) for (let x = 5; x < W - 5; x++) {
    const i = z * W + x;
    if (!reach(i) || !walkable(i)) continue;
    n++;
    if (off.some(([a, b]) => ctr[i + b * W + a])) w++;
  }
  return w / n;
}

// largest open-sky yard: connected walkable open-sky cells, the shorter side of its bounds
function yard() {
  const seen = new Uint8Array(N);
  let best = 0;
  for (let i = 0; i < N; i++) if (!seen[i] && FL[i] & 64 && walkable(i)) {
    const q = [i]; seen[i] = 1;
    let x0 = W, x1 = 0, z0 = W, z1 = 0;
    for (let h = 0; h < q.length; h++) {
      const c = q[h], x = c % W, z = c / W | 0;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      for (const s of ST) { const j = c + s; if (!seen[j] && FL[j] & 64 && F[j] < C[j] - 1.9 && !(FL[j] & 32) && F[j] < 90) { seen[j] = 1; q.push(j); } }
    }
    if (q.length > 600) best = Math.max(best, Math.min(x1 - x0, z1 - z0) + 1);
  }
  return best;
}

// Jump pad arc with the player physics: 4 corner probes (radius .3), step-up .3, height 1.75, gravity 21.
// Returns the floor height where the player lands, or -99 when the arc hits a wall or the ceiling.
function arc(p) {
  let x = p.x, y = p.y + .01, z = p.z, vy = p.vy;
  const r = .3, dt = 1 / 120, P = [[-r, -r], [r, -r], [-r, r], [r, r]], hits = (x, y, z) => P.some(([a, b]) => fh(x + a, z + b) > y + .3 || ch(x + a, z + b) < y + 1.75);
  for (let t = 0; t < 4; t += dt) {
    const nx = x + p.vx * dt, nz = z + p.vz * dt;
    if (hits(nx, y, nz)) return -99;
    x = nx; z = nz; vy -= 21 * dt; y += vy * dt;
    const g = Math.max(...P.map(([a, b]) => fh(x + a, z + b)));
    if (vy < 0 && y <= g) return FL[cell({ x, z })] & 34 ? -99 : g;
    if (Math.min(...P.map(([a, b]) => ch(x + a, z + b))) < y + 1.75) return -99;
  }
  return -99;
}

const metrics = [];
test('every floor can be completed in order; encounters are guarded; the design goals hold', () => {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const plans = [];
    let yards = 0, gated = 0;
    for (let floor = 1; floor <= FLOORS; floor++) {
      const id = `seed ${seed} floor ${floor}`;
      assert.ok(gen(seed * 7717, floor) >= 0, id + ': generated');
      plans.push(L.plan);
      const P = progress(), { stage } = P, sp = L.sp, enemies = sp.filter((s) => s.t == 'e');
      const exit = sp.find((s) => s.t == 'exit');
      assert.ok(exit && stage[cell(exit)] >= 0, id + ': exit reachable in order');
      // keys: one for each key door, reachable while their own door is closed
      for (const d of L.doors.filter((d) => d.lk > 3)) {
        const k = sp.find((s) => s.t == 'key' && s.n == d.lk - 3);
        assert.ok(k && stage[cell(k)] >= 0, id + ': key ' + (d.lk - 3) + ' exists and is reachable');
        P.doorsNow(); for (const q of L.doors) if (q.lk > 2 && q != d) q.o = 1; d.o = 0;
        flood(P.s0);
        assert.ok(DS[cell(k)] >= 0, id + ': key ' + (d.lk - 3) + ' is not behind its own door');
      }
      // sealed doors: something fires their trigger
      for (const d of L.doors.filter((d) => d.lk == 3)) assert.ok(sp.some((s) => s.t != 'e' && s.tg == d.tg) || L.trg.some((q) => q.id == d.tg), id + ': sealed door has a trigger');
      for (const d of L.doors) d.o = 0;
      // final state: everything that is not secret is open
      P.doorsNow(); flood(P.s0);
      const fin = Int16Array.from(DS);
      for (const d of L.doors) d.o = 0;
      // drops: a cell the player can drop into from a reachable cell is reachable (no trap) and not of a later stage (no skip)
      for (let i = W; i < N - W; i++) if (stage[i] >= 0 && walkable(i) && !RR[i]) for (const s of ST) {
        const j = i + s;
        if (walkable(j) && !RR[j] && F[j] < F[i] - .3 && F[j] > F[i] - 12 && !DI[j]) {
          assert.ok(fin[j] >= 0, id + ': drop into an unreachable cell at ' + j % W + ',' + (j / W | 0));
          assert.ok(stage[j] <= stage[i], id + ': drop skips a gate at ' + j % W + ',' + (j / W | 0));
        }
      }
      // spawns
      for (const s of sp) {
        const i = cell(s);
        assert.ok(F[i] < C[i] - 1.9 && !(FL[i] & 34) && !RR[i] && Math.abs(F[i] - s.y) < .01, id + ': ' + s.t + ' must not be in a wall, pit, sludge or on stairs');
      }
      // dormant enemies sit in sealed rooms: not reachable before their trigger fires, reachable after
      for (const e of enemies.filter((e) => e.tg && !e.tele)) {
        P.doorsNow(); for (const q of L.doors) if (q.lk > 2) q.o = +(q.tg != e.tg);
        flood(P.s0);
        assert.ok(DS[cell(e)] < 0, id + ': dormant enemy in a sealed room');
        assert.ok(fin[cell(e)] >= 0, id + ': dormant enemy room opens');
      }
      for (const d of L.doors) d.o = 0;
      for (const s of sp.filter((s) => s.t == 'e' && s.n == 10)) for (const d of [1, -1, W, -W, W + 1, W - 1, 1 - W, -1 - W]) assert.ok(F[cell(s) + d] < s.y + .4, id + ': hive next to a wall');
      for (const p of L.pads) assert.ok(arc(p) >= p.y + 2, id + ': pad lands on a high walkable floor');
      for (const t of L.tps) {
        const a = cell(t), b = cell({ x: t.tx, z: t.tz });
        assert.ok(walkable(a) && walkable(b) && Math.abs(F[b] - t.ty) < .01 && stage[b] >= 0 && stage[b] <= stage[a], id + ': teleporter lands on reachable floor of the same or an earlier stage');
      }
      for (const h of L.haz) assert.ok(F[cell(h)] < C[cell(h)], id + ': hazard in the open');
      assert.ok(L.lights.length > 0 && L.lights.length <= 63, id + ': light count ' + L.lights.length);
      assert.ok(L.lights.filter((l) => l.fan).length <= 2, id + ': fans');
      for (const l of L.lights) assert.ok(F[cell(l)] < C[cell(l)], id + ': light in the open');
      // start: open sky with room for the fall, a view of at least 15 m of open floor ahead, no enemies in the start room
      const s0 = P.s0;
      assert.ok(FL[s0] & 64 && C[s0] - F[s0] >= 25, id + ': start under the open sky');
      let view = 0;
      for (; view < 60; view += .5) { const k = cell({ x: L.sx + Math.sin(L.syaw) * view, z: L.sz - Math.cos(L.syaw) * view }); if (F[k] >= C[k] - 1.9 || F[k] > L.sy + 1.5) break; }
      assert.ok(view >= 15, id + ': view from the start ' + view);
      assert.ok(!enemies.some((s) => RM[cell(s)] == RM[s0]), id + ': calm start');
      const share = wideShare((i) => fin[i] >= 0), yd = yard();
      if (yd >= 30) yards++;
      const gates = L.doors.filter((d) => d.lk > 3 || d.lk == 3 && sp.some((s) => s.t == 'sw' && s.tg == d.tg)).length;
      metrics.push({ seed, floor, plan: PLANS[L.plan][0], share: +share.toFixed(2), yard: yd, enemies: enemies.length, gates, sets: L.sets.length });
      if (L.boss) {
        assert.ok(enemies.some((s) => s.n == L.boss), id + ': boss floor must have a boss');
        const r = L.rooms.find((r) => r.k == 6);
        assert.ok(r && r.pts.length >= 12 && r.pts.every((p) => fin[cell(p)] >= 0), id + ': boss arena spots');
        if (L.boss == 11) for (let i = 0; i < 3; i++) assert.ok(Math.hypot(r.pts[i].x - r.pts[(i + 1) % 3].x, r.pts[i].z - r.pts[(i + 1) % 3].z) > 10, id + ': pylon spots apart');
        if (L.boss == 13) for (let z = -4; z <= 4; z++) for (let x = -4; x <= 4; x++) if (x * x + z * z <= 16) {
          const i = cell({ x: r.cx + x, z: r.cz + z });
          assert.ok(F[i] == r.y && C[i] - F[i] > 5, id + ': clear ring around the core');
        }
        assert.ok(sp.some((s) => s.t == 'shop' && s.n == 0 && RM[cell(s)] == RM[s0]), id + ': repair pedestal at the start');
        continue;
      }
      // normal floors
      assert.ok(share >= .6, id + ': wide spaces ' + share.toFixed(2));
      if (gates) gated++;
      assert.ok(L.sets.length >= 4, id + ': set pieces ' + L.sets.join(','));
      if (floor > 1) assert.ok(enemies.some((e) => e.tg), id + ': a closet or a teleport ambush');
      if (floor == 1) assert.ok(enemies.every((e) => e.n < 2), id + ': floor 1 has crawlers and gunners only');
      assert.ok(enemies.length >= [16, 20, 0, 28, 32, 0, 40, 44, 0, 55, 60][floor - 1] && enemies.length <= [30, 40, 0, 56, 62, 0, 76, 84, 0, 100, 106][floor - 1], id + ': enemy count ' + enemies.length);
      const need = sp.filter((s) => [0, s.t == 'cell', s.t == 'e' && s.n == 10][L.obj]);
      assert.ok(need.length == (L.obj ? 3 : 0), id + ': objective items');
      for (const o of need) {
        assert.ok(stage[cell(o)] >= 0, id + ': objective reachable');
        const r = L.rooms[RM[cell(o)]];
        assert.ok(r && (r.k == 1 || enemies.some((s) => s.n != 10 && RM[cell(s)] == r.i)), id + ': objective is guarded');
      }
      if (WEAPON[floor]) assert.ok(sp.some((s) => s.t == 'w' && s.n == WEAPON[floor]), id + ': weapon of the floor');
      assert.ok(sp.some((s) => s.t == 'gr'), id + ': grenades');
      // arenas: slab doors on every entrance, spots spread with at least half far from the doors
      const ar = L.rooms.filter((r) => r.k == 1);
      assert.ok(ar.length >= 1, id + ': arena');
      for (const r of ar) {
        assert.ok(r.pts.length >= (r.big ? 16 : 12), id + ': arena spots');
        assert.ok(r.pts.filter((p) => r.dr.every((d) => Math.hypot(d.x - p.x, d.z - p.z) > 8)).length * 2 >= r.pts.length, id + ': arena spots far from the doors');
        for (const d of r.dr) assert.ok(L.doors.includes(d) && DI[d.c[0]], id + ': arena entrances are slab doors');
      }
      if (floor > 1) {
        const sh = L.rooms.find((r) => r.k == 2), ped = sp.filter((s) => s.t == 'shop');
        assert.ok(sh && ped.map((s) => s.n).join() == '0,1,2' && ped.every((s) => RM[cell(s)] == sh.i), id + ': shop');
        assert.ok(!enemies.some((s) => RM[cell(s)] == sh.i), id + ': the shop is safe');
      }
      // secret room: only through its secret wall
      const sr = L.rooms.find((r) => r.k == 3), sd = L.doors.filter((d) => d.lk == 2);
      assert.ok(sr && sd.length == 1, id + ': secret room and wall');
      const loot = sp.filter((s) => RM[cell(s)] == sr.i);
      assert.ok(loot.length && loot.every((s) => fin[cell(s)] < 0), id + ': secret room is closed');
      P.doorsNow(); sd[0].o = 1; flood(P.s0);
      assert.ok(loot.every((s) => DS[cell(s)] >= 0), id + ': secret room opens');
      for (const d of L.doors) d.o = 0;
    }
    assert.ok(new Set(plans).size >= 4 && plans.every((p, i) => !i || p != plans[i - 1]), `seed ${seed}: plans ${plans}`);
    assert.ok(yards >= 9, `seed ${seed}: open-sky yards of 30 m on ${yards} floors`);
    assert.ok(gated >= 8, `seed ${seed}: gates on ${gated} normal floors`);
  }
});

test('metrics', () => {
  const by = {};
  for (const m of metrics) (by[m.floor] = by[m.floor] || []).push(m);
  const avg = (a, k) => (a.reduce((s, m) => s + m[k], 0) / a.length).toFixed(2);
  console.log('floor  share  yard  enemies  gates  sets  plans');
  for (const f in by) {
    const a = by[f], pc = {};
    for (const m of a) pc[m.plan] = (pc[m.plan] || 0) + 1;
    console.log(f.padStart(5), avg(a, 'share').padStart(6), avg(a, 'yard').padStart(5), avg(a, 'enemies').padStart(8), avg(a, 'gates').padStart(6), avg(a, 'sets').padStart(5), ' ' + Object.entries(pc).map(([k, v]) => k + ':' + v).join(' '));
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

test('the physics can walk every stair step that path finding uses', () => {
  for (let seed = 1; seed <= SEEDS; seed++) for (const floor of [1, 2, 4, 5, 7, 8, 10, 11]) {
    gen(seed * 7717, floor);
    for (const d of L.doors) d.o = 1;   // doors open when the player comes near
    for (let i = W; i < N - W; i++) if (RR[i] || FL[i] & 128) for (let d = 0; d < 4; d++) {
      const j = i + ST[d];
      if (canStep(i, d)) assert.ok(walk(i, j) && walk(j, i), `seed ${seed} floor ${floor}: step ${i % W},${i / W | 0} dir ${d}`);
    }
    for (const d of L.doors) d.o = 0;
  }
});

// from cell j, can the physics walk (or drop) back to a cell that path finding reaches?
function escape(j) {
  const seen = new Set([j]), q = [j];
  while (q.length && seen.size < 300) {
    const i = q.shift();
    if (DS[i] >= 0) return 1;
    for (const d of ST) if (!seen.has(i + d) && F[i + d] < C[i + d] - 1.9 && walk(i, i + d)) { seen.add(i + d); q.push(i + d); }
  }
  return 0;
}

test('no traps: every cell the physics can walk into from a reachable cell leads back', () => {
  for (let seed = 1; seed <= SEEDS; seed++) for (const floor of [1, 2, 4, 5, 7, 8, 10, 11]) {
    gen(seed * 7717, floor);
    for (const d of L.doors) d.o = d.lk == 2 ? 0 : 1;
    flood(cell({ x: L.sx, z: L.sz }));
    for (let i = W; i < N - W; i++) if (DS[i] >= 0) for (const d of ST) {
      const j = i + d;
      if (DS[j] < 0 && F[j] < C[j] - 1.9 && !(FL[j] & 34) && !DI[j] && walk(i, j)) assert.ok(escape(j), `seed ${seed} floor ${floor}: trap at ${j % W},${j / W | 0}`);
    }
    for (const d of L.doors) d.o = 0;
  }
});

test('path finding refuses pits and closed doors with lk > 1', () => {
  gen(5 * 7717, 2);
  let bad = 0;
  for (let i = W; i < N - W; i++) for (let d = 0; d < 4; d++) {
    const j = i + ST[d];
    if (FL[j] & 32 && canStep(i, d)) bad++;
    if (DI[j] && L.doors[DI[j] - 1].lk > 1 && canStep(i, d)) bad++;
  }
  assert.equal(bad, 0);
});

test('the same seed gives the same floor, another seed gives another floor', () => {
  gen(1234, 3); const a = snapshot();
  gen(99, 1);
  gen(1234, 3); const b = snapshot();
  gen(1235, 3); const c = snapshot();
  assert.equal(a, b);
  assert.notEqual(a, c);
});
