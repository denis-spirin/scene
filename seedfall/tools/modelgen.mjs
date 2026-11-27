// encodes /*@name k=.01 rows */'...' blocks in models.js. row: pr pal m x y z rx ry rz sx sy sz (ints; rot in PI/32)
import fs from 'node:fs';
const f = '/home/myadmin/crossover/scene/.work/models/src/models.js';
let s = fs.readFileSync(f, 'utf8'), bad = 0;
const ch = (v, what) => { if (v < 0 || v > 85 || v !== Math.round(v)) { console.log('range', what, v); bad = 1; v = Math.max(0, Math.min(85, Math.round(v))); } let c = v + 40; if (c >= 92) c++; return String.fromCharCode(c); };
s = s.replace(/\/\*@(\w+)\n([\s\S]*?)\*\/ *'[^']*'/g, (all, name, body) => {
  let o = '';
  for (let ln of body.split('\n')) {
    ln = ln.replace(/#.*/, '').trim(); if (!ln) continue;
    const n = ln.split(/\s+/).map(Number);
    if (n.length != 12 || n.some(isNaN)) { console.log('bad row', name, ln); bad = 1; continue; }
    const [pr, pal, m, ...r] = n;
    o += ch(pr + 4 * m + 8 * pal, name + ' idx') + r.slice(0, 6).map((v) => ch(v + 43, name + ' ' + ln)).join('') + r.slice(6).map((v) => ch(v, name + ' size ' + ln)).join('');
  }
  return `/*@${name}\n${body}*/'${o}'`;
});
fs.writeFileSync(f, s);
process.exit(bad);
