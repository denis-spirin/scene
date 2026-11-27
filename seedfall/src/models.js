// Procedural models. Each model is a function that emits instanced primitive parts.
// Convention: a model looks along -z in its own frame. y is up. Units are metres.
import { inst } from './render.js';
import { m4, trs, scl } from './math.js';

const pool = Array.from({ length: 128 }, m4), S = m4();
let pi = 0, PASS = 0, TINT = [1, 1, 1], HURT = 0, Z = 1, N = 1e9;
export const ID = m4();

// Adds one part and returns its frame (position + rotation, no scale) for child parts.
// pr: 0 bevel box, 1 sphere, 2 cylinder (axis y), 3 cone (axis y, tip at +y). All have size 1.
// par: parent frame. tx..tz: offset. rx,ry,rz: rotation (radians). sx..sz: size.
// col: [r,g,b] or 0 for the body tint. mat: material layer. glow: light emission = col * glow.
// em: gain for the emission mask of the material (for example the light strip of the DOOR material).
// Frames come from a ring of 128: a returned frame stays valid for the next 127 P (or J) calls.
// Z scales the model uniformly and N limits the part count (both internal, for the weapon pickups).
export function P(pr, par, tx, ty, tz, rx, ry, rz, sx, sy, sz, col, mat = 12, glow = 0, em = 0) {
  const f = J(par, tx, ty, tz, rx, ry, rz), c = col || TINT;
  scl(S, f, sx * Z, sy * Z, sz * Z);
  if (N-- > 0) inst(pr, S, c[0] + HURT, c[1] + HURT, c[2] + HURT, mat, em, .5, 1, glow + HURT * .3, PASS);
  return f;
}
// joint frame without a part
export const J = (p, x, y, z, a = 0, b = 0, c = 0) => trs(pool[pi++ & 127], p, x * Z, y * Z, z * Z, a, b, c);
// part without rotation
export const B = (r, p, x, y, z, a, b, c, k, m, g, n) => P(r, p, x, y, z, 0, 0, 0, a, b, c, k, m, g, n);

const { sin, cos, abs, max, min, PI, atan2, acos, hypot } = Math, H = PI / 2;
// state for the next parts: render pass (1 = view model), body tint, uniform scale, part limit
export const setup = (pass = 0, tint = W, z = 1, n = 1e9) => { PASS = pass; TINT = tint; Z = z; N = n; };
export const E = [1, .2, .04], O = [1, .42, .08], D = [.3, .3, .33], K = [.1, .1, .11], W = [1, 1, 1], L = [.62, .64, .68],
  C = [.15, .8, 1], R = [1, .12, .05], G = [.2, 1, .3], Y = [1, .75, .1], U = [.3, .5, 1];

// Palette for packed parts: [colour, material, glow].
const PAL = [[0], [D, 13], [K, 13], [W, 7], [W, 17], [D, 6], [E, 19, 5], [O, 19, 3], [L, 13], [C, 19, 2.5], [R, 19, 1.2]];
// Packed static parts. Each part is 10 characters (code c gives the value c - 40, one less above '\'):
// pr + 4 * mirror + 8 * palette, then x y z rx ry rz (value - 43; position * k, rotation * PI / 32), then sx sy sz (value * k).
// The readable tables are in the comments (pr pal mirror x y z rx ry rz sx sy sz). Mirror adds a copy at -x.
export function Q(F, s, k) {
  for (let i = 0; i < s.length;) {
    const r = () => { const c = s.charCodeAt(i++); return c - 40 - (c > 92) }, g = () => r() - 43,
      a = r(), p = PAL[a >> 3], x = g() * k, y = g() * k, z = g() * k, u = g() * PI / 32, v = g() * PI / 32, w = g() * PI / 32,
      sx = r() * k, sy = r() * k, sz = r() * k;
    for (let m = a & 4 ? -1 : 1; m < 2; m += 2) P(a & 3, F, m * x, y, z, u, m * v, m * w, sx, sy, sz, p[0], p[1], p[2]);
  }
}

// Two-segment leg. Hip at (x,y,z) in frame p, foot (ankle) target at (x,fy,fz). a,b: segment lengths.
// k: 1 knee to -z, -1 knee to +z. r: thickness. q: knee ball. Returns the ankle frame, level with p.
function leg(p, x, y, z, fz, fy, a, b, k, r, q) {
  const dz = fz - z, dy = fy - y, d = min(hypot(dz, dy), a + b - .01),
    f = atan2(-dz, -dy) + k * acos((a * a + d * d - b * b) / (2 * a * d)),
    g = k * (PI - acos((a * a + b * b - d * d) / (2 * a * b))),
    h = J(p, x, y, z, f);
  B(0, h, 0, -a / 2, 0, r, a, r * 1.2, 0);
  const n = J(h, 0, -a, 0, -g);
  if (q) B(1, n, 0, 0, 0, r * 1.5, r * 1.5, r * 1.5, D, 13);
  B(2, n, 0, -b / 2, 0, r * .7, b, r * .7, D, 13);
  return J(n, 0, -b, 0, g - f);
}
// glowing sensor eye
const eye = (p, x, y, z, r, g) => B(1, p, x, y, z, r, r, r, E, 19, g);

