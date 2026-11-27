// Context-mixing compressor + matching decoder generator.
// The model starts from Roadroller's (sparse hashed contexts, logistic mixing) and adds state
// contexts (quote, word, nesting, char classes), indirect contexts, hash check bits, two mixers
// and an SSE stage; stretch is a table. See core() below.
// The entropy coder is rANS with a radix-63230 output alphabet: UTF-16 code units that survive
// HTML and JS string parsing, ~15.95 bits per 2 bytes.

// Output alphabet: digit d -> code unit. Units 0x100..0xD7FF and 0xE000..0xFFFD.
// No ASCII (so no quote, backslash, '<', CR, LF, NUL), no surrogates, no U+FFFE/FFFF.
export const RADIX = 63230;
export const digitToUnit = (d) => d + (d < 0xD700 ? 0x100 : 0x900);
const L = 2 ** 30; // rANS lower bound; state stays in [L, L*RADIX) < 2^53

// Exact cost in bits of a probability sequence for the given bytes (for parameter search).
export function cost(bytes, probs, P, ib) {
  const T = 2 << P;
  let bits = 0, k = 0;
  for (let o = 0; o < bytes.length; o++) for (let i = ib - 1; i >= 0; i--) {
    const pp = probs[k++];
    bits -= Math.log2((bytes[o] >> i & 1 ? pp : T - pp) / T);
  }
  return bits;
}

// rANS encode. Returns digits in decoder read order.
export function encode(bytes, probs, P, ib) {
  const T = 2 << P, N = RADIX, rev = [];
  let x = L, k = probs.length;
  for (let o = bytes.length; o--;) for (let i = 0; i < ib; i++) {
    const b = bytes[o] >> i & 1, pp = probs[--k];
    const size = b ? pp : T - pp, start = b ? 0 : pp;
    const xmax = L / T * N * size;
    while (x >= xmax) { rev.push(x % N); x = Math.floor(x / N); }
    x = Math.floor(x / size) * T + x % size + start;
  }
  const head = [];
  while (x > 0) { head.unshift(x % N); x = Math.floor(x / N); }
  return head.concat(rev.reverse());
}

export const toUnits = (digits) => {
  let s = '';
  for (let i = 0; i < digits.length; i += 8192) s += String.fromCharCode(...digits.slice(i, i + 8192).map(digitToUnit));
  return s;
};

