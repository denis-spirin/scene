// Deterministic greedy parameter search for the cm.mjs model.
// Objective: estimated shipped bytes = coded data bytes + decoder bytes.
import * as cm from './cm.mjs';

const key = (p) => JSON.stringify(p);

export function estimate(bytes, p, ib) {
  const probs = cm.model(bytes, p, ib);
  const bits = cm.cost(bytes, probs, p.P, ib);
  return 2 * bits / Math.log2(cm.RADIX) + cm.decoderSource(p, bytes.length, ib).length;
}

// Selectors are bit masks: bit k set = byte at offset k+1 is in the context.
const toSel = (s) => { const b = []; for (let j = 0; (1 << j) <= s; j++) if (s >> j & 1) b.push(j + 1); return b.reverse(); };
const fromSel = (a) => a.reduce((s, d) => s | 1 << d - 1, 0);

export function tune(bytes, ib, start, { maxEvals = 400, maxModels = 14, log = () => {} } = {}) {
  const seen = new Map();
  const f = (p) => { const k = key(p); if (!seen.has(k)) seen.set(k, estimate(bytes, p, ib)); return seen.get(k); };
  let best = structuredClone(start), bestV = f(best);
  log(`start ${bestV.toFixed(0)}`);
  const tryP = (p) => {
    if (seen.size >= maxEvals) return false;
    const v = f(p);
    if (v < bestV - 0.5) { best = p; bestV = v; log(`${v.toFixed(0)} ${key(p)}`); return true; }
    return false;
  };
  const num = [
    ['lr', (v) => [Math.round(v * 1.25), Math.round(v / 1.25)]],
    ['rb', (v) => [v * 2, v / 2].filter((x) => x >= 1 && x <= 256)],
    ['mc', (v) => [v + 1, v - 1].filter((x) => x >= 1 && x <= 15)],
    ['P', (v) => [v + 1, v - 1].filter((x) => x >= 12 && x <= 16)],
    ['wm', (v) => [v ? 0 : 1]],
    ['q', (v) => [v ? 0 : 1]],
  ];
  let improved = true;
  while (improved && seen.size < maxEvals) {
    improved = false;
    for (const [k, g] of num) for (const v of g(best[k])) improved = tryP({ ...best, [k]: v }) || improved;
    // selectors: toggle one offset, drop one, add one
    for (let i = 0; i < best.sel.length; i++) {
      for (let bit = 0; bit < 9; bit++) { // offsets 1..9 (the decoder stores them as single digits)
        const masks = best.sel.map(fromSel), m = masks.slice(); m[i] ^= 1 << bit;
        if (masks.includes(m[i])) continue;
        if (tryP({ ...best, sel: m.sort((a, b) => a - b).map(toSel) })) { improved = true; break; }
      }
    }
    if (best.sel.length > 2) for (let i = 0; i < best.sel.length; i++) {
      const m = best.sel.map(fromSel); m.splice(i, 1);
      if (tryP({ ...best, sel: m.map(toSel) })) { improved = true; break; }
    }
    if (best.sel.length < maxModels) {
      const m = best.sel.map(fromSel);
      for (const c of [5, 9, 11, 14, 15, 19, 27, 31, 63, 127, 255, 511]) if (!m.includes(c)) {
        if (tryP({ ...best, sel: [...m, c].sort((a, b) => a - b).map(toSel) })) { improved = true; break; }
      }
    }
  }
  log(`done ${bestV.toFixed(0)} after ${seen.size} evals`);
  return { p: best, est: bestV };
}

export { toSel, fromSel };
