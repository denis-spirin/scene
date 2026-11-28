// Headless test of src/audio.js. Measures every sound buffer offline (in node) and the live output
// (effects, limiter, positional audio, music modes and sectors, volume, transitions) in Chrome.
//   node tools/audiotest.mjs [--quick]
// Exit code 1 on a failed check or a console error.
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import fs from 'node:fs';

const quick = process.argv.includes('--quick');
const NS = fs.readFileSync('src/audio.js', 'utf8').match(/const D = "(.*?)";/)[1].split(' ').length;
execSync('npx esbuild src/audio.js --bundle --format=iife --global-name=A --define:DEBUG=false --outfile=/tmp/audio_a.js --log-level=warning');
fs.writeFileSync('/tmp/audio_test.html', `<!doctype html><meta charset=utf-8><script>
// Probes: collect buffers, mirror the output to analysers, log every source start.
const cb = AudioContext.prototype.createBuffer;
window.BUF = []; window.ST = []; window.LT = [];
new PerformanceObserver((l) => l.getEntries().forEach(e => LT.push([e.startTime - (window.T0 || 0), e.duration]))).observe({ type: 'longtask' });
const AC = AudioContext;
window.AudioContext = class extends AC { constructor(...a) { const t = performance.now(); super(...a); window.CT = performance.now() - t; } };
AudioContext.prototype.createBuffer = function (...a) { const b = cb.apply(this, a); BUF.push(b); return b; };
const cn = AudioNode.prototype.connect;
AudioNode.prototype.connect = function (d, ...a) {
  if (d === this.context.destination && !window.AN) {
    const c = this.context, s = c.createChannelSplitter(2);
    window.AN = [c.createAnalyser(), c.createAnalyser(), c.createAnalyser()];
    AN.forEach(x => { x.fftSize = 2048; x.smoothingTimeConstant = 0; });
    cn.call(this, AN[0]); cn.call(this, s); cn.call(s, AN[1], 0); cn.call(s, AN[2], 1);
  }
  return cn.call(this, d, ...a);
};
window.OSC = 0;
const os = OscillatorNode.prototype.start, oe = OscillatorNode.prototype.stop;
OscillatorNode.prototype.start = function (...a) { OSC++; return os.apply(this, a); };
OscillatorNode.prototype.stop = function (...a) { OSC--; return oe.apply(this, a); };
const DN = DelayNode; window.DelayNode = class extends DN { constructor(...a) { super(...a); window.DL = this; } };
const st = AudioBufferSourceNode.prototype.start;
AudioBufferSourceNode.prototype.start = function (w = 0, ...a) { ST.push([w, this.context.currentTime, this.buffer, this.playbackRate.value]); return st.call(this, w, ...a); };
</script><script src="audio_a.js"></script>`);

const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage();
let errs = 0, fail = 0;
p.on('console', (m) => { if (m.type() === 'error') { errs++; console.log('[console.error] ' + m.text()); } });
p.on('pageerror', (e) => { errs++; console.log('[pageerror] ' + e.message); });
await p.goto('file:///tmp/audio_test.html');
const fails = [];
const check = (ok, msg) => { if (!ok) { fail++; fails.push(msg); console.log('FAIL: ' + msg); } };

// 1. No-ops before init, then init.
const t = await p.evaluate(() => {
  A.sfx(0); A.listener(0, 0, 0, 0); A.intensity(.5); A.volume(1, 1);
  const m0 = A.mute(); A.mute();
  let t0 = window.T0 = performance.now(); A.audioInit(); const ti = performance.now() - t0;
  window.CTX = AN[0].context;
  // buffer index -> sound id (background synthesis runs from the last id down to 0, after the reverb)
  window.idx = (b) => { const k = BUF.indexOf(b); return k < 1 ? -1 : BUF.length - 1 - k; };
  return { ti, ct: CT, m0, sr: CTX.sampleRate };
});
const tb = await p.evaluate(async (n) => { while (BUF.length < n + 1) await new Promise(r => setTimeout(r, 20)); return performance.now() - T0; }, NS);
console.log(`${NS} sound buffers ready ${tb.toFixed(0)} ms after audioInit`);
t.lt = await p.evaluate(() => LT.slice());
console.log(`long tasks (start ms after init: duration ms): ${t.lt.length ? t.lt.map(x => x[0].toFixed(0) + ':' + x[1].toFixed(0)).join(', ') : 'none'}`);
check(!t.lt.some(x => x[0] > 5 && x[1] > 80), 'no long tasks > 80 ms after audioInit');

