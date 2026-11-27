// Renderer: procedural textures, baked cube shadow maps, light grid, instanced meshes, sky, particles,
// half resolution AO + reflections, bloom, composite.
import { gl, cv, prog, uni, tpar } from './gl.js';
import { W, N, F, C, L, NMAT } from './level.js';
import { m4, mul, persp, view } from './math.js';
import VS from './gl/main.vert.glsl';
import FS from './gl/main.frag.glsl';
import SV from './gl/shadow.vert.glsl';
import SF from './gl/shadow.frag.glsl';
import PV from './gl/post.vert.glsl';
import BF from './gl/bloom.frag.glsl';
import FF from './gl/final.frag.glsl';
import AV from './gl/part.vert.glsl';
import AF from './gl/part.frag.glsl';
import MF from './gl/mats.glsl';
import NZ from './gl/noise.glsl';
import OF from './gl/ao.frag.glsl';
import KF from './gl/sky.frag.glsl';

const TS = 512, SS = 192, ML = 64, MI = 3072, MP = 4096, IS = 24, T2A = gl.TEXTURE_2D_ARRAY, T2 = gl.TEXTURE_2D, FB = gl.FRAMEBUFFER;
// Texture units are fixed: 0 albedo, 1 normal, 2 shadow atlas, 3 light grid, 4 light data, 5 scene depth, 6 scene colour,
// 7 bloom, 8 raw AO, 9 blurred AO, 10 bloom pass source, 11 scratch for uploads, 12 average scene brightness (auto exposure)
const pL = prog(VS, NZ + FS), pI = prog(VS, NZ + FS, '#define I\n'), pS = prog(SV, SF), pB = prog(PV, BF), pF = prog(PV, FF), pP = prog(AV, NZ + AF);
const pO = prog(PV, NZ + OF), pO2 = prog(PV, NZ + OF, '#define B\n'), pK = prog(PV, NZ + KF);
for (const p of [pL, pI]) uni(p, { uA: 0, uNm: 1, uSh: 2, uLG: 3, uLD: 4 });
uni(pP, { uD: 5 }); uni(pO, { uD: 5, uS: 6 }); uni(pO2, { uD: 5, uH: 8 }); uni(pB, { uS: 10 }); uni(pF, { uS: 6, uB: 7, uH: 9, uE: 12 });
const fbo = gl.createFramebuffer();
gl.depthFunc(gl.LEQUAL);
const emptyVao = gl.createVertexArray();
// vertex attribute i: n floats at byte offset o, stride st; d = 1: one value for each instance
const buf = (d, u = gl.DYNAMIC_DRAW, t = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, u); return b; };
const attr = (i, n, st, o, d = 0) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, st, o); gl.vertexAttribDivisor(i, d); };
let lvN = 0;
const ld = new Float32Array(ML * 8);
let ms, sc, hA, hB, bl = [], rw = 0, rh = 0, gr, lt = 0;
const prims = [];
// instance data: [pass][prim]
const idata = [0, 1].map(() => [0, 1, 2, 3].map(() => ({ d: new Float32Array(IS * MI), n: 0 })));
const pdata = new Float32Array(12 * MP); let pn = 0;
const dls = []; const DL = new Float32Array(32), DC = new Float32Array(24);
const P = m4(), V = m4(), VP = m4(), VP2 = m4();
// roll: radians (> 0 turns the view clockwise). hurt, warp, alarm: 0..1. gt: seconds since the level was loaded (grow-in wave).
export const cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 1.25, flash: [0, 0, 0, 0], exp: 1.15, bloom: .65, hurt: 0, warp: 0, alarm: 0, gt: 99 };
const bind = (u, t, k = T2) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(k, t); return t; };
const tex = (u, k = T2) => bind(u, gl.createTexture(), k);

