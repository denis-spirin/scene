// Procedural models, part 2: weapons (view model with hands), pickups, props.
import { P, J, B, setup, ID, O, D, K, W, C, R, G, Y, U } from './models.js';
import { m4, trs } from './math.js';

const { sin, cos, abs, max, PI } = Math, H = PI / 2, RU = PI / 32;
const MG = [1, .2, .85], WH = [.75, .88, 1], A = [W, 12, 0];
// palette of the packed parts: [colour (0 = tint), material, glow]. Slot 3 (A) is set by V() before the parts that use it.
const PA = [[0], [[.45, .47, .5], 13], [[.12, .12, .13], 13], A, [W, 7], [[.3, .26, .19], 0], [[.3, .32, .25], 12], [O, 19, 3], [WH, 19, 1.5], [W, 13], [[.12, .13, .12], 0]];
const V = (c, g = 0, m = 19) => { A[0] = c; A[1] = m; A[2] = g; };
// Packed static parts, like Q in models.js but 9 characters for each part (no z rotation) and this palette.
// Encoder: node tools/propgen.mjs. Row: pr palette mirror x y z rx ry sx sy sz.
// m = -1 mirrors the whole set at x = 0 (left hand).
function q(F, s, k = .01, m = 1) {
  for (let i = 0; i < s.length;) {
    const r = () => { const c = s.charCodeAt(i++); return c - 40 - (c > 92) }, g = () => r() - 43,
      a = r(), p = PA[a >> 3], x = g() * k * m, y = g() * k, z = g() * k, u = g() * RU, v = g() * RU * m,
      sx = r() * k, sy = r() * k, sz = r() * k;
    for (let n = a & 4 ? -1 : 1; n < 2; n += 2) P(a & 3, F, n * x, y, z, u, n * v, 0, sx, sy, sz, p[0], p[1], p[2]);
  }
}

// Gloved hand around a grip: origin at the grip centre, grip axis y, fingers wrap the front (-z), back of the hand at +x.
// m = -1: left hand. Then the forearm, which leaves the frame towards the bottom of the screen.
function hand(f, m) {
  q(f, /*@hand
0 5 0  5 1 -1  0 0  4 15 14
2 5 0  1 -2 6  0 0  9 13 5
2 5 0  1 2 -6  -16 16  4 9 4
2 5 0  1 -2 -6  -16 16  4 9 4
2 5 0  1 -6 -6  -16 16  3 8 3
1 5 0  -3 2 -6  0 0  4 4 4
1 5 0  -3 -2 -6  0 0  4 4 4
2 5 0  -4 2 -3  16 0  4 6 4
2 5 0  -4 -2 -3  16 0  4 6 4
2 5 0  -4 -6 -3  16 0  3 5 3
2 5 0  3 7 -9  16 2  3 7 3
2 5 0  1 6 -13  4 0  3 4 3
1 5 0  -3 5 4  0 0  6 7 6
2 5 0  -4 7 0  16 -1  4 8 4
2 5 0  -4 8 -6  15 0  3 6 3
0 6 0  7 1 -2  0 0  2 12 9
*/'PXTRSS,76RTQYSS15-RTUMCd,1,RTQMCd,1,RTMMCd+0+QPUMSS,,,QPQMSS,,,ROUPdS,.,ROQPdS,.,ROMPdS+-+RVZJdU+/+RTYFWS+,+QPXWSS./.ROZSdR,0,RO[McS+.+XZTQSS*41', .005, m);
  q(J(f, m * .014, -.05, .04, 2.16, m > 0 ? .39 : -1.25), /*@arm
2 6 0  0 0 0  0 0  13 8 12
2 2 0  0 5 0  0 0  14 2 13
2 10 0  0 40 0  0 0  14 80 13
0 6 0  0 30 -7  0 0  10 40 2
*/'ZSSSSS504:SXSSS6*5{S|SSS6y5XSrLSS2P*', .005, m);
}