// 2. Sound buffers, measured in node. bufs[id].
const raw = await p.evaluate(() => BUF.filter(b => b.numberOfChannels == 1).map(b => Array.from(b.getChannelData(0))));
const bufs = raw.reverse();
const sr = t.sr;
check(bufs.length == NS, `expected ${NS} sound buffers, got ${bufs.length}`);
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len;
    for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(a * k), s = Math.sin(a * k), xr = re[i + k + len / 2], xi = im[i + k + len / 2];
      const tr = xr * c - xi * s, ti = xr * s + xi * c;
      re[i + k + len / 2] = re[i + k] - tr; im[i + k + len / 2] = im[i + k] - ti; re[i + k] += tr; im[i + k] += ti;
    }
  }
}
// Power spectrum (sum of hann windows of 4096) of x[from..to].
function pspec(x, from = 0, to = x.length) {
  const N = 4096, P = new Float64Array(N / 2);
  for (let o = from; o < Math.max(from + 1, to - N / 2); o += N / 2) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = (o + i < to ? x[o + i] || 0 : 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
    fft(re, im);
    for (let i = 0; i < N / 2; i++) P[i] += re[i] * re[i] + im[i] * im[i];
  }
  return P;
}
const fHz = (i) => i * sr / 4096;
function spec(x, from, to) {
  const P = pspec(x, from, to);
  let s = 0, sf = 0, b100 = 0, b150 = 0, b2k = 0, pk = 0, pf = 0, lg = 0, n = 0;
  for (let i = 1; i < P.length; i++) {
    const f = fHz(i); s += P[i]; sf += f * P[i]; if (f < 100) b100 += P[i]; if (f < 150) b150 += P[i]; if (f > 2000) b2k += P[i];
    if (P[i] > pk) pk = P[i], pf = f;
    if (f > 50 && f < 12000) lg += Math.log(P[i] + 1e-20), n++;
  }
  let ar = 0; for (let i = 1; i < P.length; i++) { const f = fHz(i); if (f > 50 && f < 12000) ar += P[i]; }
  return { cen: sf / s, b100: b100 / s, b150: b150 / s, b2k: b2k / s, peakHz: pf, flat: Math.exp(lg / n) / (ar / n) };
}
// Log-band spectrum fingerprint (24 bands 40 Hz .. 16 kHz, dB re total) + envelope (8 x 40 ms, dB re peak).
function finger(x) {
  const P = pspec(x), bands = new Array(24).fill(1e-12); let tot = 0;
  for (let i = 1; i < P.length; i++) { const f = fHz(i); tot += P[i]; const k = Math.floor(Math.log(f / 40) / Math.log(400) * 24); if (k >= 0 && k < 24) bands[k] += P[i]; }
  const sp = bands.map(v => Math.max(-50, 10 * Math.log10(v / tot)));
  const n = sr * .04 | 0, ev = [];
  for (let w = 0; w < 8; w++) { let e = 0; for (let j = w * n; j < (w + 1) * n; j++) e += (x[j] || 0) ** 2; ev.push(e); }
  const em = Math.max(...ev);
  return { sp, ev: ev.map(v => Math.max(-50, 10 * Math.log10(v / em + 1e-12))) };
}
const dist = (a, b) => a.sp.reduce((s, v, i) => s + Math.abs(v - b.sp[i]), 0) / 24 + a.ev.reduce((s, v, i) => s + Math.abs(v - b.ev[i]), 0) / 16;
const env = (x) => { const n = sr * .025 | 0, o = []; for (let i = 0; i < x.length && o.length < 16; i += n) { let e = 0; for (let j = i; j < i + n && j < x.length; j++) e += x[j] * x[j]; o.push(Math.max(-60, 10 * Math.log10(e / n + 1e-12)).toFixed(0)); } return o.join(' '); };

