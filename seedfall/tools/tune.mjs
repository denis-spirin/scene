// Deterministic greedy parameter search for the cm.mjs model.
// Objective: estimated shipped bytes = coded data bytes + decoder bytes.
// Moves: numeric parameters up/down, sparse context offsets (toggle one offset, drop or add a
// context), extra contexts from POOL and indirect keys from IND (add or remove), mixer selectors
// (MIX) and SSE context (AP).
import * as cm from './cm.mjs';

const key = (p) => JSON.stringify(p);

// Extra contexts the search can add or remove (see cm.mjs for the format; f: byte c is a letter,
// n: c is a digit). The quote state (first entry of ex) is not in the pool: it is always on.
export const POOL = [
  { v: 'H=0', u: 'H=f?(H+c)*997|0:0', h: 'H' }, // current word (letters)
  { v: 'Q=0', u: 'Q+=(c==40)-(c==41)', h: 'Q<<8|o[l-1]' }, // paren depth + previous byte
  { v: 'J=0', u: 'J+=(c==123)-(c==125)', h: 'J<<8|o[l-1]' }, // brace depth + previous byte
  { v: 'Y=0', u: 'Y=Y*4+(f?1:n?2:c==46?3:0)&65535', h: 'Y' }, // classes of last 8 bytes
  { v: 'R=0', u: 'R=f|n?R:c', h: 'H*128+R' }, // word + last punctuation (needs H)
  { v: 'N=0', u: 'N=n|c==46?(N+c)*997|0:c*4096', h: 'N' }, // current number + byte before it
  { h: '0' }, // order 0
];
// Keys of indirect contexts (see cm.mjs: the byte that followed the last occurrence of the key).
export const IND = ['o[l-1]', 'o[l-2]<<7|o[l-1]', 'o[l-3]<<14|o[l-2]<<7|o[l-1]', 'H', 'Q<<8|o[l-1]', 'Y', 'H*128+R', 'o[l-2]'];
// Alternatives for the two mixer weight-set selectors and the SSE context ([expression, size / 2^ib]).
export const MIX = [[['c', 1], ['c+(q&&128)', 2]], [['d', 1], ['(q&&128)|d', 2]]];
export const AP = [['d<<7|c', 128], ['(Y&15)<<7|c', 16], ['(Y&3)<<7|c', 4], ['(Y&63)<<7|c', 64], ['c', 1]];

export function estimate(bytes, p, ib) {
  const probs = cm.model(bytes, p, ib);
  const bits = cm.cost(bytes, probs, p.P, ib);
  return 2 * bits / Math.log2(cm.RADIX) + cm.decoderSource(p, bytes.length, ib).length;
}

// Selectors are bit masks: bit k set = byte at offset k+1 is in the context.
const toSel = (s) => { const b = []; for (let j = 0; (1 << j) <= s; j++) if (s >> j & 1) b.push(j + 1); return b.reverse(); };
const fromSel = (a) => a.reduce((s, d) => s | 1 << d - 1, 0);
const nModels = (p) => p.sel.length + p.ex.filter((x) => x.h).length + (p.ind || []).length;
const has = (list, x) => list.some((y) => key(y) == key(x));

// maxModels bounds the decode time (each context adds about 20 ms for a 150 KB input).
export function tune(bytes, ib, start, { maxEvals = 400, maxModels = 28, log = () => {} } = {}) {
  const seen = new Map();
  const f = (p) => {
    const k = key(p);
    if (!seen.has(k)) { let v; try { v = estimate(bytes, p, ib); } catch { v = Infinity; } seen.set(k, v); }
    return seen.get(k);
  };
  let best = structuredClone(start), bestV = f(best);
  log(`start ${bestV.toFixed(0)}`);
  const tryP = (p) => {
    if (seen.size >= maxEvals || nModels(p) > maxModels) return false;
    const v = f(p);
    if (v < bestV - 0.5) { best = p; bestV = v; log(`${v.toFixed(0)} ${key(p)}`); return true; }
    return false;
  };
  const num = [
    ['lr', (v) => [Math.round(v * 1.2), Math.round(v / 1.2)]],
    ['rb', (v) => [v * 2, v / 2].filter((x) => x >= 1 && x <= 1024)],
    ['mc', (v) => [v + 1, v - 1].filter((x) => x >= 1 && x <= 15)],
    ['apm', (v) => (v ? [v * 1.5, v / 1.5, 0] : [1])],
    ['ar', (v) => [Math.round(v * 1.5), Math.round(v / 1.5)]],
  ];
  let improved = true;
  while (improved && seen.size < maxEvals) {
    improved = false;
    for (const [k, g] of num) for (const v of g(best[k] || 0)) improved = tryP({ ...best, [k]: v }) || improved;
    for (const x of POOL) {
      const ex = has(best.ex, x) ? best.ex.filter((y) => key(y) != key(x)) : [...best.ex, x];
      improved = tryP({ ...best, ex }) || improved;
    }
    for (const x of IND) {
      const ind = best.ind || [];
      improved = tryP({ ...best, ind: ind.includes(x) ? ind.filter((y) => y != x) : [...ind, x] }) || improved;
    }
    const mx0 = best.mx || [['c', 1], ['d', 1]];
    for (const i of [0, 1]) for (const x of MIX[i]) if (key(x) != key(mx0[i])) {
      const mx = mx0.slice(); mx[i] = x;
      improved = tryP({ ...best, mx }) || improved;
    }
    if (best.apm) for (const ap of AP) if (key(ap) != key(best.ap)) improved = tryP({ ...best, ap }) || improved;
    // selectors: toggle one offset, drop one, add one
    for (let i = 0; i < best.sel.length; i++) {
      for (let bit = 0; bit < 9; bit++) { // offsets 1..9 (the decoder stores them as single digits)
        const masks = best.sel.map(fromSel), m = masks.slice(); m[i] ^= 1 << bit;
        if (!m[i] || masks.includes(m[i])) continue;
        if (tryP({ ...best, sel: m.sort((a, b) => a - b).map(toSel) })) { improved = true; break; }
      }
    }
    if (best.sel.length > 2) for (let i = 0; i < best.sel.length; i++) {
      const m = best.sel.map(fromSel); m.splice(i, 1);
      if (tryP({ ...best, sel: m.map(toSel) })) { improved = true; break; }
    }
    const m = best.sel.map(fromSel);
    for (const c of [4, 5, 9, 11, 14, 15, 19, 27, 31, 63, 127, 255, 256, 257, 384, 511]) if (!m.includes(c)) {
      if (tryP({ ...best, sel: [...m, c].sort((a, b) => a - b).map(toSel) })) { improved = true; break; }
    }
  }
  log(`done ${bestV.toFixed(0)} after ${seen.size} evals`);
  return { p: best, est: bestV };
}

export { toSel, fromSel };
