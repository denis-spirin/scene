// Level generator contracts: a floor can always be completed on foot, and a seed always gives the same floor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gen, L, W, F, C, RR, FL, DS, flood } from '../src/level.js';

const cell = (o) => (o.z | 0) * W + (o.x | 0);
const snapshot = () => JSON.stringify([Array.from(F), Array.from(C), Array.from(RR), Array.from(FL), L.sp, L.lights, L.sx, L.sz]);

test('every floor can be completed on foot', () => {
  for (let seed = 1; seed <= 40; seed++) for (let floor = 1; floor <= 12; floor++) {
    const id = `seed ${seed} floor ${floor}`;
    gen(seed * 7717, floor);
    flood(cell({ x: L.sx, z: L.sz }));
    const exit = L.sp.find((s) => s.t == 'exit');
    assert.ok(exit && DS[cell(exit)] >= 0, id + ': exit must be reachable');
    if (L.boss) assert.ok(L.sp.some((s) => s.t == 'e' && s.n == L.boss), id + ': boss floor must have a boss');
    else {
      const need = L.sp.filter((s) => [s.t == 'key', s.t == 'cell', s.t == 'e' && s.n == 10][L.obj]);
      assert.equal(need.length, L.obj ? 3 : 1, id + ': objective items');
      for (const o of need) assert.ok(DS[cell(o)] >= 0, id + ': objective must be reachable');
    }
    for (const r of L.rooms) for (const d of r.dr) for (const c of d.c) assert.ok(DS[c] >= 0, id + ': door must be reachable');
    for (const s of L.sp) assert.ok(F[cell(s)] < C[cell(s)], id + ': ' + s.t + ' must not be in a wall');
    assert.ok(L.lights.length > 0 && L.lights.length <= 63, id + ': light count ' + L.lights.length);
  }
});

test('the same seed gives the same floor, another seed gives another floor', () => {
  gen(1234, 3); const a = snapshot();
  gen(99, 1);
  gen(1234, 3); const b = snapshot();
  gen(1235, 3); const c = snapshot();
  assert.equal(a, b);
  assert.notEqual(a, c);
});