// Expected values for each sound: [name, t-40dB min, max (s), centroid min, max (Hz), percussive (attack < 10 ms)].
const EX = [
  ['sidearm', .15, .6, 600, 4000, 1], ['shotgun', .4, 1, 150, 2000, 1], ['pulse', .05, .15, 400, 3500, 1], ['launcher', .4, 1.2, 150, 2000, 1],
  ['explosion', 1.5, 3, 40, 600, 1], ['impact', .03, .2, 1500, 6000, 1], ['hitconf', .1, .4, 800, 4000, 1], ['alert', .2, .5, 500, 3000, 0],
  ['edeath', .4, 1.2, 150, 2500, 1], ['hurt', .15, .5, 80, 1200, 1], ['item', .1, .35, 500, 3000, 1], ['weapon', .2, .7, 150, 2500, 1],
  ['key', .25, .6, 800, 4000, 1], ['door', .5, 1, 80, 3000, 0], ['step', .03, .15, 60, 1500, 1], ['land', .1, .4, 50, 900, 1],
  ['ebolt', .1, .3, 200, 2000, 1], ['emelee', .2, .5, 100, 2000, 0], ['exitport', .8, 1.6, 300, 4000, 0], ['empty', .03, .1, 800, 4000, 1],
  ['upgrade', .2, .5, 300, 2500, 1], ['roar', .9, 2, 60, 1000, 0], ['pdeath', 1, 2.2, 60, 1200, 1], ['denied', .2, .4, 100, 1500, 1],
  ['lance', .8, 2, 200, 3000, 1], ['arczap', .05, .15, 1500, 6000, 1], ['charge', .9, 1.15, 300, 3000, 0], ['grenbounce', .05, .2, 400, 4000, 1],
  ['crit', .2, .6, 2500, 7000, 1], ['scrap', .05, .25, 900, 4000, 1], ['shopbuy', .3, .8, 800, 5000, 1], ['alarm', 1.1, 1.35, 400, 2500, 0],
  ['shieldhit', .1, .35, 300, 3000, 1], ['shieldbrk', .3, .8, 500, 5000, 1], ['sniperwhn', 1.1, 1.25, 600, 3500, 0], ['snipershot', .4, 1, 100, 2500, 1],
  ['bombbeep', .04, .12, 1500, 5000, 1], ['mortar', .25, .7, 100, 1500, 1], ['teleport', .6, 1.2, 200, 5000, 0], ['jumppad', .2, .5, 300, 3500, 1],
  ['chest', .3, .8, 100, 2500, 0], ['laserburn', .2, .5, 1000, 7000, 1], ['flamevent', .5, 1.1, 150, 2500, 0], ['melee', .1, .25, 400, 3000, 0],
  ['dash', .15, .4, 300, 3000, 1], ['dbljump', .08, .25, 400, 3000, 1], ['secret', .9, 2, 600, 4000, 1], ['bossphase', 1.3, 2.5, 50, 1000, 1],
  ['victory', 1.2, 2.5, 200, 2500, 0], ['uiclick', .005, .05, 1000, 5000, 1], ['heartbeat', .25, .5, 30, 150, 1], ['comboup', .1, .3, 800, 4000, 1],
  ['cloak', .3, .7, 1000, 6000, 0], ['slide', .3, .7, 150, 1500, 0], ['minearm', .12, .25, 1200, 3500, 1], ['arenaclr', 1.2, 2.2, 150, 2500, 0],
  ['m.kick', .1, .5, 40, 400, 1], ['m.snare', .05, .25, 300, 4000, 1], ['m.hat', .01, .08, 5000, 16000, 1], ['m.metal', .05, .2, 400, 4000, 1],
  ['m.bass', .1, .4, 40, 800, 1], ['m.lead', .1, .35, 200, 2500, 1], ['m.ping', .5, 1.5, 300, 3000, 1], ['m.bass2', .1, .4, 40, 1200, 0],
  ['m.clank', .1, .3, 300, 4000, 1], ['m.softkick', .1, .5, 30, 300, 1], ['m.icetick', .01, .06, 3000, 12000, 1], ['m.glass', .4, 1.2, 200, 1500, 1],
  ['m.sub', .2, .6, 40, 200, 1], ['m.logdrum', .1, .4, 60, 600, 1], ['m.wood', .02, .1, 700, 3000, 1], ['m.shaker', .03, .1, 3000, 9000, 0],
  ['m.pluck', .1, .4, 40, 600, 0], ['m.organic', .3, .8, 200, 1500, 0], ['m.arp', .1, .3, 200, 2500, 1],
];
check(EX.length == NS, `expectation table has ${EX.length} rows for ${NS} sounds`);
const M = [];
console.log('\nid name        t40 s  peak  rms   DC%   atk ms  centroid  <100Hz <150Hz >2kHz  flat   result  envelope dB / 25 ms');
bufs.forEach((x, i) => {
  const [nm, t0, t1, c0, c1, perc] = EX[i] || ['?', 0, 9, 0, 1e5, 0];
  let pk = 0, e = 0, nan = 0, last = 0, sum = 0, atk = -1;
  x.forEach((v) => { if (!Number.isFinite(v)) nan++; const a = Math.abs(v); if (a > pk) pk = a; e += v * v; sum += v; });
  x.forEach((v, j) => { const a = Math.abs(v); if (a > pk * .01) last = j; if (atk < 0 && a >= pk * .5) atk = j; });
  const m = { i, nm, t40: last / sr, pk, rms: Math.sqrt(e / x.length), dc: Math.abs(sum / x.length) / pk * 100, atk: atk / sr * 1000, ...spec(x), fp: finger(x) };
  M.push(m);
  const bad = [];
  if (nan) bad.push('NaN');
  if (!(pk > .1 && pk <= 1)) bad.push('peak');
  if (m.rms < .02) bad.push('rms');
  if (m.dc > 2) bad.push('DC');
  if (!(m.t40 >= t0 && m.t40 <= t1)) bad.push('dur');
  if (!(m.cen >= c0 && m.cen <= c1)) bad.push('centroid');
  if (perc && m.atk > 10) bad.push('attack');
  bad.forEach(k => check(0, `${i} ${nm}: ${k} (t40 ${m.t40.toFixed(3)} in ${t0}..${t1}, centroid ${m.cen.toFixed(0)} in ${c0}..${c1}, attack ${m.atk.toFixed(1)} ms, peak ${pk.toFixed(2)}, rms ${m.rms.toFixed(3)}, DC ${m.dc.toFixed(2)}%)`));
  console.log(`${String(i).padStart(2)} ${nm.padEnd(10)} ${m.t40.toFixed(3).padStart(6)} ${pk.toFixed(2)} ${m.rms.toFixed(3)} ${m.dc.toFixed(2).padStart(5)} ${m.atk.toFixed(1).padStart(7)} ${m.cen.toFixed(0).padStart(9)}  ${m.b100.toFixed(2).padStart(6)} ${m.b150.toFixed(2).padStart(6)} ${m.b2k.toFixed(2).padStart(5)}  ${m.flat.toFixed(3)}  ${bad.length ? bad.join(',').padEnd(6) : 'ok    '}  ${env(x)}`);
});

