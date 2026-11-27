// HUD, screens and stored data (HTML above the canvas).
import { G, pl, WN, AT, UP, seen, picks, ents, exitP, exitOpen } from './game.js';
import { W, F, C, FL, DI, L } from './level.js';
import * as R from './render.js';

const $ = (i) => document.getElementById(i);
const mm = $('mm').getContext('2d');
$('nm').innerHTML = '<i></i>'.repeat(24);   // damage number pool
// text, innerHTML, width in %: write only when the value changed
const T = (i, v) => { const e = $(i); if (e.textContent !== '' + v) e.textContent = v; return e; };
const H = (i, s) => { const e = $(i); if (e.ih !== s) e.innerHTML = e.ih = s; };
const P = (i, v) => $(i).style.width = Math.max(0, Math.min(1, v)) * 100 + '%';
export const fmt = (n) => (n | 0).toLocaleString('en-US');
export const time = (t) => (t / 60 | 0) + ':' + ('0' + (t % 60 | 0)).slice(-2);
export const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
export const UI = { pad: 0 };   // 1: the last input came from a gamepad (main.js sets it)

// ---------- stored data: b deepest floor, w wins, s best [floor, score] for each seed, c settings, h hints seen (bits)
export let S = { b: 0, w: 0, s: {}, c: {}, h: 0 };
try { S = Object.assign(S, JSON.parse(localStorage.sf2)); } catch (e) { }
if (!S.s || typeof S.s != 'object') S.s = {};
export const save = () => { try { localStorage.sf2 = JSON.stringify(S); } catch (e) { } };

// settings: key, label, min, max, step, value format (0 percent, 1 degrees, 2 decimal, 3 x1000); no step = on/off switch
export const CF = [['sens', 'MOUSE SPEED', .0005, .006, .0001, 3], ['ps', 'STICK SPEED', .5, 3, .1, 2], ['fd', 'FIELD OF VIEW', 70, 110, 1, 1],
  ['vol', 'MASTER VOLUME', 0, 1, .05, 0], ['mus', 'MUSIC VOLUME', 0, 1, .05, 0], ['inv', 'INVERT Y'], ['shake', 'SCREEN SHAKE'], ['dn', 'DAMAGE NUMBERS']];
export const cfv = (k, v) => { const f = CF.find((c) => c[0] == k)[5]; return f ? f < 2 ? v + '°' : (v * (f > 2 ? 1e3 : 1)).toFixed(1) : Math.round(v * 100) + '%'; };

// ---------- accent colour of the sector (a red sector light would read as danger: then the second theme colour)
let AC;
export function accent() { const t = L.th; AC = (t.l[1] < .4 ? t.l2 : t.l).map((v) => v * 255 | 0); document.body.style.setProperty('--a', `rgb(${AC})`); }

// ---------- onboarding hints, each shown once: condition, key, gamepad button, text
const awake = () => ents.filter((e) => e.st).length;
const HN = [
  [() => awake(), 'SHIFT', 'B', 'DASH OUT OF THE LINE OF FIRE'],
  [() => pl.own.some((o, i) => o && i), 'RIGHT MOUSE', 'LT', 'EVERY WEAPON HAS AN ALT FIRE'],
  [() => awake() > 2, 'G', 'RB', 'GRENADE THE GROUP'],
  [() => G.kills > 4, 'C', 'R3', 'SLIDE WHILE YOU MOVE'],
  [() => G.combo > 1, '', '', 'FAST KILLS RAISE THE COMBO: MORE SCRAP AND SCORE'],
  [() => /BUY/.test(G.prompt), '', '', 'KILLS DROP SCRAP. SPEND IT AT SHOPS'],
  [() => G.mt > 0 && /LOCK/.test(G.msg), '', '', 'COMPLETE THE OBJECTIVE TO OPEN THE EXIT'],
];

const LOW = [0, 4, 30, 2, 2], SPR = [0, 9, 3, 2, 0, 6];   // low ammo by ammo type; crosshair spread by weapon
let fl0 = 0, tm = 0, k0 = 0, kt = 0, bl = 1, bh = 1, bf = 0, t0 = 0, ht = 0;

