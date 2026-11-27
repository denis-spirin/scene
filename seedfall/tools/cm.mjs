// Context-mixing compressor + matching decoder generator.
// The model starts from Roadroller's (sparse hashed contexts, logistic mixing) and adds a word
// context, extra state contexts, two mixers and a cache-friendly table layout; stretch is a table.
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
// Inputs to the mixers, one adaptive-rate probability each:
//  - n sparse hashed contexts of previous bytes (Roadroller style), sel = list of byte offsets;
//  - wm: word context, hash of the current run of ASCII letters;
//  - ex: extra contexts, {u: state update code run after each byte (byte in c), h: hash expression}.
// Context slots live in one Int32Array (prob<<4 | count), model-major: h[m] holds the model offset,
// so the slots for the bits of one byte context are adjacent (few cache misses).
// Two logistic mixers (weights selected by the partial byte / by the previous byte), averaged in
// the stretched domain. q: in-string flag (quote model).
function core(p, len, ib, bit) {
  const { sel, P, cb, mc, rb, lr, q: useQ, wm, ex = [] } = p;
  const n = sel.length, M = (1 << cb) - 1, K = n + (wm ? 1 : 0) + ex.length;
  const sels = sel.map((s) => s.join('')).join(0); // offsets are single digits (1..9)
  const qc = useQ ? '+(q?129:0)' : '';
  const exv = ['Y', 'R', 'Q'].filter((v) => ex.some((x) => (x.u + x.h).includes(v))).map((v) => v + '=0,').join('');
  return `let T=${2 << P},S=[],z=new Int32Array(${(K << cb) + 256}).fill(${1 << P + 3}),w=new Float64Array(${K << 9}),` +
    `e=[],h=[],g=[],x=0,r=0,${useQ ? 'q=0,' : ''}${wm ? 'H=0,' : ''}${exv}l=0,a,b,c,i,j,k,m,t,u,E,G,Z,N,X=t=>1/(1+Math.exp(-t)),v=${JSON.stringify(sels)}.split(0);` +
    `for(i=0;i<${1 << P};)S[i]=Math.log((a=i++*2+1)/(T-a));` +
    `for(;l<${len};){` +
      `for(m=0;m<${n};m++){a=0;for(k of v[m])a=a*997+(o[l-k]|0)|0;h[m]=a*997${qc}&${M}|m<<${cb}}` +
      (wm ? `h[${n}]=H*997${qc}&${M}|${n << cb};` : '') +
      ex.map((x, i) => `h[${n + (wm ? 1 : 0) + i}]=(${x.h})*997&${M}|${n + (wm ? 1 : 0) + i << cb};`).join('') +
      `for(G=${K << 8}+(o[l-1]|0)*${K},c=1;c<${1 << ib};c=c*2+b){` +
        `for(t=E=m=0;m<${K};m++)g[m]=j=h[m]+c,t+=w[m+c*${K}]*(e[m]=S[z[j]>>4]),E+=w[m+G]*e[m];` +
        `Z=X(t);N=X(E);u=${(2 << P) - 1}*X((t+E)/2)|1;` + bit +
        `for(m=0;m<${K};m++)j=g[m],k=z[j],i=k&15,i+=i<${mc},k>>=4,z[j]=k+(((b<<${P})-k<<${29 - P})/(i+1/${rb})>>${29 - P})<<4|i,` +
          `w[m+c*${K}]+=e[m]/${lr}*(b-Z),w[m+G]+=e[m]/${lr}*(b-N)` +
      `}` +
      `o[l++]=c-=${1 << ib}${useQ ? ';q=q?c-q&&q:(c==34|c==39|c==96)&&c' : ''}` +
      ex.map((x) => ';' + x.u).join('') +
      (wm ? ';H=(c|32)-97>>>0<26?(H+c)*997|0:0' : '') +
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
  return `onload=()=>{let o=new Uint8Array(${len});${core(p, len, ib, bit)}onload=document.write(new TextDecoder().decode(o));document.close()}`;
}
