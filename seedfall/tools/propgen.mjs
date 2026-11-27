// Encodes the /*@name rows */'...' blocks in src/props.js (9 characters for each part).
// row: pr pal mirror x y z rx ry sx sy sz (integers; position and size in units of the block's k, rotation in PI/32)
import fs from 'node:fs';
const f = 'src/props.js';
let s = fs.readFileSync(f, 'utf8'), bad = 0;
const ch = (v, what) => { if (v < 0 || v > 85 || v !== Math.round(v)) { console.log('range', what, v); bad = 1; v = Math.max(0, Math.min(85, Math.round(v))); } let c = v + 40; if (c >= 92) c++; return String.fromCharCode(c); };
s = s.replace(/\/\*@(\w+)\n([\s\S]*?)\*\/ *'[^']*'/g, (all, name, body) => {
  let o = '';
  for (let ln of body.split('\n')) {
    ln = ln.replace(/#.*/, '').trim(); if (!ln) continue;
    const n = ln.split(/\s+/).map(Number);
    if (n.length != 11 || n.some(isNaN)) { console.log('bad row', name, ln); bad = 1; continue; }
    const [pr, pal, m, ...r] = n;
    o += ch(pr + 4 * m + 8 * pal, name + ' idx') + r.slice(0, 5).map((v) => ch(v + 43, name + ' ' + ln)).join('') + r.slice(5).map((v) => ch(v, name + ' size ' + ln)).join('');
  }
  return `/*@${name}\n${body}*/'${o}'`;
});
fs.writeFileSync(f, s);
process.exit(bad);
