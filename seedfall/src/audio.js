// Sound: procedural effect buffers + generative music. Web Audio only, no samples.
// Effect data D is written by tools/audiosfx.mjs (readable table there). Do not edit D by hand.
// D: effects split by " ", first char = level, then layers split by "!". Each layer: up to 18 chars, value = code - 35:
// wave, f0, f1, slide, attack, hold, decay, vol, cut0, cut1, mode+4*res, drive, modHz, modDepth, arpTime, arpStep, delay, crush.
let X, M, O, C, Rv, Dl, Mf, Q, E, W, I = 0, IT = 0, L = [0, 0, 0, 0], B = [], V = [];
const D = "_'~~###-_]L,+!$C4L##,G##&0!'~~###(G``% _'~~###8_`@'3!#9*@##8q##&0!'~~###*M[[%!'~~###2;RF0#####* G%SEI##,M]L;!#B8J##*G##&!'~~###'/cc% P#7*A##5k##&0!'~~#+2:kH[0!'~~###*AUU _'`:.##O_[4'6!#2'0##Ik##&+!'~~###-MWW%+!'J3(,#RAB0+ A'~~###)S__0!#[V8##-2##&#####& S#FF###3S##&#mO!&<8F##*AUU!'~~###(G[[,!#RR###05##&#xA J&EO>'.-M]]3#I%###&!%KS@',/G]]3#L%##2 Y'[B3##7_WH,6#####)!%L..#7:S[>7#D(!#4+>##2S##&+ V#9/G##1_##&0!$530#.3G##&#9$!'~~###+;JJ!&@:;#,0;OO+ D$OO##).S##&###)m!#WW###-5##&###)m M&??##52GWW+###*_!#77##52M##&###*_!'~~###*GYY0!#II###05##&#oK G#QQ##22M##&###)_!$YY##125##&###)_* M'~~#*935bX%!%590,;/GLL/#A$!#4,B##/Y##&+####A 8#=3N##,_##&+!'~~###*GTT!#MM###+2##&#t; P#6+F##1_##&+!'~~###.GOO!#KK###,/##&#qA D%P<>##1MYH;!#H8@##0G##&#R& Y'~~#,#,GL_0!#BB###2M##&#iU##0!#8.F##/Y##&+####0 M%99#0G5GJe7#9#(W!'~~#<?3;Fg4!#AA#0G55##&###(W >&YY###&G]]%!#SOJ##(A##&#####+ D$KK##.2M##&###*m!#SS##.18##&###*m _%2-(2G:STD36G(!&/*%2G:GO@+3K)!'XF#5B<ALL,0 Y&G+(#?AGY:3#6$!$?&'#?AG##&!'U6+##F;N6 G&77##7*AQQ!%77##7*AQQ _#=-H##6_##&.!'~~###&;__!$F:N##);##& Y'~~###0SXX(+!$>;>##,G##&!'hh###*5cc%######% S'~~###)_gg- S#II###.M##&#o_!'~~###';]]0 Y%//#%#3MW97.!&77#%#02R9+!#//###3A##& S&??#%#2G^L3#7!%GG###/2[J M#GG###FM##&#x-!$GG###D;##& _%//#%#3_[@c+#####%!&//#%#2;U>3!#//###3;##&";
// Seeded PRNG (mulberry32). t is a scratch parameter.
const P = a => t => (a = a + 0x6D2B79F5 | 0, t = Math.imul(a ^ a >>> 15, 1 | a), t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t, ((t ^ t >>> 14) >>> 0) / 4294967296);
const F = v => 20 * 2 ** (v / 8);
const SC = [[0, 2, 3, 5, 7, 8, 10], [0, 1, 3, 5, 7, 8, 10], [0, 2, 3, 5, 7, 8, 11], [0, 2, 3, 5, 7, 9, 10], [0, 1, 3, 5, 6, 8, 10]];