// Weapon parts in the gun frame (origin at the grip centre, bore along -z). y: type, g: frame, k: recoil (spring value),
// t: time, c: alt charge. Returns the frame that carries the left hand (0 for the one-handed sidearm).
function gun(y, g, k, t, c) {
  V(WP.slice(y * 17 + 11, y * 17 + 14), 0, 12);
  if (y == 0) {
    q(g, /*@pistol
0 0 0  0 10 -9  0 0  7 6 32
0 2 0  0 7 -20  0 0  6 2 14
0 2 0  0 5 -11  0 0  2 1 8
0 2 0  0 7 -15  0 0  2 4 1
0 9 0  0 7 -11  3 0  1 3 1
0 2 0  0 0 2  -3 0  6 20 9
0 3 1  3 0 2  -3 0  1 16 7
0 9 0  0 -10 5  -3 0  7 2 11
0 0 0  0 9 7  0 0  6 2 3
2 9 0  0 16 -30  16 0  4 10 4
0 8 0  -4 11 -4  0 0  1 1 8
*/'(S^JSS/.H8SZ?SS.*68SXHSS*)08SZDSS*,)qSZHVS)+)8SSUPS.<1DVSUPS)8/qSIXPS/*3(S]ZSS.*+sSd5dS,2,iO_OSS))0', .005);
    // the slide moves with the recoil; its charge line and the sights brighten while the alt fire charges
    V(c ? O : WH, .8 + c * 6);
    q(J(g, 0, 0, k * .04), /*@slide
0 1 0  0 16 -10  0 0  8 7 34
0 1 0  0 16 -30  0 0  9 8 6
0 2 1  4 17 -30  0 0  1 2 4
0 2 0  0 20 -10  0 0  3 1 30
0 2 1  4 16 2  0 0  1 5 1
0 2 0  0 20 5  0 0  6 2 2
1 3 1  2 21 6  0 0  1 1 1
0 2 0  0 21 -30  0 0  1 2 2
1 3 0  0 22 -30  0 0  1 1 1
0 3 0  -4 14 -14  0 0  1 1 20
*/'0SdISS0/J0Sd5SS10.<We5SS)*,8ShISS+)F<WdUSS)-)8ShXSS.**EUiYSS)))8Si5SS)**ASj5SS)))@ObESS))<', .005);
    // emitter fins open while it charges, the charge glows at the muzzle
    for (let i = 0; i < 4; i++) P(0, J(g, 0, .08, -.16, 0, 0, i * H + PI / 4), 0, .021 + c * .01, -.012, c * .6, 0, 0, .012, .004, .045, D, 13);
    if (c) { const r = .008 + c * .03; B(1, g, 0, .08, -.19 - c * .01, r, r, r, WH, 19, 2 + c * 8); }
    return 0;
  }
  if (y == 1) {
    q(g, /*@shotgun
0 0 0  0 6 -2  0 0  7 8 22
0 2 0  0 10 -2  0 0  3 1 18
0 3 1  4 7 4  0 0  1 2 8
2 1 1  2 8 -31  16 0  4 38 4
0 2 0  0 10 -31  0 0  2 1 38
0 2 0  0 8 -41  0 0  9 6 3
2 1 0  0 3 -27  16 0  4 30 4
2 3 0  -5 6 -8  0 0  2 6 2
2 3 0  -5 6 -6  0 0  2 6 2
2 3 0  -5 6 -4  0 0  2 6 2
0 2 0  -4 6 -5  0 0  1 4 9
0 2 0  0 0 1  -3 0  3 10 5
0 0 0  0 3 11  -2 0  6 7 12
0 2 0  0 1 -6  0 0  1 1 5
*/'(SYQSS/0>8S^QSS+):DWZWSS)*06U[4dS,N,8S^4SS*)N8S[*SS1.+2SV8dS,F,BNYKSS*.*BNYMSS*.*BNYOSS*.*8OYNSS),18SSTPS+2-(SV_QS./48STMSS))-');
    // the pump cycles while k falls; the muzzles glow after the shot
    const p = J(g, 0, 0, k < .8 && k > .2 ? sin((.8 - k) / .6 * PI) * .07 : 0);
    q(p, /*@pump
0 2 0  0 3 -27  0 0  8 5 15
0 3 1  4 3 -31  0 0  1 4 1
0 3 1  4 3 -27  0 0  1 4 1
0 3 1  4 3 -23  0 0  1 4 1
0 2 0  0 -4 -27  3 0  3 9 4
*/'8SV8SS0-7DWV4SS),)DWV8SS),)DWV<SS),)8SO8VS+1,');
    V(O, k * 8);
    q(J(g, 0, 0, -.4), /*@sgfront
2 9 1  2 8 -9  16 0  5 2 5
2 3 1  2 8 -10  16 0  4 1 4
1 8 0  0 11 -7  0 0  1 1 1
*/'wU[JdS-*-FU[IdS,),jS_LSS)))');
    return p;
  }
  if (y == 2) {
    q(g, /*@pulse
0 0 0  0 6 -4  0 0  7 9 30
0 2 0  0 11 -6  0 0  3 2 22
0 2 0  0 13 1  0 0  4 3 5
0 8 0  0 14 -2  0 0  3 2 1
2 2 0  0 7 -27  16 0  6 18 6
2 9 0  0 7 -37  16 0  4 3 4
0 2 0  0 0 8  -3 0  4 9 4
0 2 0  0 0 1  -3 0  3 10 5
0 2 0  0 1 -14  0 0  6 3 12
0 2 0  0 -4 -15  3 0  3 9 4
0 0 0  0 4 13  -1 0  6 9 8
0 3 1  4 7 -6  0 0  1 3 14
0 8 0  -3 11 6  0 0  1 1 4
*/'(SYOSS/1F8S_MSS+*>8SaTSS,+-iSbQSS+*):SZ8dS.:.sSZ.dS,+,8SS[PS,1,8SSTPS+2-8STESS.+48SODVS+1,(SWaRS.10DWZMSS)+6iP_YSS)),');
    // coils pulse, the vents on top heat up with each shot
    for (let i = 0; i < 3; i++) {
      P(2, g, 0, .07, -.22 - i * .05, H, 0, 0, .075, .015, .075, C, 19, 1.5 + sin(t * 6 - i * 2) + k * 4);
      B(0, g, 0, .101, -.08 - i * .03, .02, .004, .012, [.4, .08, .02], 19, k * 12);
    }
    return g;
  }
  if (y == 3) {
    q(g, /*@rocket
2 0 0  0 9 -4  16 0  13 66 13
2 9 0  0 9 -36  16 0  15 4 15
2 2 0  0 9 -38  16 0  10 1 10
2 9 0  0 9 6  16 0  14 2 14
2 4 0  0 9 -27  16 0  14 3 14
0 2 0  0 3 -2  0 0  5 5 14
0 2 0  0 0 1  -3 0  3 10 5
0 2 0  0 -1 -24  2 0  4 10 4
0 2 0  -9 14 -14  0 0  4 5 8
0 7 0  -9 15 -10  0 0  3 3 1
*/'*S]OdS5k5sS]/dS7,7:S]-dS2)2sS]YdS6*6JS]8dS6+68SVQSS--68SSTPS+2-8SR;US,2,8JbESS,-0aJcISS++)');
    // the drum turns one chamber while k falls (six-fold, so the jump at the next shot does not show); the next rocket slides in
    q(J(g, 0, .09, -.12, 0, 0, (1 - k) * PI / 3), /*@drum
2 1 0  0 0 0  16 0  17 10 17
2 7 1  6 0 -5  16 0  4 1 4
2 7 1  3 5 -5  16 0  4 1 4
2 7 1  3 -5 -5  16 0  4 1 4
*/'2SSSdS929gYSNdS,),gVXNdS,),gVNNdS,),');
    P(3, g, 0, .09, -.385 + k * .1, -H, 0, 0, .085, .07, .085, O, 19, 2.5);
    return g;
  }
  if (y == 4) {
    q(g, /*@lance
0 0 0  0 6 -2  0 0  6 9 26
2 2 0  0 13 -6  16 0  3 14 3
2 9 0  0 13 -13  16 0  4 1 4
0 2 0  0 10 -5  0 0  2 3 6
0 2 0  0 0 1  -3 0  3 10 5
0 2 0  0 2 -12  0 0  5 4 10
0 2 0  0 -3 -13  3 0  3 9 4
0 3 1  3 6 -4  0 0  1 4 16
*/'(SYQSS.1B:SaMdS+6+sSaFdS,),8S^NSS*+.8SSTPS+2-8SUGSS-,28SPFVS+1,DVYOSS),8');
    q(J(g, 0, 0, -.4), /*@rails
0 9 1  3 7 3  0 0  1 5 54
0 1 0  0 10 4  0 0  8 1 2
0 1 0  0 10 -14  0 0  8 1 2
0 1 0  0 4 4  0 0  8 1 2
0 1 0  0 4 -14  0 0  8 1 2
0 3 1  3 7 -24  0 0  2 6 2
*/'uVZVSS)-_0S^WSS0)*0S^ESS0)*0SWWSS0)*0SWESS0)*DVZ;SS*.*');
    // a green pulse runs along the rails after the shot
    for (let i = 0; i < 6; i++) B(0, g, 0, .052, -.15 - i * .09, .046, .006, .07, G, 19, .8 + (k > 0) * 8 * max(0, 1 - abs(i / 5 - (1 - k) * 1.3) * 3));
    return g;
  }
  q(g, /*@arc
0 0 0  0 6 -2  0 0  7 9 22
2 9 0  0 7 -18  16 0  3 16 3
2 3 0  0 7 -12  16 0  7 1 7
2 3 0  0 7 -14  16 0  7 1 7
2 3 0  0 7 -16  16 0  7 1 7
2 3 0  0 7 -18  16 0  7 1 7
2 2 0  0 7 -25  16 0  6 3 6
0 2 0  0 0 1  -3 0  3 10 5
0 2 0  0 1 -10  0 0  6 3 10
0 2 0  0 -4 -11  3 0  3 9 4
0 2 1  4 9 -2  0 0  1 2 16
*/'(SYQSS/1>sSZAdS+8+BSZGdS/)/BSZEdS/)/BSZCdS/)/BSZAdS/)/:SZ:dS.+.8SSTPS+2-8STISS.+28SOHVS+1,<W]QSS)*8');
  // three prongs around a flickering spark ball, with arcs from the ball to the prong tips
  const f = sin(t * 37) * sin(t * 23), r = .028 + f * .006 + k * .012;
  V(C, 2 + k * 4);
  for (let i = 0; i < 3; i++) {
    const a = J(g, 0, .07, -.26, 0, 0, i * 2.09);
    q(a, /*@prong
0 1 0  0 6 -10  3 0  2 2 21
1 3 0  0 9 -20  0 0  4 4 4
*/'0SYIVS**=AS]?SS,,,', .005);
    if (k > 0 || f > .3) P(0, a, 0, .022, -.1, 0, 0, sin(t * 71 + i * 3) * .4, .003, .045, .003, WH, 19, 6);
  }
  B(1, g, 0, .07, -.36, r, r, r, WH, 19, 3 + f * 2 + k * 8);
  return g;
}

