// Sound: procedural effect buffers + generative music. Web Audio only, no samples.
// Effect data D is written by tools/audiosfx.mjs (readable table there). Do not edit D by hand.
// D: sounds split by " ": char 0 = level, char 1 = random pitch spread, then layers split by "!".
// Each layer: up to 19 chars, value = code - 35: wave, f0, f1, slide, attack, hold, decay, vol, cut0, cut1,
// mode+4*res, delay, drive, modHz, modDepth, arpTime, arpStep, arpWrap, crush.
// Ids 0-55 = effects (fixed, see SPEC 10), 56+ = music instruments.
let X, M, O, C, Rv, Dl, Mf, Mv, Q, E, W, I = 0, IT = 0, L = [0, 0, 0, 0], B = [], V = [], A = [1, 1];
const D = "_''~~###&Sgg%!'~~###,_^N,#0!$D4N##-P##&#0!#:,H##,M##&!'~~#&#75WB#( _''~~###9_b>'#3!#8)>##8q##&#0!'~~###*S[[%!'~~###5;RB0*!'~~###(5XX8=!'~~###)8SS8@ M)%UDJ##,M_N;##W'!&M>L##*5XX!#?1J##*M##&!'~~###'5cc% Y'#7+@##3S##&#0!'~~#)96kL[,#######&!'~~###+GUU!%<F3)732UU###K' _)'`:.##O_[4'#6!#1&.#0Kw##&#+!'~~###-MWW%#+!'J3(,#RGB0+!#,,#'5?M##& A2'~~###)S__0!#[V8##-2##&& _+#ZZ###+_##&!#FF###1>##&##mO!&<8F##*;UU!'~~###)M``% J#&EO>'.-M]]3##I%###&!%KS@',/G]]32#L% _)'[B3##7_WH,#6#####)!%L..#7:S[>7##D(!#4);##5_##&#+!'~~###32cc%,######&!#JJ###82##&##qU Y)#9/G##1_##&#0!$530#.3G##&##9$!'~~###,GTT,#0!&@:;#,0;OO+ D#$JJ##).S##&####,f!#RR###-5##&####,f M#&==##52GWW+####.]!#55##52M##&####.]!'~~###*GYY0!#II###05##&##oK G##OO##22M##&####-Z!$WW##125##&*###-Z M#'~~#*935bX%!%590,;/GLL/##A$!#4,B##/Y##&A+ 53#9/J%#+_##&!'~~###);QQ!'~~###',]], P)#6+F##1_##&#+!'~~###.GOO!#KK###,/##&##qA D+%P<>##1MYH;!#H8@##0G##&##R& Y)'~~#,#,GL_0!#BB###2M##&0#iU!#8.F##/Y##&0+ M#%99#0G5GJe7##9#,V!'~~#<?3;Fg4!#AA#0G55##&####,V >'&YY###&G]]%!#SOJ##(A##&+ D#$GG##.2M##&####.f!#OO##.18##&####.f _#%2-(2G:STD3#6G(!&/*%2G:GO@+#3K)!'XF#5B<ALL,#0 Y#&G+(#?AGY:3##6$!$?&'#?AG##&!'U6+##F;N6 G#&77##7*AQQ!%77##7*AQQ _&'~~###(_cc%!%]:@##7YjO;#0!#5(;##6Y##&#+!'~~###FM`F4)#P)!#WW###E8##&'#}3 GA']]#',+___0#0!%;;#',+AXX%#3M/###&!'~~#&#);ee% M#%7S+J,*GBcC##<!#?[+J,*A##&!'~~#I,*,Ph4 A2#VV###-A##&##|A!#A9N##*S##&!'~~###'A]], _##]]###7S##&##~)!#bb###2;##&!$ZZ###/5##&!'~~###&Ahh% G#$QQ#$#.SeU!#YY###*5##& M#&KK##,-;]]#####.`!'~~###2;cc<1!#[[###85##&1#~)!#SS###65##&1 S#&NN#)M,GYY/#+##9B%!%OO#)M,;WW#####9B% M-#CC###1M##&##k;!%OBF##/;UUD!'~~###);``% Y('~~###8SeX0!%T36##:G`B;#+!#]]###85##&##~/!#8+;##3S##& A##F]%M**M##&##?!%>U%M**/XX _''~~###'_``%!%W0D##3SeF/#3!#3(8##7k##&#+!'~~##2<AO>#) G#&WW##*(Gcc!#__##*(/##& Y)#</A##5k##&#+!'~~###3MDD,#+!#LU00#8,##&0 S#%4T0?#2AFg?!'~~#?#38Jh8!#OO##?3/##&5###+Z)!#3+>##3Y##&C S(#9N9##6S##&#(!'~~#)#7AHc0!$AV9##35##& M(%84+)5,5OO;##E%!#90F##-S##&9!$OO###65##&;###,]' G-'~~#'#5M]]%#######&!%66###3AXX##6!#WW###0,##&##9% Y+'~~#+7:_H[+#0!#//#*58;##&##<'!'~~#)#32]]%#######' G-'~~#,#._H]4!#<8>*#,5##& M)'~~#(,2_[F0!#?1B##/G##&!'~~#'#+,ee% G(#BPD##.M##&!'~~#'#,;[[,!$SS###,/##&+ M#$GG##)8A##&####0Z'!#OO###85##&####0Z'!#YY###D2##&>#~) _##7'+#5Iq##&#0!%//##9FGW:;#36$!%//##9F;W:;#3##|f!'~~###KS[6##3!#GG###D5##&##mK!'~~###*Gcc% _#&GG##0-;]]!&GG##0-;]]#2###|]!&GG##0-;]]#9###|f!&OO##??>_R#>#7!$??#)?A;##&>!$??#)?A8##&>###|]!$??#)?A8##&>###|f!#77##?AA##&> ;&&[[###%AUU%!#SS###';##& Y##0+B&#._##&#(!#/*B&#0P##&5!'~~###,/88 G#&OO##*,8``#####,`!#WW##*-5##&####,` G('~~#2#5AUgL!#RZ30#62##&##A% A+'~~#*90_LF0!'~~#*90GBB G##TT##*(G##&!#YY##*(G##&0 S#$??#,<E;##&!$??#,<E8##&####|]!$??#,<E8##&####|f!#GG#,<D5##&!#OO###A,##&0#u'!'~~#)#:/N> _##=-H##6_##&#.!'~~###&;__!$F:N##);##& Y#'~~###0SXX(#+!$>;>##,G##&!'hh###*5cc%#######% S#'~~###)_gg- S##II###.M##&##o_!'~~###';]]0 Y#%//#%#3MW97#.!&77#%#02R9+!#//###3A##& S#&??#%#2G^L3##7!%GG###/2[J M##GG###FM##&##x-!$GG###D;##& _#%//#%#3_[@c#+#####%!&//#%#2;U>3!#//###3;##& Y#'~~###/SYY0#0!#DD###0A##&##j_!#<9>##+A##& Y##8,D%#5_##&!'~~###&/NN G##aa###(M##&##~-!'~~###';jj% S##??#&#?G##&##j(!$??###:;##&!#OO###3,##& Y##//#&#8_##&!$77###35##& Y##;3@%#3_##&!$C;@##-5##&!'~~###'5JJ, M##OO###*S##&!$SS###);##&!'~~###';WW< G#'~~#(#*_ee( Y#%//#%#3M[8C!#//###5G##& M#$??#+,8G##&##6!#GG#+#52##&##8!'~~#*#/)XX8 S#%77#%#1G`JC#3##,u%";
// Seeded PRNG (mulberry32). t is a scratch parameter.
const P = a => t => (a = a + 0x6D2B79F5 | 0, t = Math.imul(a ^ a >>> 15, 1 | a), t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t, ((t ^ t >>> 14) >>> 0) / 4294967296);
const F = v => 20 * 2 ** (v / 8);
// Scales: aeolian, phrygian, harmonic minor, dorian, locrian, major.
const SC = [[0, 2, 3, 5, 7, 8, 10], [0, 1, 3, 5, 7, 8, 10], [0, 2, 3, 5, 7, 8, 11], [0, 2, 3, 5, 7, 9, 10], [0, 1, 3, 5, 6, 8, 10], [0, 2, 4, 5, 7, 9, 11]];