// Renders one effect string to an AudioBuffer, normalized to its level.
function syn(e) {
  let r = X.sampleRate, o = new Float32Array(r * 3), m = 1, N = P(7), pk = 0, i;
  for (let l of e.slice(1).split('!')) {
    let [w, f0, f1, k, a, h, d, v, c0, c1, md, dr, mf, mp, at, as, de, cr] = Array.from({ length: 18 }, (_, i) => (l.charCodeAt(i) || 35) - 35),
      p = 0, z = 0, s1 = 0, s2 = 0, y = 0, g, u, q = 2 * .85 ** (md >> 2), T, s;
    f0 = F(f0); f1 = F(f1); k = Math.exp(-(2 ** (k / 8)) / r); u = f0 - f1;
    a = (a / 40) ** 2 * r; h = a + (h / 40) ** 2 * r; d = (d / 30) ** 2 * r; T = h + d; s = (de / 40) ** 2 * r | 0;
    md &= 3; v /= 60; dr = dr && 2 ** (dr / 8); mf = 2 ** (mf / 8) * 6.283 / r; mp /= 20; at = at / 100 * r; as = (as - 46) / 4;
    for (i = 0; i < T; i++) {
      let f = f1 + (u *= k), x, hp, bp, n;
      if (at) f *= 2 ** (Math.round((i / at | 0) * as) / 12);
      if (mp) f *= 1 + mp * Math.sin(i * mf);
      n = p + f / r;
      if (Math.floor(n) != Math.floor(p)) z = N() * 2 - 1;
      p = n; n -= Math.floor(n);
      x = w < 1 ? Math.sin(n * 6.283) : w < 2 ? 1 - 4 * Math.abs(n - .5) : w < 3 ? 2 * n - 1 : w < 4 ? n < .5 ? 1 : -1 : z;
      if (md < 3) {
        if (!(i & 15)) g = Math.tan(Math.min(F(c0 + (c1 - c0) * i / T), r * .45) * Math.PI / r);
        hp = (x - (q + g) * s1 - s2) / (1 + g * (q + g)); bp = g * hp + s1; s1 = bp + g * hp; x = g * bp + s2; s2 = x + g * bp;
        x = md ? md > 1 ? hp : bp * q : x;
      }
      if (dr) x = Math.tanh(x * dr);
      if (cr > 1) i % cr ? x = y : y = x;
      n = i < a ? i / a : i < h ? 1 : 1 - (i - h) / d;
      o[s + i] += v * x * n * n * n;
    }
    m = Math.max(m, s + T | 0);
  }
  for (i = 0; i < m; i++) pk = Math.max(pk, Math.abs(o[i]));
  let b = X.createBuffer(1, m, r);
  b.getChannelData(0).set(o.subarray(0, m).map(x => x * (e.charCodeAt(0) - 35) / 60 / pk));
  return b;
}

// Buffer i, synthesized on first use (the rest are made in the background after audioInit).
const gb = i => B[i] || (B[i] = syn(E[i] || E[i % 24]));

// Plays buffer b at time t: source -> gain -> panner -> d. Returns the panner (for extra sends).
const pl = (b, t, g, rt, pn, d, e) => {
  let s = new AudioBufferSourceNode(X, { buffer: b, playbackRate: rt }), n = new StereoPannerNode(X, { pan: pn });
  s.connect(new GainNode(X, { gain: g })).connect(n).connect(d);
  s.onended = e; s.start(t);
  return n;
};

export function audioInit() {
  if (X) return;
  X = new AudioContext(); X.resume();
  let r = X.sampleRate, c = new Float32Array(512), i, f;
  for (i = 0; i < 512; i++) c[i] = .9 * Math.tanh(2 * (i / 255.5 - 1));
  C = new DynamicsCompressorNode(X, { threshold: -3, knee: 4, ratio: 8, attack: .003, release: .2 });
  O = new GainNode(X, { gain: M ? 0 : .8 });
  C.connect(O).connect(new WaveShaperNode(X, { curve: c })).connect(X.destination);
  Rv = new ConvolverNode(X); Rv.connect(new GainNode(X, { gain: .5 })).connect(C);
  Mf = new BiquadFilterNode(X, { frequency: 600 }); Mf.connect(new GainNode(X, { gain: .18 })).connect(C);
  Mf.connect(new GainNode(X, { gain: .3 })).connect(Rv);
  Dl = new DelayNode(X, { maxDelayTime: 1 }); f = new BiquadFilterNode(X, { frequency: 1500 });
  Dl.connect(f).connect(new GainNode(X, { gain: .45 })).connect(Dl); f.connect(Mf);
  // Background: reverb impulse (2 s decaying filtered noise) first, then all sound buffers, one per timer tick.
  E = D.split(' '); i = -1;
  setTimeout(f = () => {
    if (i < 0) {
      let n = r * 2, b = X.createBuffer(2, n, r), N = P(3), z, e, l, j, g;
      for (l of [0, 1]) for (g = b.getChannelData(l), z = 0, e = 1, j = 0; j < n; j++) g[j] = (z += (N() * 2 - 1 - z) * .4) * (e *= 1 - 3 / r);
      Rv.buffer = b;
    } else gb(i);
    ++i < E.length && setTimeout(f, 9);
  }, 9);
  setInterval(tick, 90);
  W && music(...W); // music() called before audioInit starts now
}

export function listener(x, y, z, w) { L = [x, y, z, w]; }

export function sfx(i, x, y, z, v = 1, r = 1) {
  if (!X || V[i] > 4) return;
  let p = 0, d = 0, a, c;
  if (x != null) {
    a = x - L[0]; c = z - L[2]; d = Math.hypot(a, y - L[1], c) + .01;
    v *= Math.min(1, 3 / d) * Math.max(0, 1 - d / 40);
    p = (a * Math.cos(L[3]) + c * Math.sin(L[3])) / d * .8;
  }
  if (v > .003) V[i] = -~V[i], pl(gb(i), 0, v / 2, r * (.95 + Math.random() * .1), p, C, () => V[i]--).connect(new GainNode(X, { gain: .1 + d / 80 })).connect(Rv);
}