// 17 values for each weapon: placement in the camera frame (x, y, z, yaw), recoil kick back and pitch, muzzle y and z in the gun frame,
// body paint (palette 0), accent colour (palette 3), left hand y, z and tilt on the frame that gun() returns
const WP = [...'<6ND,60;789yK0(((;:Z<0F0[<;6o0--CF;9X<,4/O78:2U`-7F@<e:,4-@:<4oU0)6<:9Z82</j467<Z<,5F;9X<+0/M45:oN7-3F'].map((c, i) => (c.charCodeAt() - 40 - (c > '\\')) * (49286 >> i % 17 & 1 ? -.01 : .01));
const T1 = m4();
// muzzle in the camera frame for a gun pose
const muz = (p, x = p[0], y = p[1], z = p[2], a = 0, b = p[3], c = 0) => { trs(T1, ID, x, y, z, a, b, c); trs(T1, T1, 0, p[6], p[7]); return [T1[12], T1[13], T1[14]]; };
// muzzle position of each weapon in the camera frame (rest pose at start; weapon() keeps it on the drawn barrel end)
export const WMUZ = [0, 1, 2, 3, 4, 5].map((i) => muz(WP.slice(i * 17)));

// View-model weapon. M: camera frame (camera at the origin, looks along -z). k: recoil 0..1 (1 = just fired). b: walk bob phase.
// t: time. o: { c: alt charge 0..1, sx, sy: sway, m: melee swing 0..1, z: zoom 0..1 }
export function weapon(type, M, k, b, t, { c = 0, sx = 0, sy = 0, m = 0, z = 0 } = {}) {
  const p = WP.slice(type * 17), s = sin(m * PI), r = sin(k * k * 2.6),
    x = p[0] * (1 - z) + sin(b) * .01 - sx * .3, y = p[1] - z * .09 - abs(sin(b)) * .012 + sin(t * 1.7) * .003 + r * .01 - sy * .3 - s * .06,
    w = p[2] + r * p[4], a = r * p[5] + sin(t * 1.7 - .6) * .01 - sy - s * .3, u = p[3] * (1 - z) + sx, v = sin(b) * .03 + s * .2;
  WMUZ[type] = muz(p, x, y, w, a, u, v);
  const g = J(M, x, y, w, a, u, v);
  // the launcher is drawn at .6 scale (WP holds its scaled muzzle and hand offsets); the hands stay at full size
  setup(1, p.slice(8, 11), type == 3 ? .6 : 1);
  const f = gun(type, g, r, t, c);
  setup(1);
  hand(J(g, 0, 0, 0, -.295), 1);
  // melee: the left fist with a short blade swings in from the left and back; else the left hand holds the fore-grip
  if (m) {
    // the left fist comes up from the lower left with a combat blade and stabs forward towards the crosshair
    const h = J(M, -.34 + s * .24, -.36 + s * .2, -.36 - s * .1, -.1 + s * .6, 1.2, .2 - s * 1.1);
    hand(h, -1);
    q(J(h, 0, .1, 0), /*@blade
0 2 0  0 -10 0  0 0  9 3 14
0 2 0  0 -30 0  0 0  6 4 6
0 9 0  0 11 -1  0 0  2 38 10
0 8 0  0 11 -6  0 0  1 36 2
0 9 0  0 30 -1  8 0  2 7 7
*/'8SISSS1+68S5SSS.,.qS_RSS*N2iS_MSS)L*qSrR[S*//', .005, -1);
  } else if (f) hand(J(f, 0, p[14], p[15], p[16]), -1);
  setup();
}