// ---------- procedural textures
const mk = (u) => { const t = tex(u, T2A); gl.texStorage3D(T2A, 10, gl.RGBA8, TS, TS, NMAT); tpar(T2A, 1, 1, 1); return t; };
const tA = mk(0), tN = mk(1), pG = prog(PV, MF);
gl.bindFramebuffer(FB, fbo); gl.viewport(0, 0, TS, TS); gl.bindVertexArray(emptyVao);
gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
for (let m = 0; m < NMAT; m++) {
  gl.framebufferTextureLayer(FB, gl.COLOR_ATTACHMENT0, tA, 0, m);
  gl.framebufferTextureLayer(FB, gl.COLOR_ATTACHMENT1, tN, 0, m);
  uni(pG, { uM: m }); gl.drawArrays(gl.TRIANGLES, 0, 3);
}
gl.framebufferTexture2D(FB, gl.COLOR_ATTACHMENT0, T2, null, 0); gl.framebufferTexture2D(FB, gl.COLOR_ATTACHMENT1, T2, null, 0);
gl.drawBuffers([gl.NONE]);
gl.generateMipmap(T2A); bind(0, tA, T2A); gl.generateMipmap(T2A);

// ---------- shadow atlas, light textures
const tSh = tex(2, T2A);
gl.texStorage3D(T2A, 1, gl.DEPTH_COMPONENT16, SS * 3, SS * 2, ML); tpar(T2A, 1);
gl.texParameteri(T2A, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(T2A, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
tex(3); tpar(T2); tex(4); tpar(T2);

// ---------- primitive meshes: 0 bevel box, 1 sphere, 2 cylinder, 3 cone
function mesh(p, ix) {
  // make all triangles face away from the origin (the meshes are convex around it)
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 6, b = ix[i + 1] * 6, c = ix[i + 2] * 6;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    if ((uy * vz - uz * vy) * p[a] + (uz * vx - ux * vz) * p[a + 1] + (ux * vy - uy * vx) * p[a + 2] < 0) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  }
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  buf(new Float32Array(p), gl.STATIC_DRAW); attr(0, 3, 24, 0); attr(1, 3, 24, 12);
  buf(new Uint16Array(ix), gl.STATIC_DRAW, gl.ELEMENT_ARRAY_BUFFER);
  prims.push({ vao, b: buf(IS * MI * 4), n: ix.length });
  for (let i = 0; i < 6; i++) attr(2 + i, 4, IS * 4, i * 16, 1);
}
{ // bevel box
  const p = [], ix = [], b = .07, id = (a, s, u, v) => (a * 2 + (s > 0)) * 4 + (u > 0) * 2 + (v > 0);
  for (let a = 0; a < 3; a++) for (let s = -1; s < 2; s += 2) for (let u = -1; u < 2; u += 2) for (let v = -1; v < 2; v += 2) {
    const q = [0, 0, 0], n = [0, 0, 0]; q[a] = s * .5; q[(a + 1) % 3] = u * (.5 - b); q[(a + 2) % 3] = v * (.5 - b); n[a] = s; p.push(...q, ...n);
  }
  for (let a = 0; a < 3; a++) for (let s = -1; s < 2; s += 2) {
    ix.push(id(a, s, -1, -1), id(a, s, 1, -1), id(a, s, 1, 1), id(a, s, -1, -1), id(a, s, 1, 1), id(a, s, -1, 1));
    const u = (a + 1) % 3;
    for (let su = -1; su < 2; su += 2) {
      const A1 = id(a, s, su, -1), A2 = id(a, s, su, 1), B1 = id(u, su, -1, s), B2 = id(u, su, 1, s);
      ix.push(A1, A2, B2, A1, B2, B1);
    }
  }
  for (let x = -1; x < 2; x += 2) for (let y = -1; y < 2; y += 2) for (let z = -1; z < 2; z += 2) ix.push(id(0, x, y, z), id(1, y, z, x), id(2, z, x, y));
  mesh(p, ix);
}
// sphere, cylinder, cone: a profile of [radius, y, normal radius, normal y] turned around the y axis
const lathe = (pr) => {
  const p = [], ix = [], S = 16;
  pr.forEach(([r, y, nr, ny], j) => {
    for (let i = 0; i <= S; i++) {
      const a = i / S * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), k = j * (S + 1) + i;
      p.push(r * c, y, r * s, nr * c, ny, nr * s);
      if (j && i < S) ix.push(k - S - 1, k - S, k + 1, k - S - 1, k + 1, k);
    }
  });
  mesh(p, ix);
};
lathe([...Array(11)].map((_, j) => { const a = j / 10 * Math.PI, s = Math.sin(a), c = Math.cos(a); return [s / 2, c / 2, s, c]; }));
for (const rt of [.5, .12]) {
  const sl = .5 - rt, il = 1 / Math.hypot(1, sl);
  lathe([[0, -.5, 0, -1], [.5, -.5, 0, -1], [.5, -.5, il, sl * il], [rt, .5, il, sl * il], [rt, .5, 0, 1], [0, .5, 0, 1]]);
}
// particles
const pvao = gl.createVertexArray(); gl.bindVertexArray(pvao);
const pbuf = buf(pdata.byteLength);
for (let i = 0; i < 3; i++) attr(i, 4, 48, i * 16, 1);
// level mesh: x,y,z, normal, material, ao
const lvVao = gl.createVertexArray(); gl.bindVertexArray(lvVao);
const lvBuf = buf(4);
attr(0, 3, 32, 0); attr(1, 3, 32, 12); attr(2, 2, 32, 24);