export function hud() {
  const now = performance.now() / 1e3, dt = Math.min(.1, now - t0), am = (i) => pl.am[AT[i]], low = (i) => i && am(i) <= LOW[AT[i]];
  const pips = (n, m) => '<i class=on></i>'.repeat(n) + '<i></i>'.repeat(Math.max(0, m - n)), ok = exitOpen(), b = G.boss, f = b ? Math.max(0, b.hp / b.mh) : 1;
  t0 = now;
  if (G.time < tm) fl0 = 0;   // a new run shows the intro card again
  tm = G.time;
  // new floor: sector colour and the intro card
  if (G.floor != fl0 && G.st == 1) {
    fl0 = G.floor; accent();
    $('si').innerHTML = `<small>SECTOR ${L.sec + 1}</small><b>${L.name}</b><p>FLOOR ${G.floor}</p><em>${G.obj}</em>`;
  }
  // vitals
  const lo = Math.max(0, 1 - pl.hp / pl.mh / .3);
  T('hp', Math.ceil(pl.hp)); P('hb', pl.hp / pl.mh);
  T('ar', pl.ar | 0); P('ab', pl.ar / 100);
  P('db', 1 - Math.max(0, pl.dc) / 1.2);
  $('vt').className = lo ? 'p lo' : 'p';
  $('vg').style.opacity = lo * (.75 + Math.sin(now * 7) / 4);
  // weapons
  H('ws', pl.own.map((o, i) => `<i class="${o ? 'o' : ''}${i == pl.w ? ' c' : ''}${o && low(i) ? ' l' : ''}"><u>${i + 1}</u>${o ? i ? am(i) : '∞' : ''}</i>`).join(''));
  T('am', pl.w ? am(pl.w) : '∞'); T('wn', WN[pl.w]);
  T('wl', !pl.w ? '' : am(pl.w) < 1 ? 'EMPTY' : low(pl.w) ? 'LOW AMMO' : '');
  $('wp').className = low(pl.w) ? 'q lo' : 'q';
  H('gr', pips(pl.gr, pl.gm));
  // scrap, combo
  T('sc', fmt(pl.sc));
  $('cb').style.opacity = G.combo > 1 ? 1 : 0;
  T('cm', '×' + G.combo); P('ct', G.ct);
  // objective
  T('sn', 'SECTOR ' + (L.sec + 1) + '  ' + L.name); T('fl', 'FLOOR ' + G.floor);
  T('ot', ok ? 'REACH THE EXIT' : G.obj).className = ok ? 'ok' : '';
  H('op', ok || L.boss ? '' : L.obj == 1 ? pips(pl.cells, 3) : L.obj == 2 ? ents.filter((e) => e.tp == 10).length + ' LEFT' : pips(pl.key, 1));
  // boss bar: a white trail shows the last damage
  $('bo').style.display = b ? 'block' : 'none';
  if (f < bh) bf = .1;
  bh = f; bl = b ? Math.max(f, bl - dt * .3) : 1;
  P('bb', f); P('bg', bl);
  $('bo').className = (bf -= dt) > 0 ? 'f' : '';
  T('bn', G.bossName || 'GUARDIAN'); T('bp', Math.ceil(f * 100) + '%');
  // crosshair: spread, hit, crit, kill
  if (G.kills > k0) kt = .3;
  k0 = G.kills; kt -= dt;
  const x = $('x'), dm = $('dm').style;
  x.className = kt > 0 ? 'x' : G.crit > 0 ? 'k' : G.hit > 0 ? 'h' : '';
  x.style.setProperty('--g', 5 + SPR[pl.w] + pl.k * 9 + 'px');
  dm.opacity = Math.max(0, G.dd); dm.transform = `rotate(${Math.atan2(G.dx - pl.x, pl.z - G.dz) - pl.yaw}rad)`;
  // messages, interaction prompt, hints
  T('ms', G.st == 1 && G.mt > 0 ? G.msg : '').style.opacity = Math.min(1, G.mt);
  $('pr').style.display = G.prompt && G.st == 1 ? '' : 'none';
  T('pt', (G.prompt || '').replace(/^E\s+/, '')); T('pk', UI.pad ? 'X' : 'E');
  if (G.st == 1 && (ht -= dt) < -1) HN.some((h, i) => {
    if (S.h >> i & 1 || !h[0]()) return 0;
    S.h |= 1 << i; save(); ht = 6;
    const k = h[UI.pad ? 2 : 1];
    return $('hn').innerHTML = (k ? `<kbd>${k}</kbd>` : '') + h[3];
  });
  $('hn').className = ht > 0 ? 'p on' : 'p';
  // damage numbers at world positions
  [...$('nm').children].map((e, j) => {
    const n = G.nums[G.nums.length - 1 - j], p = n && G.cfg.dn && R.project && R.project(n.x, n.y, n.z);
    if (p && p[2] > 0) {
      e.style.cssText = `transform:translate(${p[0]}px,${p[1] - n.t * 60}px) translate(-50%,-50%) scale(${n.c ? 1.6 : 1});opacity:${1 - n.t * n.t}`;
      e.className = n.c ? 'c' : ''; e.textContent = n.v | 0;
    } else e.style.opacity = 0;
  });
}

// html: '' hides the overlay. hudOn: show the HUD below it.
export function show(html, hudOn = 1) {
  const o = $('o');
  o.innerHTML = html; o.style.display = html ? 'flex' : 'none';
  if (html) { $('si').innerHTML = ''; UI.pad && o.querySelector('button').focus(); }
  $('h').style.display = hudOn ? 'block' : 'none';
}