// Item of a pickup or of a shop hologram in the hover frame h. c: colour.
function item(y, h, t, n, c, g = 1.6) {
  V(c, g);
  if (y == 'hp') {
    if (n == 1) q(h, /*@shard
3 3 0  0 7 0  0 0  12 14 12
3 3 0  0 -7 0  32 0  12 14 12
*/'CSZSSS464CSLStS464');
    else q(h, /*@hp
2 9 0  0 0 0  -16 16  20 30 20
1 9 1  15 0 0  0 0  20 20 20
2 2 1  10 0 0  -16 16  22 3 22
0 3 0  0 0 0  0 0  15 5 23
0 3 0  0 0 0  0 0  5 15 23
*/'sSSSCd<F<vcSSSS<<<>^SSCd>+>@SSSSS7-?@SSSSS-7?');
  } else if (y == 'ar') q(h, /*@ar
0 0 0  0 6 0  0 0  36 20 5
0 0 0  0 -6 0  -8 16  5 24 24
0 0 1  17 4 1  0 -3  8 22 4
0 3 1  7 -2 -3  -8 16  2 4 18
0 3 0  0 9 -3  0 0  26 2 2
*/'(SYSSSL<-(SMSKd-@@,eWTSP0>,DZQPKd*,:@S]PSSB**');
  else if (y == 'a') {
    if (n == 1) q(h, /*@shells
2 0 1  4 2 0  0 0  8 18 8
2 0 1  13 2 0  0 0  8 18 8
2 9 1  4 -8 0  0 0  9 4 9
2 9 1  13 -8 0  0 0  9 4 9
0 2 0  0 -3 0  0 0  36 5 10
0 3 0  0 8 0  0 0  37 2 9
*/'.WUSSS0:0.aUSSS0:0wWKSSS1,1waKSSS1,18SPSSSL-2@S[SSSM*1');
    else if (n == 2) q(h, /*@cells
2 3 1  7 0 0  0 0  11 26 11
2 1 1  7 14 0  0 0  13 4 13
2 1 1  7 -14 0  0 0  13 4 13
*/'FZSSSS3B36ZbSSS5,56ZESSS5,5');
    else if (n == 3) q(h, /*@rockets
2 9 1  7 -4 0  0 0  9 26 9
3 7 1  7 13 0  0 0  9 10 9
0 2 1  7 -16 0  0 0  14 4 1
0 1 0  0 -6 0  0 0  24 4 12
*/'wZOSSS1B1hZaSSS121<ZCSSS6,)0SMSSS@,4');
    else q(h, /*@slugs
0 1 0  0 0 0  0 0  34 22 9
0 9 0  0 12 0  0 0  36 2 10
0 3 1  4 0 -5  0 0  3 16 1
0 3 1  12 0 -5  0 0  3 16 1
*/'0SSSSSJ>1qS`SSSL*2DWSNSS+8)D`SNSS+8)');
  } else if (y == 'w') {
    setup(0, WP.slice(n * 17 + 8, n * 17 + 11), 1.7);
    gun(n, J(h, 0, -.05, -(WP[n * 17 + 7] / 2 + .05)), 0, t, 0);
  } else if (y == 'key') {
    // amber crystal (n 0) or the key symbol twice, crossed (n 1 pyramid of triangles, 2 octahedron of diamonds, 3 sphere of rings),
    // through a key card, a ring of lights and a beam to the ceiling
    if (n) for (let i = 0; i < 2; i++) sym(J(h, 0, .02, 0, 0, i * H), n, .2, .04, .04, c, 1.5);
    else q(h, /*@key
3 3 0  0 14 0  0 0  24 28 24
3 3 0  0 -14 0  32 0  24 28 24
*/'CSbSSS@D@CSEStS@D@');
    q(h, /*@card
0 2 0  0 0 0  0 0  34 20 2
0 3 0  0 6 0  0 0  30 3 3
*/'8SSSSSJ<*@SYSSSF++');
    q(J(h, 0, 0, 0, .3, -t * 3), /*@kring
1 3 1  32 0 0  0 0  4 4 4
1 3 0  0 0 32  0 0  4 4 4
1 3 0  0 0 -32  0 0  4 4 4
*/'EtSSSS,,,ASStSS,,,ASS3SS,,,');
    B(2, h, 0, 2.2, 0, .02, 4, .02, c, 19, 1.2);
  } else if (y == 'cell') q(h, /*@cell
2 3 0  0 0 0  0 0  12 26 12
2 1 0  0 15 0  0 0  18 4 18
2 1 0  0 -15 0  0 0  18 4 18
0 9 1  7 0 7  0 0  2 26 2
0 9 1  7 0 -7  0 0  2 26 2
*/'BSSSSS4B42ScSSS:,:2SDSSS:,:uZSZSS*B*uZSLSS*B*');
  else if (y == 'gr') gren(h, t, 2);
  else if (y == 'up') {
    // magenta core turning in a frame
    q(J(h, 0, 0, 0, t * 2, t * 3), /*@core
0 3 0  0 0 0  0 0  20 20 20
0 3 0  0 0 0  8 8  20 20 20
*/'@SSSSS<<<@SSS[[<<<');
    q(J(h, 0, 0, 0, 0, -t * 1.5), /*@upf
0 9 1  16 0 16  0 0  3 40 3
0 9 1  16 0 -16  0 0  3 40 3
0 1 0  0 21 0  0 0  36 3 36
0 1 0  0 -21 0  0 0  36 3 36
*/'udSdSS+P+udSCSS+P+0SiSSSL+L0S>SSSL+L');
  } else q(h, /*@crate
0 3 0  0 0 0  0 0  30 20 20
*/'@SSSSSF<<');
}

