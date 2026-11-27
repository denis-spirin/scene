// Headless test of src/audio.js. Measures effect buffers, playback, music, timing.
//   node tools/audiotest.mjs [--quick]
// Exit code 1 on a failed check or a console error.
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import fs from 'node:fs';

const quick = process.argv.includes('--quick');
execSync('npx esbuild src/audio.js --bundle --format=iife --global-name=A --outfile=/tmp/audio_a.js --log-level=warning');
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
    AN.forEach(x => x.fftSize = 2048);
    cn.call(this, AN[0]); cn.call(this, s); cn.call(s, AN[1], 0); cn.call(s, AN[2], 1);
  }
  return cn.call(this, d, ...a);
};
window.OSC = 0;
const os = OscillatorNode.prototype.start, oe = OscillatorNode.prototype.stop;
OscillatorNode.prototype.start = function (...a) { OSC++; return os.apply(this, a); };
OscillatorNode.prototype.stop = function (...a) { OSC--; return oe.apply(this, a); };
const st = AudioBufferSourceNode.prototype.start;
AudioBufferSourceNode.prototype.start = function (w = 0, ...a) { ST.push([w, this.context.currentTime, this.buffer, this.playbackRate.value]); return st.call(this, w, ...a); };
</script><script src="audio_a.js"></script>`);

const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage();
let errs = 0, fail = 0;
p.on('console', (m) => { if (m.type() === 'error') { errs++; console.log('[console.error] ' + m.text()); } });
p.on('pageerror', (e) => { errs++; console.log('[pageerror] ' + e.message); });
await p.goto('file:///tmp/audio_test.html');
const check = (ok, msg) => { if (!ok) { fail++; console.log('FAIL: ' + msg); } };

// 1. no-ops before init, then init and music timing.
const t = await p.evaluate(() => {
  A.sfx(0); A.listener(0, 0, 0, 0); A.intensity(.5);
  const m0 = A.mute(); A.mute();
  let t0 = window.T0 = performance.now(); A.audioInit(); const ti = performance.now() - t0;
  window.CTX = AN[0].context;
  return { ti, ct: CT, m0, sr: CTX.sampleRate };
});

// Background synthesis: wait, then check for long tasks (> 50 ms).
const tb = await p.evaluate(async () => { while (BUF.length < 33) await new Promise(r => setTimeout(r, 20)); return performance.now() - T0; });
console.log(`all buffers ready ${tb.toFixed(0)} ms after audioInit`);
t.lt = await p.evaluate(() => LT.slice());
console.log(`long tasks (start ms after init: duration ms): ${t.lt.length ? t.lt.map(x => x[0].toFixed(0) + ':' + x[1].toFixed(0)).join(', ') : 'none'}`);
check(!t.lt.some(x => x[0] > 5 && x[1] > 80), 'no long tasks > 80 ms after audioInit');

// 2. Effect buffers: numbers in node.
const bufs = await p.evaluate(() => BUF.filter(b => b.numberOfChannels == 1).map(b => Array.from(b.getChannelData(0))));
const sr = t.sr;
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
function spec(x, from = 0) {
  const N = 2048, P = new Float64Array(N / 2);
  for (let o = from; o < Math.max(from + 1, x.length - N / 2); o += N / 2) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = (x[o + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
    fft(re, im);
    for (let i = 0; i < N / 2; i++) P[i] += re[i] * re[i] + im[i] * im[i];
  }
  let s = 0, sf = 0, bd = [0, 0, 0, 0];
  for (let i = 1; i < N / 2; i++) { const f = i * sr / N; s += P[i]; sf += f * P[i]; bd[f < 200 ? 0 : f < 1000 ? 1 : f < 4000 ? 2 : 3] += P[i]; }
  return { cen: sf / s, lo: bd[0] / s, bd: bd.map(x => Math.round(x / s * 100)) };
}
const env = (x) => { const n = sr * .025 | 0, o = []; for (let i = 0; i < x.length && o.length < 24; i += n) { let e = 0; for (let j = i; j < i + n && j < x.length; j++) e += x[j] * x[j]; o.push(Math.max(-60, 10 * Math.log10(e / n + 1e-12)).toFixed(0)); } return o.join(' '); };
const names = ['pistol', 'shotgun', 'rifle', 'rocket', 'explosion', 'impact', 'robothit', 'alert', 'edeath', 'hurt', 'item', 'weapon', 'key', 'door', 'step', 'land', 'ebolt', 'melee', 'teleport', 'empty', 'confirm', 'roar', 'pdeath', 'denied', 'm.kick', 'm.snare', 'm.hat', 'm.metal', 'm.bass', 'm.lead', 'm.ping', 'm.bass2'];
check(bufs.length == 32, 'expected 32 sound buffers, got ' + bufs.length);
const M = [];
console.log('id name        dur s  t-40dB  peak   rms    centroid  <200Hz  tail>0.5s  band% <200/<1k/<4k/>4k  envelope dB per 25 ms');
bufs.forEach((x, i) => {
  let pk = 0, e = 0, nan = 0, last = 0, tail = 0;
  x.forEach((v, j) => { if (!Number.isFinite(v)) nan++; const a = Math.abs(v); if (a > pk) pk = a; e += v * v; if (j > sr / 2) tail += v * v; });
  x.forEach((v, j) => { if (Math.abs(v) > pk * .01) last = j; });
  const s = spec(x), m = { i, dur: x.length / sr, t40: last / sr, pk, rms: Math.sqrt(e / x.length), ...s, tail: tail / e };
  M.push(m);
  console.log(`${String(i).padStart(2)} ${names[i].padEnd(10)} ${m.dur.toFixed(3).padStart(6)} ${m.t40.toFixed(3).padStart(7)} ${m.pk.toFixed(3)} ${m.rms.toFixed(3)} ${m.cen.toFixed(0).padStart(8)} ${m.lo.toFixed(2).padStart(7)} ${m.tail.toFixed(2).padStart(8)}   ${m.bd.join('/').padEnd(14)} ${env(x)}`);
  check(nan == 0, names[i] + ' has non-finite samples');
  check(pk > .1 && pk <= 1, names[i] + ' peak out of range');
  check(m.dur > .01 && m.dur < 3, names[i] + ' duration out of range');
});
check(M[1].cen < M[0].cen, 'shotgun must be bassier than pistol');
check(M[4].dur > 1.5 && M[4].tail > .1, 'explosion must have a long tail');
check(spec(bufs[4], sr / 2 | 0).cen < 400, 'explosion tail must be low');
check(M[16].cen < M[2].cen, 'enemy bolt must be lower than rifle');
check(M[2].dur < .15, 'rifle must be short');
console.log(`explosion tail centroid ${spec(bufs[4], sr / 2 | 0).cen.toFixed(0)} Hz`);

// Helpers in the page: measure output for ms milliseconds.
await p.evaluate(() => {
  window.meas = (ms) => new Promise((res) => {
    const a = new Float32Array(2048), l = new Float32Array(2048), r = new Float32Array(2048);
    let pk = 0, e = 0, n = 0, el = 0, er = 0, frames = [];
    const iv = setInterval(() => {
      AN[0].getFloatTimeDomainData(a); AN[1].getFloatTimeDomainData(l); AN[2].getFloatTimeDomainData(r);
      let fe = 0;
      for (let i = 0; i < 2048; i++) { const v = a[i]; if (!Number.isFinite(v)) pk = NaN; pk = Math.max(pk, Math.abs(l[i]), Math.abs(r[i])); fe += v * v; el += l[i] * l[i]; er += r[i] * r[i]; }
      e += fe; n += 2048; frames.push(Math.sqrt(fe / 2048));
    }, 40);
    setTimeout(() => { clearInterval(iv); res({ pk, rms: Math.sqrt(e / n), el, er, frames }); }, ms);
  });
});

// 3. Each effect played live (music off) is audible; positional pan and distance.
const live = await p.evaluate(async () => {
  const out = [];
  for (let i = 0; i < 24; i++) { await new Promise(s => setTimeout(s, 400)); A.sfx(i); const m = await meas(i == 4 || i > 20 || i == 18 ? 1200 : 400); out.push([m.pk, Math.max(...m.frames)]); }
  return out;
});
console.log('live output per effect, peak / max 46ms-rms:\n' + live.map((v, i) => `${i}:${v[0].toFixed(2)}/${v[1].toFixed(2)}`).join(' '));
live.forEach(([v], i) => check(v > .05 && v <= .9, `live effect ${i} peak ${v}`));

const pos = await p.evaluate(async () => {
  const r = {};
  A.listener(0, 0, 0, 0); // right = (1,0,0)
  for (const [k, x, z] of [['right2', 2, 0], ['left2', -2, 0], ['front10', 0, -10], ['right30', 30, 0], ['far50', 0, 50]]) {
    await new Promise(s => setTimeout(s, 700));
    A.sfx(1, x, 0, z); r[k] = await meas(500);
  }
  return r;
});
const bal = (m) => (m.er - m.el) / (m.er + m.el + 1e-9);
for (const k in pos) console.log(`pos ${k}: peak ${pos[k].pk.toFixed(3)} balance(R-L) ${bal(pos[k]).toFixed(2)}`);
check(bal(pos.right2) > .3 && bal(pos.left2) < -.3, 'stereo pan direction');
check(pos.right2.pk > pos.front10.pk && pos.front10.pk > pos.right30.pk, 'distance attenuation order');

// 4. Stress: many loud sounds at once must not clip.
const stress = await p.evaluate(async () => { for (let i = 0; i < 12; i++) A.sfx([1, 4, 0, 3, 21][i % 5], undefined, 0, 0, 1); return (await meas(1500)).pk; });
console.log(`stress peak (12 loud sounds at once): ${stress.toFixed(3)}`);
check(stress <= .9, 'stress peak must be <= 0.9');

// 5. Music: intensity 0 vs 1, timing, late notes, determinism.
t.tm = await p.evaluate(() => { const t0 = performance.now(); A.music(12345, 3); return performance.now() - t0; });
console.log(`audioInit ${t.ti.toFixed(1)} ms (of which new AudioContext ${t.ct.toFixed(1)} ms), music ${t.tm.toFixed(1)} ms, sampleRate ${t.sr}`);
check(t.ti - t.ct + t.tm < 100, 'init + music (own code) must stay under 100 ms');
const dur = quick ? 4000 : 10000;
const mus = await p.evaluate(async (dur) => {
  const idx = (b) => BUF.indexOf(b) - 1;
  const notes = (from, to) => ST.filter(s => s[0] >= from && s[0] < to && idx(s[2]) >= 24);
  A.music(777, 4); A.intensity(0);
  await new Promise(s => setTimeout(s, 3000));
  let t0 = CTX.currentTime; const m0 = await meas(dur); let n0 = notes(t0, CTX.currentTime).length;
  A.intensity(1);
  await new Promise(s => setTimeout(s, 3000));
  t0 = CTX.currentTime; const m1 = await meas(dur); const t1 = CTX.currentTime; const nl = notes(t0, t1); const n1 = nl.length;
  const late = ST.filter(s => s[0] && s[0] < s[1]).length;
  // grid: all note times of this music lie on one 16th grid
  const g = nl.map(s => s[0]), d = [...new Set(g.map(v => v.toFixed(6)))].map(Number).sort((a, b) => a - b);
  let step = Infinity; for (let i = 1; i < d.length; i++) step = Math.min(step, d[i] - d[i - 1]);
  step = (d[d.length - 1] - d[0]) / Math.round((d[d.length - 1] - d[0]) / step);
  let off = 0; for (const v of d) { const q = (v - d[0]) / step; off = Math.max(off, Math.abs(q - Math.round(q)) * step); }
  // boss floor
  A.music(777, 5); await new Promise(s => setTimeout(s, 3000)); const tb = CTX.currentTime; const mb = await meas(3000);
  const nb = notes(tb, CTX.currentTime);
  return { r0: m0.rms, r1: m1.rms, p0: m0.pk, p1: m1.pk, n0: n0 / (dur / 1000), n1: n1 / (dur / 1000), late, step, off, rb: mb.rms, pb: mb.pk, bstep: (() => { const d = [...new Set(nb.map(s => s[0].toFixed(6)))].map(Number).sort((a, b) => a - b); let m = Infinity; for (let i = 1; i < d.length; i++) m = Math.min(m, d[i] - d[i - 1]); return m; })(), silent0: m0.frames.filter(x => x < 1e-4).length / m0.frames.length };
}, dur);
console.log(`music I=0: rms ${mus.r0.toFixed(4)} peak ${mus.p0.toFixed(3)} notes/s ${mus.n0.toFixed(1)} silent frames ${(mus.silent0 * 100).toFixed(0)}%`);
console.log(`music I=1: rms ${mus.r1.toFixed(4)} peak ${mus.p1.toFixed(3)} notes/s ${mus.n1.toFixed(1)}`);
console.log(`music grid: 16th = ${(mus.step * 1000).toFixed(2)} ms (${(15 / mus.step).toFixed(1)} BPM), max off-grid ${(mus.off * 1e6).toFixed(3)} us, late starts ${mus.late}`);
console.log(`boss floor: rms ${mus.rb.toFixed(4)} peak ${mus.pb.toFixed(3)} BPM ~${(15 / mus.bstep).toFixed(1)}`);
check(mus.r0 > .003, 'music at intensity 0 must not be silent');
check(mus.r1 > mus.r0 * 1.5, 'intensity 1 must be clearly louder');
check(mus.n1 > mus.n0 * 2, 'intensity 1 must be denser');
check(mus.off < 1e-5, 'notes must lie on the grid');
check(mus.late == 0, 'no late note starts');
check(mus.p1 <= .9, 'music peak <= 0.9');

// Determinism: same (seed, floor) gives the same note sequence.
const seq = await p.evaluate(async () => {
  const idx = (b) => BUF.indexOf(b) - 1;
  const run = async (s, f) => {
    A.intensity(1); A.music(s, f); const n = ST.length; await new Promise(r => setTimeout(r, 2500));
    const l = ST.slice(n).filter(x => idx(x[2]) >= 24), t0 = l[0][0];
    return l.filter(x => x[0] - t0 > .4 && x[0] - t0 < 2).map(x => [((x[0] - t0) * 1000).toFixed(1), idx(x[2]), x[3].toFixed(4)].join()).sort().join(';');
  };
  const a = await run(99, 7), b2 = await run(99, 7), c = await run(99, 8);
  return { same: a == b2, diff: a != c, n: a.split(';').length };
});
console.log(`determinism: same seed same notes ${seq.same}, other floor differs ${seq.diff} (${seq.n} notes compared)`);
check(seq.same && seq.diff, 'music determinism');

// No stacking: after several quick music() calls only one set of oscillators stays.
const osc = await p.evaluate(async () => { for (let f = 1; f < 5; f++) A.music(5, f); await new Promise(r => setTimeout(r, 500)); return OSC; });
console.log(`oscillators running after 4 quick music() calls: ${osc}`);
check(osc == 5, 'music must not stack');
const mt = await p.evaluate(() => { const m = A.mute(); const n = A.mute(); return [m, n]; });
check(mt[0] === true && mt[1] === false, 'mute toggles');
check(t.m0 === true, 'mute before init returns state');
// music() before audioInit: music starts at init.
const p2 = await b.newPage();
p2.on('pageerror', (e) => { errs++; console.log('[pageerror] ' + e.message); });
await p2.goto('file:///tmp/audio_test.html');
const pre = await p2.evaluate(async () => { A.music(3, 2); A.audioInit(); await new Promise(r => setTimeout(r, 1500)); return OSC; });
console.log(`music() before audioInit -> oscillators running after init: ${pre}`);
check(pre == 5, 'pending music starts at init');
await b.close();
console.log(errs ? `console errors: ${errs}` : 'no console errors');
console.log(fail || errs ? `FAILED (${fail} checks)` : 'ALL CHECKS PASSED');
process.exit(fail || errs ? 1 : 0);