// Renders one sound string to an AudioBuffer, normalized to its level.
function syn(e) {
  let r = X.sampleRate, o = new Float32Array(r * 3), m = 1, N = P(7), pk = 0, i;
  for (let l of e.slice(2).split('!')) {
    let [w, f0, f1, k, a, h, d, v, c0, c1, md, de, dr, mf, mp, at, as, aw, cr] = Array.from({ length: 19 }, (_, i) => (l.charCodeAt(i) || 35) - 35),
      p = 0, z = 0, s1 = 0, s2 = 0, y = 0, g, u, q = 2 * .85 ** (md >> 2), T, s;
    f0 = F(f0); f1 = F(f1); k = Math.exp(-(2 ** (k / 8)) / r); u = f0 - f1;
    a = (a / 40) ** 2 * r; h = a + (h / 40) ** 2 * r; d = (d / 30) ** 2 * r; T = h + d; s = (de / 40) ** 2 * r | 0;
    md &= 3; v /= 60; dr = dr && 2 ** (dr / 8); mf = 2 ** (mf / 8) * 6.283 / r; mp /= 20; at = (at / 40) ** 2 * r; as = (as - 46) / 3;
    for (i = 0; i < T; i++) {
      let f = f1 + (u *= k), x, hp, bp, n;
      // Arpeggio: step n (wrapping after aw steps) transposes by (n + 1) * as semitones; a long step = fixed transposition.
      if (at) f *= 2 ** (Math.round(((i / at | 0) % (aw || 99) + 1) * as) / 12);
      if (mp) f *= 1 + mp * Math.sin(i * mf);
      n = p + f / r;
      if (n >= 1) z = N() * 2 - 1, n %= 1;
      p = n;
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
const gb = i => B[i] || (B[i] = syn(E[i]));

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
  // Master: limiter (fast compressor) -> master volume -> soft clip.
  C = new DynamicsCompressorNode(X, { threshold: -6, knee: 6, ratio: 12, attack: .002, release: .25 });
  O = new GainNode(X, { gain: M ? 0 : .8 * A[0] });
  C.connect(O).connect(new WaveShaperNode(X, { curve: c })).connect(X.destination);
  Rv = new ConvolverNode(X); Rv.connect(new GainNode(X, { gain: .5 })).connect(C);
  // Music bus: music volume -> intensity filter -> dry + reverb; the echo delay feeds the music volume.
  Mv = new GainNode(X, { gain: A[1] }); Mf = new BiquadFilterNode(X, { frequency: 600 });
  Mv.connect(Mf).connect(new GainNode(X, { gain: .18 })).connect(C);
  Mf.connect(new GainNode(X, { gain: .3 })).connect(Rv);
  Dl = new DelayNode(X, { maxDelayTime: 1 }); f = new BiquadFilterNode(X, { frequency: 1500 });
  Dl.connect(f).connect(new GainNode(X, { gain: .45 })).connect(Dl); f.connect(Mv);
  // Background: reverb impulse (2 s decaying filtered noise) first, then all sound buffers from the last
  // (music instruments) to the first, one per timer tick.
  E = D.split(' '); i = E.length;
  setTimeout(f = () => {
    if (i == E.length) {
      let n = r * 2, b = X.createBuffer(2, n, r), N = P(3), z, e, l, j, g;
      for (l of [0, 1]) for (g = b.getChannelData(l), z = 0, e = 1, j = 0; j < n; j++) g[j] = (z += (N() * 2 - 1 - z) * .4) * (e *= 1 - 3 / r);
      Rv.buffer = b;
    } else gb(i);
    i-- && setTimeout(f, 9);
  }, 9);
  setInterval(tick, 90);
  W && music(...W); // music() called before audioInit starts now
}

export function listener(x, y, z, w) { L = [x, y, z, w]; DEBUG && self.AL && AL.push(['l', x, y, z, w]); }

export function sfx(i, x, y, z, v = 1, r = 1) {
  DEBUG && self.AL && AL.push(['s', i, x, y, z, v, r]);   // event log for tools/demo.mjs
  let e = X && E[i], p = 0, d = 0, a, c;
  if (!e || V[i] > 4) return;
  if (x != null) {
    a = x - L[0]; c = z - L[2]; d = Math.hypot(a, y - L[1], c) + .01;
    v *= Math.min(1, 3 / d) * Math.max(0, 1 - d / 40);
    p = (a * Math.cos(L[3]) + c * Math.sin(L[3])) / d * .8;
  }
  if (v > .003) V[i] = -~V[i], pl(gb(i), 0, v / 2, r * (1 + (Math.random() - .5) * (e.charCodeAt(1) - 35) / 50), p, C, () => V[i]--).connect(new GainNode(X, { gain: .1 + d / 80 })).connect(Rv);
}

// Music colours: sectors 0-3 (foundry, cryo, overgrowth, core), 4 = ambient (title, victory).
// [bpm, bpm spread, steps per bar, scale (two choices), pad wave, pad detune (cents), pad base Hz,
//  fill density for each track (digit / 4), instruments for the tracks kick, snare, hat, perc, bass, lead, ping]
const SX = [
  [98, 12, 16, [0, 1], 0, 9, 56.57, '5456532', [56, 64, 58, 59, 60, 61, 62]],
  [78, 10, 16, [3, 0], 1, 5, 226.3, '2336369', [65, 66, 58, 66, 68, 67, 62]],
  [90, 12, 14, [2, 1], 0, 24, 113.1, '5665543', [69, 70, 71, 59, 72, 73, 62]],
  [124, 10, 16, [4, 1], 2, 14, 113.1, '6576782', [56, 57, 58, 59, 63, 74, 62]],
  [60, 6, 16, [3, 3], 1, 7, 113.1, '2222328', [65, 66, 58, 59, 68, 67, 62]]];
// Pattern generator: 16 steps of [threshold, degree]; a step plays when the effective intensity >= threshold.
// x = fill density digits of the colour (higher = more random hits).
const G = (R, j, x) => Array.from({ length: 16 }, (_, k) => {
  let r = R() * 4 / x[j], n = [[0, 0, 0, 7, 0, 4, 7, 6], [0, 2, 4, 7, 9, 4, 2, 7], [0, 4, 7, 2, 9, 4, 0, 7]][j > 5 ? 2 : j > 4 ? 1 : 0][R() * 8 | 0];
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

// Music state Q: [gain, oscillators, pad filter, rng, mode, step dur, start time, step, root, scale, progression,
// patterns, colour row of SX]
export function music(s, f, md = 0) {
  W = [s, f, md];
  DEBUG && self.AL && AL.push(['m', s, f, md]);
  if (!X) return;
  let t = X.currentTime, R = P(s ^ f * 0x9E3779B9 ^ md << 9), x = SX[md > 1 ? 4 : (f - 1) / 3 % 4 | 0], b = md == 1, g = new GainNode(X, { gain: 0 }), o = [],
    pf = new BiquadFilterNode(X, { frequency: 300, Q: 3 }), lf = new OscillatorNode(X, { frequency: .05 + R() * .1 }), pg = new GainNode(X, { gain: 0 }), sd;
  // Old music fades out, new music fades in.
  if (Q) Q[0].gain.setTargetAtTime(0, t, .4), Q[1].map(x => x.stop(t + 3)), setTimeout(x => x.disconnect(), 4e3, Q[0]);
  g.connect(Mv); g.gain.setTargetAtTime(1, t, .3);
  lf.connect(new GainNode(X, { gain: 150 })).connect(pf.frequency);
  pf.connect(pg).connect(g); pg.gain.setTargetAtTime(b ? .07 : .05, t, 1);
  for (let d of [-1, 1, 0, .5]) o.push(new OscillatorNode(X, { type: ['sawtooth', 'triangle', 'square'][x[4]], frequency: x[6], detune: d * x[5] * (1 + b) })), o[o.length - 1].connect(pf);
  o.push(lf); o.map(x => x.start(t));
  sd = 15 / (x[0] + R() * x[1]) / (b ? 1.25 : 1);
  Dl.delayTime.setTargetAtTime(sd * 3, t, .1);
  Q = [g, o, pf, R, md, sd, t + .1, 0, md == 2 ? 0 : (R() * 7 | 0) - 3, SC[md == 2 ? 5 : x[3][R() * 2 | 0]], md == 2 ? [0, 3, 4, 0] : pr(R),
    [0, 1, 2, 3, 4, 5, 6].map(j => G(R, j, x[7])), x];
  // Victory: the fanfare (sound 48, in the key of root 0) opens the piece.
  md == 2 && pl(gb(48), t + .2, 1.5, 1, 0, g);
}

function tick() {
  if (!Q) return;
  I += (IT - I) * (IT > I ? .2 : .04);
  let e = [I, .55 + I * .45, .4, .4][Q[4]], n = X.currentTime, R = Q[3], t, k, c, j, h;
  Mf.frequency.setTargetAtTime(500 * 2 ** (e * 4.6), n, .3);
  for (; (t = Q[6] + Q[7] * Q[5]) < n + .3; Q[7]++) {
    k = Q[7] % Q[12][2]; h = Q[7] / Q[12][2] | 0;
    if (!k) {
      if (h && h % 8 == 0) j = 3 + R() * 4 | 0, Q[11][j] = G(R, j, Q[12][7]);
      if (h && h % 32 == 0 && Q[4] != 2) Q[10] = pr(R);
      c = Q[10][h & 3];
      [0, 0, 4, 9].map((d, i) => Q[1][i].frequency.setTargetAtTime(Q[12][6] * 2 ** ((Q[8] + sm(Q[9], c + d)) / 12), t, .08));
      Q[2].frequency.setTargetAtTime(150 + 1200 * e, t, .5);
    }
    c = Q[10][h & 3];
    // Title and victory: only bass, lead and ping tracks.
    if (t > n) for (j = Q[4] > 1 ? 4 : 0; j < 7; j++) {
      let [th, d] = Q[11][j][k];
      if (th <= e || j == 1 && h % 8 == 7 && k > Q[12][2] - 5 && e > .6) {
        let p = pl(gb(j == 4 && e > .65 ? 63 : Q[12][8][j]), t, TV[j] * (j > 5 ? 1 - e * .8 : .4 + .6 * e), j > 3 ? 2 ** ((Q[8] + sm(Q[9], c + d)) / 12) : Q[4] == 1 && !j ? .8 : 1, PN[j] * (k & 2 ? -1 : 1), Q[0]);
        if (j > 4) p.connect(Dl);
      }
    }
  }
}

export function intensity(v) { IT = v; DEBUG && self.AL && AL.push(['i', v]); }

// Master and music volume, 0..1 each, applied smoothly.
export function volume(a, b) {
  A = [a, b];
  if (X) O.gain.setTargetAtTime(M ? 0 : .8 * a, X.currentTime, .05), Mv.gain.setTargetAtTime(b, X.currentTime, .05);
}

export function mute() {
  M = !M;
  if (X) O.gain.setTargetAtTime(M ? 0 : .8 * A[0], X.currentTime, .02);
  return M;
}
