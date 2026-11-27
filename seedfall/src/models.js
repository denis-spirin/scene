// Procedural models. Each model is a function that emits instanced primitive parts.
// Convention: a model looks along -z in its own frame. y is up. Units are metres.
import { inst, cam } from './render.js';
import { m4, trs, scl } from './math.js';

const pool = Array.from({ length: 256 }, m4), S = m4();
let pi = 0, PASS = 0, TINT = [1, 1, 1], HURT = 0, Z = 1, N = 1e9, CL = 0, cn = 0, TT = 0, ST = 1, EL, SIG;
export const ID = m4();

// Adds one part and returns its frame (position + rotation, no scale) for child parts.
// pr: 0 bevel box, 1 sphere, 2 cylinder (axis y), 3 cone (axis y, tip at +y). All have size 1.
// par: parent frame. tx..tz: offset. rx,ry,rz: rotation (radians). sx..sz: size.
// col: [r,g,b] or 0 for the body tint. mat: material layer. glow: light emission = col * glow.
// em: gain for the emission mask of the material (for example the light strip of the DOOR material).
// Frames come from a ring of 256: a returned frame stays valid for the next 255 P (or J) calls.
// Z scales the model uniformly and N limits the part count (both internal, for the weapon pickups).
// CL (enemy cloak 0..1): the parts fade to black; above .4 three of four parts vanish, the rest shrink to dark glass with a flicker.
export function P(pr, par, tx, ty, tz, rx, ry, rz, sx, sy, sz, col, mat = 12, glow = 0, em = 0) {
  const f = J(par, tx, ty, tz, rx, ry, rz);
  let c = col || TINT;
  if (CL > .4) { if (++cn % 4) return f; c = [.01, .015, .03]; mat = 19; glow = (sin(cn * 7 + TT * 31) > .85) * 4; sx *= .35; sy *= .35; sz *= .35; }
  else if (CL) { c = c.map((v) => v * (1 - CL * 2)); glow *= 1 - CL * 2; }
  scl(S, f, sx * Z, sy * Z, sz * Z);
  if (N-- > 0) inst(pr, S, c[0], c[1], c[2], mat, em, .5, 1, glow + HURT * .6, PASS);
  return f;
}
// joint frame without a part
export const J = (p, x, y, z, a = 0, b = 0, c = 0) => trs(pool[pi++ & 255], p, x * Z, y * Z, z * Z, a, b, c);
// part without rotation
export const B = (r, p, x, y, z, a, b, c, k, m, g, n) => P(r, p, x, y, z, 0, 0, 0, a, b, c, k, m, g, n);

const { sin, cos, abs, max, min, PI, atan2, acos, hypot } = Math, H = PI / 2, TAU = PI * 2;
// state for the next parts: render pass (1 = view model), body tint, uniform scale, part limit
export const setup = (pass = 0, tint = W, z = 1, n = 1e9) => { PASS = pass; TINT = tint; Z = z; N = n; };
export const E = [1, .2, .04], O = [1, .42, .08], D = [.3, .3, .33], K = [.1, .1, .11], W = [1, 1, 1], L = [.62, .64, .68],
  C = [.15, .8, 1], R = [1, .12, .05], G = [.2, 1, .3], Y = [1, .75, .1], U = [.3, .5, 1];
const V = [.7, .25, 1], A = [1, .6, .12], WB = [.7, .85, 1], AC = [.5, 1, .1], MG = [1, .15, .75], RG = [.15, 1, .45];

// Palette for packed parts: [colour, material, glow].
const PAL = [[0], [D, 13], [K, 13], [W, 7], [W, 17], [D, 6], [E, 19, 5], [O, 19, 3], [L, 13], [C, 19, 2.5], [R, 19, 1.2]];
// Enemy palette: 0 armour (tint), 1 gun metal, 2 black metal, 3 trim, 4 rust, 5 greeble, 6 signature glow, 7 dim vent glow,
// 8 light metal, 9 organic (tint), 10 hazard stripes. sig() sets the colour and the strength of 6 and 7.
const EP = [[0], [D, 13], [K, 13], [D, 6], [L, 17], [L, 22], 0, 0, [L, 13], [0, 23], [W, 7]];
const sig = (c, g) => { SIG = c; EP[6] = [c, 19, g]; EP[7] = [c, 19, g * .3]; };
// Packed static parts. Each part is 10 characters (code c gives the value c - 40, one less above '\'):
// pr + 4 * mirror + 8 * palette, then x y z rx ry rz (value - 43; position * k, rotation * PI / 32), then sx sy sz (value * k).
// The readable tables are in the comments (pr pal mirror x y z rx ry rz sx sy sz). Mirror adds a copy at -x.
export function Q(F, s, k, pal = PAL) {
  for (let i = 0; i < s.length;) {
    const r = () => { const c = s.charCodeAt(i++); return c - 40 - (c > 92) }, g = () => r() - 43,
      a = r(), p = pal[a >> 3], x = g() * k, y = g() * k, z = g() * k, u = g() * PI / 32, v = g() * PI / 32, w = g() * PI / 32,
      sx = r() * k, sy = r() * k, sz = r() * k;
    for (let m = a & 4 ? -1 : 1; m < 2; m += 2) P(a & 3, F, m * x, y, z, u, m * v, m * w, sx, sy, sz, p[0], p[1], p[2]);
  }
}
const q = (F, s, k = .01) => Q(F, s, k, EP);

// Two-segment leg. Hip at (x,y,z) in frame p, foot (ankle) target at (x,fy,fz). a,b: segment lengths.
// k: 1 knee to -z, -1 knee to +z. r: thickness. o: 1 knee ball, 2 piston beside the shin, 4 tapered shin.
// The thigh is an armour plate in the body tint. Returns the ankle frame, level with p.
function leg(p, x, y, z, fz, fy, a, b, k, r, o) {
  const dz = fz - z, dy = fy - y, d = min(hypot(dz, dy), a + b - .01),
    f = atan2(-dz, -dy) + k * acos(min(1, (a * a + d * d - b * b) / (2 * a * d))),
    g = k * (PI - acos((a * a + b * b - d * d) / (2 * a * b))),
    h = J(p, x, y, z, f);
  B(0, h, 0, -a / 2, 0, r * 1.5, a + r, r * 1.8, 0);
  const n = J(h, 0, -a, 0, -g);
  if (o & 1) B(1, n, 0, 0, 0, r * 2, r * 2, r * 2, D, 13);
  P(o & 4 ? 3 : 0, n, 0, -b / 2, 0, o & 4 ? PI : 0, 0, 0, r, b, r, D, 13);
  if (o & 2) B(2, n, 0, -b * .45, r * k * 1.1, r * .45, b * .75, r * .45, L, 13);
  // 8: heavy: armoured shin sleeve and a knee plate in the body tint
  if (o & 8) { B(0, n, 0, -b * .4, 0, r * 1.6, b * .5, r * 1.6, D, 13); B(0, n, 0, -r * .2, -k * r, r * 1.3, r * 1.8, r * .7, 0); }
  return J(n, 0, -b, 0, g - f);
}
// Leg from hip (x,z) in the level frame j (at height y above the floor) to the foot at (fx,fz) on the floor + lift fy.
const legTo = (j, x, z, fx, fz, fy, y, a, b, k, r, o) => leg(J(j, x, 0, z, 0, atan2(x - fx, z - fz)), 0, 0, 0, -hypot(fx - x, fz - z), fy - y, a, b, k, r, o);
// Foot path for phase p: the foot is planted for half the cycle and moves back from -s to s at a constant speed
// (2s/PI per radian of p: the body travel), then it lifts (height l) and swings forward. Returns [z, y].
const gait = (p, s, l) => {
  const u = (p / TAU % 1 + 1) % 1, v = u * 2 - 1;
  return u < .5 ? [s * (4 * u - 1), 0] : [s * cos(PI * v), l * sin(PI * v)];
};
// Head that turns to the camera (the player): yaw limit m, pitch limit m/2; asleep (e.st == 0): a slow scan.
function head(p, x, y, z, m) {
  const h = J(p, x, y, z), dx = cam.x - h[12], dy = cam.y - h[13], dz = cam.z - h[14],
    a = h[0] * dx + h[1] * dy + h[2] * dz, b = h[4] * dx + h[5] * dy + h[6] * dz, c = h[8] * dx + h[9] * dy + h[10] * dz,
    lim = (v, l) => max(-l, min(l, v));
  return ST ? J(h, 0, 0, 0, lim(atan2(b, hypot(a, c)), m / 2), lim(atan2(-a, -c), m)) : J(h, 0, 0, 0, -.2, sin(TT * .4) * m * .7);
}
// Elite mark (e.el): a turning crown of 5 glowing spikes (radius r) in the affix colour.
function crown(p, y, r) {
  if (EL) for (let i = 0; i < 5; i++) P(3, J(p, 0, y, 0, 0, i * TAU / 5 + TT), 0, 0, -r, -.45, 0, 0, r * .22, r * .75, r * .22, [0, O, U, Y][EL], 19, 5);
}
// ring of n frames around the y axis of p at height y, turned by angle o
const ring = (p, n, y, o, f) => { for (let i = 0; i < n; i++) f(J(p, 0, y, 0, 0, o + i * TAU / n), i); };