// Job-specific checks.
const sub = (x, a, b) => x.slice(a * sr | 0, b * sr | 0);
const rmsOf = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / Math.max(1, x.length));
const job = [];
const jc = (ok, msg) => { job.push((ok ? 'ok   ' : 'FAIL ') + msg); check(ok, msg); };
jc(M[4].b100 > .25, `explosion energy < 100 Hz = ${(M[4].b100 * 100).toFixed(0)}% (> 25%)`);
jc(spec(bufs[4], sr / 2 | 0).cen < 400, `explosion tail centroid ${spec(bufs[4], sr / 2 | 0).cen.toFixed(0)} Hz (< 400)`);
jc(M[50].b150 > .8, `heartbeat energy < 150 Hz = ${(M[50].b150 * 100).toFixed(0)}% (> 80%)`);
{ // heartbeat: two thumps
  const x = bufs[50], n = sr * .01 | 0, ev = []; for (let i = 0; i + n < x.length; i += n) ev.push(rmsOf(x.slice(i, i + n)));
  let pkz = 0; for (let i = 1; i < ev.length - 1; i++) if (ev[i] > ev[i - 1] && ev[i] >= ev[i + 1] && ev[i] > Math.max(...ev) * .4 && (i < 3 || ev.slice(i - 3, i).every(v => v < ev[i] * .9))) pkz++;
  const a = rmsOf(sub(x, 0, .1)), g = rmsOf(sub(x, .15, .19)), c = rmsOf(sub(x, .2, .3));
  jc(g < a * .5 && g < c * .5, `heartbeat has two thumps (rms 0-.1 s ${a.toFixed(3)}, gap ${g.toFixed(3)}, .2-.3 s ${c.toFixed(3)})`);
}
jc(M[28].b2k > .7, `crit ting energy > 2 kHz = ${(M[28].b2k * 100).toFixed(0)}% (> 70%)`);
jc(M[6].b2k > .15, `hit confirm energy > 2 kHz = ${(M[6].b2k * 100).toFixed(0)}% (> 15%, cuts through a fight)`);
jc(M[34].t40 > 1.12 && M[34].t40 < 1.22, `sniper whine length ${M[34].t40.toFixed(3)} s (1.12..1.22)`);
for (const [i, a0, a1, b0, b1] of [[34, .1, .4, .85, 1.15], [26, .1, .35, .7, .98]]) {
  const e0 = rmsOf(sub(bufs[i], a0, a1)), e1 = rmsOf(sub(bufs[i], b0, b1)), c0 = spec(bufs[i], a0 * sr | 0, a1 * sr | 0).peakHz, c1 = spec(bufs[i], b0 * sr | 0, b1 * sr | 0).peakHz;
  jc(e1 > e0 * 2 && c1 > c0 * 1.5, `${EX[i][0]} rises: rms ${e0.toFixed(3)} -> ${e1.toFixed(3)}, pitch ${c0.toFixed(0)} -> ${c1.toFixed(0)} Hz`);
}
{ // alarm: two tones alternating
  const f = [[.05, .28], [.35, .58], [.65, .88], [.95, 1.18]].map(([a, c]) => spec(bufs[31], a * sr | 0, c * sr | 0).peakHz);
  jc(f[0] > f[1] * 1.15 && f[2] > f[3] * 1.15 && Math.abs(f[0] - f[2]) < 5, `alarm two-tone: ${f.map(v => v.toFixed(0)).join(' / ')} Hz`);
}
jc(M[29].flat < .05 && M[51].flat < .05 && M[28].flat < .05, `scrap / combo / crit are tonal (flatness ${M[29].flat.toFixed(4)}, ${M[51].flat.toFixed(4)}, ${M[28].flat.toFixed(4)} < .05)`);
jc(M[49].t40 < .04 && M[49].pk <= .5, `UI click tiny: ${M[49].t40.toFixed(3)} s`);
{ // arc zap at 12 per s with random rate +-20%: continuous crackle (no deep dips), no sum overload
  const x = bufs[25], len = sr * 2 | 0, o = new Float64Array(len); let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let k = 0; k < 24; k++) { const st = k * sr / 12 | 0, rt = .8 + rnd() * .4; for (let j = 0; j * rt < x.length - 1 && st + j < len; j++) { const q = j * rt, i0 = q | 0; o[st + j] += x[i0] + (x[i0 + 1] - x[i0]) * (q - i0); } }
  const n = sr * .005 | 0, ev = []; for (let i = sr * .3 | 0; i < sr * 1.8; i += n) ev.push(rmsOf(o.slice(i, i + n)));
  ev.sort((a, c) => a - c); const r = ev[ev.length / 10 | 0] / ev[ev.length * .9 | 0];
  let pk = 0; o.forEach(v => pk = Math.max(pk, Math.abs(v)));
  jc(r > .12, `arc zap stream: envelope p10/p90 ${r.toFixed(2)} (> .12 = continuous, not a machine gun), summed peak ${pk.toFixed(2)}`);
}
for (const [i, j] of [[0, 1]]) jc(M[j].cen < M[i].cen, `${EX[j][0]} bassier than ${EX[i][0]} (${M[j].cen.toFixed(0)} < ${M[i].cen.toFixed(0)} Hz)`);
jc(M[16].cen < M[2].cen, 'enemy bolt lower than pulse rifle');
// Pairs that must differ (spectral + envelope distance).
const PAIRS = [[0, 1], [0, 2], [1, 3], [1, 24], [3, 24], [2, 24], [0, 24], [24, 35], [16, 35], [36, 54], [43, 44], [44, 53], [32, 6], [33, 32], [28, 29], [29, 10], [12, 46], [55, 20],
  [47, 21], [38, 18], [39, 45], [13, 40], [41, 42], [31, 7], [30, 10], [51, 29], [19, 49], [48, 55], [4, 47], [8, 6], [9, 15], [37, 3], [52, 38], [14, 15], [26, 34], [25, 41]];