// Model core as JS source, shared by the encoder (run in node) and the decoder (run in the page),
// so both compute exactly the same probabilities. `bit` is the code that sets b from u = P(bit=1).
//
// Contexts (one mixer input each):
//  - ex: list of {v: state variable declarations, u: state update run after each byte (byte in c;
//    f: c is a letter, n: c is a digit), h: context expression (optional)}. The quote state q,
//    word hash, paren depth etc. live here (pool of candidates: POOL in tune.mjs);
//  - sel: sparse contexts, hash of the bytes at the given offsets (Roadroller style).
// Every context value is hashed with its model number (and, with p.q, the quote state q) to a
// slot index (top cb bits) and a 12-bit check value (low bits). A slot in the shared table z
// holds check<<20 | p<<4 | n: p = P(bit=1) in P bits, n = update count (rate 1/(n+1/rb),
// n <= mc). The slots for the bits of one byte context are adjacent (h + partial byte c).
// A slot whose check differs belongs to another context: it is reset (p = 1/2, input 0) and
// taken over. This keeps the table small: collisions no longer give false confident inputs.
// ind: indirect contexts. For each key expression: the byte that followed the last occurrence of
// the key (shared hashed table F), combined with the previous byte.
// Two mixers: weight set selected by mx[0] (default: partial byte) and mx[1] (previous byte);
// outputs averaged in the stretched domain. mx[i] = [expression, size / 2^ib].
// apm: SSE stage on ap = [context expression, size / 2^ib] (default: previous byte, partial byte),
// interpolated between 33 buckets of the stretched probability, rate 1/ar.
// The output is (p + apm * sse) / (1 + apm).
function core(p, len, ib, bit) {
  const { sel, ex = [], P, cb, mc, rb, lr, apm, ar = 20, ap = [`d<<${ib}|c`, 1 << ib], ind = [], mx = [['c', 1], ['d', 1]] } = p;
  // table sizes of the mixer selectors and of the SSE context are given in units of 2^ib
  const M0 = mx[0][1] << ib, M1 = mx[1][1] << ib;
  // Outside the bit loop c is the previous byte; inside it, d is (d = 0 before the first byte).
  const pc = (e) => e.replace(/o\[l-1\]/g, 'c');
  const xh = ex.filter((x) => x.h), K = xh.length + ind.length + sel.length;
  const PM = (1 << P) - 1, CS = P + 4, H = 1 << P + 3, TB = (1 << cb) + 256, SH = 29 - P;
  const sels = sel.map((s) => s.join('')).join(0); // offsets are single digits (1..9)
  const vars = ex.filter((x) => x.v).map((x) => x.v + ',').join('');
  const us = ex.filter((x) => x.u).map((x) => pc(x.u)).join(';'); // state updates
  const ms = (x) => /^\w+$/.test(x) ? x : `(${x})`;
  return `let X=t=>1/(1+Math.exp(-t)),T=${2 << P},S=[],z=new Int32Array(${TB}),w=new Float64Array(${(M0 + M1)* K}),` +
    (apm ? `A=new Float64Array(${33 * ap[1] << ib}).map((_,i)=>X(i%33/2-8)),` : '') +
    (ind.length ? `F=new Int32Array(1<<20),y=[],` : '') +
    `e=[],g=[],C=[],h,x=0,r=0,l=0,${vars}a,b,c,i,j,k,m,t,u,I,V,O,K,Z,G,d,f,n,v=${JSON.stringify(sels)}.split(0);` +
    // stretch table
    `for(i=0;i<${1 << P};)S[i]=Math.log((a=i++*2+1)/(T-a));` +
    `for(;l<${len};){` +
      `h=[${xh.map((x) => pc(x.h))}${ind.length ? `${xh.length ? ',' : ''}...y.map(i=>F[i]<<${ib}|c)` : ''}];` +
      `for(k of v){a=0;for(j of k)a=a*997+o[l-j]|0;h.push(a)}` +
      `for(m=0;m<${K};m++)j=Math.imul((h[m]^m<<24)*997${p.q ? '+q' : ''},2654435761),C[m]=j&4095,h[m]=j>>>${32 - cb};` +
      `for(d=c|0,c=1;c<${1 << ib};c=c*2+b){` +
        `for(m=0;m<${K};m++)g[m]=j=h[m]+c,k=z[j],k>>>${CS}^C[m]&&(z[j]=k=C[m]<<${CS}|${H}),e[m]=S[k>>4&${PM}];` +
        // two mixers: weight sets at offsets O and K; Z, G = their outputs as probabilities
        `O=${ms(mx[0][0])}*${K};K=${M0* K}+${ms(mx[1][0])}*${K};` +
        `for(t=u=m=0;m<${K};m++)t+=w[O+m]*e[m],u+=w[K+m]*e[m];Z=X(t);G=X(u);u=(t+u)/2;` +
        (apm ? `V=(u<-7.99?-7.99:u>7.99?7.99:u)*2+16;I=V|0;V-=I;I+=(${ap[0]})*33;u=${(2 << P) - 1}*(X(u)+${apm == 1 ? '' : apm + '*'}(A[I]*(1-V)+A[I+1]*V))/${1 + apm}|1;`
          : `u=${(2 << P) - 1}*X(u)|1;`) +
        bit +
        (apm ? `A[I]+=(b-A[I])*(1-V)/${ar};A[I+1]+=(b-A[I+1])*V/${ar};` : '') +
        `for(t=(b-Z)/${lr},u=(b-G)/${lr},m=0;m<${K};m++)w[O+m]+=e[m]*t,w[K+m]+=e[m]*u;` +
        `for(m=0;m<${K};m++)j=g[m],k=z[j],i=k&15,i+=i<${mc},k=k>>4&${PM},z[j]=C[m]<<${CS}|k+(((b<<${P})-k<<${SH})/(i+1/${rb})>>${SH})<<4|i` +
      `}` +
      `o[l++]=c-=${1 << ib};` +
      (/\bf\b/.test(us) ? 'f=(c|32)-97>>>0<26;' : '') + (/\bn\b/.test(us) ? 'n=c-48>>>0<10;' : '') + us +
      (ind.length ? `;y.map(i=>F[i]=c);y=[${ind.map(pc)}].map((k,i)=>Math.imul(k+i*1e6,2654435761)>>>12)` : '') +
    `}`;
}

// Bit probabilities (odd ints in (0, 2<<P)) for each coded bit, by running the model core.
export function model(bytes, p, ib) {
  const U = new Int32Array(bytes.length * ib);
  const bit = `b=(o[l]+${1 << ib})>>${ib - 32}+Math.clz32(c)&1;U[k_++]=u;`;
  new Function('o', 'U', 'let k_=0;' + core(p, bytes.length, ib, bit))(Uint8Array.from(bytes), U);
  return U;
}

// Decoder source. Reads the data string from global D, writes the decoded document.
export function decoderSource(p, len, ib) {
  const bit = `for(;x<2**30;)i=D.charCodeAt(r++),x=x*${RADIX}+i-(i>57343?2304:256);` +
    `a=x%T;b=a<u;x=(b?u:T-u)*((x-a)/T)+a-!b*u;`;
  return `onload=()=>{${core(p, len, ib, bit).replace(/^let /, `let o=new Uint8Array(${len}),`)}onload=document.write(new TextDecoder().decode(o));document.close()}`;
}