// map around the player, turned with the view: floor, doors (locked red), sludge, objectives, shops, exit, awake enemies
export function minimap() {
  const S = 4, Rr = 26, px = pl.x | 0, pz = pl.z | 0, vis = (o) => seen[(o.z | 0) * W + (o.x | 0)];
  const box = (x, z, s, c) => { mm.fillStyle = c; mm.fillRect(x * S - s / 2, z * S - s / 2, s, s); };
  mm.clearRect(0, 0, 200, 200);
  mm.save(); mm.translate(100, 100); mm.rotate(-pl.yaw); mm.translate(-pl.x * S, -pl.z * S);
  for (let z = Math.max(0, pz - Rr); z < Math.min(W, pz + Rr); z++) for (let x = Math.max(0, px - Rr); x < Math.min(W, px + Rr); x++) {
    const i = z * W + x, d = FL[i] & 1 && L.doors[DI[i] - 1];
    if (seen[i] && F[i] < C[i] && !(FL[i] & 32) && !(d && d.lk == 2 && d.o < .5)) box(x + .5, z + .5, S + .5, d ? d.lk == 1 ? '#f34' : '#fffa' : FL[i] & 2 ? '#7c4a' : `rgba(${AC},.3)`);
  }
  for (const e of ents) if (e.tp == 10 ? vis(e) : e.st && Math.hypot(e.x - pl.x, e.z - pl.z) < 25) box(e.x, e.z, e.tp == 10 ? 9 : 4, e.tp == 10 ? '#f5c' : '#f349');
  for (const p of picks) if (vis(p)) { const k = 'keycellshopup'.indexOf(p.t); if (k >= 0) box(p.x, p.z, 8, k > 6 ? '#5ad2ff' : '#ffd23d'); }
  if (exitP && vis(exitP)) { box(exitP.x, exitP.z, 12, exitOpen() ? '#4f9' : '#f34'); box(exitP.x, exitP.z, 6, '#000'); }
  mm.restore();
  mm.fillStyle = '#fff'; mm.beginPath(); mm.moveTo(100, 91); mm.lineTo(106, 106); mm.lineTo(100, 102); mm.lineTo(94, 106); mm.fill();
}

// ---------- screens
const btn = (a, s, c = '') => `<button data-a=${a} class="b ${c}">${s}</button>`;
const stat = (l, v, c = '') => `<div class=${c}><small>${l}</small><b>${v}</b></div>`;
const build = () => `<small>BUILD</small><div class=ch>${pl.ups.map((n, i) => n ? `<i class=r${UP[i][2]}>${UP[i][0]}${n > 1 ? ' ×' + n : ''}</i>` : '').join('') || '<i>NO UPGRADES YET</i>'}</div>`;
const run = (seed) => `<div class=g>${stat('SEED', seed + (G.hard ? ' H' : '')) + stat('FLOOR', G.floor) + stat('SECTOR', L.sec + 1) + stat('TIME', time(G.time)) + stat('KILLS', G.kills)}`;
const two = (a, b, c = '') => `<div class=w><div>${a}</div><div class="rc p ${c}">${b}</div></div>`;

// wordmark: chamfered stroke letters; the lower slice of each letter has dropped
const LG = { S: 'M6 0H1L0 1V4L1 5H5L6 6V9L5 10H0', E: 'M6 0H0V10H6M0 5H5', D: 'M0 0H4L6 2V8L4 10H0Z', F: 'M6 0H0V10M0 5H5', A: 'M0 10V2L2 0H4L6 2V10M0 6H6', L: 'M0 0V10H6' };
const LOGO = `<svg viewBox="-1 -1 71 14" fill=none stroke-width=1.5 stroke-linecap=square><clipPath id=l1><path d="M-2-2h80v9.2h-80z"/></clipPath><clipPath id=l2><path d="M-2 7.2h80v9h-80z"/></clipPath><g id=lw>${[...'SEEDFALL'].map((c, i) => `<path transform=translate(${i * 9}) d="${LG[c]}"/>`).join('')}</g><use href=#lw clip-path=url(#l1) stroke=#e6e9e3 /><use href=#lw clip-path=url(#l2) transform=translate(0,1.4) stroke=var(--a) /></svg>`;

// upgrade sigil: a mirrored rune from the bits of the name hash (edges of a 3 x 3 node grid)
const sig = (i) => `<svg viewBox="-1 -1 26 30"><path d="M12 0L24 7V21L12 28L0 21V7Z" stroke-width=.5 opacity=.5 /><path d="${'0010 0111 0212 0001 0102 1011 1112 0011 1001 0112 1102'.split(' ').map(([a, b, c, e], j) => hash(UP[i][0]) >> j & 1 ? [8, -8].map((s) => `M${12 + (a - 1) * s} ${6 + b * 8}L${12 + (c - 1) * s} ${6 + e * 8}`).join('') : '').join('')}"/></svg>`;