const DMIN = 4;
const pd = PAIRS.map(([a, c]) => [a, c, dist(M[a].fp, M[c].fp)]);
console.log('\npair distances (dB, must be >= ' + DMIN + '): ' + pd.map(([a, c, d]) => `${a}-${c}:${d.toFixed(1)}`).join(' '));
pd.forEach(([a, c, d]) => check(d >= DMIN, `${EX[a][0]} vs ${EX[c][0]} too similar (${d.toFixed(1)})`));
const all = []; for (let a = 0; a < 56; a++) for (let c = a + 1; c < 56; c++) all.push([a, c, dist(M[a].fp, M[c].fp)]);
all.sort((x, y) => x[2] - y[2]);
console.log('closest effect pairs overall: ' + all.slice(0, 8).map(([a, c, d]) => `${EX[a][0]}-${EX[c][0]}:${d.toFixed(1)}`).join(' '));
console.log('\njob checks:\n  ' + job.join('\n  '));

// Live measurement helpers: output for ms milliseconds (time domain + spectrum).
await p.evaluate(() => {
  window.meas = (ms) => new Promise((res) => {
    const a = new Float32Array(2048), l = new Float32Array(2048), r = new Float32Array(2048), fq = new Float32Array(1024), P = new Float64Array(1024);
    let pk = 0, e = 0, n = 0, el = 0, er = 0, frames = [], dmax = 0;
    const iv = setInterval(() => {
      AN[0].getFloatTimeDomainData(a); AN[1].getFloatTimeDomainData(l); AN[2].getFloatTimeDomainData(r); AN[0].getFloatFrequencyData(fq);
      let fe = 0;
      for (let i = 0; i < 2048; i++) { const v = a[i]; if (!Number.isFinite(v)) pk = NaN; pk = Math.max(pk, Math.abs(l[i]), Math.abs(r[i])); fe += v * v; el += l[i] * l[i]; er += r[i] * r[i]; if (i) dmax = Math.max(dmax, Math.abs(v - a[i - 1])); }
      for (let i = 0; i < 1024; i++) P[i] += 10 ** (fq[i] / 10);
      e += fe; n += 2048; frames.push(Math.sqrt(fe / 2048));
    }, 40);
    setTimeout(() => {
      clearInterval(iv);
      let s = 0, sf = 0; for (let i = 1; i < 1024; i++) { s += P[i]; sf += P[i] * i * CTX.sampleRate / 2048; }
      res({ pk, rms: Math.sqrt(e / n), el, er, frames, cen: sf / s, dmax });
    }, ms);
  });
  window.wait = (ms) => new Promise(s => setTimeout(s, ms));
});