// ---------- level upload: mesh, shadow maps, light grid
export function setLevel(verts) {
  gl.bindVertexArray(lvVao); gl.bindBuffer(gl.ARRAY_BUFFER, lvBuf); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  lvN = verts.length / 8;

  // light data + grid
  const ls = L.lights, lg = new Uint8Array(N * 8).fill(255), cnt = new Uint8Array(N), seen = new Int32Array(N).fill(-1), q = new Int32Array(N);
  ls.forEach((l, k) => {
    ld.set([l.x, l.y, l.z, l.r], k * 4);
    let h = 0, t = 0; const s = (l.z | 0) * W + (l.x | 0); q[t++] = s; seen[s] = k;
    while (h < t) {
      const i = q[h++], x = i % W, z = i / W | 0;
      if (cnt[i] < 8) { const c = cnt[i]++; lg[(z * W * 2 + x * 2 + (c >> 2)) * 4 + (c & 3)] = k; }
      for (const j of [i + 1, i - 1, i + W, i - W]) {
        if (seen[j] == k || !(F[j] < C[j])) continue;
        const dx = Math.max(Math.abs(j % W + .5 - l.x) - .5, 0), dz = Math.max(Math.abs((j / W | 0) + .5 - l.z) - .5, 0);
        if (dx * dx + dz * dz < l.r * l.r) { seen[j] = k; q[t++] = j; }
      }
    }
  });
  gl.activeTexture(gl.TEXTURE3); gl.texImage2D(T2, 0, gl.RGBA8UI, W * 2, W, 0, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, lg);

  // shadow cube maps, 6 faces in a 3x2 atlas for each light
  gl.bindFramebuffer(FB, fbo); gl.bindVertexArray(lvVao);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
  gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
  const m = new Float32Array(16), A = 1.005013, B = -.200501, k = 1 / 1.04;
  const RU = [[0, 0, 1, 0, 1, 0], [1, 0, 0, 0, 0, 1], [1, 0, 0, 0, 1, 0]];
  ls.forEach((l, li) => {
    gl.framebufferTextureLayer(FB, gl.DEPTH_ATTACHMENT, tSh, 0, li);
    gl.viewport(0, 0, SS * 3, SS * 2); gl.clear(gl.DEPTH_BUFFER_BIT);
    const lp = [l.x, l.y, l.z];
    for (let f = 0; f < 6; f++) {
      const ax = f >> 1, sg = f & 1 ? -1 : 1, ru = RU[ax];
      let tr = 0, tu = 0;
      for (let c = 0; c < 3; c++) {
        const fv = c == ax ? sg : 0;
        m[c * 4] = ru[c] * k; m[c * 4 + 1] = ru[3 + c] * k; m[c * 4 + 2] = A * fv; m[c * 4 + 3] = fv;
        tr += ru[c] * lp[c]; tu += ru[3 + c] * lp[c];
      }
      m[12] = -tr * k; m[13] = -tu * k; m[14] = -A * sg * lp[ax] + B; m[15] = -sg * lp[ax];
      gl.viewport(f % 3 * SS, (f / 3 | 0) * SS, SS, SS);
      uni(pS, { uVP: m }); gl.drawArrays(gl.TRIANGLES, 0, lvN);
    }
  });
  gl.disable(gl.POLYGON_OFFSET_FILL);
  gl.framebufferTextureLayer(FB, gl.DEPTH_ATTACHMENT, null, 0, 0);
}

