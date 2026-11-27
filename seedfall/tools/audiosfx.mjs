// Readable source of the sound table. Encodes it into the D string in src/audio.js.
//   node tools/audiosfx.mjs
// Sound: [level (peak), random pitch spread in % (0 = always in tune), ...layers].
// Layer keys: w wave (0 sin, 1 tri, 2 saw, 3 square, 4 noise; noise f = sample-and-hold rate),
// f [f0, f1] Hz (pitch moves from f0 toward f1 with rate k per s), a/h/d attack/hold/decay s,
// v volume, c [c0, c1] filter cutoff Hz (log sweep over the layer), m 'lp'|'bp'|'hp' (none = no filter),
// q resonance index (0..22), de start delay s, dr drive gain (tanh), mod [Hz, depth] frequency modulation,
// arp [step s, semitones, wrap]: step n transposes by (n % wrap + 1) * semitones; a step longer than the layer
// is a fixed transposition (the pitch grid of f is 1/8 octave, use this for exact musical intervals),
// cr sample-hold crush (samples).
// Ids 0-55 are the effects of SPEC 10; 56+ are music instruments (pitched ones at 56.57, 226.3 or 452.5 Hz).
import fs from 'node:fs';

const W = 54000; // white noise
const lp = 'lp', bp = 'bp', hp = 'hp';
const S = [
  // 0 sidearm: hp click, band-passed crack, tonal punch, sub, short room tail
  [1, 4, { w: 4, f: [W], d: .012, v: .8, c: [7000], m: hp }, { w: 4, f: [W], d: .1, v: 1, c: [3200, 800], m: bp, q: 2, dr: 3 },
    { w: 1, f: [360, 90], k: 40, d: .11, v: .75, dr: 3 }, { w: 0, f: [150, 45], k: 25, d: .1, v: .7 }, { w: 4, f: [W], a: .005, d: .45, v: .3, c: [1800, 300], m: lp, de: .015 }],
  // 1 shotgun: driven noise blast, sub boom, crack, mid tail, pump action (two clacks)
  [1, 4, { w: 4, f: [W], d: .55, v: 1, c: [4500, 200], m: lp, q: 1, dr: 4 }, { w: 0, f: [120, 35], k: 10, d: .5, v: 1.3, dr: 3 }, { w: 4, f: [W], d: .05, v: .8, c: [2500], m: hp },
    { w: 4, f: [W], d: .35, de: .03, v: .4, c: [1200, 300], m: bp, q: 3 }, { w: 4, f: [W], d: .03, v: .3, c: [2000], m: bp, q: 5, de: .42 }, { w: 4, f: [W], d: .04, v: .35, c: [1300], m: bp, q: 5, de: .52 }],
  // 2 pulse rifle: resonant saw zap down, square body, sub punch, tick
  [.7, 6, { w: 2, f: [1500, 350], k: 30, d: .09, v: .7, c: [3500, 800], m: lp, q: 6, mod: [90, .2] }, { w: 3, f: [750, 200], k: 35, d: .06, v: .3, c: [2000], m: lp },
    { w: 0, f: [220, 70], k: 30, d: .06, v: .7 }, { w: 4, f: [W], d: .015, v: .3, c: [5000], m: hp }],
  // 3 launcher: thump, rising whoosh, blast click, rumble tail
  [.9, 4, { w: 0, f: [110, 40], k: 12, d: .3, v: .8, dr: 3 }, { w: 4, f: [W], a: .02, h: .3, d: .4, v: 1.2, c: [700, 2500], m: bp, q: 2, cr: 3 },
    { w: 4, f: [W], d: .07, v: .6, c: [1500], m: lp }, { w: 2, f: [180, 420], k: 4, a: .02, h: .25, d: .3, v: .25, c: [1500], m: lp, mod: [31, .2] }],
  // 4 explosion: crushed noise roar, sub drop, crack, deep rumble, extra sub body
  [1, 6, { w: 4, f: [4000, 150], k: 2.5, d: 2.2, v: 1, c: [2500, 90], m: lp, q: 1, dr: 5 }, { w: 0, f: [70, 26], k: 2.5, h: .1, d: 1.8, v: 1.4, dr: 2 },
    { w: 4, f: [W], d: .12, v: .7, c: [1800], m: hp, dr: 2 }, { w: 4, f: [600, 80], k: 1.5, a: .05, d: 2.5, v: .6, c: [300, 60], m: lp, q: 2 }, { w: 0, f: [45], a: .01, h: .2, d: .9, v: .7 }],
  // 5 wall impact
  [.5, 15, { w: 4, f: [W], d: .045, v: .8, c: [3500], m: bp, q: 3 }, { w: 0, f: [2600, 1700], k: 6, d: .12, v: .25, de: .005 }],
  // 6 hit confirm: bright tick on top (cuts through a fight), metal ring, thunk, noise
  [1, 8, { w: 0, f: [2400], d: .07, v: 1 }, { w: 0, f: [420], d: .22, v: .45, mod: [593, 2.2] }, { w: 3, f: [180, 120], k: 20, d: .06, v: .4, c: [1500], m: lp },
    { w: 4, f: [W], d: .04, v: .7, c: [4000], m: hp }],
  // 7 enemy alert
  [.65, 0, { w: 3, f: [380, 900], k: 10, a: .01, h: .08, d: .12, v: .7, c: [2800], m: lp, q: 4, mod: [28, .08], cr: 3 }, { w: 2, f: [620, 1300], k: 12, a: .01, h: .05, d: .15, v: .6, c: [3000], m: lp, q: 4, mod: [36, .1], de: .14 }],
  // 8 enemy death: crushed burst, falling resonant saw, sub, sparks, metal clang
  [1, 6, { w: 4, f: [2500, 300], k: 4, d: .45, v: 1, c: [1800, 500], m: bp, q: 2, dr: 5, cr: 6 }, { w: 2, f: [700, 50], k: 2.5, h: .25, d: .6, v: .8, c: [2500, 200], m: lp, q: 5, mod: [17, .25] },
    { w: 0, f: [90, 35], k: 8, d: .35, v: 1, dr: 2 }, { w: 4, f: [W], d: .3, v: .25, c: [5000], m: hp, cr: 3, de: .05 }, { w: 0, f: [600], d: .5, v: .25, mod: [870, 2.5] }],
  // 9 player hurt: body thump, low groan, crunch
  [.9, 6, { w: 0, f: [130, 55], k: 22, d: .22, v: 1, dr: 3 }, { w: 1, f: [98, 82], k: 3, h: .08, d: .3, v: .6, mod: [7, .05] }, { w: 4, f: [W], d: .1, v: .6, c: [1400], m: bp, q: 2, dr: 3 },
    { w: 3, f: [240, 150], k: 8, h: .05, d: .2, v: .4, c: [900], m: lp, q: 2 }],
  // 10 item pickup
  [.55, 0, { w: 1, f: [587], h: .02, d: .14, v: .8, arp: [.055, 7] }, { w: 0, f: [1175], d: .12, v: .3, arp: [.055, 7] }],
  // 11 weapon pickup
  [.7, 0, { w: 3, f: [190], h: .2, d: .25, v: .6, c: [1800], m: lp, q: 2, arp: [.07, 4] }, { w: 0, f: [95], h: .2, d: .25, v: .7, arp: [.07, 4] }, { w: 4, f: [W], d: .05, v: .6, c: [2200], m: bp, q: 3 },
    { w: 0, f: [520], d: .2, v: .3, mod: [730, 2] }],
  // 12 key / power cell
  [.6, 0, { w: 0, f: [880], h: .15, d: .25, v: .7, arp: [.06, 3] }, { w: 1, f: [1760], h: .12, d: .25, v: .3, arp: [.06, 3], de: .03 }],
  // 13 door
  [.7, 0, { w: 4, f: [W], a: .03, h: .3, d: .3, v: .3, c: [4500, 2000], m: hp }, { w: 2, f: [95, 140], k: 3, a: .05, h: .35, d: .15, v: .6, c: [700], m: lp, q: 3, mod: [13, .04] },
    { w: 0, f: [85, 45], k: 15, d: .15, v: .9, de: .55, dr: 2 }],
  // 14 footstep: soft thud + scuff + grit, no ring
  [.3, 16, { w: 0, f: [140, 55], k: 30, a: .002, d: .08, v: 1 }, { w: 4, f: [W], d: .045, v: .4, c: [1100], m: lp }, { w: 4, f: [W], d: .015, v: .15, c: [3000], m: bp, q: 2 }],
  // 15 landing
  [.75, 6, { w: 0, f: [100, 40], k: 20, d: .22, v: 1, dr: 2 }, { w: 4, f: [W], d: .14, v: .6, c: [900], m: lp }, { w: 0, f: [620], d: .1, v: .2, mod: [870, 1.5] }],
  // 16 enemy bolt
  [.55, 8, { w: 2, f: [1000, 180], k: 10, d: .22, v: .7, c: [2200, 500], m: lp, q: 6 }, { w: 0, f: [500, 120], k: 12, d: .18, v: .6, mod: [60, .15] }],
  // 17 enemy melee
  [.9, 6, { w: 4, f: [W], a: .05, d: .1, v: .6, c: [700, 3500], m: bp, q: 3 }, { w: 0, f: [300], d: .25, v: .7, mod: [423, 2.5], de: .1 }, { w: 0, f: [120, 50], k: 20, d: .15, v: .9, de: .1, dr: 2 }],
  // 18 exit teleporter
  [.7, 0, { w: 2, f: [140], a: .1, h: .8, d: .35, v: .6, c: [600, 6000], m: lp, q: 5, arp: [.05, 1.5], mod: [7, .02] }, { w: 4, f: [W], a: .4, h: .5, d: .3, v: .4, c: [400, 7000], m: bp, q: 4 },
    { w: 0, f: [280], a: .1, h: .8, d: .35, v: .3, arp: [.05, 1.5] }],
  // 19 empty click
  [.45, 4, { w: 3, f: [2200], d: .012, v: .6, c: [3000], m: hp }, { w: 0, f: [1300, 900], k: 30, d: .025, v: .5, de: .04 }],
  // 20 upgrade chosen
  [.55, 0, { w: 1, f: [440], h: .08, d: .25, v: .7, arp: [.07, 7] }, { w: 0, f: [880], h: .08, d: .22, v: .35, arp: [.07, 7] }],
  // 21 boss roar
  [1, 0, { w: 2, f: [75, 48], k: 1.5, a: .15, h: .8, d: .6, v: .8, c: [1400, 350], m: lp, q: 4, dr: 5, mod: [23, .25] }, { w: 3, f: [56, 38], k: 1.2, a: .15, h: .8, d: .6, v: .6, c: [900, 250], m: lp, q: 2, dr: 4, mod: [31, .3] },
    { w: 4, f: [2000, 400], k: 1, a: .2, h: .6, d: .7, v: .5, c: [700], m: bp, q: 2, dr: 3 }],
  // 22 player death
  [.9, 0, { w: 3, f: [440, 40], k: 1.6, h: .5, d: 1, v: .6, c: [2200, 150], m: lp, q: 4, mod: [5, .04] }, { w: 1, f: [220, 25], k: 1.4, h: .5, d: 1, v: .6 }, { w: 4, f: [1500, 100], k: 2, d: 1.4, v: .4, c: [800, 100], m: lp }],
  // 23 denied
  [.6, 0, { w: 3, f: [110], h: .25, d: .06, v: .5, c: [1100], m: lp }, { w: 2, f: [116], h: .25, d: .06, v: .5, c: [1100], m: lp }],
  // 24 lance: supersonic crack, driven rail sweep down, heavy body, electric hiss tail, metal ring
  [1, 3, { w: 4, f: [W], d: .025, v: 1, c: [5000], m: hp }, { w: 2, f: [3000, 150], k: 12, d: .45, v: .9, c: [9000, 900], m: lp, q: 6, dr: 3 }, { w: 0, f: [95, 32], k: 8, d: .4, v: .9, dr: 2 },
    { w: 4, f: [W], d: 1.4, v: .7, c: [4000, 400], m: bp, q: 4, de: .02, mod: [50, .3] }, { w: 0, f: [1760], d: 1.3, v: .35, mod: [2490, .8], de: .01 }],
  // 25 arc zap: buzzy sample-hold crackle, no low transient; wide random pitch so 12 retriggers per s blend
  [.6, 30, { w: 4, f: [3000], a: .008, h: .05, d: .08, v: 1, c: [3500], m: bp, q: 3, dr: 3 }, { w: 2, f: [160], a: .008, h: .05, d: .08, v: .5, c: [2000], m: hp, dr: 4, mod: [37, .6], cr: 3 },
    { w: 4, f: [W], a: .004, d: .04, v: .4, c: [6000], m: hp }],
  // 26 charge up: rising resonant saw, sine, airy noise (1 s)
  [.7, 0, { w: 2, f: [110, 1320], k: 2, a: .95, h: .05, d: .06, v: .6, c: [300, 5000], m: lp, q: 8, mod: [9, .02] }, { w: 0, f: [220, 2640], k: 2, a: .95, h: .05, d: .06, v: .5 },
    { w: 4, f: [W], a: .9, h: .05, d: .05, v: .15, c: [1000, 8000], m: bp, q: 4 }],
  // 27 grenade bounce: metal clink + knock
  [.5, 15, { w: 0, f: [1600], d: .12, v: .5, mod: [2240, 1.5] }, { w: 0, f: [260, 130], k: 40, d: .05, v: .8 }, { w: 4, f: [W], d: .015, v: .5, c: [3000], m: bp, q: 2 }],
  // 28 crit ting: high bell partials, air click
  [1, 0, { w: 0, f: [3140], d: .45, v: .8, mod: [4400, .3] }, { w: 0, f: [4700], d: .25, v: .4 }, { w: 1, f: [2350], d: .15, v: .3 }, { w: 4, f: [W], d: .01, v: .5, c: [8000], m: hp }],
  // 29 scrap pickup: tonal pluck (stays musical when the game raises the rate)
  [.6, 0, { w: 1, f: [1046], a: .001, d: .13, v: .8, c: [6000, 1500], m: lp }, { w: 0, f: [2093], d: .06, v: .3 }],
  // 30 shop buy: two-note blip up, cash ching, bell
  [.7, 0, { w: 3, f: [660], h: .05, d: .12, v: .4, c: [3000], m: lp, arp: [.07, 5] }, { w: 4, f: [W], d: .25, de: .12, v: .4, c: [5000], m: bp, q: 6 },
    { w: 0, f: [2637], d: .5, v: .3, mod: [3700, .3], de: .12 }, { w: 0, f: [1318], d: .4, de: .12, v: .3 }],
  // 31 alarm: two-tone klaxon, 2 x 2 tones of 0.3 s
  [.8, 0, { w: 3, f: [860], a: .02, h: 1.1, d: .1, v: .6, c: [2200], m: lp, q: 3, dr: 2, arp: [.3, -5, 2] }, { w: 2, f: [870], a: .02, h: 1.1, d: .1, v: .4, c: [1800], m: lp, arp: [.3, -5, 2] }],
  // 32 shield hit: FM energy hum, resonant sweep, fizz
  [.7, 10, { w: 0, f: [330], d: .22, v: .7, mod: [495, 1.2] }, { w: 2, f: [900, 300], k: 20, d: .15, v: .4, c: [1500], m: bp, q: 8 }, { w: 4, f: [W], d: .04, v: .4, c: [4000], m: hp }],
  // 33 shield break: glass shatter, falling saw, glass partial, thump
  [.9, 5, { w: 4, f: [W], d: .5, v: .8, c: [6000, 2000], m: bp, q: 3 }, { w: 2, f: [1400, 80], k: 5, d: .6, v: .6, c: [4000, 300], m: lp, q: 6, dr: 2 },
    { w: 0, f: [2900], d: .5, v: .3, mod: [4100, .6] }, { w: 0, f: [120, 40], k: 8, d: .3, v: .8 }],
  // 34 sniper charge whine: 1.2 s rising sine + edge, ends just before the shot
  [.5, 0, { w: 0, f: [400, 3000], k: 1.2, a: 1.1, h: .03, d: .05, v: .7, mod: [11, .01] }, { w: 2, f: [200, 1500], k: 1.2, a: 1.1, h: .03, d: .05, v: .2, c: [2000], m: lp }],
  // 35 sniper shot: crack, dark driven sweep, boom, tail
  [1, 4, { w: 4, f: [W], d: .02, v: 1, c: [4000], m: hp }, { w: 2, f: [1800, 60], k: 18, d: .3, v: .8, c: [6000, 400], m: lp, q: 3, dr: 4 }, { w: 0, f: [80, 30], k: 6, d: .45, v: 1.2, dr: 2 },
    { w: 4, f: [W], h: .15, d: .7, v: .5, c: [900, 200], m: lp, de: .02 }],
  // 36 bomber beep
  [.6, 0, { w: 3, f: [1760], h: .035, d: .03, v: .6, c: [5000], m: lp }, { w: 0, f: [3520], h: .035, d: .03, v: .2 }],
  // 37 mortar launch: hollow thoomp + shell whistle
  [.9, 6, { w: 0, f: [170, 55], k: 14, d: .35, v: 1.2, dr: 2 }, { w: 4, f: [W], d: .3, v: .7, c: [350], m: bp, q: 2, dr: 2 }, { w: 0, f: [700, 1500], k: 3, a: .1, d: .5, v: .15, de: .1 }],
  // 38 teleport-in: rising sweep, noise riser, sparkle arp, arrival thump
  [.8, 0, { w: 2, f: [90, 1400], k: 3, a: .5, d: .25, v: .5, c: [400, 7000], m: lp, q: 7 }, { w: 4, f: [W], a: .5, d: .3, v: .35, c: [600, 8000], m: bp, q: 5 },
    { w: 0, f: [880], h: .5, d: .3, v: .2, de: .2, arp: [.04, 3, 6] }, { w: 0, f: [80, 40], k: 10, d: .3, v: .9, de: .65 }],
  // 39 jump pad: boing up + whoosh
  [.8, 5, { w: 0, f: [140, 800], k: 7, d: .4, v: .8, dr: 1.5 }, { w: 4, f: [W], a: .02, d: .45, v: .5, c: [500, 5000], m: bp, q: 3 }, { w: 1, f: [280, 1600], k: 7, d: .3, v: .3 }],
  // 40 chest open: creak, clunk, sparkle
  [.7, 5, { w: 2, f: [120, 90], k: 2, a: .02, h: .2, d: .1, v: .3, c: [900], m: lp, q: 6, mod: [19, .1] }, { w: 0, f: [130, 60], k: 20, d: .12, v: .8, de: .3 },
    { w: 1, f: [880], d: .4, v: .3, de: .35, arp: [.05, 4, 4] }],
  // 41 laser hazard burn: sizzle + driven buzz
  [.6, 10, { w: 4, f: [W], a: .01, d: .35, v: .7, c: [3000], m: hp, cr: 3 }, { w: 2, f: [100], d: .3, v: .5, c: [2000], m: lp, dr: 5 }, { w: 0, f: [1800], d: .2, v: .15, mod: [7, .1] }],
  // 42 flame vent burst: roaring noise, low wobble, crackle
  [.9, 8, { w: 4, f: [W], a: .04, h: .25, d: .6, v: 1, c: [500, 2500], m: lp, q: 2, dr: 3 }, { w: 0, f: [55], a: .03, h: .2, d: .5, v: .4, mod: [9, .2] },
    { w: 4, f: [W], a: .02, d: .3, v: .25, c: [3000], m: hp, cr: 4 }],
  // 43 melee swing: band-pass whoosh up
  [.6, 10, { w: 4, f: [W], a: .05, d: .14, v: 1, c: [500, 2800], m: bp, q: 4 }, { w: 0, f: [180, 120], k: 10, a: .03, d: .1, v: .3 }],
  // 44 dash: whoosh down, thup, air
  [.7, 6, { w: 4, f: [W], a: .015, h: .05, d: .25, v: 1, c: [2500, 400], m: bp, q: 3 }, { w: 0, f: [220, 70], k: 15, d: .15, v: .6 }, { w: 4, f: [W], a: .01, d: .08, v: .15, c: [6000], m: hp }],
  // 45 double jump: fwip up + small chime
  [.6, 5, { w: 0, f: [300, 1000], k: 18, d: .14, v: .7 }, { w: 4, f: [W], a: .01, d: .1, v: .4, c: [2500], m: bp, q: 2 }, { w: 1, f: [1318], d: .1, v: .2, de: .04 }],
  // 46 secret found: diminished arp (mystery) + long high ping
  [.7, 0, { w: 1, f: [440], h: .02, d: .5, v: .5, arp: [.11, 3, 4] }, { w: 0, f: [880], d: .5, v: .3, arp: [.11, 3, 4] }, { w: 0, f: [2093], d: 1.2, v: .25, de: .45, mod: [2960, .3] }],
  // 47 boss phase change: sub drop, driven saw fifth chord, roar rumble, metal clang, transient
  [1, 0, { w: 0, f: [110, 28], k: 2, h: .2, d: 1.6, v: 1.3, dr: 3 }, { w: 2, f: [55], h: .3, d: 1.4, v: .6, c: [1800, 150], m: lp, q: 6, dr: 4, mod: [5, .03] },
    { w: 2, f: [55], h: .3, d: 1.4, v: .4, c: [1800, 150], m: lp, q: 6, dr: 4, arp: [5, 7] }, { w: 4, f: [W], d: 1.8, v: .8, c: [2500, 100], m: lp, dr: 4 },
    { w: 0, f: [440], d: 1.2, v: .3, mod: [622, 2] }, { w: 4, f: [W], d: .05, v: .6, c: [5000], m: hp }],
  // 48 victory: fanfare 0-4-7-12 on root 113.1 Hz (two octaves up), then the major chord over the bass
  [1, 0, { w: 3, f: [452.5], h: .1, d: .12, v: .4, c: [3000], m: lp }, { w: 3, f: [452.5], h: .1, d: .12, v: .4, c: [3000], m: lp, arp: [5, 4], de: .15 },
    { w: 3, f: [452.5], h: .1, d: .12, v: .4, c: [3000], m: lp, arp: [5, 7], de: .3 }, { w: 3, f: [905], h: .5, d: .9, v: .45, c: [3500, 1200], m: lp, mod: [5.5, .01], de: .45 },
    { w: 1, f: [226.3], a: .02, h: .5, d: 1, v: .4, de: .45 }, { w: 1, f: [226.3], a: .02, h: .5, d: 1, v: .35, arp: [5, 4], de: .45 },
    { w: 1, f: [226.3], a: .02, h: .5, d: 1, v: .35, arp: [5, 7], de: .45 }, { w: 0, f: [113.1], h: .5, d: 1, v: .5, de: .45 }],
  // 49 UI click
  [.4, 3, { w: 3, f: [2600], d: .006, v: .5, c: [1500], m: hp }, { w: 0, f: [1300], d: .02, v: .4 }],
  // 50 heartbeat: two low thumps (lub-dub)
  [.9, 0, { w: 0, f: [62, 40], k: 15, a: .006, d: .14, v: 1, dr: 1.5 }, { w: 0, f: [58, 38], k: 15, a: .006, d: .18, v: .75, de: .2 }, { w: 4, f: [W], d: .1, v: .2, c: [120], m: lp }],
  // 51 combo up: two-note rise
  [.6, 0, { w: 3, f: [880], h: .03, d: .1, v: .35, c: [4000], m: lp, arp: [.05, 5] }, { w: 0, f: [1760], h: .03, d: .12, v: .3, arp: [.05, 5] }],
  // 52 cloak / decloak: resonant noise shimmer up, wobbling sine
  [.6, 5, { w: 4, f: [W], a: .15, d: .35, v: .5, c: [1500, 7000], m: bp, q: 10 }, { w: 0, f: [1200, 2400], k: 4, a: .1, d: .4, v: .25, mod: [13, .08] }],
  // 53 slide: scrape
  [.5, 8, { w: 4, f: [W], a: .03, h: .3, d: .2, v: 1, c: [700, 400], m: bp, q: 3 }, { w: 4, f: [W], a: .03, h: .3, d: .2, v: .6, c: [300], m: lp }],
  // 54 mine arm: two rising sine beeps
  [.6, 0, { w: 0, f: [1400], h: .03, d: .03, v: .6 }, { w: 0, f: [2100], h: .03, d: .03, v: .6, de: .1 }],
  // 55 arena clear: major chord swell, octave, shimmer, release whoosh
  [.8, 0, { w: 1, f: [226.3], a: .05, h: .4, d: 1.3, v: .4 }, { w: 1, f: [226.3], a: .05, h: .4, d: 1.3, v: .35, arp: [5, 4] }, { w: 1, f: [226.3], a: .05, h: .4, d: 1.3, v: .35, arp: [5, 7] },
    { w: 0, f: [452.5], a: .05, h: .4, d: 1.2, v: .3 }, { w: 0, f: [905], d: 1, v: .15, de: .1, mod: [1267, .2] }, { w: 4, f: [W], a: .02, d: .6, v: .2, c: [800, 200], m: lp }],

  // Music instruments. 56 kick
  [1, 0, { w: 0, f: [190, 48], k: 25, d: .4, v: 1, dr: 2.5 }, { w: 4, f: [W], d: .012, v: .4, c: [3500], m: lp }, { w: 1, f: [420, 150], k: 40, d: .04, v: .4 }],
  // 57 snare
  [.9, 0, { w: 4, f: [W], d: .18, v: .8, c: [1900], m: bp, q: 1, dr: 2 }, { w: 1, f: [200, 160], k: 10, d: .09, v: .6 }, { w: 4, f: [8000], d: .06, v: .3, c: [5000], m: hp, cr: 2 }],
  // 58 hat
  [.8, 0, { w: 4, f: [W], d: .045, v: 1, c: [7500], m: hp, q: 2 }],
  // 59 metal perc
  [.8, 0, { w: 0, f: [520], d: .14, v: .7, mod: [735, 3] }, { w: 4, f: [W], d: .02, v: .4, c: [3000], m: bp, q: 3 }],
  // 60 bass 56.57
  [.9, 0, { w: 2, f: [56.57], a: .003, d: .3, v: .7, c: [1800, 140], m: lp, q: 5, dr: 2.5 }, { w: 3, f: [113.1], a: .003, d: .2, v: .25, c: [1200, 140], m: lp, q: 2 }, { w: 0, f: [56.57], d: .3, v: .5 }],
  // 61 lead 226.3
  [.8, 0, { w: 3, f: [226.3], a: .003, d: .25, v: .6, c: [3200, 700], m: lp, q: 4, mod: [5.5, .006] }, { w: 2, f: [452.5], d: .15, v: .25, c: [2500, 600], m: lp }],
  // 62 ping 452.5 (FM bell)
  [.7, 0, { w: 0, f: [452.5], d: 1.4, v: .7, mod: [1584, .5] }, { w: 1, f: [452.5], d: 1.2, v: .4 }],
  // 63 bass, driven (high intensity, boss, core)
  [1, 0, { w: 2, f: [56.57], a: .003, d: .3, v: 1, c: [2500, 250], m: lp, q: 16, dr: 2, cr: 2 }, { w: 3, f: [56.57], a: .003, d: .25, v: .4, c: [1500, 200], m: lp, q: 4 }, { w: 0, f: [56.57], d: .3, v: .4 }],
  // 64 foundry clank (snare): driven noise, anvil ring, body
  [.9, 0, { w: 4, f: [W], d: .15, v: .8, c: [2200], m: bp, q: 3, dr: 3 }, { w: 0, f: [340], d: .2, v: .5, mod: [477, 3] }, { w: 0, f: [180, 140], k: 10, d: .08, v: .5 }],
  // 65 soft kick
  [.9, 0, { w: 0, f: [120, 45], k: 18, a: .002, d: .35, v: 1 }, { w: 4, f: [W], d: .01, v: .2, c: [800], m: lp }],
  // 66 ice tick
  [.6, 0, { w: 0, f: [4200], d: .03, v: .7, mod: [6100, .5] }, { w: 4, f: [W], d: .02, v: .4, c: [9000], m: hp }],
  // 67 glass lead 226.3: FM sine, long decay
  [.8, 0, { w: 0, f: [226.3], a: .005, d: .9, v: .6, mod: [452.5, .25] }, { w: 1, f: [226.3], d: .6, v: .4 }, { w: 0, f: [905], d: .3, v: .15 }],
  // 68 sub bass 56.57
  [.9, 0, { w: 0, f: [56.57], a: .005, d: .5, v: 1 }, { w: 1, f: [113.1], d: .3, v: .3 }],
  // 69 log drum kick (overgrowth)
  [.9, 0, { w: 0, f: [160, 80], k: 12, a: .002, d: .3, v: 1 }, { w: 1, f: [320, 160], k: 12, d: .12, v: .3 }, { w: 4, f: [W], d: .02, v: .3, c: [600], m: bp, q: 2 }],
  // 70 woodblock
  [.7, 0, { w: 0, f: [900], d: .05, v: .8 }, { w: 1, f: [1260], d: .04, v: .4 }, { w: 4, f: [W], d: .02, v: .4, c: [1800], m: bp, q: 6 }],
  // 71 shaker
  [.6, 0, { w: 4, f: [W], a: .015, d: .06, v: 1, c: [6000], m: bp, q: 1 }],
  // 72 pluck bass 56.57
  [.9, 0, { w: 2, f: [56.57], a: .002, d: .28, v: .7, c: [2500, 120], m: lp, q: 8 }, { w: 0, f: [56.57], d: .35, v: .6 }],
  // 73 organic lead 226.3: breathy, wobbling triangle
  [.7, 0, { w: 1, f: [226.3], a: .04, h: .05, d: .5, v: .6, mod: [5, .012] }, { w: 0, f: [452.5], a: .04, d: .35, v: .25, mod: [6, .015] }, { w: 4, f: [W], a: .03, d: .15, v: .1, c: [2000], m: bp, q: 5 }],
  // 74 distorted arp lead 226.3: octave arp (226 / 452 Hz)
  [.8, 0, { w: 2, f: [113.1], a: .002, d: .22, v: .6, c: [4000, 600], m: lp, q: 8, dr: 4, arp: [.055, 12, 2] }],
];