// 3. Each effect played live (music off) is audible and below clipping.
const live = await p.evaluate(async () => {
  const out = [];
  for (let i = 0; i < 56; i++) { await wait(250); A.sfx(i); const m = await meas([4, 21, 22, 18, 24, 26, 31, 34, 38, 46, 47, 48, 55].includes(i) ? 1300 : 450); out.push(m.pk); }
  return out;
});
console.log('\nlive output peak per effect:\n' + live.map((v, i) => `${i}:${v.toFixed(2)}`).join(' '));
live.forEach((v, i) => check(v > .03 && v <= .9, `live effect ${i} peak ${v}`));

const pos = await p.evaluate(async () => {
  const r = {};
  A.listener(0, 0, 0, 0); // right = (1,0,0)
  for (const [k, x, z] of [['right2', 2, 0], ['left2', -2, 0], ['front10', 0, -10], ['right30', 30, 0], ['far50', 0, 50]]) {
    await wait(700); A.sfx(1, x, 0, z); r[k] = await meas(500);
  }
  return r;
});
const bal = (m) => (m.er - m.el) / (m.er + m.el + 1e-9);
console.log(Object.keys(pos).map(k => `pos ${k}: peak ${pos[k].pk.toFixed(3)} balance(R-L) ${bal(pos[k]).toFixed(2)}`).join('\n'));
check(bal(pos.right2) > .3 && bal(pos.left2) < -.3, 'stereo pan direction');
check(pos.right2.pk > pos.front10.pk && pos.front10.pk > pos.right30.pk, 'distance attenuation order');
check(pos.far50.pk < .01, 'beyond 40 m silent');

// 4. Limiter: many loud sounds at once, and the arc zap stream at 12 per s.
const stress = await p.evaluate(async () => {
  await wait(1500);
  for (let i = 0; i < 16; i++) A.sfx([1, 4, 0, 3, 21, 24, 47, 35][i % 8], undefined, 0, 0, 1);
  const s = await meas(1500);
  await wait(1500);
  const iv = setInterval(() => A.sfx(25), 83); const z = await meas(2000); clearInterval(iv);
  await wait(300);
  const u = [99, -1, 'x', undefined, 1.5, 1e9].map(i => { try { A.sfx(i); return 0; } catch (e) { return 1; } }).reduce((a, b) => a + b);
  return { s, z, u };
});
console.log(`limiter: 16 loud sounds at once peak ${stress.s.pk.toFixed(3)} rms ${stress.s.rms.toFixed(3)}; arc zap 12/s peak ${stress.z.pk.toFixed(3)} rms ${stress.z.rms.toFixed(3)}, frame rms min/max ${Math.min(...stress.z.frames.slice(3)).toFixed(3)}/${Math.max(...stress.z.frames.slice(3)).toFixed(3)}`);
check(stress.s.pk <= .9, 'stress peak <= 0.9');
check(stress.z.pk <= .9 && stress.z.rms > .01, 'arc zap stream audible, no clipping');
check(stress.u == 0, 'unknown sound ids do not throw');