// ---------- per-frame data
// Instance: prim, matrix, tint, material, emission gain, uv scale, ao, flat glow, pass (1 = view model)
const Q = new Float32Array(25);
export function inst(pr, m, r, g, b, mat, em = 0, uvs = .5, ao = 1, glow = 0, pass = 0) {
  Q[0] = pr; Q.set(m, 1); Q.set([r, g, b, mat, em, uvs, ao, glow], 17);
  if (gr) gr.push(Q.slice()); else put(Q, pass);
}
// Queues an instance record [prim, 24 instance floats] for this frame.
export function put(q, pass = 0) { const o = idata[pass][q[0]]; if (o.n < MI) o.d.set(q.subarray(1), o.n++ * IS); }
// Runs fn and returns the instance records it made, instead of drawing them.
export function grab(fn) { gr = []; fn(); const r = gr; gr = 0; return r; }
// World point -> [x, y] in CSS pixels of the canvas, w (<= 0: behind the camera)
export function project(x, y, z) {
  const w = VP[3] * x + VP[7] * y + VP[11] * z + VP[15];
  return [((VP[0] * x + VP[4] * y + VP[8] * z + VP[12]) / w + 1) * cv.clientWidth / 2, (1 - (VP[1] * x + VP[5] * y + VP[9] * z + VP[13]) / w) * cv.clientHeight / 2, w];
}
// Particle: position, size, premultiplied colour + alpha, extra vector, mode
export function part(x, y, z, s, r, g, b, a, bx = 0, by = 0, bz = 0, mode = 0) {
  if (pn >= MP) return;
  pdata.set([x, y, z, s, r, g, b, a, bx, by, bz, mode], pn++ * 12);
}
// Dynamic light for this frame. pri: higher wins when there are more than 8.
export function light(x, y, z, r, cr, cg, cb, pri = 0) { dls.push([x, y, z, r, cr, cg, cb, pri]); }

// Discards the per-frame data without drawing (for fast simulation in tests)
export function drop() { dls.length = pn = 0; for (const p of idata) for (const o of p) o.n = 0; }

function target(w, h, depth) {
  const t = tex(11); gl.texStorage2D(T2, 1, gl.RGBA16F, w, h); tpar(T2, 1);
  const f = gl.createFramebuffer(); gl.bindFramebuffer(FB, f); gl.framebufferTexture2D(FB, gl.COLOR_ATTACHMENT0, T2, t, 0);
  let d;
  if (depth) { d = tex(11); gl.texStorage2D(T2, 1, gl.DEPTH_COMPONENT24, w, h); tpar(T2); gl.framebufferTexture2D(FB, gl.DEPTH_ATTACHMENT, T2, d, 0); }
  return { t, f, w, h, d };
}
// 1 x 1 target: average scene brightness, adapted over time (auto exposure)
const ae = target(1, 1); bind(12, ae.t);
function resize() {
  rw = cv.width; rh = cv.height;
  if (ms) { gl.deleteFramebuffer(ms.f); ms.r.map((r) => gl.deleteRenderbuffer(r)); for (const o of [sc, hA, hB, ...bl]) { gl.deleteTexture(o.t); gl.deleteTexture(o.d); gl.deleteFramebuffer(o.f); } }
  // multisampled colour + depth
  ms = { f: gl.createFramebuffer() }; gl.bindFramebuffer(FB, ms.f);
  ms.r = [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].map(([f, a]) => {
    const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, Math.min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)[0]), f, rw, rh); gl.framebufferRenderbuffer(FB, a, gl.RENDERBUFFER, r);
    return r;
  });
  sc = target(rw, rh, 1); hA = target(rw >> 1, rh >> 1); hB = target(rw >> 1, rh >> 1);
  bl = []; for (let i = 1; i < 6; i++) bl.push(target(Math.max(1, rw >> i), Math.max(1, rh >> i)));
  [sc.d, sc.t, bl[0].t, hA.t, hB.t].map((t, i) => bind(i + 5, t));
}

