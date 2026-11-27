// Procedural models. Each model is a function that emits instanced primitive parts.
// Convention: a model looks along -z in its own frame. y is up. Units are metres.
import { inst } from './render.js';
import { m4, trs, scl } from './math.js';

const pool = Array.from({ length: 64 }, m4), S = m4();
let pi = 0, PASS = 0, TINT = [1, 1, 1], HURT = 0;
export const ID = m4();

// Adds one part and returns its frame (position + rotation, no scale) for child parts.
// pr: 0 bevel box, 1 sphere, 2 cylinder (axis y), 3 cone (axis y, tip at +y). All have size 1.
// par: parent frame. tx..tz: offset. rx,ry,rz: rotation (radians). sx..sz: size.
// col: [r,g,b] or 0 for the body tint. mat: material layer. glow: light emission = col * glow.
// em: gain for the emission mask of the material (for example the light strip of the DOOR material).
export function P(pr, par, tx, ty, tz, rx, ry, rz, sx, sy, sz, col, mat = 12, glow = 0, em = 0) {
  const f = pool[pi++ & 63], c = col || TINT;
  trs(f, par, tx, ty, tz, rx, ry, rz); scl(S, f, sx, sy, sz);
  inst(pr, S, c[0] + HURT, c[1] + HURT, c[2] + HURT, mat, em, .5, 1, glow + HURT * .3, PASS);
  return f;
}

const { sin, cos, abs, max, min, PI } = Math;
const RED = [1, .15, .05], DARK = [.25, .25, .28];

// Enemy. type: 0 crawler, 1 gunner, 2 drone, 3 brute, 4 boss.
// M: root frame at the feet. e: { t: time s, w: walk phase rad, a: attack 0..1 (1 = just fired),
//   h: hurt flash 0..1, s: random 0..1 for each entity, c: [r,g,b] body tint }
export function enemy(type, M, e) {
  PASS = 0; TINT = e.c; HURT = e.h;
  const w = e.w, a = e.a;
  if (type == 0) {
    const b = P(0, M, 0, .38 + sin(w * 2) * .02, 0, a * -.5, 0, 0, .55, .22, .8, 0);
    P(1, b, 0, .05, -.42, 0, 0, 0, .3, .24, .3, 0);
    P(1, b, .09, .08, -.55, 0, 0, 0, .07, .07, .07, RED, 19, 6);
    P(1, b, -.09, .08, -.55, 0, 0, 0, .07, .07, .07, RED, 19, 6);
    for (let i = 0; i < 4; i++) {
      const sx = i & 1 ? 1 : -1, z = i < 2 ? -.25 : .25, ph = sin(w + (i == 0 || i == 3 ? 0 : PI));
      const l = P(2, b, sx * .3, 0, z, ph * .5, 0, sx * -1.1, .07, .4, .07, DARK, 13);
      P(2, l, 0, -.2, 0, 0, 0, sx * 1.9, .05, .45, .05, DARK, 13);
    }
  } else {
    const h = [0, 1.8, 1, 2.2, 3.5][type];
    P(0, M, 0, h / 2, 0, 0, 0, 0, h * .4, h, h * .3, 0);
    P(1, M, 0, h * .85, -h * .16, 0, 0, 0, .12, .12, .12, RED, 19, 6);
  }
  HURT = 0;
}

// View-model weapon. type: 0 pistol, 1 shotgun, 2 pulse rifle, 3 launcher.
// M: camera frame (camera at the origin, looks along -z). k: recoil 0..1 (1 = just fired). b: walk bob phase. t: time.
export function weapon(type, M, k, b, t) {
  PASS = 1; TINT = [1, 1, 1];
  const g = P(0, M, .22 + cos(b) * .008, -.2 + abs(sin(b)) * .01 + k * .02, -.45 + k * .09, k * .25, 0, 0, .05, .08, .34, DARK, 13);
  P(0, g, 0, -.1, .12, .3, 0, 0, .045, .14, .06, DARK, 13);
  P(2, g, 0, .01, -.2, PI / 2, 0, 0, .03, .1, .03, [.5, .5, .55], 13);
  PASS = 0;
}

// Pickup. type: 'hp','ar','a1','a2','a3','w1','w2','w3','key'. M: frame at the floor. t: time.
export function pickup(type, M, t) {
  PASS = 0; TINT = [1, 1, 1];
  P(0, M, 0, .45 + sin(t * 2) * .06, 0, 0, t, 0, .3, .3, .3, type == 'hp' ? [.2, 1, .3] : type == 'key' ? [1, .8, .1] : [.3, .6, 1], 19, 1.5);
}

// Other props. kind: 'bar' barrel, 'exit' exit pad (o.on: 1 = active), 'door' door slab (2 m wide, 2.4 m high)
export function prop(kind, M, t, o) {
  PASS = 0; TINT = [1, 1, 1];
  if (kind == 'bar') P(2, M, 0, .55, 0, 0, 0, 0, .7, 1.1, .7, [.8, .25, .1], 17);
  else if (kind == 'door') P(0, M, 0, 1.2, 0, 0, 0, 0, 2, 2.4, .22, [1, 1, 1], 10, 0, 1);
  else { const c = o && o.on ? [.2, 1, .5] : [1, .2, .1]; P(2, M, 0, .05, 0, 0, 0, 0, 1.6, .1, 1.6, DARK, 6); P(2, M, 0, .11, 0, 0, 0, 0, 1.2, .02, 1.2, c, 19, 3); }
}

// Muzzle positions: enemies in the root frame, weapons in the camera frame
export const MUZ = [0, [.2, 1.3, -.5], [0, 0, -.4], 0, [0, 2.2, -1.4]];
export const WMUZ = [[.22, -.19, -.7], [.22, -.19, -.8], [.22, -.19, -.8], [.22, -.19, -.9]];
