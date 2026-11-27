// Debug hooks for the headless tools. This module is not in the release build.
import * as R from './render.js';
import { L, F, C, RR, DI, FL, W, NMAT, THEMES } from './level.js';
import { custom, box } from './mesh.js';
import * as MD from './models.js';
import { m4, trs } from './math.js';

export function debugInit(G) {
  let fr = 0, view = 0;
  const M = m4();
  const D = window.D = {
    ready: 1, R, L, G, MD,
    cam: R.cam,
    // waits for n rendered frames
    frames: (n) => new Promise((ok) => { const e = fr + n; const w = () => fr >= e ? ok() : setTimeout(w, 30); w(); }),
    // ASCII map of the level
    map: () => { let s = ''; for (let z = 0; z < W; z++) { for (let x = 0; x < W; x++) { const i = z * W + x; s += F[i] > 90 ? ' ' : F[i] >= C[i] ? '#' : RR[i] ? '/' : FL[i] & 1 ? '+' : '.'; } s += '\n'; } return s; },
    // camera: position, yaw, pitch
    tp: (x, y, z, yaw = 0, pitch = 0) => Object.assign(R.cam, { x, y, z, yaw, pitch }),
    // Material test room. swatch(): all materials on one wall (5 x 4 panels of 2 m, material 0 at the bottom left).
    // swatch(m): camera near material m. swatch(m, 1): material m on the floor and on a wall, low camera.
    swatch: (m, room) => {
      F.fill(99); C.fill(-99); RR.fill(0); DI.fill(0); FL.fill(0);
      for (let z = 2; z < 24; z++) for (let x = 2; x < 24; x++) { F[z * W + x] = 0; C[z * W + x] = 10; }
      L.th = THEMES[0]; L.rooms = []; L.doors = [];
      L.lights = [{ x: 8, y: 5.5, z: 11.5, r: 16, col: [1, .95, .88], f: 0 }, { x: 3, y: 1.2, z: 9, r: 10, col: [.3, .5, .9], f: 0 }];
      R.setLevel(custom(() => {
        if (room) { box(2, -1, 2, 24, 0, 24, m, 1, 8); box(2, 0, 3, 24, 9, 4, m, 1, 8); }
        else {
          box(2, -1, 2, 24, 0, 24, 0, 1, 8);
          for (let i = 0; i < NMAT; i++) { const x = 2.5 + i % 5 * 2.2, y = .2 + (i / 5 | 0) * 2.2; box(x, y, 3.8, x + 2, y + 2, 4, i); }
        }
      }));
      if (room) D.tp(8, 1.6, 9, .5, -.2);
      else if (m >= 0) D.tp(3.5 + m % 5 * 2.2, 1.2 + (m / 5 | 0) * 2.2, 6.6);
      else D.tp(8, 4.5, 11.2);
      view = view || { kind: 'none' };
    },
    // Model viewer. kind: 'e' enemy, 'w' weapon, 'p' pickup, 'o' other prop. st: state overrides, st.yaw: view angle,
    // st.d: distance, st.anim: 1 = animate with time
    show: (kind, type, st = {}) => { view = { kind, type, st }; if (!L.rooms.length || 1) { D.swatch(-1); D.tp(8, 1.5, 9); } },
    draw: (t) => {
      fr++;
      if (!view) return;
      const s = view.st || {}, c = R.cam, d = s.d || 2.6;
      R.light(c.x + 1, c.y + .5, c.z, 9, .5, .47, .42);
      if (view.kind == 'e') {
        const hy = [.4, .9, 1.2, 1.1, 1.75][view.type];
        c.y = hy + .3; c.pitch = -.1;
        trs(M, MD.ID, c.x, s.fly ? 1 : 0, c.z - d * [.75, 1, .8, 1.3, 2.4][view.type], 0, s.yaw ?? .5, 0);
        MD.enemy(view.type, M, Object.assign({ t, w: s.anim ? t * 6 : 0, a: s.anim ? Math.max(0, 1 - t % 1.5) : 0, h: 0, s: .3, c: [.75, .8, .85] }, s));
      } else if (view.kind == 'w') {
        trs(M, MD.ID, c.x, c.y, c.z, c.pitch, -c.yaw, 0);
        MD.weapon(view.type, M, s.k ?? (s.anim ? Math.max(0, 1 - t % 1 * 4) : 0), s.b ?? (s.anim ? t * 8 : 0), t);
      } else if (view.kind == 'p' || view.kind == 'o') {
        c.y = 1; c.pitch = -.2;
        trs(M, MD.ID, c.x, 0, c.z - (s.d || 1.8), 0, s.yaw ?? .5, 0);
        if (view.kind == 'p') MD.pickup(view.type, M, s.anim ? t : s.t || 0); else MD.prop(view.type, M, s.anim ? t : s.t || 0, s);
      }
    },
  };
}