// 5. Music: exploration intensity 0 vs 1, timing, late notes.
t.tm = await p.evaluate(() => { const t0 = performance.now(); A.music(12345, 3); return performance.now() - t0; });
console.log(`\naudioInit ${t.ti.toFixed(1)} ms (of which new AudioContext ${t.ct.toFixed(1)} ms), music ${t.tm.toFixed(1)} ms, sampleRate ${t.sr}`);
check(t.ti - t.ct + t.tm < 100, 'init + music (own code) must stay under 100 ms');
const dur = quick ? 3000 : 6000;
// Runs music(s, f, md) at intensity v and measures: rms, peak, centroid, notes/s, 16th step, instruments used.
await p.evaluate(() => {
  window.mrun = async (s, f, md, v, ms, settle = 2500) => {
    A.intensity(v); A.music(s, f, md); await wait(settle);
    const t0 = CTX.currentTime, m = await meas(ms), t1 = CTX.currentTime;
    const nl = ST.filter(x => x[0] >= t0 && x[0] < t1 && idx(x[2]) >= 0);
    const d = [...new Set(nl.map(x => x[0].toFixed(6)))].map(Number).sort((a, b) => a - b);
    let step = Infinity; for (let i = 1; i < d.length; i++) step = Math.min(step, d[i] - d[i - 1]);
    if (d.length > 2) step = (d[d.length - 1] - d[0]) / Math.round((d[d.length - 1] - d[0]) / step);
    let off = 0; for (const v of d) { const q = (v - d[0]) / step; off = Math.max(off, Math.abs(q - Math.round(q)) * step); }
    return { rms: m.rms, pk: m.pk, cen: m.cen, nps: nl.length / (ms / 1000), step: DL.delayTime.value / 3, off, ins: [...new Set(nl.map(x => idx(x[2])))].sort((a, b) => a - b), silent: m.frames.filter(x => x < 1e-4).length / m.frames.length };
  };
});
const m0 = await p.evaluate((d) => mrun(777, 1, 0, 0, d, 3000), dur);
const m1 = await p.evaluate((d) => mrun(777, 1, 0, 1, d, 3000), dur);
const late = await p.evaluate(() => ST.filter(s => s[0] && s[0] < s[1]).length);
const row = (k, m) => console.log(`${k.padEnd(24)} rms ${m.rms.toFixed(4)} peak ${m.pk.toFixed(3)} centroid ${m.cen.toFixed(0).padStart(5)} Hz  notes/s ${m.nps.toFixed(1).padStart(5)}  BPM ${(15 / m.step).toFixed(1).padStart(6)}  instruments ${m.ins.join(',')}`);
row('explore I=0', m0); row('explore I=1', m1);
console.log(`grid: max off-grid ${(m1.off * 1e6).toFixed(3)} us, late starts ${late}, silent frames at I=0 ${(m0.silent * 100).toFixed(0)}%`);
check(m0.rms > .003, 'music at intensity 0 must not be silent');
check(m1.rms > m0.rms * 1.5, 'intensity 1 must be clearly louder');
check(m1.nps > m0.nps * 2, 'intensity 1 must be denser');
check(m1.off < 1e-5, 'notes must lie on the grid');
check(late == 0, 'no late note starts');
check(m1.pk <= .9, 'music peak <= 0.9');

// Sectors (floors 1, 4, 7, 10) at intensity .6, boss mode per sector, victory, title.
const SN = ['foundry', 'cryo', 'overgrowth', 'core'], sec = [], boss = [];
for (let s = 0; s < 4; s++) { sec.push(await p.evaluate(([f, d]) => mrun(4242, f, 0, .6, d), [s * 3 + 1, dur])); row(`sector ${SN[s]} I=.6`, sec[s]); }
for (let s = 0; s < 4; s++) { boss.push(await p.evaluate(([f, d]) => mrun(4242, f, 1, 0, d), [s * 3 + 3, dur])); row(`boss ${SN[s]} I=0`, boss[s]); }
const ex0 = [];
for (let s = 0; s < 4; s++) ex0.push(await p.evaluate(([f, d]) => mrun(4242, f, 0, 0, d), [s * 3 + 1, dur]));
const vic = await p.evaluate(async (d) => { const n = ST.length; const r = await mrun(4242, 12, 2, 0, d, 300); r.fan = ST.slice(n).some(x => idx(x[2]) == 48); return r; }, dur);
row('victory', vic);
const vic2 = await p.evaluate((d) => mrun(4242, 12, 2, 0, d, 4000), [dur][0]); row('victory after 7 s', vic2);
const tit = await p.evaluate((d) => mrun(4242, 0, 3, 0, d), dur); row('title', tit);
const DR = [56, 57, 58, 59, 64, 65, 66, 69, 70, 71];
for (let s = 0; s < 4; s++) {
  check(boss[s].rms > ex0[s].rms * 1.3 && boss[s].nps > ex0[s].nps * 1.5 && boss[s].step < ex0[s].step * .9,
    `boss ${SN[s]} louder, denser, faster than exploration at I=0 (rms ${boss[s].rms.toFixed(4)} vs ${ex0[s].rms.toFixed(4)}, notes/s ${boss[s].nps.toFixed(1)} vs ${ex0[s].nps.toFixed(1)})`);
  for (let r = s + 1; r < 4; r++) {
    const db = Math.abs(15 / sec[s].step - 15 / sec[r].step), dc = Math.abs(Math.log2(sec[s].cen / sec[r].cen)), di = sec[s].ins.filter(x => !sec[r].ins.includes(x)).length;
    check(db > 6 && di >= 2, `sectors ${SN[s]} / ${SN[r]} differ (BPM diff ${db.toFixed(1)}, centroid ${dc.toFixed(2)} oct, ${di} own instruments)`);
  }
  check(sec[s].pk <= .9 && boss[s].pk <= .9, `music peak ${SN[s]} <= .9`);
}
check(vic.fan, 'victory plays the fanfare');
check(vic2.rms > .002 && !vic2.ins.some(x => DR.includes(x)), 'victory then calm: no drums, not silent');
check(15 / tit.step < 80 && !tit.ins.some(x => DR.includes(x)) && tit.rms > .002, 'title: slow, no drums, not silent');