export const titleHTML = (seed) => two(`<h1>${LOGO}</h1><p class=tg>A procedural shooter in <span>SIZE00</span> bytes. Fall through twelve floors of a dead seed vault and shut down the Core.</p>
${btn('s', 'START DESCENT', 'm')}${btn('d', 'DAILY SEED<u>' + new Date().toISOString().slice(0, 10) + '</u>')}${btn('h', `DIFFICULTY<span><u class=${G.hard ? '' : 'on'}>NORMAL</u> <u class=${G.hard ? 'on' : ''}>HARD</u></span>`)}${btn('o', 'SETTINGS')}
<label>SEED <input id=sd value="${seed}" maxlength=12 spellcheck=false></label><p class=mob>Needs a desktop with mouse and keyboard, or a gamepad.</p>`,
`<small>VAULT RECORDS</small>${Object.entries(S.s).sort((a, b) => b[1][1] - a[1][1]).slice(0, 5).map(([k, v]) => `<p><span>${k.replace(/[^A-Z0-9*]/g, '')}</span>FLOOR ${v[0] | 0}<span>${fmt(v[1])}</span></p>`).join('') || '<p>NO RUNS YET</p>'}<p>DEEPEST FLOOR<span>${S.b | 0}</span></p><p>CORE SHUTDOWNS<span>${S.w | 0}</span></p>`, 'rec')
+ `<p class=kh>${'WASD MOVE|MOUSE AIM|LMB FIRE|RMB ALT FIRE|SPACE JUMP|SHIFT DASH|C SLIDE|G GRENADE|F MELEE|E USE|1-6 WEAPON|M MUTE|ESC PAUSE'.replace(/(\S+) ([^|]+)\|?/g, '<span><kbd>$1</kbd>$2</span>')}</p>`;

export const upHTML = (ch) => `<div class=up><small>${G.up ? 'UPGRADE CACHE' : 'FLOOR ' + G.floor + ' CLEAR'}</small><h2>CHOOSE AN UPGRADE</h2><div class=u>${ch.map((i, n) => `<button data-a=k data-i=${i} class="k r${UP[i][2]}" style=--i:${n}><kbd>${n + 1}</kbd><small>${['STANDARD', 'REFINED', 'PROTOTYPE'][UP[i][2]]}</small>${sig(i)}<em>${UP[i][0]}</em><span>${UP[i][1]}</span><u>${pl.ups[i] ? 'OWNED ×' + pl.ups[i] : ''}</u></button>`).join('')}</div>
<div class=ub>${btn('rr', `REROLL<u>${G.rr} SCRAP</u>`, pl.sc < G.rr ? 'no' : '')}<small>SCRAP <b>${fmt(pl.sc)}</b></small></div></div>`;

export const pauseHTML = (seed) => two(`<h2>PAUSED</h2>${btn('r', 'RESUME', 'm')}${btn('o', 'SETTINGS')}${btn('rs', 'RESTART RUN')}${btn('q', 'QUIT TO TITLE')}`,
  run(seed) + stat('SCORE', fmt(G.score)) + '</div>' + build());

// bs: [best floor, best score] on this seed, nb: new best score
export const endHTML = (seed, [bs, nb], win = G.st == 5) => two(`<small>${win ? 'THE CORE IS OFFLINE' : 'UNIT DESTROYED ON FLOOR ' + G.floor}</small><h2>${win ? 'VAULT SECURED' : 'SIGNAL LOST'}</h2>
${win ? btn('en', 'CONTINUE<u>ENDLESS DESCENT</u>', 'm') : ''}${btn('rt', 'RETRY SEED<u>' + seed + '</u>', win ? '' : 'm')}${btn('ns', 'NEW SEED')}${btn('cp', 'COPY RESULT')}${btn('q', 'TITLE')}`,
  run(seed) + stat(nb ? 'NEW BEST' : 'SCORE', fmt(G.score), nb ? 'nb' : '') + '</div>' + build() + `<p>BEST ON THIS SEED<span>FLOOR ${bs[0]} / ${fmt(bs[1])}</span></p>`);

export const setHTML = () => `<div class="st p"><h2>SETTINGS</h2>${CF.map(([k, l, a, b, s]) => s ? `<label>${l}<input type=range data-k=${k} min=${a} max=${b} step=${s} value=${G.cfg[k]}><output>${cfv(k, G.cfg[k])}</output></label>`
  : btn(`t data-k=${k}`, l + `<u>${G.cfg[k] ? 'ON' : 'OFF'}</u>`)).join('')}${btn('x', 'BACK', 'm')}</div>`;
