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
const J = (p, x, y, z, a = 0, b = 0, c = 0) => trs(pool[pi++ & 127], p, x * Z, y * Z, z * Z, a, b, c);
// part without rotation
const B = (r, p, x, y, z, a, b, c, k, m, g, n) => P(r, p, x, y, z, 0, 0, 0, a, b, c, k, m, g, n);

const { sin, cos, abs, max, min, PI, atan2, acos, hypot } = Math, H = PI / 2;
const E = [1, .2, .04], O = [1, .42, .08], D = [.3, .3, .33], K = [.1, .1, .11], W = [1, 1, 1], L = [.62, .64, .68],
  C = [.15, .8, 1], R = [1, .12, .05], G = [.2, 1, .3], Y = [1, .75, .1], U = [.3, .5, 1];

// Palette for packed parts: [colour, material, glow].
const PAL = [[0], [D, 13], [K, 13], [W, 7], [W, 17], [D, 6], [E, 19, 5], [O, 19, 3], [L, 13], [C, 19, 2.5], [R, 19, 1.2]];
// Packed static parts. Each part is 10 characters (code c gives the value c - 40, one less above '\'):
// pr + 4 * mirror + 8 * palette, then x y z rx ry rz (value - 43; position * k, rotation * PI / 32), then sx sy sz (value * k).
// The readable tables are in the comments (pr pal mirror x y z rx ry rz sx sy sz). Mirror adds a copy at -x.
function Q(F, s, k) {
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
export const MUZ = [0, [.36, 1.29, -.56], [.1, -.18, -.27], 0, [0, 2.59, -.2]];
export const WMUZ = [[.136, -.151, -.517], [.107, -.179, -.827], [.117, -.193, -.864], [.147, -.21, -.821]];

// Enemy. type: 0 crawler, 1 gunner, 2 drone, 3 brute, 4 boss.
// M: root frame at the feet (drone: at the body centre). e: { t: time s, w: walk phase rad, a: attack 0..1 (1 = just fired),
//   h: hurt flash 0..1, s: random 0..1 for each entity, c: [r,g,b] body tint }
export function enemy(type, M, e) {
  PASS = 0; TINT = e.c; HURT = e.h;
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

// weapon parts (view model and world pickup). y: type, g: frame, k: recoil, t: time
function gun(y, g, k, t) {
  if (y == 0) {
    Q(J(g, 0, 0, k * .05), /*@pslide
0 0 0  0 3 -3  0 0 0  6 6 22
0 2 0  0 7 -3  0 0 0  3 1 20
0 2 0  0 8 -13  0 0 0  1 2 2
0 2 1  2 8 7  0 0 0  1 2 2
2 2 0  0 3 -15  16 0 0  4 2 4
1 7 1  1 4 8  0 0 0  1 1 1
*/'(SVPSSS..>8SZPSSS+)<8S[FSSS)**<U[ZSSS)**:SVDdSS,*,fTW[SSS)))', .01);
    Q(g, /*@pistol
0 1 0  0 -1 -2  0 0 0  5 3 20
0 2 0  0 -9 6  3 0 0  5 15 7
0 2 0  0 -4 -1  0 0 0  2 3 5
0 2 0  0 5 9  -3 0 0  2 3 2
0 7 1  3 -1 -6  0 0 0  1 1 6
*/'0SRQSSS-+<8SJYVSS-7/8SORSSS*+-8SX]PSS*+*eVRMSSS)).', .01);
  } else if (y == 1) {
    Q(g, /*@shotgun
0 0 0  0 0 4  0 0 0  9 10 24
2 2 1  2 2 -24  16 0 0  5 34 5
0 2 0  0 6 -14  0 0 0  2 1 38
2 3 1  2 2 -38  16 0 0  6 3 6
2 10 0  -5 -1 3  0 0 16  3 1 3
2 10 0  -5 -1 -1  0 0 16  3 1 3
2 10 0  -5 -1 -5  0 0 16  3 1 3
0 5 0  0 -4 24  3 0 0  7 9 16
0 2 0  0 -6 6  0 0 0  2 3 5
*/'(SSWSSS12@>UU;dSS-J-8SYESSS*)NFUU-dSS.+.{NRVSSd+)+{NRRSSd+)+{NRNSSd+)+PSOlVSS/188SMYSSS*+-', .01);
    B(0, g, 0, -.03, -.2 + sin(k * PI) * .07, .08, .05, .15, W, 17);
    for (const s of [-1, 1]) P(2, g, s * .02, .02, -.43, H, 0, 0, .046, .01, .046, O, 19, k * 8);
  } else if (y == 2) {
    Q(g, /*@pulse
0 0 0  0 0 0  0 0 0  8 9 40
0 1 0  0 5 8  0 0 0  4 2 16
2 2 0  0 1 -30  16 0 0  4 26 4
0 1 1  3 1 -32  0 0 0  1 3 18
0 2 0  0 -9 8  3 0 0  4 13 6
2 9 0  0 -8 -4  0 0 0  4 10 4
0 2 0  0 8 2  0 0 0  3 3 14
2 9 0  0 8 -6  16 0 0  2 1 2
*/'(SSSSSS01P0SX[SSS,*8:ST5dSS,B,4VT3SSS)+:8SJ[VSS,5.sSKOSSS,2,8S[USSS++6sS[MdSS*)*', .01);
    B(0, g, -.041, .01, -.02, .005, .06, .3, W, 11, 0, 2);
    for (let i = 0; i < 3; i++) P(2, g, 0, .01, -.22 - i * .06, H, 0, 0, .07, .02, .07, C, 19, 1.5 + sin(t * 6 - i * 2) + k * 4);
    P(3, g, 0, .01, -.44, -H, 0, 0, .05, .05, .05, C, 19, 2 + k * 6);
  } else {
    Q(g, /*@rocket
2 0 0  0 0 -10  16 0 0  13 60 13
2 3 0  0 0 -30  16 0 0  14 6 14
2 3 0  0 0 14  16 0 0  14 3 14
2 2 0  0 0 -40  16 0 0  15 5 15
0 2 0  0 -11 -2  3 0 0  4 12 5
0 2 0  0 -10 -24  3 0 0  4 10 4
0 1 0  -8 7 -15  0 0 0  5 5 8
0 7 0  -8 7 -20  0 0 0  4 4 1
1 7 0  -4 6 -12  0 0 0  1 1 1
1 7 0  -4 6 -9  0 0 0  1 1 1
1 7 0  -4 6 -6  0 0 0  1 1 1
*/'*SSIdSS5e5BSS5dSS6.6BSSbdSS6+6:SS+dSS7-78SHQVSS,4-8SI;VSS,2,0KZDSSS--0aKZ?SSS,,)bOYGSSS)))bOYJSSS)))bOYMSSS)))', .01);
    P(3, g, 0, 0, -.42 + k * .25, -H, 0, 0, .09, .1, .09, O, 19, 3);
  }
}

const WT = [.13, .14, .16];
// placement for each weapon: x, y, z, recoil kick back, recoil pitch
const WP = [[.15, -.18, -.36, .05, .25], [.15, -.2, -.42, .1, .35], [.16, -.2, -.4, .06, .15], [.19, -.21, -.4, .12, .3]];

// View-model weapon. type: 0 pistol, 1 shotgun, 2 pulse rifle, 3 launcher.
// M: camera frame (camera at the origin, looks along -z). k: recoil 0..1 (1 = just fired). b: walk bob phase. t: time.
export function weapon(type, M, k, b, t) {
  PASS = 1; TINT = WT;
  const p = WP[type], g = J(M, p[0] + cos(b) * .008, p[1] + abs(sin(b)) * .012 + k * .02, p[2] + k * p[3], k * p[4], .1);
  Z = 1; gun(type, g, k, t);
  PASS = 0; Z = 1;
}

const PC = { hp: G, ar: U, a1: R, a2: C, a3: O, w1: R, w2: C, w3: O, key: Y };
// Pickup. type: 'hp','ar','a1','a2','a3','w1','w2','w3','key'. M: frame at the floor. t: time.
export function pickup(type, M, t) {
  PASS = 0; TINT = W;
  const c = PC[type], h = J(M, 0, .5 + sin(t * 2) * .06, 0, 0, t * 1.5);
  B(2, M, 0, .01, 0, .6, .01, .6, c, 19, .45);
  if (type == 'hp') B(0, h, 0, 0, 0, .4, .13, .13, c, 19, 1.6), B(0, h, 0, 0, 0, .13, .4, .13, c, 19, 1.6);
  else if (type == 'ar') {
    B(0, h, 0, .06, 0, .36, .24, .08, c, 13, .5);
    P(3, h, 0, -.12, 0, PI, 0, 0, .36, .2, .08, c, 13, .5);
    B(0, h, 0, .02, -.04, .05, .26, .02, c, 19, 4);
    B(0, h, 0, .08, -.04, .2, .05, .02, c, 19, 4);
  } else if (type == 'a1') for (let i = -1; i < 2; i++) B(2, h, i * .1, .03, 0, .07, .2, .07, c, 19, 1), B(2, h, i * .1, -.1, 0, .075, .06, .075, Y, 13);
  else if (type == 'a2') for (const s of [-1, 1]) B(2, h, s * .09, 0, 0, .12, .3, .12, c, 19, 2), B(2, h, s * .09, .17, 0, .15, .05, .15, D, 13), B(2, h, s * .09, -.17, 0, .15, .05, .15, D, 13);
  else if (type == 'a3') for (const s of [-1, 1]) B(2, h, s * .08, 0, 0, .1, .3, .1, D, 6), B(3, h, s * .08, .2, 0, .1, .1, .1, c, 19, 3), B(0, h, s * .08, -.13, 0, .17, .07, .02, K, 13);
  else if (type == 'key') {
    B(0, h, 0, 0, 0, .4, .26, .02, c, 12, .5);
    B(0, h, 0, .07, 0, .4, .05, .03, c, 19, 4);
    B(0, h, -.1, -.04, 0, .09, .07, .03, K, 13);
  } else { Z = 1.6; N = 9; gun(type[1] * 1, J(h, 0, 0, .1, .2), 0, t); Z = 1; N = 1e9; }
}

// Other props. kind: 'bar' barrel, 'exit' exit pad (o.on: 1 = active), 'door' door slab (2 m wide, 2.4 m high)
export function prop(kind, M, t, o) {
  PASS = 0; TINT = W;
  if (kind == 'bar') {
    B(2, M, 0, .55, 0, .68, 1.06, .68, [.75, .2, .08], 17);
    for (const y of [.25, .85]) B(2, M, 0, y, 0, .71, .04, .71, D, 13);
    B(2, M, 0, .55, 0, .69, .16, .69, W, 7);
    B(2, M, 0, 1.08, 0, .6, .04, .6, D, 13);
    B(2, M, .15, 1.12, 0, .06, .06, .06, K, 13);
    B(1, M, -.12, 1.12, .05, .08, .08, .08, O, 19, 2 + sin(t * 6) * 1.5);
  } else if (kind == 'door') {
    B(0, M, 0, 1.2, 0, 2, 2.4, .22, W, 10, 0, 1);
    B(0, M, 0, .1, 0, 2, .2, .24, W, 7);
  } else {
    const on = o && o.on, c = on ? G : R;
    B(2, M, 0, .06, 0, 1.8, .12, 1.8, D, 6);
    B(2, M, 0, .125, 0, 1.5, .02, 1.5, c, 19, on ? 1.5 + sin(t * 4) * .5 : .3);
    B(2, M, 0, .14, 0, 1.1, .02, 1.1, D, 6);
    for (let i = 0; i < 3; i++) {
      const u = i * 2.09 + (on ? t : 0);
      P(0, M, cos(u) * .8, .3, sin(u) * .8, 0, -u, 0, .1, .5, .16, D, 13);
      B(1, M, cos(u) * .8, .6, sin(u) * .8, .1, .1, .1, c, 19, on ? 4 : .5);
    }
    P(1, M, 0, on ? .9 + sin(t * 2) * .1 : .25, 0, 0, t, 0, .2, on ? .5 : .2, .2, c, 19, on ? 5 : .4);
  }
}