// Transitions: no click and no gap when music() changes; volume; determinism; no stacking.
const tr = await p.evaluate(async () => {
  A.intensity(.8); A.music(5, 1, 0); await wait(3000);
  const a = await meas(1000); A.music(5, 4, 1); const b = await meas(1000); const c = await meas(1500);
  A.volume(1, 0); await wait(600); const v0 = await meas(800); A.volume(1, 1); await wait(600); const v1 = await meas(800);
  A.volume(.5, 1); await wait(600); const v2 = await meas(800); A.volume(1, 1);
  return { a, b, c, v0, v1, v2 };
});
const minf = (m) => Math.min(...m.frames.slice(1));
console.log(`transition: before rms ${tr.a.rms.toFixed(4)} max step ${tr.a.dmax.toFixed(3)}; switch rms ${tr.b.rms.toFixed(4)} min frame ${minf(tr.b).toFixed(4)} max step ${tr.b.dmax.toFixed(3)}; after rms ${tr.c.rms.toFixed(4)}`);
console.log(`volume: music 0 -> rms ${tr.v0.rms.toFixed(4)}, music 1 -> ${tr.v1.rms.toFixed(4)}, master .5 -> ${tr.v2.rms.toFixed(4)}`);
check(tr.b.dmax < Math.max(tr.a.dmax, tr.c.dmax) * 1.5, 'no click at the music transition');
check(minf(tr.b) > .1 * tr.a.rms, 'no silent gap at the music transition');
check(tr.v0.rms < tr.v1.rms * .05, 'music volume 0 silences the music');
check(tr.v2.rms < tr.v1.rms * .7 && tr.v2.rms > tr.v1.rms * .3, 'master volume .5 halves the output');
const seq = await p.evaluate(async () => {
  const run = async (s, f) => {
    A.intensity(1); A.music(s, f); const n = ST.length; await wait(2500);
    const l = ST.slice(n).filter(x => idx(x[2]) >= 56), t0 = l[0][0];
    return l.filter(x => x[0] - t0 > .4 && x[0] - t0 < 2).map(x => [((x[0] - t0) * 1000).toFixed(1), idx(x[2]), x[3].toFixed(4)].join()).sort().join(';');
  };
  const a = await run(99, 7), b2 = await run(99, 7), c = await run(99, 8);
  return { same: a == b2, diff: a != c, n: a.split(';').length };
});
console.log(`determinism: same seed same notes ${seq.same}, other floor differs ${seq.diff} (${seq.n} notes compared)`);
check(seq.same && seq.diff, 'music determinism');
const osc = await p.evaluate(async () => { for (let f = 1; f < 5; f++) A.music(5, f); await wait(500); return OSC; });
console.log(`oscillators running after 4 quick music() calls: ${osc}`);
check(osc == 5, 'music must not stack');
const mt = await p.evaluate(() => { const m = A.mute(); const n = A.mute(); return [m, n]; });
check(mt[0] === true && mt[1] === false, 'mute toggles');
check(t.m0 === true, 'mute before init returns state');
const p2 = await b.newPage();
p2.on('pageerror', (e) => { errs++; console.log('[pageerror] ' + e.message); });
await p2.goto('file:///tmp/audio_test.html');
const pre = await p2.evaluate(async () => { A.music(3, 2); A.audioInit(); await new Promise(r => setTimeout(r, 1500)); return OSC; });
console.log(`music() before audioInit -> oscillators running after init: ${pre}`);
check(pre == 5, 'pending music starts at init');
await b.close();
console.log(errs ? `console errors: ${errs}` : 'no console errors');
console.log(fail || errs ? `FAILED (${fail} checks):\n  ${fails.join('\n  ')}` : 'ALL CHECKS PASSED');
process.exit(fail || errs ? 1 : 0);
