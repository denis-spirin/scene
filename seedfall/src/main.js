import { cv } from './gl.js';
import * as R from './render.js';
import * as AU from './audio.js';
import { G, pl, IN, update, draw, newRun, setW, upChoices, take, reroll, endless } from './game.js';
import { hud, show, minimap, accent, titleHTML, pauseHTML, endHTML, upHTML, setHTML, S, save, hash, fmt, time, UI, cfv } from './hud.js';
import { L } from './level.js';
import { debugInit } from './debug.js';

// ---------- seed (in the URL hash)
const rseed = () => Math.random().toString(36).slice(2, 8).toUpperCase();
let seedS;
function setSeed(s) {
  // letters and digits only: the seed comes from the URL and goes into HTML
  seedS = (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || rseed();
  try { history.replaceState(0, '', '#' + seedS); } catch (e) { }
  G.seed = hash(seedS);
}
setSeed(location.hash.slice(1));

// ---------- settings (G.cfg.fov: vertical fov in radians from the horizontal degrees at 16:9)
const cf = Object.assign(G.cfg, { sens: .0022, ps: 1.5, fd: 104, vol: 1, mus: .8, inv: 0, shake: 1, dn: 1 });
for (const k in cf) if (+S.c[k] === S.c[k]) cf[k] = S.c[k];   // stored values: numbers only
function apply() {
  cf.fov = 2 * Math.atan(Math.tan(cf.fd * Math.PI / 360) * 9 / 16);
  AU.volume(cf.vol, cf.mus);
  S.c = cf; save();
}
apply();

// ---------- screens
const O = document.getElementById('o');
const lock = () => { if (!UI.pad) try { const p = cv.requestPointerLock(); p && p.catch && p.catch(() => { }); } catch (e) { } };
const unlock = () => document.exitPointerLock && document.exitPointerLock();
let choices, sub = 0, ja = 0;   // sub: settings panel open, ja: gamepad A still held from a menu
const play = () => { G.st = 1; ja = 1; show(''); lock(); };
function title() { G.st = sub = 0; newRun(); accent(); show(titleHTML(seedS), 0); }
function start(fresh) { AU.audioInit(); if (fresh || G.time || G.st > 2) newRun(); play(); }
function pause() { G.st = 4; K.m0 = K.m2 = 0; unlock(); show(pauseHTML(seedS)); document.querySelector('.m').focus(); }
function back() { sub = 0; G.st == 4 ? show(pauseHTML(seedS)) : show(titleHTML(seedS), 0); }
function choose(i) { take(i); if (G.st == 1) play(); else screens(); }
const ups = () => show(upHTML(choices = upChoices()));
function screens() {      // called after update when the state changed
  if (G.st == 2) { unlock(); ups(); }
  if (G.st == 3 || G.st == 5) { unlock(); show(endHTML(seedS, record()), 0); }
}
// stores the result of the run: best floor and score for each seed (20 seeds), deepest floor, wins
function record() {
  // '_' first: keys that look like numbers would not keep the insertion order
  const k = '_' + seedS + (G.hard ? '*' : ''), o = S.s[k] || [0, 0], nb = G.score > o[1];
  delete S.s[k]; S.s[k] = [Math.max(o[0], G.floor), Math.max(o[1], G.score | 0)];
  const ks = Object.keys(S.s);
  if (ks.length > 20) delete S.s[ks.find((x) => x != k)];
  S.b = Math.max(S.b, G.floor); S.w += G.st == 5 && !G.endless;
  save();
  return [S.s[k], nb];
}
O.onclick = (e) => {
  const t = e.target, b = t.closest('[data-a]'), a = b && b.dataset.a;
  if (a) AU.sfx(49);
  if (a == 's') start();
  else if (a == 'd') { setSeed('D' + new Date().toISOString().slice(0, 10).replace(/-/g, '')); start(1); }
  else if (a == 'h') { G.hard ^= 1; title(); }
  else if (a == 'o') { sub = 1; show(setHTML(), G.st == 4); }
  else if (a == 'x') back();
  else if (a == 't') { const k = b.dataset.k; cf[k] ^= 1; b.lastChild.textContent = cf[k] ? 'ON' : 'OFF'; apply(); }
  else if (a == 'r') play();
  else if (a == 'rs') start(1);
  else if (a == 'q') title();
  else if (a == 'rt') start();
  else if (a == 'ns') { setSeed(); start(); }
  else if (a == 'en') { endless(); play(); }
  else if (a == 'rr') reroll() ? ups() : AU.sfx(23);
  else if (a == 'k') choose(+b.dataset.i);
  else if (a == 'cp') {
    const s = `SEEDFALL #${seedS}${G.hard ? ' HARD' : ''} - floor ${G.floor} - ${time(G.time)} - ${G.kills} kills - ${fmt(G.score)} pts ${location.href}`;
    try { navigator.clipboard.writeText(s).then(() => b.textContent = 'COPIED', () => { }); } catch (e) { }
  }
  // the title starts on a click anywhere outside the controls
  else if (!G.st && !sub && !t.closest('label,.rc')) start();
};
O.oninput = (e) => { const t = e.target, k = t.dataset.k; if (k) { cf[k] = +t.value; t.nextSibling.textContent = cfv(k, cf[k]); apply(); } };
O.onchange = (e) => { const t = e.target; if (t.id == 'sd') { setSeed(t.value); newRun(); accent(); t.value = seedS; } };

// ---------- keyboard and mouse
const K = {};
onkeydown = (e) => {
  const c = e.code, n = +c.slice(5);
  if (e.target.id == 'sd') return;
  K[c] = 1; UI.pad = 0;
  if (G.st == 1 && (c == 'Space' || c == 'Tab' || c.startsWith('Arrow'))) e.preventDefault();
  if (e.repeat) return;
  if (c.startsWith('Digit') && n > 0 && n < 7) { if (G.st == 1) setW(n - 1); else if (G.st == 2 && n < 4) choose(choices[n - 1]); }
  if (c == 'KeyM') AU.mute();
  if (c == 'Enter' && !G.st && !sub && e.target.tagName != 'BUTTON') start();
  // Esc cannot resume: the pointer lock needs a click or Enter on RESUME
  if (c == 'Escape') sub ? back() : G.st == 1 && pause();
};
onkeyup = (e) => K[e.code] = 0;
onblur = () => { for (const k in K) K[k] = 0; };
onmousemove = (e) => {
  if (document.pointerLockElement && G.st == 1) { pl.yaw += e.movementX * cf.sens; pl.pitch -= e.movementY * cf.sens * (cf.inv ? -1 : 1); }
};
onmousedown = (e) => { UI.pad = 0; if (document.pointerLockElement) K['m' + e.button] = 1; };
onmouseup = (e) => K['m' + e.button] = 0;
const nextW = (d) => { for (let i = 1; i < 6; i++) { const w = (pl.w + d * i + 6) % 6; if (pl.own[w]) return setW(w); } };
onwheel = (e) => G.st == 1 && nextW(e.deltaY > 0 ? 1 : -1);
oncontextmenu = (e) => e.preventDefault();
// losing the pointer lock pauses (not with a gamepad, not for the test bot)
document.onpointerlockchange = () => { if (!document.pointerLockElement && G.st == 1 && !UI.pad && !(DEBUG && D.auto)) pause(); };
// the browser can refuse the lock (for example just after Esc): go back to the pause screen
document.onpointerlockerror = document.onpointerlockchange;
cv.onclick = () => { if (G.st == 1) lock(); };

// ---------- input state for the core, gamepad (standard mapping)
let pb = [];
const any = (...a) => a.some((c) => K[c]) | 0;
// stick with a radial dead zone and a response curve (power q)
const stick = (x, y, q) => { const m = Math.hypot(x, y), s = m < .15 ? 0 : Math.min(1, (m - .15) / .85) ** q / m; return [x * s, y * s]; };
function input(dt) {
  IN.f = any('KeyW', 'ArrowUp') - any('KeyS', 'ArrowDown'); IN.s = any('KeyD', 'ArrowRight') - any('KeyA', 'ArrowLeft');
  IN.j = any('Space'); IN.d = any('ShiftLeft', 'ShiftRight'); IN.c = any('KeyC'); IN.g = any('KeyG', 'KeyQ'); IN.m = any('KeyF', 'KeyV');
  IN.use = any('KeyE'); IN.fire = any('m0'); IN.alt = any('m2');
  const p = navigator.getGamepads && [...navigator.getGamepads()].find((g) => g && g.mapping == 'standard');
  if (!p) return;
  const B = p.buttons.map((b) => b.value > .35), A = p.axes, q = pb, ed = (i) => B[i] && !q[i];
  pb = B;
  if (B.some((b, i) => b && !q[i]) || A.slice(0, 4).some((v) => v * v > .25)) UI.pad = 1;
  if (!B[0]) ja = 0;
  if (G.st == 1) {
    const [mx, my] = stick(A[0], A[1], 1), [lx, ly] = stick(A[2], A[3], 2.2);
    IN.f -= my; IN.s += mx;
    pl.yaw += lx * cf.ps * 3 * dt; pl.pitch -= ly * cf.ps * 2 * dt * (cf.inv ? -1 : 1);
    IN.fire |= B[7]; IN.alt |= B[6]; IN.j |= B[0] && !ja; IN.d |= B[1]; IN.use |= B[2]; IN.g |= B[5]; IN.m |= B[4]; IN.c |= B[11];
    if (ed(3)) nextW(1);
    if (ed(9)) pause();
    return;
  }
  // menus: d-pad moves the focus (left/right change a slider), A presses, B or Start goes back
  const Q = [...O.querySelectorAll('button,input')], a = document.activeElement, i = Q.indexOf(a), d = ed(13) || ed(15) ? 1 : ed(12) || ed(14) ? -1 : 0;
  if (a.type == 'range' && (ed(14) || ed(15))) { a.value = +a.value + d * a.step; a.dispatchEvent(new Event('input', { bubbles: true })); }
  else if (d) Q[i < 0 ? d > 0 ? 0 : Q.length - 1 : (i + d + Q.length) % Q.length].focus();
  if (ed(0)) i < 0 ? Q[0].focus() : a.click();
  if (ed(1) || ed(9)) sub ? back() : G.st == 4 ? play() : !G.st && ed(9) && start();
}

// ---------- loop with dynamic resolution
let scale = 1, lt = 0, fr = 0, acc = 0, good = 0;
function size() { cv.width = innerWidth * scale | 0; cv.height = innerHeight * scale | 0; }
onresize = size; size();
title();
if (DEBUG) debugInit({ start: () => { AU.audioInit(); if (G.time || G.st > 2) newRun(); G.st = 1; show(''); }, choose, title, K, screens, getChoices: () => choices });

function loop(now) {
  requestAnimationFrame(loop);
  const t = now / 1000, dt = Math.min(.05, t - lt), c = R.cam;
  lt = t;
  input(dt);
  if (DEBUG) D.pre(dt);
  if (G.st == 1) { update(dt); if (G.st != 1) screens(); }
  else if (G.st == 0 && !(DEBUG && D.hold)) { c.x = L.sx; c.y = L.sy + 1.6; c.z = L.sz; c.yaw = L.syaw + t * .1; c.pitch = Math.sin(t * .3) * .05; }
  draw(t, G.st == 1 ? dt : 0);
  if (DEBUG) D.draw(t);
  R.render(t);
  if (G.st) { hud(); if (fr % 4 == 0 || DEBUG) minimap(); }
  // resolution follows the frame time
  acc += dt;
  if (++fr % 40 == 0 && !DEBUG) {
    const a = acc / 40; acc = 0;
    if (a > .023 && scale > .55) { scale = Math.round(scale * 10 - 1) / 10; good = 0; size(); }
    else if (a < .0175 && scale < .95 && ++good > 6) { scale = Math.round(scale * 10 + 1) / 10; good = 0; size(); }
  } else if (fr % 40 == 0) acc = 0;
}
requestAnimationFrame(loop);
