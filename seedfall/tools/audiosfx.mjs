// Readable source of the effect table. Encodes it into the D string in src/audio.js.
//   node tools/audiosfx.mjs
// Layer keys: w wave (0 sin, 1 tri, 2 saw, 3 square, 4 noise; noise f = sample-and-hold rate),
// f [f0, f1] Hz (pitch moves from f0 toward f1 with rate k per s), a/h/d attack/hold/decay s,
// v volume, c [c0, c1] filter cutoff Hz (log sweep over the layer), m 'lp'|'bp'|'hp' (none = no filter),
// q resonance index (0..22), dr drive gain (tanh), mod [Hz, depth] frequency modulation,
// arp [step s, semitones per step], de start delay s, cr sample-hold crush (samples).
import fs from 'node:fs';

const W = 54000; // white noise
const S = [
  // 0 pistol
  [1, { w: 4, f: [W], d: .11, v: 1, c: [3000, 700], m: 'bp', q: 2, dr: 2 }, { w: 1, f: [320, 90], k: 35, d: .1, v: .6, dr: 3 }, { w: 4, f: [W], d: .025, v: .6, c: [4000], m: 'hp' }],
  // 1 shotgun
  [1, { w: 4, f: [W], d: .5, v: 1, c: [4000, 250], m: 'lp', q: 1, dr: 4 }, { w: 0, f: [140, 38], k: 12, d: .5, v: 1.3, dr: 3 }, { w: 4, f: [W], d: .05, v: .7, c: [2500], m: 'hp' }, { w: 4, f: [W], d: .25, de: .03, v: .4, c: [1200, 400], m: 'bp', q: 3 }],
  // 2 pulse rifle
  [.6, { w: 2, f: [1300, 380], k: 28, d: .085, v: .7, c: [3000, 700], m: 'lp', q: 6 }, { w: 0, f: [300, 120], k: 30, d: .06, v: .6 }, { w: 4, f: [W], d: .02, v: .2, c: [5000], m: 'hp' }],
  // 3 rocket fire
  [.75, { w: 0, f: [110, 38], k: 14, d: .35, v: 1.2, dr: 3 }, { w: 4, f: [W], a: .04, h: .15, d: .6, v: 1.2, c: [500, 2600], m: 'bp', q: 3 }, { w: 4, f: [W], d: .06, v: .5, c: [1500], m: 'lp' }],
  // 4 explosion
  [1, { w: 4, f: [4000, 150], k: 2.5, d: 2.2, v: 1, c: [2500, 90], m: 'lp', q: 1, dr: 5 }, { w: 0, f: [75, 28], k: 3, d: 1.6, v: 1.2, dr: 2 }, { w: 4, f: [W], d: .12, v: .7, c: [1800], m: 'hp', dr: 2 }, { w: 4, f: [600, 80], k: 1.5, a: .05, d: 2.5, v: .5, c: [300, 60], m: 'lp', q: 2 }],
  // 5 wall impact
  [.5, { w: 4, f: [W], d: .045, v: .8, c: [3500], m: 'bp', q: 3 }, { w: 0, f: [2600, 1700], k: 6, d: .12, v: .25, de: .005 }],
  // 6 robot hit
  [.8, { w: 0, f: [420], d: .3, v: .8, mod: [593, 2.2] }, { w: 3, f: [180, 120], k: 20, d: .06, v: .5, c: [1500], m: 'lp' }, { w: 4, f: [W], d: .03, v: .6, c: [2500], m: 'bp', q: 2 }, { w: 0, f: [1130], d: .18, v: .3, mod: [1610, 1.5] }],
  // 7 enemy alert
  [.65, { w: 3, f: [380, 900], k: 10, a: .01, h: .08, d: .12, v: .7, c: [2800], m: 'lp', q: 4, mod: [28, .08], cr: 3 }, { w: 2, f: [620, 1300], k: 12, a: .01, h: .05, d: .15, v: .6, c: [3000], m: 'lp', q: 4, mod: [36, .1], de: .14 }],
  // 8 enemy death
  [.9, { w: 4, f: [2500, 300], k: 4, d: .45, v: 1, c: [1800, 500], m: 'bp', q: 2, dr: 5, cr: 6 }, { w: 2, f: [700, 50], k: 2.5, h: .25, d: .6, v: .8, c: [2500, 200], m: 'lp', q: 5, mod: [17, .25] }, { w: 0, f: [90, 40], k: 10, d: .25, v: .8, dr: 2 }],
  // 9 player hurt
  [.85, { w: 0, f: [130, 55], k: 22, d: .22, v: 1, dr: 3 }, { w: 1, f: [98, 82], k: 3, h: .08, d: .3, v: .6, mod: [7, .05] }, { w: 4, f: [W], d: .08, v: .4, c: [600], m: 'lp' }, { w: 3, f: [240, 150], k: 8, h: .05, d: .2, v: .4, c: [900], m: 'lp', q: 2 }],
  // 10 item pickup
  [.55, { w: 1, f: [880], h: .02, d: .14, v: .8, arp: [.055, 7] }, { w: 0, f: [1760], d: .12, v: .3, arp: [.055, 7] }],
  // 11 weapon pickup
  [.7, { w: 3, f: [220], h: .2, d: .25, v: .6, c: [1800], m: 'lp', q: 2, arp: [.07, 3.5] }, { w: 0, f: [110], h: .2, d: .25, v: .7, arp: [.07, 3.5] }, { w: 4, f: [W], d: .05, v: .6, c: [2200], m: 'bp', q: 3 }, { w: 0, f: [520], d: .2, v: .3, mod: [730, 2] }],
  // 12 key pickup
  [.6, { w: 0, f: [1046], h: .15, d: .25, v: .7, arp: [.06, 3.5] }, { w: 1, f: [2093], h: .12, d: .25, v: .3, arp: [.06, 3.5], de: .03 }],
  // 13 door
  [.7, { w: 4, f: [W], a: .03, h: .3, d: .3, v: .3, c: [4500, 2000], m: 'hp' }, { w: 2, f: [95, 140], k: 3, a: .05, h: .35, d: .15, v: .6, c: [700], m: 'lp', q: 3, mod: [13, .04] }, { w: 0, f: [85, 45], k: 15, d: .15, v: .9, de: .55, dr: 2 }],
  // 14 footstep
  [.35, { w: 0, f: [190, 80], k: 40, d: .09, v: 1, dr: 2 }, { w: 4, f: [W], d: .05, v: .6, c: [1400], m: 'lp' }, { w: 0, f: [760], d: .08, v: .25, mod: [1070, 1.2] }],
  // 15 landing
  [.75, { w: 0, f: [100, 40], k: 20, d: .22, v: 1, dr: 2 }, { w: 4, f: [W], d: .14, v: .6, c: [900], m: 'lp' }, { w: 0, f: [620], d: .1, v: .2, mod: [870, 1.5] }],
  // 16 enemy bolt
  [.55, { w: 2, f: [1000, 180], k: 10, d: .22, v: .7, c: [2200, 500], m: 'lp', q: 6 }, { w: 0, f: [500, 120], k: 12, d: .18, v: .6, mod: [60, .15] }],
  // 17 enemy melee
  [.9, { w: 4, f: [W], a: .05, d: .1, v: .6, c: [700, 3500], m: 'bp', q: 3 }, { w: 0, f: [300], d: .25, v: .7, mod: [423, 2.5], de: .1 }, { w: 0, f: [120, 50], k: 20, d: .15, v: .9, de: .1, dr: 2 }],
  // 18 teleporter
  [.7, { w: 2, f: [140], a: .1, h: .8, d: .35, v: .6, c: [600, 6000], m: 'lp', q: 5, arp: [.05, 1.5], mod: [7, .02] }, { w: 4, f: [W], a: .4, h: .5, d: .3, v: .4, c: [400, 7000], m: 'bp', q: 4 }, { w: 0, f: [280], a: .1, h: .8, d: .35, v: .3, arp: [.05, 1.5] }],
  // 19 empty click
  [.45, { w: 3, f: [2200], d: .012, v: .6, c: [3000], m: 'hp' }, { w: 0, f: [1300, 900], k: 30, d: .025, v: .5, de: .04 }],
  // 20 UI confirm
  [.55, { w: 1, f: [660], h: .08, d: .25, v: .7, arp: [.07, 7] }, { w: 0, f: [1320], h: .08, d: .22, v: .35, arp: [.07, 7] }],
  // 21 boss roar
  [1, { w: 2, f: [75, 48], k: 1.5, a: .15, h: .8, d: .6, v: .8, c: [1400, 350], m: 'lp', q: 4, dr: 5, mod: [23, .25] }, { w: 3, f: [56, 38], k: 1.2, a: .15, h: .8, d: .6, v: .6, c: [900, 250], m: 'lp', q: 2, dr: 4, mod: [31, .3] }, { w: 4, f: [2000, 400], k: 1, a: .2, h: .6, d: .7, v: .5, c: [700], m: 'bp', q: 2, dr: 3 }],
  // 22 player death
  [.9, { w: 3, f: [440, 40], k: 1.6, h: .5, d: 1, v: .6, c: [2200, 150], m: 'lp', q: 4, mod: [5, .04] }, { w: 1, f: [220, 25], k: 1.4, h: .5, d: 1, v: .6 }, { w: 4, f: [1500, 100], k: 2, d: 1.4, v: .4, c: [800, 100], m: 'lp' }],
  // 23 denied
  [.6, { w: 3, f: [110], h: .25, d: .06, v: .5, c: [1100], m: 'lp' }, { w: 2, f: [116], h: .25, d: .06, v: .5, c: [1100], m: 'lp' }],
  // 24 music kick
  [1, { w: 0, f: [190, 48], k: 25, d: .4, v: 1, dr: 2.5 }, { w: 4, f: [W], d: .012, v: .4, c: [3500], m: 'lp' }, { w: 1, f: [420, 150], k: 40, d: .04, v: .4 }],
  // 25 music snare
  [.9, { w: 4, f: [W], d: .18, v: .8, c: [1900], m: 'bp', q: 1, dr: 2 }, { w: 1, f: [200, 160], k: 10, d: .09, v: .6 }, { w: 4, f: [8000], d: .06, v: .3, c: [5000], m: 'hp', cr: 2 }],
  // 26 music hat
  [.8, { w: 4, f: [W], d: .045, v: 1, c: [7500], m: 'hp', q: 2 }],
  // 27 music metal perc
  [.8, { w: 0, f: [520], d: .14, v: .7, mod: [735, 3] }, { w: 4, f: [W], d: .02, v: .4, c: [3000], m: 'bp', q: 3 }],
  // 28 music bass (base 56.57 Hz = code 12)
  [.9, { w: 2, f: [56.57], a: .003, d: .3, v: .7, c: [1800, 140], m: 'lp', q: 5, dr: 2.5 }, { w: 3, f: [113.1], a: .003, d: .2, v: .25, c: [1200, 140], m: 'lp', q: 2 }, { w: 0, f: [56.57], d: .3, v: .5 }],
  // 29 music lead (base 226.3 Hz = code 28)
  [.8, { w: 3, f: [226.3], a: .003, d: .25, v: .6, c: [3200, 700], m: 'lp', q: 4, mod: [5.5, .006] }, { w: 2, f: [452.5], d: .15, v: .25, c: [2500, 600], m: 'lp' }],
  // 30 music ping (base 452.5 Hz = code 36)
  [.7, { w: 0, f: [452.5], d: 1.4, v: .7, mod: [1584, .5] }, { w: 1, f: [452.5], d: 1.2, v: .4 }],
  // 31 music bass, driven (used at high intensity)
  [1, { w: 2, f: [56.57], a: .003, d: .3, v: 1, c: [2500, 250], m: 'lp', q: 16, dr: 2, cr: 2 }, { w: 3, f: [56.57], a: .003, d: .25, v: .4, c: [1500, 200], m: 'lp', q: 4, mod: [.5, .01] }, { w: 0, f: [56.57], d: .3, v: .4 }],
];

