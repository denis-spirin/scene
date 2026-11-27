// Minimal column-major 4x4 matrix helpers and a seeded random number generator.
const { sin, cos, tan } = Math;
const T = new Float32Array(16);

export const m4 = () => { const o = new Float32Array(16); o[0] = o[5] = o[10] = o[15] = 1; return o; };

// o = a * b
export function mul(o, a, b) {
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    T[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  o.set(T); return o;
}

export function persp(o, fovy, asp, n, f) {
  const t = 1 / tan(fovy / 2);
  o.fill(0); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f);
  return o;
}

// Camera: forward = (cp*sy, sp, -cp*cy), right = (cy, 0, sy)
export function view(o, x, y, z, yaw, pitch) {
  const sy = sin(yaw), cy = cos(yaw), sp = sin(pitch), cp = cos(pitch);
  const fx = cp * sy, fy = sp, fz = -cp * cy, ux = -sy * sp, uy = cp, uz = cy * sp;
  o[0] = cy; o[4] = 0; o[8] = sy; o[12] = -(cy * x + sy * z);
  o[1] = ux; o[5] = uy; o[9] = uz; o[13] = -(ux * x + uy * y + uz * z);
  o[2] = -fx; o[6] = -fy; o[10] = -fz; o[14] = fx * x + fy * y + fz * z;
  o[3] = o[7] = o[11] = 0; o[15] = 1;
  return o;
}

// o = par * Translate(t) * Ry(ry) * Rx(rx) * Rz(rz).  o can be par.
export function trs(o, par, tx, ty, tz, rx = 0, ry = 0, rz = 0) {
  const a = sin(rx), b = cos(rx), c = sin(ry), d = cos(ry), e = sin(rz), f = cos(rz);
  const L = TL;
  L[0] = d * f + c * a * e; L[1] = b * e; L[2] = -c * f + d * a * e; L[3] = 0;
  L[4] = -d * e + c * a * f; L[5] = b * f; L[6] = c * e + d * a * f; L[7] = 0;
  L[8] = c * b; L[9] = -a; L[10] = d * b; L[11] = 0;
  L[12] = tx; L[13] = ty; L[14] = tz; L[15] = 1;
  return mul(o, par, L);
}
const TL = new Float32Array(16);

// o = a * Scale(s)
export function scl(o, a, sx, sy, sz) {
  for (let i = 0; i < 4; i++) { o[i] = a[i] * sx; o[4 + i] = a[4 + i] * sy; o[8 + i] = a[8 + i] * sz; o[12 + i] = a[12 + i]; }
  return o;
}

export const rng = (a) => () => {
  a = a + 0x6D2B79F5 | 0;
  let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};

export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
