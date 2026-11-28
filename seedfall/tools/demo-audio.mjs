// Sound track for a demo movie. Replays the audio event log of a recording through the real src/audio.js
// in an OfflineAudioContext on a virtual clock and writes a 16-bit stereo 48 kHz WAV, sample-accurate to the log.
//   node tools/demo-audio.mjs --in /tmp/demo/audio.json --out /tmp/demo/audio.wav
// Log: { dur, ev: [[t, kind, ...args], ...] }, t = s from movie start, sorted by t. Kinds: m = music(seed, floor, mode),
// l = listener(x, y, z, yaw), s = sfx(id, x, y, z, vol, rate), i = intensity(v), v = volume(master, music) (at t = 0 also
// applied before audioInit, like the game does). JSON null = argument not given.
// Engine timers (buffer synthesis, music scheduler, old-track disconnect) run on audio time, all buffers exist at t = 0.
// Math.random is seeded, so the same log gives the same file. Exit code 1 on a page error.
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const opt = (k) => { const i = process.argv.indexOf(k); return i < 0 ? undefined : process.argv[i + 1]; };
const inp = opt('--in'), out = opt('--out');
if (!inp || !out) { console.log('usage: node tools/demo-audio.mjs --in audio.json --out audio.wav'); process.exit(2); }
const log = JSON.parse(fs.readFileSync(inp, 'utf8')), SR = 48000, Q = 768, w0 = Date.now(); // Q: stop every 768 frames = 16 ms
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-audio-'));
execSync(`npx esbuild src/audio.js --bundle --format=iife --global-name=A --define:DEBUG=false --outfile=${dir}/a.js --log-level=warning`,
  { cwd: new URL('..', import.meta.url).pathname });
fs.writeFileSync(`${dir}/p.html`, `<!doctype html><meta charset=utf-8><script>
const SR = ${SR}, Q = ${Q}, OAC = OfflineAudioContext, TIME = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'currentTime').get;
// Virtual clock: "now" is what the engine sees as currentTime and the base of its timers. TQ: id -> [due, fn, args, period].
let now = 0, pos = 0, tid = 0, rs = 1, LAT = 0;
const TQ = new Map(), at = (f, ms = 0, a, iv) => (TQ.set(++tid, [now + ms / 1e3, f, a, iv && Math.max(ms, 4) / 1e3]), tid);
window.setTimeout = (f, ms, ...a) => at(f, ms, a, 0);
window.setInterval = (f, ms, ...a) => at(f, ms, a, 1);
window.clearTimeout = window.clearInterval = (id) => TQ.delete(id);
Math.random = () => (rs = rs * 16807 % 2147483647) / 2147483647;
window.AudioContext = class extends OAC {
  constructor() { super(2, Math.round(${+log.dur} * SR) + LAT, SR); window.CTX = this; }
  get currentTime() { return now; }
  resume() { return Promise.resolve(); }
};
// sfx() starts sources at 0 = "as soon as possible": move that to the exact event time.
const st = AudioBufferSourceNode.prototype.start;
AudioBufferSourceNode.prototype.start = function (w = 0, ...a) { return st.call(this, Math.max(w, now), ...a); };
window.render = async (ev) => {
  const F = { m: A.music, l: A.listener, s: A.sfx, i: A.intensity, v: A.volume }, n = {};
  let e = 0, late = 0;
  // The limiter (DynamicsCompressorNode) delays all output by its look-ahead: measure it, render longer, cut it from the start.
  const pc = new OAC(1, 2048, SR), ib = pc.createBuffer(1, 1, SR), is = new AudioBufferSourceNode(pc, { buffer: ib });
  ib.getChannelData(0)[0] = 1; is.connect(new DynamicsCompressorNode(pc)).connect(pc.destination); is.start();
  LAT = (await pc.startRendering()).getChannelData(0).findIndex(v => v != 0);
  // Fires due timers and log events with time < end, in time order (an event before a timer at the same time).
  const run = (end) => {
    for (;;) {
      let id, tm, te = e < ev.length ? ev[e][0] : Infinity;
      for (const [i, x] of TQ) if (!tm || x[0] < tm[0]) id = i, tm = x;
      if (tm && tm[0] < end && tm[0] < te) { now = Math.max(tm[0], pos); tm[3] ? tm[0] += tm[3] : TQ.delete(id); tm[1](...tm[2]); }
      else if (te < end) { const [t, k, ...a] = ev[e++]; now = Math.max(t, pos); n[k] = -~n[k]; F[k] && F[k](...a.map(v => v ?? undefined)); }
      else return;
    }
  };
  ev.filter(x => !x[0] && x[1] == 'v').map(x => A.volume(x[2], x[3]));
  A.audioInit();
  // Run the buffer synthesis chain (timeouts) to its end at time 0; the music interval stays.
  for (let x; (x = [...TQ].find(([, v]) => !v[3]));) TQ.delete(x[0]), x[1][1](...x[1][2]);
  run(Q / SR);
  const stop = (k) => k * Q < CTX.length && CTX.suspend((k * Q + .5) / SR).then(() => {
    pos = TIME.call(CTX); late += pos != k * Q / SR;
    run((k + 1) * Q / SR); stop(k + 1); OAC.prototype.resume.call(CTX);
  });
  stop(1);
  const b = await CTX.startRendering(), L = b.getChannelData(0).subarray(LAT), R = b.getChannelData(1).subarray(LAT), N = L.length, p = new Int16Array(N * 2);
  let pk = 0, s = 0;
  for (let i = 0; i < N; i++) {
    pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); s += L[i] * L[i] + R[i] * R[i];
    p[2 * i] = Math.max(-1, Math.min(1, L[i])) * 32767; p[2 * i + 1] = Math.max(-1, Math.min(1, R[i])) * 32767;
  }
  window.PCM = new Uint8Array(p.buffer);
  return { n, pk, rms: Math.sqrt(s / N / 2), len: N, skipped: ev.length - e, late, lat: LAT };
};
window.chunk = (o, n) => { let s = ''; const u = PCM.subarray(o, o + n); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
</script><script src="a.js"></script>`);