// grenade (pickup, in flight): olive body, hazard band, fuse with a blinking light. Frame at its centre.
function gren(h, t, z = 1) {
  setup(0, [.3, .34, .16], z);
  V(R, (sin(t * 14) > 0) * 6);
  q(h, /*@gren
1 0 0  0 0 0  0 0  14 17 14
2 4 0  0 0 0  0 0  15 4 15
2 2 0  0 9 0  0 0  5 4 5
0 9 0  3 7 0  4 16  3 9 2
1 3 0  0 12 0  0 0  2 2 2
*/')SSSSS696JSSSSS7,7:S]SSS-,-qVZSWd+1*AS`SSS***');
}

const AC = [R, C, O, G], PCOL = { hp: G, ar: U, cell: Y, gr: [.6, .8, .2], up: MG };
// key colours: 0 amber (old single key), 1 red, 2 blue, 3 yellow
export const KC = [Y, R, [.1, .3, 1], [1, .85, .1]];

// Key symbol n (1 triangle, 2 diamond, 3 ring) as glowing bars in the xy plane of frame f, centred at its origin:
// radius r, bar width w, depth d, colour c, glow g
function sym(f, n, r, w, d, c, g) {
  const m = [3, 4, 12][n - 1], a = r * cos(PI / m), l = 2 * r * sin(PI / m) + w * .6;
  for (let i = 0; i < m; i++) P(0, J(f, 0, 0, 0, 0, 0, (i + (m == 4) / 2) * 2 * PI / m), 0, -a, 0, 0, 0, 0, l, w, d, c, 19, g);
}