// muzzle positions in the root frame (enemy) and in the camera frame (weapon)
export const MUZ = [0, [.36, 1.29, -.56], [.1, -.18, -.27], 0, [0, 2.59, -.2], 0, [.36, 1.29, -.56], [.36, 1.29, -.56], [.36, 1.29, -.56], 0, 0, [0, 2.59, -.2], [0, 2.59, -.2], [0, 2.59, -.2], 0];

// Enemy. type: 0 crawler, 1 gunner, 2 drone, 3 brute, 4 boss.
// M: root frame at the feet (drone: at the body centre). e: { t: time s, w: walk phase rad, a: attack 0..1 (1 = just fired),
//   h: hurt flash 0..1, s: random 0..1 for each entity, c: [r,g,b] body tint }
export function enemy(type, M, e) {
  PASS = 0; TINT = e.c; HURT = e.h;
  type = [0, 1, 2, 3, 4, 0, 1, 1, 1, 0, 3, 4, 4, 4, 3][type];   // placeholder looks for types 5..14
  const w = e.w, a = e.a, T = e.t + e.s * 9;
  let b, j, y;
  if (type == 0) {
    // crawler: six-legged welder bug with a torch tail
    y = .25 + cos(w * 2) * .015; j = J(M, 0, y, 0);
    for (let i = 0; i < 6; i++) {
      const s = i & 1 ? 1 : -1, z = (i >> 1) - 1, p = w + ((i + (i >> 1)) & 1) * PI;
      leg(J(j, s * .13, .02, z * .15, 0, s * (sin(p) * .3 - z * .55 - H)), 0, 0, 0, -.27, max(0, cos(p)) * .08 - y, .21, .43, 1, .04);
    }
    b = J(M, 0, y, -a * .12, -a * .4);
    Q(b, /*@crawl
0 1 0  0 0 0  0 0 0  30 12 50
1 0 0  0 5 4  0 0 0  38 20 48
0 3 0  0 14 6  0 0 0  8 4 30
0 1 0  0 2 -27  0 0 0  20 13 14
1 6 0  -6 6 -33  0 0 0  5 5 5
0 7 1  9 2 26  0 0 0  6 4 2
*/'0SSSSSSF4Z)SXWSSSN<X@SbYSSS0,F0SU8SSS<56YMY2SSS---e]UnSSS.,*', .01);
    eye(b, .04, .04, -.34, .09, 4 + a * 6);
    for (const s of [-1, 1]) P(3, b, s * .07, -.03, -.38, -H, s * (-.3 - a * .6), 0, .05, .16, .04, K, 13);
    j = J(b, 0, .12, .2, .6 + sin(T * 1.3) * .15 - a * .6);
    B(0, j, 0, .14, 0, .06, .28, .06, W, 7);
    j = J(j, 0, .28, 0, -1.9 + sin(T * 1.9) * .2 - a * .4);
    B(2, j, 0, .1, 0, .05, .2, .05, D, 13);
    B(3, j, 0, .24, 0, .07, .1, .07, K, 13);
    B(1, j, 0, .3, 0, .05, .05, .05, O, 19, 4 + sin(T * 41) * 2);
  } else if (type == 1) {
    // gunner: reverse-jointed sentry with a heavy arm cannon and a sensor drum
    y = .95 + cos(w * 2) * .025;
    for (const s of [-1, 1]) {
      const p = w + (s > 0) * PI;
      B(0, leg(M, s * .16, y, 0, -sin(p) * .2, max(0, cos(p)) * .1 + .07, .5, .52, -1, .085, 1), 0, -.035, -.06, .14, .07, .3, D, 13);
    }
    b = J(M, 0, y, 0, -.08 + a * .15, 0, sin(w) * .04);
    Q(b, /*@gunb
0 1 0  0 0 0  0 0 0  15 7 11
0 0 0  0 17 0  -3 0 0  21 19 21
0 4 0  0 18 13  0 0 0  17 16 8
2 1 0  -5 31 14  0 0 0  3 13 3
1 1 0  15 21 0  0 0 0  8 8 8
*/'0SSSSSS7/3(SeSPSS=;=HSfaSSS9802NsbSSS+5+1ciSSSS000', .02);
    j = J(b, -.06, .64, -.06, 0, sin(T * .9) * .35);
    Q(j, /*@gunh
2 0 0  0 0 0  0 0 16  22 30 22
2 2 0  7 -2 -10  16 0 0  10 4 10
2 1 0  -10 20 4  0 0 0  1 26 1
*/'*SSSSSd>F>:ZQIdSS2,22IhWSSS)B)', .01);
    B(0, j, 0, .03, -.1, .24, .035, .04, E, 19, 4 + a * 6);
    eye(j, .07, -.02, -.12, .07, 6);
    j = J(b, .36, .38, a * .12);
    Q(j, /*@gunc
0 0 0  0 0 -8  0 0 0  16 18 36
2 1 0  0 -2 -36  16 0 0  9 30 9
2 2 0  10 -3 4  0 0 16  13 5 13
0 7 0  0 10 -10  0 0 0  4 2 20
*/'(SSKSSS8:L2SQ/dSS1F1:^PWSSd5-5aS^ISSS,*<', .01);
    P(2, j, 0, -.02, -.52, H, 0, 0, .1, .03, .1, O, 19, 1 + a * 6);
    j = J(b, -.3, .36, 0, .3 + sin(w) * .3, 0, -.15);
    B(2, j, 0, -.14, 0, .06, .28, .06, D, 13);
    j = J(j, 0, -.28, 0, .9);
    B(0, j, 0, -.1, 0, .07, .2, .07, 0);
    P(3, j, 0, -.24, 0, PI, 0, 0, .06, .1, .04, K, 13);
  } else if (type == 2) {
    // drone: twin-rotor inspection drone with an underslung gun and a dangling tool arm
    b = J(M, 0, sin(T * 2.1) * .06, 0, a * .3 + sin(T * 1.7) * .05, sin(T * .7) * .15, sin(T * 1.3) * .1);
    Q(b, /*@drone
1 0 0  0 0 0  0 0 0  42 36 44
2 1 0  0 0 0  0 0 0  44 6 44
0 4 0  0 14 4  0 0 0  22 6 26
2 2 0  0 0 -17  16 0 0  22 8 22
0 1 1  19 2 4  0 0 0  14 4 8
2 1 0  -12 26 6  0 0 0  1 20 1
*/')SSSSSSRLT2SSSSSST.THSbWSSS>.B:SSBdSS>0>4gUWSSS6,02GnYSSS)<)', .01);
    eye(b, 0, 0, -.2, .13, 5 + a * 6);
    B(1, b, -.12, .36, .06, .03, .03, .03, E, 19, (sin(T * 6) > 0) * 6);
    for (const s of [-1, 1]) {
      j = J(b, s * .26, .02, .04, 0, 0, s * sin(T * 1.3) * .1);
      B(2, j, 0, 0, 0, .18, .1, .18, 0);
      for (let i = 0; i < 2; i++) P(0, j, 0, .065, 0, 0, T * 25 * s + i * H, 0, .3, .012, .04, K, 13);
      B(2, j, 0, -.055, 0, .13, .02, .13, O, 19, 3);
    }
    Q(J(b, .1, -.17, -.05 + a * .06), /*@dgun
0 1 0  0 0 0  0 0 0  8 7 16
2 2 1  2 -1 -14  16 0 0  3 14 3
*/'0SSSSSS0/8>UREdSS+6+', .01);
    j = J(b, -.1, -.15, .08, sin(T * 1.7) * .3, 0, sin(T * 1.1) * .2);
    B(2, j, 0, -.1, 0, .03, .2, .03, D, 13);
    j = J(j, 0, -.2, 0, .6 + sin(T * 2.3) * .3);
    B(2, j, 0, -.08, 0, .025, .16, .025, D, 13);
    for (const s of [-1, 1]) P(0, j, s * .02, -.19, 0, 0, 0, s * .4, .015, .07, .03, K, 13);
  } else if (type == 3) {
    // brute: hunched forge press with a hammer arm and a crusher claw
    y = .82 + cos(w * 2) * .03;
    for (const s of [-1, 1]) {
      const p = w + (s > 0) * PI;
      B(0, leg(M, s * .3, y, .05, .05 - sin(p) * .25, max(0, cos(p)) * .12 + .08, .45, .45, 1, .14, 1), 0, -.04, -.06, .24, .09, .36, D, 13);
    }
    b = J(M, 0, y, 0, -.25 - a * .2, sin(w) * .04, sin(w) * .05);
    Q(b, /*@brute
0 0 0  0 22 -2  0 0 0  43 30 30
0 4 0  0 38 8  5 0 0  36 22 26
0 3 1  23 42 0  0 0 -5  18 7 25
0 1 0  0 20 -16  0 0 0  15 11 10
1 1 0  31 34 -2  0 0 0  13 13 13
*/'(SjQSSSSFFHSz[XSSL>BDk~SSSN:/A0ShCSSS7321svQSSS555', .02);
    Q(J(b, -.2, 1, .28), /*@stack
2 4 0  0 0 0  0 0 0  10 44 10
2 7 0  0 23 0  0 0 0  8 2 8
*/'JSSSSSS2T2cSkSSSS0*0', .01);
    B(0, b, 0, .42, -.43, .24, .05, .02, E, 19, 5 + a * 5);
    j = J(b, .62, .68, -.04, .3 + sin(w) * .1 + a * 1.17);
    B(0, j, 0, -.25, 0, .2, .5, .2, 0);
    j = J(j, 0, -.5, 0, 2.2 - a * 2.47);
    B(2, j, 0, -.25, 0, .14, .5, .14, D, 13);
    B(0, j, 0, -.6, 0, .36, .3, .44, D, 6);
    B(0, j, 0, -.6, -.23, .3, .06, .02, O, 19, 3);
    j = J(b, -.58, .65, 0, .1 - sin(w) * .15, 0, -.15);
    B(0, j, 0, -.22, 0, .18, .45, .18, 0);
    j = J(j, 0, -.45, 0, .8);
    B(2, j, 0, -.2, 0, .12, .4, .12, D, 13);
    for (const s of [-1, 1]) P(3, j, s * .06, -.48, 0, PI, 0, s * (.2 + a * .4), .1, .22, .06, K, 13);
  } else {
    // boss: four-legged foundry overseer with a caged core, a bolt ring and twin rocket pods
    y = 1.7 + cos(w * 2) * .04;
    for (let i = 0; i < 4; i++) {
      const sx = i & 1 ? 1 : -1, sz = i & 2 ? 1 : -1, p = w + ((i & 1) ^ (i >> 1)) * PI;
      B(3, leg(J(M, sx * .45, y, sz * .42, 0, atan2(-sx, -sz) + sx * sin(p) * .25), 0, 0, 0, -.7, max(0, cos(p)) * .25 + .1 - y, .74, 2.16, 1, .28, 1), 0, -.05, 0, .36, .12, .36, D, 13);
    }
    b = J(M, 0, y, 0, a * .05, sin(T * .5) * .05);
    Q(b, /*@boss
0 0 0  0 0 0  0 0 0  38 14 38
0 5 0  0 0 0  0 8 0  38 12 38
0 3 0  0 -8 0  0 0 0  30 3 30
0 1 1  21 9 -3  0 0 0  5 5 8
2 4 1  9 22 14  0 0 0  5 36 5
2 7 1  9 41 14  0 0 0  4 1 4
*/'(SSSSSSN6NPSSSS[SN4N@SKSSSSF+F4i]PSSS--0N]jbSSS-L-g]}bSSS,),', .04);
    j = J(b, 0, .4, .1, 0, T * .3);
    Q(j, /*@core
2 5 0  0 1 0  0 0 0  33 3 33
2 1 1  7 11 7  0 0 0  3 20 3
2 1 1  7 11 -7  0 0 0  3 20 3
3 1 0  0 23 0  0 0 0  13 3 13
*/'RSTSSSSI+I6Z_ZSSS+<+6Z_LSSS+<+3SkSSSS5+5', .04);
    B(1, j, 0, .45, 0, .6, .6, .6, O, 19, .7 + sin(T * 3) * .25 + a * 3);
    for (let i = 0; i < 8; i++) B(1, j, cos(i * PI / 4 + T) * .6, .14, sin(i * PI / 4 + T) * .6, .1, .1, .1, R, 19, 2 + a * 6);
    for (const s of [-1, 1]) Q(J(b, s * 1, .55, -.1 + a * .15, -.1), /*@pod
0 0 0  0 0 0  0 0 0  18 20 30
1 7 1  4 4 -15  0 0 0  5 5 3
1 7 1  4 -4 -15  0 0 0  5 5 3
*/'(SSSSSS:<FfWWDSSS--+fWODSSS--+', .02);
    j = J(b, 0, -.05, -.82, 0, sin(T * .8) * .25);
    Q(j, /*@bhead
0 1 0  0 0 0  0 0 0  30 18 15
1 6 1  8 4 -7  0 0 0  4 4 4
3 2 1  10 -12 -5  32 0 0  5 15 5
*/'0SSSSSSF:7^[WLSSS,,,?^GNtSS-7-', .02);
    eye(j, 0, .02, -.15, .16, 6 + a * 4);
  }
  HURT = 0;
}