const lg = (x) => 8 * Math.log2(x);
const M = { lp: 0, bp: 1, hp: 2 };
const enc = (v) => { v = Math.max(0, Math.min(91, Math.round(v))); if (v == 57) v = 58; return String.fromCharCode(v + 35); };
const layer = (L) => {
  const f = L.f, c = L.c || [20], mod = L.mod || [1, 0], arp = L.arp || [0, 0];
  const v = [L.w, lg(f[0] / 20), lg((f[1] ?? f[0]) / 20), L.k ? lg(L.k) : 0, 40 * Math.sqrt(L.a || 0), 40 * Math.sqrt(L.h || 0), 30 * Math.sqrt(L.d || 0), (L.v ?? 1) * 60,
    lg(c[0] / 20), lg((c[1] ?? c[0]) / 20), (L.m ? M[L.m] : 3) + 4 * (L.q || 0), L.dr ? lg(L.dr) : 0, lg(mod[0]), mod[1] * 20, arp[0] * 100, arp[1] * 4 + 46, 40 * Math.sqrt(L.de || 0), L.cr || 0];
  if (!arp[0]) v[15] = 0;
  return v.map(enc).join('').replace(/#+$/, '');
};
const D = S.map(([lv, ...ls]) => enc(lv * 60) + ls.map(layer).join('!')).join(' ');
const p = new URL('../src/audio.js', import.meta.url);
const src = fs.readFileSync(p, 'utf8').replace(/const D = ".*?";/, () => `const D = ${JSON.stringify(D)};`);
fs.writeFileSync(p, src);
console.log(`D: ${D.length} chars, ${S.length} sounds`);