function drawInst(pass) {
  for (let i = 0; i < 4; i++) {
    const o = idata[pass][i]; if (!o.n) continue;
    const pr = prims[i];
    gl.bindVertexArray(pr.vao); gl.bindBuffer(gl.ARRAY_BUFFER, pr.b);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, o.d, 0, o.n * IS);
    gl.drawElementsInstanced(gl.TRIANGLES, pr.n, gl.UNSIGNED_SHORT, 0, o.n);
    o.n = 0;
  }
}
const full = () => { gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3); };

export function render(t) {
  if (cv.width != rw || cv.height != rh) resize();
  const asp = rw / rh, th = L.th, cr = Math.cos(cam.roll), sr = Math.sin(cam.roll), ty = Math.tan(cam.fov / 2), tx = ty * asp, al = cam.alarm, E = [cam.x, cam.y, cam.z];
  view(V, cam.x, cam.y, cam.z, cam.yaw, cam.pitch);
  for (let i = 0; i < 16; i += 4) { const a = V[i], b = V[i + 1]; V[i] = cr * a - sr * b; V[i + 1] = sr * a + cr * b; }
  mul(VP, persp(P, cam.fov, asp, .05, 200), V);
  mul(VP2, persp(P, 1.0, asp, .02, 20), V);
  // dynamic lights: nearest 8
  const key = (a) => Math.hypot(a[0] - cam.x, a[1] - cam.y, a[2] - cam.z) - a[3] - a[7] * 1e3;
  dls.sort((a, b) => key(a) - key(b));
  DL.fill(0);
  for (let i = 0; i < 8 && i < dls.length; i++) { DL.set(dls[i].slice(0, 4), i * 4); DC.set(dls[i].slice(4, 7), i * 3); }
  // static light colours
  const red = (c, f) => c.map((v, i) => (v + ([1, .06, .03][i] - v) * al * .85) * f);
  L.lights.forEach((l, k) => {
    // flicker; alarm: dim red pulse with a phase for each light. Light data alpha: fan cookie.
    const f = (l.f && Math.abs(Math.sin(Math.floor(t * 11) * 12.9898 + l.f) * 43758.5) % 1 < .32 ? .5 : 5) * (1 - al * (.8 - .6 * Math.max(Math.sin(t * 4 + k * 1.7), 0)));
    const c = red(l.col, f);
    ld.set([...c, l.fan | 0], (ML + k) * 4);
    // volumetric shaft from the light down to the floor (sh: width)
    if (l.sh) part(l.x, l.y - .15, l.z, .3 * l.sh, c[0] * .012, c[1] * .012, c[2] * .012, 0, l.x, F[(l.z | 0) * W + (l.x | 0)], l.z, 6);
  });
  gl.activeTexture(gl.TEXTURE4); gl.texImage2D(T2, 0, gl.RGBA32F, ML, 2, 0, gl.RGBA, gl.FLOAT, ld);
  dls.length = 0;

  gl.bindFramebuffer(FB, ms.f); gl.viewport(0, 0, rw, rh);
  gl.clearColor(...th.fog, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true);
  const MU = {
    uVP: VP, uCam: E, uSky: th.sky, uFog: [...th.fog, .028], uLc: red(th.l, 5 - al * 3), uT: t, uDL: DL, uDC: DC,
    uGw: [L.sx, L.sz, cam.gt < 1.7 ? 2 + cam.gt * cam.gt * 50 : 1e4], uRm: th.l2.map((v) => v * .2),
  };
  uni(pL, MU); gl.bindVertexArray(lvVao); gl.drawArrays(gl.TRIANGLES, 0, lvN);
  uni(pI, MU); drawInst(0);
  // sky: only where nothing was drawn (depth test at the far plane)
  gl.depthMask(false); uni(pK, { uCam: E, uRx: [V[0] * tx, V[4] * tx, V[8] * tx], uRy: [V[1] * ty, V[5] * ty, V[9] * ty], uRz: [-V[2], -V[6], -V[10]], uT: t, uSky: th.sky, uFog: th.fog }); full(); gl.depthMask(true);
  // view model: own projection, in front of everything
  // The head lamp (slot 0) must not light the weapon: replace it with a key light above and left of the camera.
  DL.set([cam.x + V[1] * .5 - V[0] * .4 + V[2] * .2, cam.y + V[5] * .5 - V[4] * .4 + V[6] * .2, cam.z + V[9] * .5 - V[8] * .4 + V[10] * .2, 3]); DC.set([.5, .46, .42]);
  uni(pI, { uDL: DL, uDC: DC, uRm: [0, 0, 0], uVP: VP2 });
  gl.depthRange(0, .08); drawInst(1); gl.depthRange(0, 1);
  // particles
  const hp = pn;
  if (pn) {
    // scene depth for soft particles
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sc.f);
    gl.blitFramebuffer(0, 0, rw, rh, 0, 0, rw, rh, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(FB, ms.f);
    uni(pP, { uRes: [1 / rw, 1 / rh], uVP: VP, uCam: E, uR: [V[0], V[4], V[8]], uU: [V[1], V[5], V[9]], uT: t });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(pvao); gl.bindBuffer(gl.ARRAY_BUFFER, pbuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pdata, 0, pn * 12);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pn); pn = 0;
    gl.depthMask(true);
  }
  // resolve
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sc.f);
  gl.blitFramebuffer(0, 0, rw, rh, 0, 0, rw, rh, gl.COLOR_BUFFER_BIT | (hp ? 0 : gl.DEPTH_BUFFER_BIT), gl.NEAREST);
  [gl.DEPTH_TEST, gl.CULL_FACE, gl.BLEND].map((c) => gl.disable(c));
  // ambient occlusion + floor reflections at half resolution, then the depth-aware blur
  gl.bindFramebuffer(FB, hA.f); gl.viewport(0, 0, hA.w, hA.h);
  uni(pO, { uTn: [tx, ty], uPx: [1 / rw, 1 / rh], uUp: [V[4], V[5], V[6]] }); full();
  gl.bindFramebuffer(FB, hB.f); uni(pO2, {}); full();
  // bloom
  gl.activeTexture(gl.TEXTURE10);
  const pass = (src, dst, mode) => {
    gl.bindFramebuffer(FB, dst.f); gl.viewport(0, 0, dst.w, dst.h); gl.bindTexture(T2, src.t);
    uni(pB, { uPx: [1 / src.w, 1 / src.h], uMode: mode }); full();
  };
  pass(sc, bl[0], 0);
  for (let i = 1; i < 5; i++) pass(bl[i - 1], bl[i], 1);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  for (let i = 4; i > 0; i--) pass(bl[i], bl[i - 1], 2);
  // auto exposure: blend this frame's average brightness into the 1 x 1 target (adapts in about 0.7 s)
  gl.blendColor(0, 0, 0, 1 - Math.exp((lt - (lt = t)) * 1.5)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
  pass(sc, ae, 3);
  gl.disable(gl.BLEND);
  // composite. Grade: shadows towards the accent colour, highlights towards the light colour.
  const tn = (c, k) => { const l = c[0] * .3 + c[1] * .59 + c[2] * .11; return c.map((v) => 1 + (v / l - 1) * k); };
  gl.bindFramebuffer(FB, null); gl.viewport(0, 0, rw, rh);
  uni(pF, { uGs: tn(th.l2, .2), uGh: tn(th.l, .12), uW: [cam.warp, cam.hurt], uFl: cam.flash, uX: [t % 100, cam.exp * th.ex, cam.bloom] });
  full();
}
