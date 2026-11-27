// HUD and screens (HTML above the canvas).
import { G, pl, WN, AT, UP, seen, picks, exitP } from './game.js';
import { W, F, C, FL } from './level.js';

const $ = (i) => document.getElementById(i);
const mm = $('mm').getContext('2d');
const T = (i, v) => { const e = $(i); if (e.textContent !== '' + v) e.textContent = v; return e; };
let sl = '';

export function hud() {
  T('hp', Math.ceil(pl.hp)).style.color = pl.hp < 30 ? '#f54' : '';
  T('ar', pl.ar | 0);
  T('am', pl.w ? pl.am[AT[pl.w]] : '∞');
  T('wn', WN[pl.w]);
  T('fl', 'Floor ' + G.floor);
  T('ky', pl.key ? '◆ Key' : '');
  T('ms', G.msg).style.opacity = G.st == 1 ? Math.min(1, Math.max(0, G.mt)) : 0;
  $('x').className = G.hit > 0 ? 'q' : '';
  const dm = $('dm').style;
  dm.opacity = Math.max(0, G.dd); dm.transform = `rotate(${Math.atan2(G.dx - pl.x, pl.z - G.dz) - pl.yaw}rad)`;
  $('bo').style.display = G.boss ? '' : 'none';
  if (G.boss) $('bb').style.width = G.boss.hp / G.boss.mh * 100 + '%';
  const s = pl.own.map((o, i) => `<i class=${i == pl.w ? 'c' : o ? 'o' : ''}></i>`).join('');
  if (s != sl) $('sl').innerHTML = sl = s;
}

// html: '' hides the overlay. hudOn: show the HUD below it.
export function show(html, hudOn = 1) {
  const o = $('o');
  o.innerHTML = html; o.style.display = html ? 'flex' : 'none';
  $('h').style.display = hudOn ? 'block' : 'none';
}

export function minimap() {
  const S = 3, Rr = 24, px = pl.x | 0, pz = pl.z | 0;
  mm.clearRect(0, 0, 150, 150);
  mm.save(); mm.beginPath(); mm.arc(75, 75, 74, 0, 7); mm.clip();
  mm.translate(75, 75); mm.rotate(-pl.yaw); mm.translate(-pl.x * S, -pl.z * S);
  for (let z = Math.max(0, pz - Rr); z < Math.min(W, pz + Rr); z++) for (let x = Math.max(0, px - Rr); x < Math.min(W, px + Rr); x++) {
    const i = z * W + x;
    if (!seen[i]) continue;
    mm.fillStyle = FL[i] & 1 ? '#fff9' : FL[i] & 2 ? '#4f38' : F[i] >= C[i] ? '#0000' : '#ffb23a55';
    mm.fillRect(x * S, z * S, S + .5, S + .5);
  }
  const dot = (o, c) => { if (seen[(o.z | 0) * W + (o.x | 0)]) { mm.fillStyle = c; mm.fillRect(o.x * S - 3, o.z * S - 3, 6, 6); } };
  if (exitP) dot(exitP, '#3f8');
  for (const p of picks) if (p.t == 'key' || p.t == 'cell') dot(p, '#fe3');
  mm.restore();
  mm.fillStyle = '#fff'; mm.beginPath(); mm.moveTo(75, 69); mm.lineTo(79, 79); mm.lineTo(71, 79); mm.fill();
}

const time = (t) => (t / 60 | 0) + ':' + ('0' + (t % 60 | 0)).slice(-2);
export const titleHTML = (seed, best) => `<h1>Seedfall</h1><p>A procedural shooter in <span style=color:#fff>SIZE00</span> bytes</p><p class=g>Click to descend</p><p><small>Seed</small><br><input id=sd value="${seed}" maxlength=12 spellcheck=false></p><p class=d>WASD move &middot; Mouse aim &middot; Click fire &middot; Space jump &middot; Shift dash &middot; 1-4 or wheel weapon<br>M sound &middot; [ ] mouse speed &middot; Esc pause<br>Find the key. Reach the exit. Go deeper.${best ? '<br>Deepest floor: ' + best : ''}</p>`;
export const pauseHTML = `<h2>Paused</h2><p class=g>Click to continue</p>`;
export const deadHTML = (seed, best) => `<h2>Signal lost</h2><p>Floor ${G.floor} &middot; ${G.kills} machines destroyed &middot; ${time(G.time)}<br><small>Deepest floor: ${best}</small></p><p><a id=rt>Retry seed ${seed}</a><a id=ns>New seed</a><a id=cl>Copy link</a></p>`;
export const upHTML = (ch) => `<h2>Floor ${G.floor} clear</h2><p>Select one upgrade</p><div class=u>${ch.map((i, n) => `<div class=k data-i=${i}><small>${n + 1}</small><em>${UP[i][0]}</em><span>${UP[i][1]}</span></div>`).join('')}</div>`;