const lg = (x) => 8 * Math.log2(x);
const MO = { lp: 0, bp: 1, hp: 2 };
const enc = (v) => { v = Math.max(0, Math.min(91, Math.round(v))); if (v == 57) v = 58; return String.fromCharCode(v + 35); };
const layer = (L) => {
  const f = L.f, c = L.c || [20], mod = L.mod || [1, 0], arp = L.arp || [0, 0, 0];
  const v = [L.w, lg(f[0] / 20), lg((f[1] ?? f[0]) / 20), L.k ? lg(L.k) : 0, 40 * Math.sqrt(L.a || 0), 40 * Math.sqrt(L.h || 0), 30 * Math.sqrt(L.d || 0), (L.v ?? 1) * 60,
    lg(c[0] / 20), lg((c[1] ?? c[0]) / 20), (L.m ? MO[L.m] : 3) + 4 * (L.q || 0), 40 * Math.sqrt(L.de || 0), L.dr ? lg(L.dr) : 0, lg(mod[0]), mod[1] * 20,
    40 * Math.sqrt(arp[0]), arp[1] * 3 + 46, arp[2] || 0, L.cr || 0];
  if (!arp[0]) v[16] = 0;
  return v.map(enc).join('').replace(/#+$/, '');
};
const D = S.map(([lv, sp, ...ls]) => enc(lv * 60) + enc(sp) + ls.map(layer).join('!')).join(' ');
const p = new URL('../src/audio.js', import.meta.url);
const src = fs.readFileSync(p, 'utf8').replace(/const D = ".*?";/, () => `const D = ${JSON.stringify(D)};`);
fs.writeFileSync(p, src);
console.log(`D: ${D.length} chars, ${S.length} sounds`);
