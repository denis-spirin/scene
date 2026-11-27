// Procedural models, part 2: weapons (view model), pickups, props.
import { P, J, B, Q, setup, E, O, D, K, W, L, C, R, G, Y, U } from './models.js';

const { sin, cos, abs, PI } = Math, H = PI / 2;
// muzzle position of each weapon in the camera frame
export const WMUZ = [[.136, -.151, -.517], [.107, -.179, -.827], [.117, -.193, -.864], [.147, -.21, -.821], [.117, -.193, -.864], [.117, -.193, -.864]];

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
export function weapon(type, M, k, b, t, o) {
  setup(1, WT);
  if (type > 3) type = 2;   // placeholder for the lance and the arc caster
  const p = WP[type], g = J(M, p[0] + cos(b) * .008, p[1] + abs(sin(b)) * .012 + k * .02, p[2] + k * p[3], k * p[4], .1);
  gun(type, g, k, t);
  setup();
}

const PC = { hp: G, ar: U, a1: R, a2: C, a3: O, w1: R, w2: C, w3: O, key: Y };
// Pickup. type: 'hp','ar','a1','a2','a3','w1','w2','w3','key'. M: frame at the floor. t: time.
export function pickup(type, M, t, n) {
  setup();
  if (type == 'a' || type == 'w') type += Math.min(n, 3);   // placeholder: ammo 4 and weapons 4, 5 look like 3
  if (!PC[type]) type = 'key';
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
  } else { setup(0, W, 1.6, 9); gun(type[1] * 1, J(h, 0, 0, .1, .2), 0, t); setup(); }
}

// Other props. kind: 'bar' barrel, 'exit' exit pad (o.on: 1 = active), 'door' door slab (2 m wide, 2.4 m high)
export function prop(kind, M, t, o) {
  setup();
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