// Pickup. type: 'hp' (n 1 = small shard),'ar','a' (n 1..4 ammo type),'w' (n 1..5 weapon),'key','cell','gr','up','sc' (scrap).
// M: frame at the floor. t: time. The item hovers over a projector base and turns.
export function pickup(type, M, t, n) {
  setup();
  if (type == 'sc') return P(0, M, 0, .2 + sin(t * 3) * .03, 0, .5, t * 4, .6, .03, .13, .02, O, 19, 4);
  const c = type == 'a' ? AC[n - 1] : type == 'w' ? AC[[0, 0, 1, 2, 3, 1][n]] : type == 'key' ? KC[n | 0] : PCOL[type] || Y, sm = type == 'hp' && n == 1;
  if (!sm) {
    // shared projector base: dark disc, glowing ring, four emitter prongs
    V(c, 3 + sin(t * 4));
    q(M, /*@base
2 2 0  0 3 0  0 0  56 6 56
2 1 0  0 6 0  0 0  40 2 40
2 3 0  0 6 0  0 0  46 1 46
0 1 1  20 9 0  -4 16  4 8 3
0 1 0  0 9 20  -4 0  4 8 3
0 1 0  0 9 -20  4 0  4 8 3
*/':SVSSSa.a2SYSSSP*PBSYSSSV)V4h]SOd,0+0S]hOS,0+0S]?WS,0+');
  }
  setup(0, c, 1.35);
  item(type, J(M, 0, (sm ? .25 : .45) + sin(t * 2) * .04, 0, 0, t * 1.5), t, n, c);
  setup();
}