const br = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const pg = await br.newPage();
let errs = 0;
pg.on('console', (m) => { if (m.type() === 'error') errs++, console.log('[console.error] ' + m.text()); });
pg.on('pageerror', (e) => { errs++; console.log('[pageerror] ' + e.message); });
await pg.goto(`file://${dir}/p.html`);
const r = await pg.evaluate((ev) => render(ev), log.ev);
const parts = [];
for (let o = 0; o < r.len * 4; o += 3 << 20) parts.push(Buffer.from(await pg.evaluate(([o, n]) => chunk(o, n), [o, 3 << 20]), 'base64'));
await br.close();
fs.rmSync(dir, { recursive: true });
const data = Buffer.concat(parts), h = Buffer.alloc(44);
h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20);
h.writeUInt16LE(2, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34);
h.write('data', 36); h.writeUInt32LE(data.length, 40);
fs.writeFileSync(out, Buffer.concat([h, data]));
const db = (v) => (20 * Math.log10(v + 1e-12)).toFixed(1);
console.log(`${out}: ${(r.len / SR).toFixed(3)} s, ${r.len} frames, peak ${r.pk.toFixed(3)} (${db(r.pk)} dBFS), RMS ${r.rms.toFixed(4)} (${db(r.rms)} dBFS), limiter delay ${r.lat} frames removed`);
console.log(`events fired: ${Object.entries(r.n).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}${r.skipped ? `; ${r.skipped} after dur skipped` : ''}`);
const bad = Object.keys(r.n).filter(k => !'mlsiv'.includes(k) || k.length != 1);
if (bad.length) console.log(`unknown event kinds ignored: ${bad.join(', ')}`);
if (r.late) console.log(`WARNING: ${r.late} stops off the 16 ms grid (event times not exact)`);
if (r.pk >= 1) console.log('WARNING: clipping');
console.log(`wall time ${((Date.now() - w0) / 1000).toFixed(1)} s`);
process.exit(errs ? 1 : 0);