// muzzle positions in the root frame (enemy)
export const MUZ = [0, [.52, 1.4, -.55], [0, -.16, -.31], 0, [0, 2.1, -1.68], 0, [.2, 1.63, -.51], [0, 1.57, -1.44], [0, 1.29, -.43],
  0, 0, [0, 1.53, -1.2], [0, .92, -1.62], [0, 2.9, -.75], 0, [0, .22, -.28], [.5, 1.26, -.36], [.84, 1.53, -1.27], [0, 1.75, -.55]];

// Enemy. M: root frame at the feet (flying types: at the body centre). e: entity, fields (missing = 0):
//   t time s, w walk phase rad, a attack 0..1 (1 = just fired), k telegraph charge 0..1, h hurt flash 0..1, s random 0..1,
//   c body tint, el elite affix, sz size (missing = 1), cl cloak 0..1, sh shield hp, hp/mh health, st awake, sn stun 0..1
export function enemy(type, M, e) {
  const w = e.w || 0, a = e.a || 0, k = e.k || 0, T = (e.t || 0) + (e.s || 0) * 9, hp = e.mh ? max(0, e.hp / e.mh) : 1;
  PASS = 0; TINT = e.c || L; HURT = e.h || 0; Z = e.sz || 1; TT = T; ST = e.st ?? 1; EL = e.el; CL = 0; cn = 0;
  let b, j, h, y, p;
  if (type == 0) {
    // crawler: six-legged welder bug: arched legs, segmented carapace, glowing mandibles and a torch tail
    p = w * 3; y = .27 - k * .11 + abs(sin(p)) * .012;
    j = J(M, 0, y, 0);
    for (let i = 0; i < 6; i++) {
      const s = i & 1 ? 1 : -1, r = (i >> 1) - 1, [fz, fy] = gait(p + ((i + (i >> 1)) & 1) * PI, .1, .07);
      legTo(j, s * .12, r * .13, s * (.4 + k * .06), r * .3 + fz, fy, y, .27, .38, 1, .045, 5);
    }
    b = J(M, 0, y, -a * .12, -a * .35 - k * .1, 0, sin(p) * .04);
    sig(O, 3 + k * 6 + a * 4);
    q(b, /*@crawl
0 1 0  0 -2 0  0 0 0  26 12 52
0 0 0  0 6 -6  -2 0 0  34 9 30
1 1 0  0 4 26  0 0 0  36 26 42
1 0 0  0 10 27  0 0 0  30 16 34
0 0 0  0 10 11  3 0 0  30 8 16
0 7 1  17 3 25  0 0 0  2 4 20
0 2 0  0 2 -31  0 0 0  22 14 16
0 0 0  0 9 -30  -4 0 0  20 4 13
0 0 1  16 4 -4  0 0 -6  6 8 36
1 6 1  6 6 -39  0 0 0  4 4 4
3 2 0  0 15 19  -6 0 0  4 8 4
*/'0SQSSSSB4](SYMQSSJ1F1SWnSSSLBR)S^oSSSF8J(S^_VSSF08eeVmSSS*,<8SU4SSS>68(S]5OSS<,5,dWOSSM.0L^YY,SSS,,,;ScgMSS,0,');
    for (const s of [-1, 1]) q(J(b, s * .07, -.01, -.38, 0, s * (-.25 - k * .5 + a * .5)), /*@mand
3 2 0  0 0 -8  -16 0 0  6 18 5
1 6 0  0 0 -17  0 0 0  4 4 4
*/';SSKCSS.:-YSSBSSS,,,');
    h = J(b, 0, .12, .28, .9 + sin(T * 1.3) * .15 - a * .6 + k * .5);
    q(h, /*@tail1
0 0 0  0 14 0  0 0 0  7 30 8
1 1 0  0 28 0  0 0 0  7 7 7
*/'(SbSSSS/F01SpSSSS///');
    sig(O, 4 + sin(T * 41) * 2 + a * 6);
    q(J(h, 0, .28, 0, -2 + sin(T * 1.9) * .2 - a * .4), /*@tail2
2 1 0  0 10 0  0 0 0  5 22 5
3 2 0  0 25 0  0 0 0  8 10 8
1 6 0  0 32 0  0 0 0  5 5 5
*/'2S^SSSS->-;SmSSSS020YStSSSS---');
    crown(b, .14, .13);
  } else if (type == 1) {
    // gunner: reverse-jointed sentry with a heavy arm cannon, a visor head that tracks the player, exhaust stacks
    p = w * 2; y = .95 + cos(p * 2) * .025;
    for (const s of [-1, 1]) {
      const [fz, fy] = gait(p + (s > 0) * PI, .33, .12);
      q(leg(M, s * .19, y, 0, fz, fy + .08, .5, .52, -1, .1, 3), /*@gfoot
0 1 0  0 -4 -6  0 0 0  19 8 34
0 0 0  0 -2 -24  0 0 0  15 6 10
*/'0SOMSSS;0J(SQ;SSS7.2');
    }
    b = J(M, 0, y, 0, -.06 + a * .12, 0, sin(p) * .04);
    sig(U, 1.6 + k * 2);
    q(b, /*@gunb
0 1 0  0 0 0  0 0 0  22 8 12
1 1 1  10 0 0  0 0 0  7 7 7
2 2 0  0 6 1  0 0 0  9 7 9
0 1 0  0 16 1  0 0 0  24 16 18
0 0 0  0 17 -8  -3 0 0  22 14 4
0 0 0  0 24 -1  0 0 0  24 4 17
0 1 0  0 17 10  0 0 0  18 14 6
2 1 1  6 26 11  0 0 0  4 12 4
2 7 1  6 32 11  0 0 0  4 1 4
0 7 0  0 13 13  0 0 0  12 2 1
0 0 0  -16 24 0  0 0 6  12 9 15
0 0 0  17 25 1  0 0 -6  13 10 16
*/'0SSSSSS>045^SSSSS///:SYTSSS1/10SdTSSS@8:(SeKPSS>6,(SlRSSS@,90Se^SSS:6.6Yn_SSS,4,gYt_SSS,),aSaaSSS4*)(ClSSSY417(emTSSM528', .025);
    h = head(b, 0, .66, -.04, 1);
    q(h, /*@gunh
0 0 0  0 4 0  0 0 0  24 13 22
0 2 0  0 1 -10  0 0 0  20 9 4
0 6 0  0 3 -12  0 0 0  17 3 2
0 0 0  0 10 -2  -3 0 0  16 4 20
2 1 1  13 2 0  0 0 16  6 4 6
0 1 0  0 -4 -4  0 0 0  14 5 12
*/'(SWSSSS@5>8STISSS<1,XSVGSSS9+*(S^QPSS8,<6aUSSSd.,.0SOOSSS6-4');
    crown(h, .16, .13);
    sig(U, 1 + k * 8 + a * 6);
    q(J(b, .52, .5, -.2 + a * .12), /*@gunc
0 1 0  0 0 14  0 0 0  16 18 34
0 0 0  0 10 16  0 0 0  17 4 30
0 0 0  9 0 12  0 0 0  3 16 30
2 2 0  0 -2 -16  16 0 0  9 30 9
2 1 0  0 -2 -6  16 0 0  12 3 12
2 1 0  0 -2 -20  16 0 0  12 3 12
2 8 0  -10 -3 24  0 0 16  13 5 13
0 7 0  0 -10 12  0 0 0  8 1 18
2 6 0  0 -2 -32  16 0 0  10 2 10
*/'0SSbSSS8:J(S^dSSS9,F(]S`SSS+8F:SQCdSS1F12SQMdSS4+42SQ?dSS4+4kIPlSSd5-5aSI`SSS0):ZSQ3dSS2*2');
    h = J(b, -.44, .48, 0, .2 + sin(p) * .25, 0, -.15);
    q(h, /*@garm
0 0 0  0 -12 0  0 0 0  10 26 10
1 1 0  0 0 0  0 0 0  11 11 11
*/'(SGSSSS2B21SSSSSS333');
    q(J(h, 0, -.26, 0, .9), /*@gclaw
2 1 0  0 -10 0  0 0 0  7 20 7
3 2 1  4 -24 0  32 0 3  6 12 4
*/'2SISSSS/</?W;StSV.4,');
  } else if (type == 2) {
    // drone: twin ducted rotors, armoured shell, big eye, underslung twin gun
    b = J(M, 0, sin(T * 2.1) * .05, 0, a * .3 - k * .15 + sin(T * 1.7) * .05, sin(T * .7) * .12, sin(T * 1.3) * .1);
    sig(Y, 4 + k * 6 + a * 4);
    q(b, /*@drone
1 1 0  0 0 0  0 0 0  38 34 40
1 0 0  0 7 2  0 0 0  42 24 44
2 1 0  0 0 0  0 0 0  42 6 42
0 0 0  0 12 -14  -4 0 0  22 6 16
2 2 0  0 0 -17  16 0 0  22 8 22
1 6 0  0 0 -21  0 0 0  14 14 10
0 1 1  20 2 2  0 0 0  16 5 8
0 0 0  0 14 16  6 0 0  3 14 14
2 7 0  0 -16 2  0 0 0  16 1 16
0 1 1  5 -16 -8  0 0 0  4 6 12
2 2 1  5 -16 -21  16 0 0  3 14 3
2 6 1  5 -16 -29  16 0 0  3 2 3
*/'1SSSSSSNJP)SZUSSSR@T2SSSSSSR.R(S`EOSS>.8:SSBdSS>0>YSS>SSS6624hUUSSS8-0(SbdYSS+66cSCUSSS8)84XCKSSS,.4>XC>dSS+6+_XC6dSS+*+');
    for (const s of [-1, 1]) {
      j = J(b, s * .32, .03, .03, 0, 0, s * sin(T * 1.3) * .1);
      q(j, /*@duct
2 0 0  0 0 0  0 0 0  28 10 28
2 2 0  0 6 0  0 0 0  7 3 7
2 7 0  0 -6 0  0 0 0  20 2 20
0 1 0  0 0 -15  0 0 0  6 6 4
*/'*SSSSSSD2D:SYSSSS/+/cSMSSSS<*<0SSDSSS..,');
      q(J(j, 0, 0, 0, 0, T * 25 * s), /*@blade
0 2 0  0 7 0  0 0 0  26 1 4
0 2 0  0 7 0  0 16 0  26 1 4
*/'8SZSSSSB),8SZSSdSB),');
    }
    crown(b, .26, .15);
  } else if (type == 3) {
    // brute: hunched forge press: massive shoulders, small sunken head, hammer arm, crusher claw, hot back vents.
    // k: roar pose before the charge; e.sn: stunned (head and arms drop, the glow fails)
    const sn = e.sn || 0;
    p = w * 1.65; y = .82 + cos(p * 2) * .03 - sn * .1;
    for (const s of [-1, 1]) {
      const [fz, fy] = gait(p + (s > 0) * PI, .4, .14);
      q(leg(M, s * .3, y, .05, fz + .05, fy + .09, .45, .45, 1, .14, 3), /*@bfoot
0 1 0  0 -2 -3  0 0 0  13 5 19
0 0 0  0 -1 -12  0 0 0  10 3 5
*/'0SQPSSS5-;(SRGSSS2+-', .02);
    }
    b = J(M, 0, y, 0, -.3 + k * .4 - a * .15 - sn * .3, sin(p) * .05, sin(p) * .05);
    sig(R, 3 + k * 6 + a * 3 + sin(T * 3) * .5 - sn * 2 * (sin(T * 17) > 0));
    q(b, /*@brute
0 1 0  0 4 0  0 0 0  24 10 16
0 1 0  0 20 0  0 0 0  30 22 24
0 0 0  0 30 8  6 0 0  34 16 22
0 0 0  0 38 14  10 0 0  26 10 16
0 0 0  0 22 -12  -2 0 0  28 18 3
1 0 1  27 34 -1  0 0 0  20 16 22
0 0 1  28 41 0  0 0 -5  20 5 24
0 1 0  0 30 -12  0 0 0  14 10 6
2 1 1  8 32 20  -5 0 0  4 20 4
2 6 1  8 42 21  -5 0 0  4 1 4
0 7 0  0 26 21  4 0 0  14 2 1
0 7 0  0 31 21  4 0 0  14 2 1
0 5 0  0 14 12  0 0 0  20 10 3
*/'0SWSSSS@280ShSSSSF>@(Sr[YSSJ8>(Szb^SSB28(SjGQSSD:+-ovRSSS<8>,p}SSSN<-@0SrGSSS62.6[thNSS,<,_[~iNSS,),aSniWSS6*)aSsiWSS6*)PSb`SSS<2+', .02);
    h = J(head(b, 0, .56, -.3, .6), 0, 0, 0, sn * .5);
    q(h, /*@bruteh
0 0 0  0 2 -2  0 0 0  20 13 18
0 2 0  0 0 -10  0 0 0  17 8 4
0 6 0  0 2 -12  0 0 0  15 2 2
0 0 1  9 -2 -4  0 0 -2  4 10 16
*/'(SUQSSS<5:8SSISSS90,XSUGSSS7**,]QOSSQ,28');
    crown(h, .14, .16);
    j = J(b, .62, .7, -.04, .3 + sin(p) * .1 + a * 1.17 - k * .8, 0, -k * .5 + sn * .3);
    q(j, /*@barm
0 0 0  0 -12 0  0 0 0  11 25 11
1 1 0  0 0 0  0 0 0  10 10 10
0 1 0  0 -12 -6  0 0 0  6 20 2
*/'(SGSSSS3A31SSSSSS2220SGMSSS.<*', .02);
    q(J(j, 0, -.5, 0, 2.2 - a * 2.47 - k * .5), /*@hammer
2 1 0  0 -12 0  0 0 0  7 25 7
2 8 0  0 -14 5  0 0 0  2 20 2
0 1 0  0 -31 0  0 0 0  20 16 24
0 0 0  0 -31 0  0 0 0  15 18 19
0 6 0  0 -31 -12  0 0 0  16 3 1
0 7 1  10 -31 0  0 0 0  1 10 16
*/'2SGSSSS/A/kSEXSSS*<*0S4SSSS<8@(S4SSSS7:;XS4GSSS8+)e^4SSSS)28', .02);
    j = J(b, -.6, .66, 0, .1 - sin(p) * .15 - k * .6, 0, -.15 + k * .5 - sn * .3);
    q(j, /*@barm2
0 0 0  0 -11 0  0 0 0  10 22 10
1 1 0  0 0 0  0 0 0  10 10 10
*/'(SHSSSS2>21SSSSSS222', .02);
    j = J(j, 0, -.45, 0, .8);
    q(j, /*@bfore
2 1 0  0 -10 0  0 0 0  6 20 6
*/'2SISSSS.<.', .02);
    for (const s of [-1, 1]) P(3, j, s * .07, -.48, 0, PI, 0, s * (.2 + a * .4 + k * .4), .11, .26, .07, K, 13);
  } else if (type == 4) {
    // OVERSEER: 20-ton four-legged foundry walker: armoured hull with a skirt, heavy armoured legs on stomp feet, smelter hopper,
    // caged pulsing core with a bolt ring, rocket pods on shoulder mounts, a big tracking eye in a forward head.
    // hp drives the damage: top plates break off below 66 % and 33 %, the core burns brighter.
    y = 2 + cos(w * 2) * .05;
    j = J(M, 0, y, 0);
    TINT = TINT.map((v) => v * .55);
    for (let i = 0; i < 4; i++) {
      const sx = i & 1 ? 1 : -1, sz = i & 2 ? 1 : -1, [fz, fy] = gait(w + ((i & 1) ^ (i >> 1)) * PI, .6, .3);
      q(legTo(j, sx * .8, sz * .55, sx * 1.75, sz * 1.3 + fz, fy, y, 1.4, 2.3, 1, .34, 11), /*@ofoot
2 2 0  0 3 0  0 0 0  14 8 14
2 0 0  0 2 0  0 0 0  24 5 24
0 2 1  7 1 -12  0 4 0  6 4 10
*/':SVSSSS606*SUSSSS@-@<ZTGSWS.,2', .04);
    }
    b = J(M, 0, y, 0, a * .04, sin(T * .5) * .05, sin(w) * .03);
    sig(O, 3);
    q(b, /*@boss
0 1 0  0 -6 0  0 0 0  46 12 42
0 0 0  0 -11 -23  5 0 0  36 20 3
0 0 0  0 -11 23  -5 0 0  36 20 3
0 0 1  25 -11 0  0 0 5  3 20 32
0 0 1  20 -11 -19  5 -8 0  14 20 3
0 0 1  20 -11 19  -5 8 0  14 20 3
0 1 1  22 13 2  0 0 0  12 6 16
0 1 0  0 4 0  0 0 0  42 18 38
0 3 0  0 -1 0  0 0 0  48 3 44
0 0 1  24 1 0  0 0 -3  4 18 36
0 0 0  0 9 -20  -6 0 0  38 8 12
0 0 0  0 9 20  6 0 0  38 8 12
2 1 0  0 13 0  0 0 0  28 4 28
0 0 1  23 7 -15  0 0 -6  14 4 14
0 0 1  23 7 15  0 0 -6  14 4 14
2 1 1  13 22 16  2 0 0  5 24 5
2 7 1  13 34 18  2 0 0  5 1 5
0 10 0  0 -2 -22  0 0 0  30 3 1
*/'0SMSSSSV4R(SH<XSSL<+(SHkNSSL<+,mHSSSX+<H,hH@XKS6<+,hHgN[S6<+4jaUSSS4.80SWSSSSR:N@SRSSSSX+T,lTSSSP,:L(S]?MSSN04(S]hYSSN042SaSSSSD,D,kZDSSM6,6,kZcSSM6,66ajdUSS-@-gavfUSS-)-ySQ=SSSF+)', .04);
    if (hp > .66) q(b, /*@bplate1
0 0 1  13 15 -11  -3 0 -4  18 3 20
*/',acHPSO:+<', .04);
    if (hp > .33) q(b, /*@bplate2
0 0 1  13 15 11  3 0 -4  18 3 20
*/',ac_VSO:+<', .04);
    h = J(b, 0, .55, 0, 0, T * .3);
    sig(O, 1.8 + sin(T * 3) * .5 + (1 - hp) * 3 + a * 3);
    q(h, /*@cage
2 1 0  0 22 0  0 0 0  24 3 24
3 0 0  0 25 0  0 0 0  16 5 16
0 1 0  0 9 -14  0 0 0  2 24 3
0 1 1  12 9 -7  0 -5 0  2 24 3
0 1 1  12 9 7  0 5 0  2 24 3
0 1 0  0 9 14  0 0 0  2 24 3
1 6 0  0 9 0  0 0 0  22 22 22
*/'2SjSSSS@+@+SmSSSS8-80S]ESSS*@+4`]LSNS*@+4`]ZSXS*@+0S]bSSS*@+YS]SSSS>>>', .04);
    sig(R, 2 + a * 6 + k * 4);
    ring(h, 8, .06, T, (f) => q(f, /*@stud
1 6 0  0 0 -33  0 0 0  6 5 6
*/'YSS2SSS.-.', .02));
    for (const s of [-1, 1]) q(J(b, s * .98, .7, .1 + a * .12, -.15 - k * .25), /*@pod
0 0 0  0 0 0  0 0 0  20 22 34
0 2 0  0 0 -17  0 0 0  18 20 2
1 6 1  4 4 -17  0 0 0  6 6 3
1 6 1  4 -4 -17  0 0 0  6 6 3
0 1 0  0 -13 4  0 0 0  10 6 20
*/'(SSSSSS<>J8SSBSSS:<*^WWBSSS..+^WOBSSS..+0SFWSSS2.<', .02);
    sig(R, 3 + k * 6 + a * 4);
    q(head(b, 0, .1, -1.05, .6), /*@bhead
0 0 0  0 0 -6  0 0 0  30 18 22
0 2 0  0 -1 -17  0 0 0  26 14 2
0 0 0  0 9 -10  -4 0 0  32 5 18
0 0 1  16 -2 -6  0 0 -2  4 16 20
1 6 1  10 4 -18  0 0 0  4 4 2
3 1 1  9 -11 -14  30 0 0  5 12 5
1 6 0  0 0 -18  0 0 0  13 13 7
2 2 0  0 0 -17  16 0 0  17 3 17
*/'(SSMSSSF:>8SRBSSSB6*(S]IOSSH-:,dQMSSQ,8<^^WASSS,,*7]HErSS-4-YSSASSS55/:SSBdSS9+9', .035);
  } else if (type == 5) {
    // bomber: skittering mine on stubby legs: hazard band, detonator studs, a red beacon that flashes with k; it swells
    p = w * 3; y = .32 + abs(sin(p)) * .02;
    j = J(M, 0, y, 0);
    for (let i = 0; i < 4; i++) {
      const sx = i & 1 ? 1 : -1, sz = i & 2 ? 1 : -1, [fz, fy] = gait(p + ((i & 1) ^ (i >> 1)) * PI, .1, .07);
      legTo(j, sx * .15, sz * .14, sx * .33, sz * .3 + fz, fy, y, .16, .24, 1, .035, 4);
    }
    const z0 = Z;
    Z *= 1 + k * k * .14;
    b = J(M, 0, y, 0, 0, T * .4, sin(p) * .06);
    sig(R, .5 + k * 9);
    q(b, /*@bomb
1 1 0  0 0 0  0 0 0  50 46 50
1 0 0  0 6 0  0 0 0  46 36 46
1 2 0  0 6 0  0 0 0  3 38 48
1 2 0  0 6 0  0 16 0  3 38 48
2 10 0  0 -2 0  0 0 0  53 9 53
2 2 0  0 21 0  0 0 0  18 6 18
2 1 0  0 -17 0  0 0 0  34 8 34
1 6 0  0 25 0  0 0 0  13 10 13
0 2 0  0 30 0  0 0 0  2 9 18
0 2 0  0 30 0  0 16 0  2 9 18
*/'1SSSSSSZVZ)SYSSSSVLV9SYSSSS+NX9SYSSdS+NX{SQSSSS^1^:SiSSSS:.:2SBSSSSJ0JYSmSSSS5258SrSSSS*1:8SrSSdS*1:');
    ring(b, 6, -.02, 0, (f) => q(f, /*@bstud
3 1 0  0 0 -27  -16 0 0  7 8 7
*/'3SS8CSS/0/'));
    Z = z0;
    crown(b, .3, .16);
  } else if (type == 6) {
    // shieldbearer: broad walker holding a tall shield emitter frame (the AI draws the energy field), shoulder gun.
    // The emitters glow while e.sh > 0 and flicker when the shield is down.
    p = w * 1.5; y = .85 + cos(p * 2) * .02;
    for (const s of [-1, 1]) {
      const [fz, fy] = gait(p + (s > 0) * PI, .44, .12);
      q(leg(M, s * .24, y, .05, fz + .05, fy + .09, .45, .42, 1, .12, 3), /*@sfoot
0 1 0  0 -4 -6  0 0 0  22 9 36
*/'0SOMSSS>1L');
    }
    b = J(M, 0, y, 0, -.05, 0, sin(p) * .03);
    sig(C, e.sh > 0 ? 4 + sin(T * 9) * .5 : 1 + (sin(T * 23) > .6) * 2);
    q(b, /*@shb
0 1 0  0 0 1  0 0 0  26 8 12
0 1 0  0 15 2  0 0 0  28 16 18
0 0 0  0 16 -6  -2 0 0  30 14 4
0 0 1  17 22 1  0 0 -4  12 8 16
1 1 1  15 18 -1  0 0 0  8 8 8
0 5 0  0 17 12  0 0 0  20 14 6
2 6 1  6 17 16  16 0 0  6 3 6
0 0 0  0 25 0  0 0 0  18 4 14
0 0 1  20 15 -9  4 0 0  6 6 18
1 1 1  22 10 -18  0 0 0  6 6 6
0 1 1  25 10 -25  0 0 0  5 5 14
0 2 1  28 5 -32  0 0 0  8 66 9
0 6 1  28 5 -37  0 0 0  2 50 1
0 2 0  0 36 -32  0 0 0  64 6 9
0 2 0  0 -26 -32  0 0 0  64 6 9
2 1 1  28 36 -36  16 0 0  12 6 12
2 1 1  28 -26 -36  16 0 0  12 6 12
1 6 1  28 36 -39  0 0 0  6 6 3
1 6 1  28 -26 -39  0 0 0  6 6 3
0 7 1  0 5 -32  0 0 8  2 76 1
0 7 1  14 5 -32  0 0 8  2 40 1
0 7 1  -14 5 -32  0 0 8  2 40 1
0 0 0  0 39 -32  0 0 0  20 5 11
0 1 0  10 36 0  0 0 0  6 8 6
0 0 0  10 40 -3  0 0 0  8 5 14
2 2 0  10 40 -16  16 0 0  3 14 3
*/'0SSTSSSB040ScUSSSD8:(SdMQSSF6,,ejTSSO4085cfRSSS000PSe`SSS<6._YeddSS.+.(SmSSSS:,6,hcJWSS..:5j^ASSS...4m^:SSS--6<pX3SSS0k1]pX.SSS*Z)8Sx3SSSi.18S93SSSi.16px/dSS4.46p9/dSS4.4^px,SSS..+^p9,SSS..+eSX3SS[*u)ebX3SS[*P)eEX3SS[*P)(S{3SSS<-30^xSSSS.0.(^|PSSS0-6:^|CdSS+6+', .02);
    h = head(b, 0, .58, -.04, .7);
    q(h, /*@shh
1 0 0  0 4 0  0 0 0  22 16 22
0 2 0  0 2 -9  0 0 0  18 7 4
0 6 0  0 3 -11  0 0 0  14 2 2
0 0 0  0 10 0  0 0 0  6 6 20
*/')SWSSSS>8>8SUJSSS:/,XSVHSSS6**(S^SSSS..<');
    P(2, b, .2, .8, -.47, H, 0, 0, .05, .02, .05, SIG, 19, k * 8 + a * 6);
    crown(h, .14, .14);
  } else if (type == 7) {
    // sniper: tripod mast with a long coil barrel (the coils light up one by one with the charge) and a single violet lens
    p = w * 2; y = 1.12 + cos(p * 3) * .01;
    j = J(M, 0, y, 0);
    for (let i = 0; i < 3; i++) {
      const t = PI + i * TAU / 3, sx = -sin(t), sz = -cos(t), [fz, fy] = gait(p + i * TAU / 3, .33, .1);
      q(legTo(j, sx * .1, sz * .1, sx * .58, sz * .58 + fz, fy, y, .55, .85, 1, .06, 7), /*@spad
3 1 0  0 6 0  0 0 0  10 14 10
*/'3SYSSSS262');
    }
    b = J(M, 0, y, 0, 0, 0, sin(p) * .02);
    sig(V, 3 + k * 3);
    q(b, /*@snb
1 1 0  0 0 0  0 0 0  12 10 12
2 0 0  0 2 0  0 0 0  15 5 15
2 2 0  0 12 0  0 0 0  5 22 5
0 0 0  0 10 1  0 0 0  7 10 7
0 5 0  0 12 4  0 0 0  6 12 4
0 7 0  0 6 -4  0 0 0  4 6 1
*/'1SSSSSS424*SUSSSS7-7:S`SSSS->-(S^TSSS/2/PS`WSSS.4,aSYOSSS,.)', .02);
    h = J(b, 0, .47, 0, a * .1);
    q(h, /*@snh
0 0 0  0 0 4  0 0 0  22 18 34
0 1 0  0 -2 8  0 0 0  24 12 30
2 2 0  0 2 -14  16 0 0  16 6 16
1 6 0  0 2 -17  0 0 0  12 12 8
0 1 0  0 0 26  0 0 0  14 14 16
0 0 1  12 4 10  0 0 8  2 16 20
2 2 0  -6 20 12  0 0 0  1 24 1
2 1 0  0 12 -2  16 0 0  6 22 6
*/'(SSWSSS>:J0SQ[SSS@4F:SUEdSS8.8YSUBSSS4400SSnSSS668,`W^SS[*8<:Mh`SSS)@)2S`QdSS.>.');
    crown(h, .14, .14);
    j = J(h, 0, -.02, -.7 + a * .15);
    q(j, /*@barrel
2 2 0  0 0 -5  16 0 0  2 55 2
2 1 0  0 0 14  16 0 0  4 18 4
0 1 0  0 0 -34  0 0 0  5 4 5
*/':SSNdSS*`*2SSbdSS,:,0SS1SSS-,-', .02);
    for (let i = 0; i < 5; i++) P(2, j, 0, 0, .28 - i * .2, H, 0, 0, .09, .05, .09, SIG, 19, .3 + max(0, min(1, k * 5 - i)) * 6);
  } else if (type == 8) {
    // mortar: squat four-legged crab platform with a fat tube that recoils (a) and glows (k), ammo drum on the back
    p = w * 2; y = .45 + cos(p * 2) * .015;
    j = J(M, 0, y, 0);
    for (let i = 0; i < 4; i++) {
      const sx = i & 1 ? 1 : -1, sz = i & 2 ? 1 : -1, [fz, fy] = gait(p + ((i & 1) ^ (i >> 1)) * PI, .33, .1);
      q(legTo(j, sx * .3, sz * .24, sx * .58, sz * .44 + fz, fy, y, .32, .5, 1, .07, 1), /*@mfoot
0 1 0  0 -2 0  0 0 0  12 5 14
*/'0SQSSSS4-6');
    }
    b = J(M, 0, y - a * .08, 0, a * .06);
    sig(A, 2.5);
    q(b, /*@mort
0 1 0  0 0 0  0 0 0  40 12 34
0 0 0  0 7 0  0 0 0  36 3 30
0 0 1  21 -1 0  0 0 -4  3 12 32
0 0 0  0 2 -18  -6 0 0  34 10 3
2 1 0  0 12 13  0 0 16  14 26 14
2 10 0  0 12 13  0 0 16  15 3 15
0 1 1  9 13 -4  0 0 0  3 14 14
1 6 1  10 4 -19  0 0 0  3 3 2
0 7 1  21 -1 -8  0 0 0  1 3 8
*/'0SSSSSSP4J(SZSSSSL+F,iRSSSO+4H(SUAMSSJ2+2S`aSSd6B6{S`aSSd7+74]aOSSS+66^^W@SSS++*eiRKSSS)+0', .02);
    j = J(J(b, 0, .28, -.08, -.55), 0, -a * .18, 0);
    q(j, /*@tube
2 1 0  0 15 0  0 0 0  14 36 14
2 0 0  0 4 0  0 0 0  17 18 17
2 1 0  0 32 0  0 0 0  17 3 17
0 1 0  0 -6 0  0 0 0  15 8 15
*/'2ScSSSS6L6*SWSSSS9:92StSSSS9+90SMSSSS707', .02);
    for (let i = 0; i < 3; i++) P(2, j, 0, .2 + i * .1, 0, 0, 0, 0, .295, .025, .295, SIG, 19, .2 + max(0, min(1, k * 3 - i)) * 5);
    P(2, j, 0, .66, 0, 0, 0, 0, .22, .02, .22, SIG, 19, 1 + k * 6 + a * 8);
    crown(b, .3, .2);
  } else if (type == 9) {
    // stalker: hunched predator on two blade legs with mantis scythe arms; cloak (e.cl) turns it into a shimmer;
    // k: leap crouch with the scythes raised; a: the slash
    CL = e.cl || 0;
    p = w * 2; y = .78 - k * .22 + cos(p * 2) * .02;
    for (const s of [-1, 1]) {
      const [fz, fy] = gait(p + (s > 0) * PI, .33, .12);
      q(leg(M, s * .14, y, .05, fz + .05, fy + .04, .42, .48, -1, .05, 5), /*@stoe
3 1 0  0 -2 -10  -16 0 0  5 20 3
*/'3SQICSS-<+');
    }
    const tp = -1 - k * .3 + a * .4;
    b = J(M, 0, y, .05, tp, 0, sin(p) * .05);
    sig(R, 5);
    q(b, /*@stb
1 1 0  0 0 0  0 0 0  14 10 14
0 0 0  0 9 0  0 0 0  18 8 12
0 0 0  0 17 -1  2 0 0  22 8 13
0 0 0  0 25 -2  4 0 0  20 7 12
0 1 0  0 16 2  0 0 0  14 22 10
3 2 0  0 10 7  -8 0 0  3 8 3
3 2 0  0 18 7  -8 0 0  3 9 3
3 2 0  0 26 6  -8 0 0  3 7 3
3 1 0  0 -12 3  30 0 0  6 26 6
*/'1SSSSSS626(S]SSSS:04(SeRUSS>05(SmQWSS</40SdUSSS6>2;S^ZKSS+0+;SfZKSS+1+;SnYKSS+/+3SGVrSS.B.', .02);
    h = head(J(b, 0, .62, -.04, -tp), 0, 0, 0, .7);
    q(h, /*@sth
0 2 0  0 0 -10  0 0 0  12 10 30
0 0 0  0 5 -8  -2 0 0  14 4 28
0 0 1  6 -1 -12  0 0 0  3 8 22
3 1 1  4 -6 -22  -20 0 0  3 10 3
1 6 1  3 2 -22  0 0 0  2 2 2
1 6 0  0 2 -24  0 0 0  2 2 2
*/'8SSISSS42F(SXKQSS6,D,YRGSSS+0>7WM=?SS+2+^VU=SSS***YSU;SSS***');
    crown(h, .1, .12);
    sig([1, .9, .75], 1.2 + a * 3);
    for (const s of [-1, 1]) {
      j = J(b, s * .16, .5, -.06, 2.2 - tp + k * .5 - a * .3, 0, s * .2);
      q(j, /*@sarm
0 1 0  0 -15 0  0 0 0  7 30 7
*/'0SDSSSS/F/');
      j = J(j, 0, -.3, 0, -1.4 - k * .6 + a * 1.2);
      q(j, /*@sfore
0 0 0  0 -13 0  0 0 0  7 28 8
1 1 0  0 0 0  0 0 0  8 8 8
*/'(SFSSSS/D01SSSSSS000');
      q(J(j, 0, -.26, 0, -.3), /*@scythe
0 2 0  0 -14 1  0 0 0  2 30 2
0 6 0  0 -14 -1  0 0 0  1 30 3
0 6 0  0 -34 5  -9 0 0  1 15 2
*/'8SETSSS*F*XSERSSS)F+XS1XJSS)7*', .02);
    }
  } else if (type == 10) {
    // hive: ribbed organic pod with pulsing glowing sacs (k rises before a crawler hatches), roots into the floor
    const u = .5 + .5 * sin(T * 2.5);
    sig(AC, 1.5 + u + k * 5);
    q(J(M, 0, .64, 0), /*@hive
1 9 0  0 0 0  0 0 0  46 58 46
1 9 1  14 -18 6  0 0 0  26 22 24
1 9 0  0 -20 -14  0 0 0  24 18 20
2 4 0  0 -28 0  0 0 0  44 8 44
2 1 0  0 -31 0  0 0 0  54 2 54
2 2 0  0 28 0  0 0 0  20 5 20
1 6 0  0 29 0  0 0 0  14 4 14
1 1 0  0 0 21  0 0 0  5 56 8
1 1 1  15 0 15  0 8 0  5 56 8
1 1 1  21 0 0  0 16 0  5 56 8
1 1 1  15 0 -15  0 24 0  5 56 8
1 1 0  0 0 -21  0 32 0  5 56 8
2 9 1  12 -28 22  -11 5 0  4 25 4
2 9 1  25 -28 0  -11 16 0  4 25 4
2 9 1  12 -28 -22  -11 27 0  4 25 4
*/'rSSSSSSVcVvbAYSSSB>@rS?ESSS@:<JS7SSSST0T2S4SSSS_*_:SpSSSS<-<YSqSSSS6,61SSiSSS-a05cScS[S-a05iSSSdS-a05cSDSlS-a01SS>StS-a0w`7jHXS,A,wm7SHdS,A,w`7=HoS,A,', .02);
    for (let i = 0; i < 6; i++) {
      const s = (.16 + (i % 3) * .03) * (1 + k * .3 + sin(T * 3 + i) * .06);
      P(1, J(M, 0, .3 + (i % 3) * .26, 0, 0, i * 1.05 + .4), 0, 0, -.42 + (i % 3) * .05, 0, 0, 0, s, s * 1.2, s, SIG, 19, 1.5 + u + k * 5);
    }
    ring(M, 3, 1.22, 0, (f) => P(3, f, 0, 0, -.1, -.3 - k * .6, 0, 0, .12, .22, .06, 0, 23));
    crown(M, 1.4, .3);
  } else if (type == 11) {
    // WARDEN: hovering halo machine (1.8x scale, centred 1.5 m above e.y): armoured shell around a big eye with a white-hot
    // core, two counter-rotating rings, 4 long emitter arms that swing forward and converge with the charge
    Z *= 1.8;
    b = J(M, 0, .85 + sin(T * 1.1) * .05, 0, sin(T * .7) * .06, 0, sin(T * .9) * .05);
    sig(U, 1.2 + k * 3 + a * 3);
    q(b, /*@ward
1 1 0  0 0 0  0 0 0  44 44 44
1 0 0  0 8 4  -3 0 0  46 30 44
1 0 0  0 -10 3  0 0 0  40 22 40
2 3 0  0 -1 0  0 0 0  48 5 48
0 0 1  22 0 2  0 0 0  4 26 26
2 2 0  0 0 -18  16 0 0  32 10 32
2 3 0  0 0 -23  16 0 0  27 2 27
1 6 0  0 0 -22  0 0 0  22 22 10
2 7 0  0 0 22  16 0 0  20 4 20
3 1 0  0 -28 0  32 0 0  10 18 10
1 6 0  0 -37 0  0 0 0  4 4 4
*/'1SSSSSSTTT)S[WPSSVFT)SIVSSSP>PBSRSSSSX-X,jSUSSS,BB:SSAdSSH2HBSS<dSSC*CYSS=SSS>>2cSSjdSS<,<3S7StSS2:2YS.SSSS,,,', .03);
    B(1, b, 0, 0, -.72, .1, .1, .05, W, 19, 6 + k * 8);
    B(2, b, 0, 0, -.7, .26, .02, .26, K, 13);
    ring(J(b, 0, 0, 0, .35, T * .4), 10, 0, 0, (f, i) => {
      q(f, /*@wseg
0 0 0  0 0 -36  0 0 0  17 3 5
*/'(SS/SSS9+-', .028);
      if (i & 1) q(f, /*@wstud
1 6 0  0 0 -37  0 0 0  2 2 2
*/'YSS.SSS***', .028);
    });
    ring(J(b, 0, 0, 0, H, 0, -T * .6), 12, 0, 0, (f) => q(f, /*@wseg2
0 0 0  0 0 -39  0 0 0  12 6 4
0 6 0  0 0 -37  0 0 0  6 2 1
*/'(SS,SSS4.,XSS.SSS.*)', .034));
    sig(WB, 3 + k * 8);
    for (let i = 0; i < 4; i++) q(J(J(b, 0, 0, -.1, 0, 0, PI / 4 + i * H), 0, .55, 0, -.45 - k * .5 + sin(T * 1.4 + i) * .06), /*@warm
1 1 0  0 0 0  0 0 0  10 10 10
0 0 0  0 12 0  0 0 0  8 23 8
0 0 0  0 15 3  0 0 0  10 14 5
2 1 0  0 27 0  0 0 0  5 12 5
3 1 0  0 36 0  0 0 0  8 9 8
1 6 0  0 41 0  0 0 0  4 4 4
*/'1SSSSSS222(S`SSSS0?0(ScVSSS26-2SoSSSS-4-3SxSSSS010YS}SSSS,,,', .03);
  } else if (type == 12) {
    // MATRIARCH: giant crawler queen: huge abdomen with glowing sacs, egg tubes, 8 heavy legs, mandibles; crouch (k) before a leap
    y = 1 - k * .45 + cos(w * 2) * .03;
    j = J(M, 0, y, 0);
    for (let i = 0; i < 8; i++) {
      const s = i & 1 ? 1 : -1, r = (i >> 1) - 1.5, [fz, fy] = gait(w + ((i + (i >> 1)) & 1) * PI, .65, .25);
      legTo(j, s * .5, r * .36 - .25, s * (1.55 + k * .2), r * .75 - .2 + fz, fy, y, 1, 1.45, 1, .17, 13);
    }
    b = J(M, 0, y, 0, k * .1 - a * .1, 0, sin(w) * .03);
    sig(AC, 1 + k * 2.5);
    q(b, /*@mat
1 1 0  0 0 -8  0 0 0  26 18 30
1 0 0  0 4 -9  0 0 0  24 12 26
0 0 0  0 8 -14  -3 0 0  20 3 10
0 0 0  0 8 -6  0 0 0  22 3 10
2 1 0  0 1 2  16 0 0  12 8 12
1 9 0  0 5 22  -2 0 0  40 30 46
0 0 0  0 18 12  -5 0 0  28 3 12
0 0 0  0 20 22  0 0 0  30 3 12
0 0 0  0 17 32  6 0 0  26 3 12
1 1 1  16 4 22  0 0 0  4 22 30
1 6 1  17 6 14  0 0 0  9 9 9
1 6 1  18 2 24  0 0 0  10 10 10
1 6 1  14 4 34  0 0 0  8 8 8
2 1 0  0 22 28  6 0 0  5 14 5
2 1 1  6 21 24  5 0 -3  5 12 5
3 1 0  0 0 42  22 0 0  8 10 8
*/'1SSKSSSB:F)SWJSSS@4B(S[EPSS<+2(S[MSSS>+22STUdSS404rSXjQSSPFV(Sf`NSSD+4(ShjSSSF+4(SetYSSB+45dWjSSS,>F^eYbSSS111^fUlSSS222^bWvSSS0002SjpYSS-6-6YilXSP-4-3SS~jSS020', .05);
    h = head(b, 0, .05, -1.15, .5);
    q(h, /*@math
0 2 0  0 0 -6  0 0 0  30 18 24
0 0 0  0 9 -4  -3 0 0  34 5 26
1 6 1  5 4 -18  0 0 0  4 4 3
1 6 1  10 2 -16  0 0 0  3 3 3
1 6 1  8 7 -15  0 0 0  3 3 3
0 6 0  0 -5 -18  0 0 0  10 3 2
3 1 1  6 -8 -16  30 0 0  3 10 3
*/'8SSMSSSF:@(S]OPSSJ-B^XWASSS,,+^^UCSSS+++^[ZDSSS+++XSNASSS2+*7YKCrSS+2+', .025);
    for (const s of [-1, 1]) q(J(h, s * .2, -.08, -.36, 0, s * (-.3 - k * .4 + a * .5)), /*@mmand
0 0 0  0 0 -6  0 0 0  6 6 13
3 2 0  0 0 -21  -16 0 0  5 22 4
*/'(SSMSSS..5;SS>CSS->,', .025);
  } else if (type == 13) {
    // THE CORE: reactor column: plinth, cables, rotating rings, 6 armour petals that open with k around a blinding core,
    // 4 laser emitter arms (low at 0.5 m, high at 1.35 m) at the world angle e.w (direction sin, -cos)
    const o = (e.yaw || 0) - w;
    sig(R, 2 + sin(T * 4) * .5);
    q(J(M, 0, 2.25, 0), /*@core
2 1 0  0 -42 0  0 0 0  64 6 64
2 3 0  0 -38 0  0 0 0  58 2 58
2 7 0  0 -41 0  0 0 0  65 2 65
2 1 0  0 -18 0  0 0 0  20 37 20
2 1 0  0 32 0  0 0 0  20 12 20
2 5 0  0 -27 0  0 0 0  24 14 24
2 0 0  0 37 0  0 0 0  30 6 30
3 1 0  0 42 0  0 0 0  22 6 22
2 2 1  6 41 0  0 0 2  1 10 1
2 3 0  0 -1 0  0 0 0  34 3 34
2 3 0  0 27 0  0 0 0  32 3 32
2 1 0  0 -35 0  0 0 0  26 2 26
2 1 0  0 -18 0  0 0 0  26 2 26
0 7 1  10 -12 0  0 0 0  1 16 2
0 7 0  0 -12 10  0 0 0  2 16 1
0 7 0  0 -12 -10  0 0 0  2 16 1
2 1 0  0 5 0  0 0 0  8 20 8
*/'2S)SSSSi.iBS-SSSSc*ccS*SSSSj*j2SASSSS<M<2StSSSS<4<RS8SSSS@6@*SySSSSF.F3S~SSSS>.>>Y}SSSU)2)BSRSSSSJ+JBSoSSSSH+H2S0SSSSB*B2SASSSSB*Be^GSSSS)8*aSG^SSS*8)aSGISSS*8)2SXSSSS0<0', .05);
    ring(M, 12, 1.8, T * .4, (f) => q(f, /*@cseg
0 0 0  0 0 -36  0 0 0  17 8 7
*/'(SS/SSS90/', .02));
    ring(M, 10, 3.92, -T * .6, (f, i) => {
      q(f, /*@cseg2
0 1 0  0 0 -31  0 0 0  15 6 5
*/'0SS4SSS7.-', .02);
      if (i & 1) q(f, /*@cstud
1 6 0  0 0 -34  0 0 0  3 3 3
*/'YSS1SSS+++', .02);
    });
    sig(R, 6);
    for (let i = 0; i < 4; i++) q(J(J(M, 0, i & 1 ? 1.35 : .5, 0, 0, o - i * H), 0, 0, -.9), /*@carm
0 0 0  0 0 -5  0 0 0  7 7 37
2 1 0  0 0 -27  16 0 0  9 10 9
1 6 0  0 0 -31  0 0 0  4 4 2
*/'(SSNSSS//M2SS8dSS121YSS4SSS,,*', .03);
    sig(R, 2 + k * 4);
    ring(M, 6, 2.2, T * .05, (f) => q(J(f, 0, 0, -.66, .3 - k * 1.35), /*@petal
0 0 0  0 40 0  0 0 0  38 80 6
0 1 0  0 40 -4  0 0 0  8 74 3
0 6 0  0 40 4  0 0 0  4 68 1
*/'(S|SSSSNy.0S|OSSS0s+XS|WSSS,m)', .02));
    B(1, M, 0, 2.9, 0, 1, 1 + sin(T * 5) * .04, 1, [1, .55, .45], 19, 2.5 + k * 4);
  } else if (type == 15) {
    // swarmer: wasp-shaped dart: striped abdomen, buzzing wings, magenta engine glow, red eye flare (k) before a dive;
    // centred 0.2 m above e.y; nose down while it dives (e.vy)
    b = J(M, 0, .2, 0, e.m == 4 ? Math.asin(max(-1, min(1, e.vy))) : sin(T * 3) * .12 - k * .3, 0, sin(T * 4.3) * .45);
    sig(MG, 3 + (e.m == 4) * 4 + sin(T * 37) * .8);
    q(b, /*@swarm
1 0 0  0 0 -4  0 0 0  16 13 22
1 0 0  0 2 14  3 0 0  13 12 24
2 10 0  0 2 13  16 0 0  13 3 13
2 2 0  0 2 26  16 0 0  8 5 8
1 6 0  0 2 29  0 0 0  7 7 4
1 2 0  0 2 -17  0 0 0  10 9 10
3 1 0  0 -2 -25  -18 0 0  4 12 4
0 2 1  4 9 22  0 0 6  1 8 7
*/')SSOSSS85>)SUbVSS54@{SUadSS5+5:SUndSS0-0YSUqSSS//,9SUBSSS2123SQ:ASS,4,<W]jSSY)0/');
    B(1, b, 0, .04, -.21, .06, .05, .04, R, 19, 1 + k * 9);
    for (const s of [-1, 1]) P(0, b, s * .14, .07, -.02, 0, s * .2, s * (.25 + sin(T * 70) * .4), .24, .01, .09, MG, 19, 1.2);
    crown(b, .12, .1);
  } else if (type == 16) {
    // seeker: hover sled with a missile pod on each shoulder and an amber targeting eye; the pods tilt up with the charge (k)
    b = J(M, 0, .42 + sin(T * 2.2) * .04, 0, sin(T * 1.3) * .03, 0, sin(T * 1.7) * .03);
    sig(A, 1.5 + sin(T * 9) * .3);
    q(b, /*@sbase
2 1 0  0 0 0  0 0 0  38 9 38
2 0 0  0 6 0  0 0 0  32 4 32
2 10 0  0 -4 0  0 0 0  39 2 39
3 2 0  0 -9 0  32 0 0  26 10 26
2 7 0  0 -14 0  0 0 0  18 1 18
0 1 1  20 0 -10  0 0 0  6 8 10
0 1 1  20 0 10  0 0 0  6 8 10
2 2 0  0 22 0  0 0 0  9 30 9
2 8 1  6 22 4  0 0 0  2 26 2
*/'2SSSSSSN1N*SYSSSSH,H{SOSSSSO*O;SJStSSB2BcSESSSS:):4hSISSS.024hS^SSS.02:SjSSSS1F1oYjWSSS*B*', .02);
    j = J(b, 0, .78, 0);
    q(j, /*@storso
0 0 0  0 0 0  0 0 0  24 16 18
0 0 0  0 -2 -10  -4 0 0  22 14 3
0 2 0  0 -9 0  0 0 0  20 3 16
0 5 0  0 0 10  0 0 0  18 12 3
0 1 0  0 4 0  0 0 0  40 6 10
0 1 1  20 4 0  0 0 0  6 9 9
*/'(SSSSSS@8:(SQIOSS>6+8SJSSSS<+8PSS^SSS:4+0SWSSSSP.24hWSSSS.11', .02);
    sig(A, 3 + k * 6 + a * 3);
    h = head(j, 0, .2, -.04, .8);
    q(h, /*@shead
1 1 0  0 4 0  0 0 0  16 13 16
2 2 0  0 4 -7  16 0 0  12 6 12
1 6 0  0 4 -10  0 0 0  9 9 5
2 8 1  5 14 3  0 0 0  1 12 1
*/'1SWSSSS858:SWLdSS4.4YSWISSS11-oXbVSSS)4)', .02);
    crown(h, .3, .14);
    sig(R, 1 + k * 7 + a * 4);
    for (const s of [-1, 1]) q(J(j, s * .5, .06, .02, k * .7 - a * .2), /*@spod
0 0 0  0 0 0  0 0 0  18 17 30
0 2 0  0 0 -15  0 0 0  16 15 2
3 6 1  5 4 -17  -16 0 0  4 6 4
3 6 0  0 4 -17  -16 0 0  4 6 4
3 6 1  5 -4 -17  -16 0 0  4 6 4
3 6 0  0 -4 -17  -16 0 0  4 6 4
0 10 0  0 9 4  0 0 0  16 1 14
2 1 0  0 0 15  16 0 0  8 4 8
*/'(SSSSSS:9F8SSDSSS87*`XWBCSS,.,[SWBCSS,.,`XOBCSS,.,[SOBCSS,.,yS]WSSS8)62SScdSS0,0', .02);
  } else if (type == 17) {
    // juggernaut: 3 tons of walking gun: short armoured legs, wide pauldrons, small sunken head, two twin-barrel arm cannons
    // (barrel rings glow with k), a glowing power pack on the back (the weak point); e.sn: staggered
    const sn = e.sn || 0;
    p = w * 1.4; y = 1.05 + cos(p * 2) * .03 - sn * .12;
    for (const s of [-1, 1]) {
      const [fz, fy] = gait(p + (s > 0) * PI, .4, .16);
      q(leg(M, s * .44, y, .05, fz + .05, fy + .13, .55, .55, 1, .23, 11), /*@jfoot
0 1 0  0 -2 -3  0 0 0  14 6 22
0 0 0  0 0 -10  -3 0 0  13 4 8
*/'0SQPSSS6.>(SSIPSS5,0', .03);
    }
    b = J(M, 0, y, 0, -.08 + k * .05 - a * .06 - sn * .25, sin(p) * .06, sin(p) * .04);
    sig(E, 3 + sin(T * 4) * .6 + a * 2 - sn * 2 * (sin(T * 17) > 0));
    q(b, /*@jugg
0 1 0  0 3 0  0 0 0  22 9 16
2 2 0  0 10 0  0 0 0  16 8 14
0 0 0  0 24 1  0 0 0  38 22 28
0 0 0  0 22 -14  -4 0 0  32 17 3
0 0 0  0 35 3  0 0 0  28 5 22
0 0 1  25 33 1  0 0 -4  17 13 24
0 10 1  25 40 1  0 0 -4  17 2 24
0 1 0  0 36 -7  0 0 0  14 8 6
0 1 0  0 26 18  0 0 0  26 22 12
2 6 0  0 26 25  16 0 0  12 3 12
2 2 0  0 26 24  16 0 0  16 2 16
2 6 1  9 26 22  0 0 0  3 16 3
0 5 1  14 26 19  0 0 0  2 18 10
2 1 1  8 40 20  0 0 0  5 12 5
*/'0SVSSSS>18:S^SSSS806(SlTSSSN>D(SjEOSSH9+(SwVSSSD->,muTSSO95@}m|TSSO9*@0SxLSSS60.0SnfSSSB>4ZSnmdSS4+4:SnldSS8*8_]njSSS+8+TbngSSS*:26[|hSSS-4-', .03);
    h = head(b, 0, .98, -.3, .5);
    q(h, /*@jhead
0 0 0  0 0 0  0 0 0  11 8 11
0 2 0  0 0 -6  0 0 0  10 4 2
0 6 0  0 0 -7  0 0 0  8 1 1
*/'(SSSSSS3038SSMSSS2,*XSSLSSS0))', .03);
    crown(b, 1.25, .25);
    sig(E, 1 + k * 8 + a * 6);
    for (const s of [-1, 1]) {
      const u = .35 - k * .15 + a * .25 - sn * .4;
      j = J(b, s * .78, .9, .02, u);
      q(j, /*@jarm
1 1 0  0 0 0  0 0 0  10 10 10
0 0 0  0 -8 0  0 0 0  10 16 10
*/'1SSSSSS222(SKSSSS282', .03);
      q(J(j, 0, -.42, 0, -u + sn * .3), /*@jgun
0 1 0  0 0 -6  0 0 0  17 17 30
0 0 0  0 7 -4  0 0 0  18 4 26
2 2 1  4 -1 -27  16 0 0  7 22 7
2 6 1  4 -1 -38  16 0 0  6 1 6
2 1 0  0 -9 -2  0 0 16  10 12 10
0 7 0  0 9 -4  0 0 0  10 1 16
*/'0SSMSSS99F(SZOSSS:,B>WR8dSS/>/_WR-dSS.).2SJQSSd242aS]OSSS2)8', .03);
    }
  } else if (type == 18) {
    // reanimator: thin tall technician on stilt legs: green chest vial, a turning halo of green nodes over the head,
    // two long arms with glowing tool forks; k: channel (arms up to the wreck, halo fast and bright)
    p = w * 2; y = .85 + cos(p * 2) * .02;
    for (const s of [-1, 1]) {
      const [fz, fy] = gait(p + (s > 0) * PI, .3, .1);
      q(leg(M, s * .13, y, 0, fz, fy + .04, .44, .44, 1, .06, 5), /*@rfoot
0 1 0  0 -1 -3  0 0 0  6 2 10
*/'0SRPSSS.*2', .02);
    }
    b = J(M, 0, y, 0, -.05 - k * .1, sin(p) * .05, sin(p) * .04);
    sig(RG, 2.5 + k * 4 + sin(T * 5) * .4);
    q(b, /*@rean
0 1 0  0 2 0  0 0 0  12 6 9
2 2 0  0 14 0  0 0 0  4 20 4
0 0 0  0 26 -1  0 0 0  16 15 11
2 6 0  0 25 -7  0 0 0  5 10 5
0 1 0  0 -6 6  3 0 0  13 26 2
0 0 0  0 -5 -5  -3 0 0  10 22 2
2 8 1  8 38 3  0 0 0  1 10 1
0 1 0  0 26 7  0 0 0  12 12 6
2 7 0  0 26 10  16 0 0  6 2 6
1 1 1  9 31 0  0 0 0  6 6 6
2 2 0  0 36 0  0 0 0  3 6 3
*/'0SUSSSS4.1:SbSSSS,<,(SnRSSS873ZSmLSSS-2-0SMYVSS5B*(SNNPSS2>*o[zVSSS)2)0SnZSSS44.cSn^dSS.*.5]sSSSS...:SxSSSS+.+', .02);
    h = head(b, 0, .8, 0, .7);
    q(h, /*@rhead
0 0 0  0 3 0  0 0 0  9 7 10
1 6 0  0 3 -5  0 0 0  5 4 2
2 8 1  5 10 2  0 0 -4  1 14 1
*/'(SVSSSS1/2YSVNSSS-,*oX^USSO)6)', .02);
    ring(J(h, 0, .27, .02, -.15), 8, 0, T * (1 + k * 6), (f) => P(1, f, 0, 0, -.2, 0, 0, 0, .05, .05, .05, RG, 19, 3 + k * 6));
    crown(h, .4, .12);
    for (const s of [-1, 1]) {
      j = J(b, s * .19, .62, 0, sin(p + s) * .15 + k * 2.1, 0, s * (.15 - k * .1));
      q(j, /*@rarm
0 1 0  0 -9 0  0 0 0  4 18 4
*/'0SJSSSS,:,', .02);
      q(J(j, 0, -.36, 0, -.4 + k * .3), /*@rtool
0 0 0  0 -8 0  0 0 0  5 16 5
1 1 0  0 0 0  0 0 0  5 5 5
3 2 1  2 -19 0  32 0 0  2 6 2
1 6 0  0 -21 0  0 0 0  4 4 4
*/'(SKSSSS-8-1SSSSSS---?U@StSS*.*YS>SSSS,,,', .02);
    }
  } else {
    // pylon: shield generator: tripod base, column, floating crystal emitter; dims with its health
    const g = (1.5 + sin(T * 4) * .3) * (.2 + .8 * hp);
    sig(C, g * 1.5);
    q(J(M, 0, .9, 0), /*@pyl
2 1 0  0 -27 0  0 0 0  13 7 13
0 0 0  0 -27 9  2 0 0  4 4 15
0 0 1  7 -27 -4  2 21 0  4 4 15
2 1 0  0 1 0  0 0 0  6 48 6
0 0 0  0 -10 0  0 0 0  8 11 8
0 0 0  0 10 0  0 0 0  7 7 7
0 6 1  4 -10 0  0 0 0  1 9 2
2 3 0  0 25 0  0 0 0  9 2 9
0 0 0  0 28 4  5 0 0  2 9 2
0 0 1  3 28 -2  5 21 0  2 9 2
*/'2S8SSSS5/5(S8]USS,,7,Z8OUiS,,72STSSSS.X.(SISSSS030(S^SSSS///]WISSSS)1*BSmSSSS1*1(SpWXSS*1*,VpQXiS*1*', .03);
    sig(C, g * 3);
    h = J(M, 0, 1.98 + sin(T * 2) * .04, 0, 0, T);
    q(h, /*@cry
3 6 0  0 12 0  0 0 0  22 25 22
3 6 0  0 -12 0  32 0 0  22 25 22
*/'[S`SSSS>A>[SGStSS>A>');
    ring(h, 3, 0, -T * 3, (f) => q(f, /*@shard
0 6 0  0 0 -25  0 0 0  3 12 3
*/'XSS:SSS+4+'));
    crown(M, .5, .3);
  }
  HURT = CL = 0; Z = 1;
}
