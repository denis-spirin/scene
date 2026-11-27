import { cv } from './gl.js';
import * as R from './render.js';
import { G, pl, IN, update, draw, newRun, setW, upChoices, take } from './game.js';
import { hud, show, minimap, titleHTML, pauseHTML, deadHTML, upHTML } from './hud.js';
import { audioInit, mute, sfx } from './audio.js';
import { L } from './level.js';
import { debugInit } from './debug.js';

// ---------- seed (in the URL hash)
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const rseed = () => Math.random().toString(36).slice(2, 8);
let seedS;
function setSeed(s) {
  // letters and digits only: the seed comes from the URL and goes into HTML
  seedS = (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || rseed().toUpperCase();
  try { history.replaceState(0, '', '#' + seedS); } catch (e) { }
  G.seed = hash(seedS);
}
setSeed(decodeURIComponent(location.hash.slice(1)));

// ---------- screens
const lock = () => { try { const p = cv.requestPointerLock(); p && p.catch && p.catch(() => { }); } catch (e) { } };
const unlock = () => document.exitPointerLock && document.exitPointerLock();
let best = 0;
try { best = +localStorage.sfb || 0; } catch (e) { }
function title() { G.st = 0; newRun(); show(titleHTML(seedS, best), 0); }
function start() { audioInit(); if (G.time || G.st == 3 || G.st == 5) newRun(); G.st = 1; show(''); lock(); }
function choose(i) { take(i); if (G.st == 1) { show(''); lock(); } else screens(); }
let choices;
function screens() {      // called after update when the state changed
  if (G.st == 3) { unlock(); if (G.floor > best) { best = G.floor; try { localStorage.sfb = best; } catch (e) { } } show(deadHTML(seedS, best), 0); }
  if (G.st == 2) { unlock(); show(upHTML(choices = upChoices())); }
  if (G.st == 5) { unlock(); show(deadHTML(seedS, best).replace('Signal lost', 'Core offline'), 0); }
}
const O = document.getElementById('o');
O.onclick = (e) => {
  const t = e.target, k = t.closest && t.closest('.k');
  if (t.tagName == 'INPUT') return;
  if (G.st == 0) start();
  else if (G.st == 4) { G.st = 1; show(''); lock(); }
  else if (G.st == 2 && k) choose(+k.dataset.i);
  else if (G.st == 3 || G.st == 5) {
    if (t.id == 'cl') { try { navigator.clipboard.writeText(location.href); t.textContent = 'Copied'; } catch (e) { } }
    else if (t.id == 'ns') { setSeed(); start(); }
    else if (t.id == 'rt') start();
  }
};
O.onchange = (e) => { setSeed(e.target.value.trim()); title(); };

// ---------- input
const K = {};
let sens = .0022;
try { sens = +localStorage.sfs || sens; } catch (e) { }
onkeydown = (e) => {
  if (e.target.tagName == 'INPUT') return;
  const c = e.code, n = +c.slice(5);
  K[c] = 1;
  if (e.repeat) return;
  if (c.startsWith('Digit') && n > 0 && n < 7) { if (G.st == 1) setW(n - 1); else if (G.st == 2 && n < 4) choose(choices[n - 1]); }
  if (c == 'KeyM') mute();
  if (c == 'BracketLeft' || c == 'BracketRight') { sens *= c == 'BracketLeft' ? .87 : 1.15; try { localStorage.sfs = sens; } catch (e) { } }
  if (c == 'Space' || c == 'Tab' || c.startsWith('Arrow')) e.preventDefault();
};
onkeyup = (e) => K[e.code] = 0;
onblur = () => { for (const k in K) K[k] = 0; IN.fire = 0; };
onmousemove = (e) => {
  if (document.pointerLockElement && G.st == 1) { pl.yaw += e.movementX * sens; pl.pitch -= e.movementY * sens; }
};
onmousedown = (e) => { if (!e.button && document.pointerLockElement) IN.fire = 1; };
onmouseup = (e) => { if (!e.button) IN.fire = 0; };
onwheel = (e) => {
  if (G.st != 1) return;
  for (let i = 1; i < 6; i++) { const w = (pl.w + (e.deltaY > 0 ? i : 6 - i)) % 6; if (pl.own[w]) { setW(w); break; } }
};
oncontextmenu = (e) => e.preventDefault();
document.onpointerlockchange = () => { if (!document.pointerLockElement && G.st == 1 && !(DEBUG && D.auto)) { G.st = 4; IN.fire = 0; show(pauseHTML); } };
// the browser can refuse the lock (for example just after Esc): go back to the pause screen
document.onpointerlockerror = () => { if (G.st == 1 && !(DEBUG && D.auto)) { G.st = 4; IN.fire = 0; show(pauseHTML); } };
cv.onclick = () => { if (G.st == 1) lock(); };

// ---------- loop with dynamic resolution
let scale = 1, lt = 0, fr = 0, acc = 0, good = 0;
function size() { cv.width = innerWidth * scale | 0; cv.height = innerHeight * scale | 0; }
onresize = size; size();
title();
if (DEBUG) debugInit({ start: () => { audioInit(); if (G.time || G.st == 3 || G.st == 5) newRun(); G.st = 1; show(''); }, choose, title, K, screens, getChoices: () => choices });

function loop(now) {
  requestAnimationFrame(loop);
  const t = now / 1000, dt = Math.min(.05, t - lt), c = R.cam;
  lt = t;
  IN.f = (K.KeyW | K.ArrowUp) - (K.KeyS | K.ArrowDown); IN.s = (K.KeyD | K.ArrowRight) - (K.KeyA | K.ArrowLeft); IN.j = K.Space; IN.d = K.ShiftLeft | K.ShiftRight;
  if (DEBUG) D.pre(dt);
  if (G.st == 1) { update(dt); if (G.st != 1) screens(); }
  else if (G.st == 0 && !(DEBUG && D.hold)) { c.x = L.sx; c.y = L.sy + 1.6; c.z = L.sz; c.yaw = L.syaw + t * .1; c.pitch = Math.sin(t * .3) * .05; }
  draw(t, G.st == 1 ? dt : 0);
  if (DEBUG) D.draw(t);
  R.render(t);
  if (G.st) { hud(); if (fr % 6 == 0 || DEBUG) minimap(); }
  // resolution follows the frame time
  acc += dt;
  if (++fr % 40 == 0 && !DEBUG) {
    const a = acc / 40; acc = 0;
    if (a > .023 && scale > .55) { scale = Math.round(scale * 10 - 1) / 10; good = 0; size(); }
    else if (a < .0175 && scale < .95 && ++good > 6) { scale = Math.round(scale * 10 + 1) / 10; good = 0; size(); }
  } else if (fr % 40 == 0) acc = 0;
}
requestAnimationFrame(loop);