// Other props, frame at the floor. kind and o:
// 'bar' barrel, 'exit' pad (o.on), 'door' slab 2 x 2.4 x .22 centred on x (o.lk 0 normal, 1 locked, 2 secret wall),
// 'chest' (o.o open 0..1), 'shop' pedestal (o.n item, o.o 1 = used), 'pad' jump pad (launch direction +z),
// 'las' laser emitter post (lens at y .5, o.on), 'vent' flame vent (o.on), 'gren' grenade (frame at its centre),
// 'mine' (o.on blink), 'bud' buddy drone (frame at its centre, looks along -z)
export function prop(kind, M, t, o = {}) {
  setup();
  const on = o.on || 0, u = o.o || 0;
  if (kind == 'bar') {
    V([.75, .2, .08], 0, 17);
    q(M, /*@bar
2 3 0  0 18 0  0 0  23 35 23
2 1 0  0 8 0  0 0  25 1 25
2 1 0  0 28 0  0 0  25 1 25
2 4 0  0 19 0  0 0  24 5 24
2 1 0  0 36 0  0 0  20 1 20
2 2 0  5 37 0  0 0  2 2 2
0 7 1  12 19 0  0 0  1 13 4
*/'BSfSSS?K?2S[SSSA)A2SpSSSA)AJSgSSS@-@2SxSSS<)<:XySSS***e`gSSS)5,', .03);
    B(1, M, -.12, 1.12, .05, .08, .08, .08, O, 19, 2 + sin(t * 6) * 1.5);
  } else if (kind == 'door') {
    // o.lk: 0 normal, 1 arena lock, 2 secret wall, 3 sealed wall panel, 4..6 key door for key 1..3
    const k = o.lk || 0, n = k - 3, c = KC[n];
    V(k == 3 ? [.42, .43, .45] : W, 0, k == 2 ? 20 : k == 3 ? 6 : 10);
    q(M, /*@slab
0 3 0  0 40 0  0 0  67 80 7
*/'@S|SSSly/', .03);
    if (k == 3) q(J(M, 0, 1.2, 0), /*@sealed
0 10 0  0 0 0  0 0  1 80 8
0 2 1  10 -33 0  0 0  9 2 8
0 2 1  10 -31 0  0 0  9 1 8
0 9 0  0 39 0  0 0  67 2 9
0 9 0  0 -39 0  0 0  67 2 9
*/'ySSSSS)y0<^2SSS1*0<^4SSS1)0qS{SSSl*1qS,SSSl*1', .03);
    else if (n > 0) {
      // key colour strips at the edges, two locking bars that slide into the frame as the door opens, the key symbol on a dark plate
      V(c, 2.5);
      q(J(M, 0, 1.2, 0), /*@kdoor
0 3 1  31 0 0  0 0  2 74 9
0 3 0  0 39 0  0 0  64 2 9
2 2 0  0 0 0  16 0  36 9 36
*/'DsSSSS*s1@S{SSSi*1:SSSdSL1L', .03);
      const e = max(0, 1 - u * 4);
      for (let i = 0; i < 4; i++) {
        const x = (i & 1 ? 1 : -1) * (1 - e / 2), y = i & 2 ? 1.95 : .45;
        B(0, M, x, y, 0, e, .2, .3, K, 13);
        B(0, M, x, y, 0, e - .06, .07, .32, c, 19, 3);
      }
      sym(J(M, 0, 1.2, 0), n, .4, .08, .32, c, 3);
    } else {
      V(k ? R : O, 3);
      if (k) q(M, /*@lock
0 4 0  0 3 0  0 0  67 7 8
0 3 1  0 40 0  -8 16  8 3 70
*/'HSVSSSl/0DS|SKd0+o', .03);
      else q(M, /*@strip
0 4 0  0 3 0  0 0  67 7 8
0 3 0  0 40 0  0 0  50 1 8
*/'HSVSSSl/0@S|SSSZ)0', .03);
    }
  } else if (kind == 'exit') {
    // landmark: pad with four pylons, a light column and rising rings (red, dim and still when closed)
    const c = on ? G : R, g = on ? 1 : .25;
    V(c, g * (2 + sin(t * 4)));
    q(M, /*@exit
2 1 0  0 2 0  0 0  73 4 73
2 3 0  0 4 0  0 0  63 1 63
2 2 0  0 5 0  0 0  50 1 50
2 9 0  0 6 0  0 0  17 2 17
*/'2SUSSSr,rBSWSSSh)h:SXSSSZ)ZsSYSSS9*9', .03);
    V(c, g * 4);
    q(J(M, 0, 1.3, 0), /*@pylon
0 1 1  -22 0 -22  0 8  5 85 7
0 1 1  -22 0 22  0 -8  5 85 7
0 2 1  -22 42 -22  0 8  7 3 9
0 2 1  -22 42 22  0 -8  7 3 9
0 3 1  -20 0 -20  0 8  1 80 1
0 3 1  -20 0 20  0 -8  1 80 1
*/'4=S=S[-~/4=SjSK-~/<=~=S[/+1<=~jSK/+1D?S?S[)y)D?ShSK)y)', .03);
    B(2, M, 0, 2.3, 0, .1, on ? 4.4 : .4, .1, c, 19, g * 6);
    for (let i = 0; i < 4; i++) {
      const h = (on ? t * .4 + i / 4 : i / 4) % 1;
      V(c, g * 4 * (1 - h));
      q(J(M, 0, .3 + h * 2.6, 0, 0, t * on), /*@ring
0 3 1  24 0 0  0 0  2 1 27
0 3 1  12 0 21  0 -11  2 1 27
0 3 1  12 0 -21  0 11  2 1 27
*/'DlSSSS*)CD`SiSH*)CD`S>S_*)C', .02);
    }
  } else if (kind == 'chest') {
    // olive loot crate; glowing loot shows when the lid opens
    V([.25, .28, .18], 0, 12);
    q(M, /*@chest
0 3 0  0 21 0  0 0  80 42 50
0 9 1  38 21 23  0 0  8 44 8
0 9 1  38 21 -23  0 0  8 44 8
0 2 0  0 2 0  0 0  84 4 54
0 4 0  0 30 -25  0 0  60 5 2
0 7 0  0 34 -26  0 0  4 3 1
0 7 0  -15 39 0  0 4  14 8 14
1 7 0  4 40 -10  0 0  10 10 10
*/'@SiSSSyRZuzikSS0T0uzi<SS0T08SUSSS},_HSr:SSe-*aSv9SS,+)aD{SSW606bW|ISS222');
    q(J(M, 0, .42, .25, u * 1.9), /*@lid
0 3 0  0 4 -25  0 0  82 8 52
0 9 1  38 5 -25  0 0  8 10 54
0 4 0  0 9 -25  0 0  40 1 30
*/'@SW:SS{0]uzX:SS02_HS]:SSP)F');
  } else if (kind == 'shop') {
    const c = [G, O, MG][o.n || 0];
    V(u ? K : c, !u * 3);
    q(M, /*@shop
0 6 0  0 18 0  0 0  16 36 16
0 9 1  8 18 8  0 0  2 36 2
0 9 1  8 18 -8  0 0  2 36 2
0 9 0  0 37 0  0 0  20 2 20
0 2 0  0 2 0  0 0  22 4 22
2 3 0  0 39 0  0 0  12 1 12
*/'XSfSSS8L8u[f[SS*L*u[fKSS*L*qSySSS<*<8SUSSS>,>BS{SSS4)4', .025);
    B(0, M, 0, .7, -.205, .26, .16, .01, u ? K : c, 18, 0, !u * 2);
    if (!u) { setup(0, c); item(['hp', 'box', 'up'][o.n || 0], J(M, 0, 1.35 + sin(t * 2) * .04, 0, 0, t), t, 0, c, 1); }
  } else if (kind == 'pad') {
    q(M, /*@pad
0 2 0  0 2 0  0 0  75 3 75
0 1 0  0 5 0  -1 0  70 3 70
2 9 1  32 6 32  0 0  6 6 6
2 9 1  32 6 -32  0 0  6 6 6
*/'8SUSSSt+t0SXSRSo+owtYtSS...wtY3SS...', .02);
    // chevrons light up one after the other towards +z
    for (let i = 0; i < 6; i++) {
      const z = (i >> 1) * .45 - .45, s = i & 1 ? 1 : -1;
      P(0, M, s * .15, .15 + z * .035, z, -.05, s * .69, 0, .42, .02, .06, C, 19, .6 + 8 * max(0, sin(t * 6 - (i >> 1) * 1.5)) ** 4);
    }
  } else if (kind == 'las') {
    V(R, .3 + on * 6);
    q(M, /*@las
0 2 0  0 0 0  0 0  11 1 11
2 1 0  0 11 0  0 0  4 22 4
2 4 0  0 8 0  0 0  5 3 5
2 2 0  0 22 0  0 0  7 2 7
1 3 0  0 25 0  0 0  5 5 5
*/'8SSSSS3)32S_SSS,>,JS[SSS-+-:SjSSS/*/ASmSSS---', .02);
  } else if (kind == 'vent') {
    V(O, .3 + on * 6);
    q(M, /*@vent
0 1 0  0 1 0  0 0  80 3 80
2 1 0  0 6 0  0 0  18 10 18
0 4 1  37 2 0  0 0  4 4 70
2 3 0  0 11 0  0 0  12 1 12
*/'0STSSSy+y2SYSSS:2:LyUSSS,,oBS_SSS4)4');
    B(0, M, 0, .025, 0, .66, .02, .66, W, 15);
  } else if (kind == 'sw') {
    // switch console (front -z): olive pillar, hazard band, status lamps; the lever stands up red and pulses (o.o 0),
    // or lies forward, green (o.o 1)
    const c = u ? G : R;
    V(c, u ? 1.5 : 2.5 + sin(t * 6) * 1.5);
    const F = J(M, 0, .55, 0);
    q(F, /*@sw
0 2 0  0 -26 0  0 0  32 3 26
0 6 0  0 -5 0  0 0  22 42 16
0 4 0  0 -21 0  0 0  23 6 17
0 1 0  0 17 0  0 0  26 5 20
0 3 0  0 4 -8  0 0  14 9 1
0 3 0  0 4 8  0 0  14 9 1
0 3 1  11 4 0  0 0  1 30 4
2 2 1  6 21 0  0 0  6 3 6
*/'8S9SSSH+BXSNSSS>R8HS>SSS?.90SeSSSB-<@SWKSS61)@SW[SS61)D_WSSS)F,>YiSSS.+.', .02);
    P(2, F, 0, .45, 0, 0, 0, H, .07, .2, .07, D, 13);
    const L = J(F, 0, .45, 0, u ? -1.3 : .45);
    P(2, L, 0, .2, 0, 0, 0, 0, .05, .4, .05, D, 13);
    B(1, L, 0, .42, 0, .15, .15, .15, c, 19, A[2]);
  } else if (kind == 'tp') {
    // teleporter: 1.6 m pad with a glowing ring, three short fins, a vortex of cyan and white dashes that rise, turn and narrow
    V(C, 3 + sin(t * 3));
    q(M, /*@tp
2 2 0  0 2 0  0 0  82 4 82
2 3 0  0 4 0  0 0  72 1 72
2 1 0  0 5 0  0 0  64 1 64
2 3 0  0 6 0  0 0  30 1 30
0 1 0  0 14 37  0 0  4 26 12
0 1 1  32 14 -18  0 21  4 26 12
0 3 0  0 28 33  0 0  3 3 5
0 3 1  29 28 -16  0 21  3 3 5
*/':SUSSS{,{BSWSSSq)q2SXSSSi)iBSYSSSF)F0SbySS,B44tbASi,B4@SpuSS++-DqpCSi++-', .02);
    for (let i = 0; i < 36; i++) {
      const h = (i / 36 + t * .4) % 1, a = i * 2.09 + h * 7 + t * 2, r = .58 - h * .3;
      P(0, M, sin(a) * r, .12 + h * 1.9, cos(a) * r, 0, a, -.45, .26 - h * .1, .035, .035, i % 3 ? C : WH, 19, 7 * (1 - h) * Math.min(1, h * 9));
    }
  } else if (kind == 'gren') gren(M, t);
  else if (kind == 'mine') {
    V(R, on ? (sin(t * 14) > 0) * 7 : .3);
    q(M, /*@mine
2 1 0  0 2 0  0 0  26 4 26
2 2 0  0 4 0  0 0  16 2 16
0 4 1  12 2 0  0 0  6 3 4
1 3 0  0 6 0  0 0  3 3 3
*/'2SUSSSB,B:SWSSS8*8L`USSS.+,ASYSSS+++');
  } else if (kind == 'bud') {
    // buddy drone: white shell, blue eye, rotor
    setup(0, [.62, .64, .68]);
    V(U, 5);
    q(M, /*@bud
1 0 0  0 0 0  0 0  24 20 26
0 2 0  0 1 -9  0 0  18 7 10
0 1 1  13 -2 0  0 0  6 8 12
2 2 0  0 12 0  0 0  3 6 3
1 3 0  0 1 -13  0 0  7 6 3
*/')SSSSS@<B8STJSS:/24aQSSS.04:S`SSS+.+ASTFSS/.+');
    q(J(M, 0, .155, 0, 0, t * 40), /*@rotor
0 2 0  0 0 0  0 0  38 1 4
0 2 0  0 0 0  0 16  38 1 4
*/'8SSSSSN),8SSSSdN),');
  }
  setup();
}