// Music state Q: [gain, oscillators, pad filter, rng, boss, step dur, start time, step, root, scale, progression, patterns]
// Pattern generator: 16 steps of [threshold, degree]; a step plays when smoothed intensity >= threshold.
const G = (R, j) => Array.from({ length: 16 }, (_, k) => {
  let r = R(), n = [[0, 0, 0, 7, 0, 4, 7, 6], [0, 2, 4, 7, 9, 4, 2, 7], [0, 4, 7, 2, 9, 4, 0, 7]][j > 5 ? 2 : j > 4 ? 1 : 0][R() * 8 | 0];
  return [[k % 4 ? r < .12 ? .75 : 2 : k % 8 ? .35 : k ? .25 : .12,
    k % 8 == 4 ? .5 : r < .08 ? .85 : 2,
    k % 4 == 2 ? .3 : k & 1 ? r < .7 ? .6 : 2 : .75,
    r < .2 ? .45 + r : 2,
    k ? k & 1 ? r < .4 ? .6 + r / 2 : 2 : r < .7 ? .2 + r * .4 : 2 : 0,
    r < .6 ? .5 + r * .6 : 2,
    r < .15 ? 0 : 2][j], n];
});
const TV = [.9, .5, .25, .3, .55, .3, .35], PN = [0, 0, .3, -.4, 0, .25, -.25];
const sm = (s, d) => s[d % 7] + 12 * (d / 7 | 0);
const pr = R => [0, 1, 2, 3].map(i => i && [5, 3, 6, 4, 2][R() * 5 | 0]);

export function music(s, f) {
  W = [s, f];
  if (!X) return;
  let t = X.currentTime, R = P(s ^ f * 0x9E3779B9), b = f > 0 && f % 5 == 0, g = new GainNode(X), o = [],
    pf = new BiquadFilterNode(X, { frequency: 300, Q: 3 }), lf = new OscillatorNode(X, { frequency: .05 + R() * .1 }), pg = new GainNode(X, { gain: 0 }), sd;
  if (Q) Q[0].gain.setTargetAtTime(0, t, .3), Q[1].map(x => x.stop(t + 3)), setTimeout(x => x.disconnect(), 4e3, Q[0]);
  g.connect(Mf);
  lf.connect(new GainNode(X, { gain: 150 })).connect(pf.frequency);
  pf.connect(pg).connect(g); pg.gain.setTargetAtTime(.05, t, 1);
  for (let d of [-9, 9, 0, 5]) o.push(new OscillatorNode(X, { type: 'sawtooth', frequency: F(20), detune: d * (1 + b) })), o[o.length - 1].connect(pf);
  o.push(lf); o.map(x => x.start(t));
  sd = 15 / (b ? 86 + R() * 10 : 100 + R() * 25);
  Dl.delayTime.setTargetAtTime(sd * 3, t, .1);
  Q = [g, o, pf, R, b, sd, t + .1, 0, (R() * 7 | 0) - 3 - b * 2, SC[b ? R() < .5 ? 1 : 4 : R() * 4 | 0], pr(R), [0, 1, 2, 3, 4, 5, 6].map(j => G(R, j))];
}

function tick() {
  if (!Q) return;
  I += (IT - I) * (IT > I ? .2 : .04);
  let e = Math.min(1, I + Q[4] * .25), n = X.currentTime, R = Q[3], t, k, c, j, h;
  Mf.frequency.setTargetAtTime(500 * 2 ** (e * 4.6), n, .3);
  for (; (t = Q[6] + Q[7] * Q[5]) < n + .3; Q[7]++) {
    k = Q[7] & 15; h = Q[7] >> 4;
    if (!k) {
      if (h && h % 8 == 0) j = 3 + R() * 4 | 0, Q[11][j] = G(R, j);
      if (h && h % 32 == 0) Q[10] = pr(R);
      c = Q[10][h & 3];
      [0, 0, 4, 9].map((d, i) => Q[1][i].frequency.setTargetAtTime(F(20) * 2 ** ((Q[8] + sm(Q[9], c + d)) / 12), t, .08));
      Q[2].frequency.setTargetAtTime(250 + 900 * e, t, .5);
    }
    c = Q[10][h & 3];
    if (t > n) for (j = 0; j < 7; j++) {
      let [th, d] = Q[11][j][k];
      if (th <= e || j == 1 && h % 8 == 7 && k > 11 && e > .6) {
        let p = pl(gb(j == 4 && e > .65 ? 31 : 24 + j), t, TV[j] * (j > 5 ? 1 - e * .8 : .6 + .4 * e), j > 3 ? 2 ** ((Q[8] + sm(Q[9], c + d)) / 12) : Q[4] && !j ? .8 : 1, PN[j] * (k & 2 ? -1 : 1), Q[0]);
        if (j > 4) p.connect(Dl);
      }
    }
  }
}

export function intensity(v) { IT = v; }

export function volume(a, b) { }

export function mute() {
  M = !M;
  if (X) O.gain.setTargetAtTime(M ? 0 : .8, X.currentTime, .02);
  return M;
}
