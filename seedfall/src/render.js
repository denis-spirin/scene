// Renderer: procedural textures, baked cube shadow maps, light grid, instanced meshes, particles, bloom.
import { gl, cv, prog, tpar } from './gl.js';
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

const TS = 512, SS = 192, ML = 64, MI = 3072, MP = 4096, IS = 24, T2A = gl.TEXTURE_2D_ARRAY, T2 = gl.TEXTURE_2D, FB = gl.FRAMEBUFFER;
const pL = prog(VS, FS), pI = prog(VS, FS, '#define I\n'), pS = prog(SV, SF), pB = prog(PV, BF), pF = prog(PV, FF), pP = prog(AV, AF);
const fbo = gl.createFramebuffer();
const emptyVao = gl.createVertexArray();
let tA, tN, tSh, tLG, tLD, lvVao, lvBuf, lvN = 0;
const ld = new Float32Array(ML * 8), AL = new Float32Array(32), AC = new Float32Array(24);
let ms, sc, bl = [], rw = 0, rh = 0;
const prims = [];
// instance data: [pass][prim]
const idata = [0, 1].map(() => [0, 1, 2, 3].map(() => ({ d: new Float32Array(IS * MI), n: 0 })));
const pdata = new Float32Array(12 * MP); let pn = 0, pbuf, pvao;
const dls = []; const DL = new Float32Array(32), DC = new Float32Array(24);
const P = m4(), V = m4(), VP = m4(), VP2 = m4();
export const cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 1.25, flash: [0, 0, 0, 0], exp: 1.15, bloom: .65 };

// ---------- procedural textures
{
  const pG = prog(PV, MF);
  const mk = () => { const t = gl.createTexture(); gl.bindTexture(T2A, t); gl.texStorage3D(T2A, 10, gl.RGBA8, TS, TS, NMAT); tpar(T2A, 1, 1, 1); return t; };
  tA = mk(); tN = mk();
  gl.bindFramebuffer(FB, fbo); gl.viewport(0, 0, TS, TS); gl.useProgram(pG.p); gl.bindVertexArray(emptyVao);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  for (let m = 0; m < NMAT; m++) {
    gl.framebufferTextureLayer(FB, gl.COLOR_ATTACHMENT0, tA, 0, m);
    gl.framebufferTextureLayer(FB, gl.COLOR_ATTACHMENT1, tN, 0, m);
    gl.uniform1i(pG.uM, m); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.framebufferTexture2D(FB, gl.COLOR_ATTACHMENT0, T2, null, 0); gl.framebufferTexture2D(FB, gl.COLOR_ATTACHMENT1, T2, null, 0);
  gl.drawBuffers([gl.NONE]);
  for (const t of [tA, tN]) { gl.bindTexture(T2A, t); gl.generateMipmap(T2A); }
}

// ---------- shadow atlas, light textures
tSh = gl.createTexture(); gl.bindTexture(T2A, tSh);
gl.texStorage3D(T2A, 1, gl.DEPTH_COMPONENT16, SS * 3, SS * 2, ML); tpar(T2A, 1);
gl.texParameteri(T2A, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(T2A, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
tLG = gl.createTexture(); gl.bindTexture(T2, tLG); tpar(T2);
tLD = gl.createTexture(); gl.bindTexture(T2, tLD); tpar(T2);

// ---------- primitive meshes: 0 bevel box, 1 sphere, 2 cylinder, 3 cone
function mesh(p, ix) {
  // make all triangles face away from the origin
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 6, b = ix[i + 1] * 6, c = ix[i + 2] * 6;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    if ((uy * vz - uz * vy) * (p[a] + p[b] + p[c]) + (uz * vx - ux * vz) * (p[a + 1] + p[b + 1] + p[c + 1]) + (ux * vy - uy * vx) * (p[a + 2] + p[b + 2] + p[c + 2]) < 0) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  }
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(p), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, IS * MI * 4, gl.DYNAMIC_DRAW);
  for (let i = 0; i < 6; i++) { gl.enableVertexAttribArray(2 + i); gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, IS * 4, i * 16); gl.vertexAttribDivisor(2 + i, 1); }
  prims.push({ vao, buf, n: ix.length });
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
{ // sphere
  const p = [], ix = [], R = 10, S = 16;
  for (let j = 0; j <= R; j++) for (let i = 0; i <= S; i++) {
    const a = j / R * Math.PI, b = i / S * 2 * Math.PI, x = Math.sin(a) * Math.cos(b), y = Math.cos(a), z = Math.sin(a) * Math.sin(b);
    p.push(x / 2, y / 2, z / 2, x, y, z);
    if (j < R && i < S) { const k = j * (S + 1) + i; if (j) ix.push(k, k + 1, k + S + 1); if (j < R - 1) ix.push(k + 1, k + S + 2, k + S + 1); }
  }
  mesh(p, ix);
}
for (const rt of [.5, .12]) { // cylinder, cone
  const p = [], ix = [], S = 16, sl = .5 - rt, il = 1 / Math.hypot(1, sl);
  for (let i = 0; i <= S; i++) {
    const a = i / S * 2 * Math.PI, x = Math.cos(a), z = Math.sin(a);
    p.push(x * .5, -.5, z * .5, x * il, sl * il, z * il, x * rt, .5, z * rt, x * il, sl * il, z * il);
    if (i < S) ix.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
  }
  for (const [y, rr] of [[-.5, .5], [.5, rt]]) {
    const c = p.length / 6; p.push(0, y, 0, 0, y * 2, 0);
    for (let i = 0; i <= S; i++) { const a = i / S * 2 * Math.PI; p.push(Math.cos(a) * rr, y, Math.sin(a) * rr, 0, y * 2, 0); if (i < S) ix.push(c, c + 1 + i, c + 2 + i); }
  }
  mesh(p, ix);
}
// particles
pvao = gl.createVertexArray(); gl.bindVertexArray(pvao);
pbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pbuf); gl.bufferData(gl.ARRAY_BUFFER, pdata.byteLength, gl.DYNAMIC_DRAW);
for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1); }
gl.bindVertexArray(null);

// ---------- level upload: mesh, shadow maps, light grid
export function setLevel(verts) {
  if (!lvVao) {
    lvVao = gl.createVertexArray(); gl.bindVertexArray(lvVao);
    lvBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, lvBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
  }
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
  gl.bindTexture(T2, tLG); gl.texImage2D(T2, 0, gl.RGBA8UI, W * 2, W, 0, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, lg);

  // shadow cube maps, 6 faces in a 3x2 atlas for each light
  gl.bindFramebuffer(FB, fbo); gl.useProgram(pS.p); gl.bindVertexArray(lvVao);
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
      gl.uniformMatrix4fv(pS.uVP, false, m); gl.drawArrays(gl.TRIANGLES, 0, lvN);
    }
  });
  gl.disable(gl.POLYGON_OFFSET_FILL);
  gl.framebufferTextureLayer(FB, gl.DEPTH_ATTACHMENT, null, 0, 0);
}

// ---------- per-frame data
// Instance: prim, matrix, tint, material, emission gain, uv scale, ao, flat glow, pass (1 = view model)
export function inst(pr, m, r, g, b, mat, em = 0, uvs = .5, ao = 1, glow = 0, pass = 0) {
  const o = idata[pass][pr]; if (o.n >= MI) return;
  const d = o.d, k = o.n++ * IS;
  d.set(m, k); d[k + 16] = r; d[k + 17] = g; d[k + 18] = b; d[k + 19] = mat; d[k + 20] = em; d[k + 21] = uvs; d[k + 22] = ao; d[k + 23] = glow;
}
// Particle: position, size, premultiplied colour + alpha, extra vector, mode
export function part(x, y, z, s, r, g, b, a, bx = 0, by = 0, bz = 0, mode = 0) {
  if (pn >= MP) return;
  const k = pn++ * 12; pdata[k] = x; pdata[k + 1] = y; pdata[k + 2] = z; pdata[k + 3] = s; pdata[k + 4] = r; pdata[k + 5] = g; pdata[k + 6] = b; pdata[k + 7] = a;
  pdata[k + 8] = bx; pdata[k + 9] = by; pdata[k + 10] = bz; pdata[k + 11] = mode;
}
// Dynamic light for this frame. pri: higher wins when there are more than 8.
export function light(x, y, z, r, cr, cg, cb, pri = 0) { dls.push([x, y, z, r, cr, cg, cb, pri]); }

// Discards the per-frame data without drawing (for fast simulation in tests)
export function drop() { dls.length = pn = 0; for (const p of idata) for (const o of p) o.n = 0; }

function target(w, h, depth) {
  const t = gl.createTexture(); gl.bindTexture(T2, t); gl.texStorage2D(T2, 1, gl.RGBA16F, w, h); tpar(T2, 1);
  const f = gl.createFramebuffer(); gl.bindFramebuffer(FB, f); gl.framebufferTexture2D(FB, gl.COLOR_ATTACHMENT0, T2, t, 0);
  let d;
  if (depth) { d = gl.createTexture(); gl.bindTexture(T2, d); gl.texStorage2D(T2, 1, gl.DEPTH_COMPONENT24, w, h); tpar(T2); gl.framebufferTexture2D(FB, gl.DEPTH_ATTACHMENT, T2, d, 0); }
  return { t, f, w, h, d };
}
function resize() {
  rw = cv.width; rh = cv.height;
  if (ms) { gl.deleteFramebuffer(ms.f); gl.deleteRenderbuffer(ms.c); gl.deleteRenderbuffer(ms.d); for (const o of [sc, ...bl]) { gl.deleteTexture(o.t); gl.deleteTexture(o.d); gl.deleteFramebuffer(o.f); } }
  const sm = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
  ms = { f: gl.createFramebuffer(), c: gl.createRenderbuffer(), d: gl.createRenderbuffer() };
  gl.bindFramebuffer(FB, ms.f);
  gl.bindRenderbuffer(gl.RENDERBUFFER, ms.c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, sm, gl.RGBA16F, rw, rh);
  gl.framebufferRenderbuffer(FB, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, ms.c);
  gl.bindRenderbuffer(gl.RENDERBUFFER, ms.d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, sm, gl.DEPTH_COMPONENT24, rw, rh);
  gl.framebufferRenderbuffer(FB, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, ms.d);
  sc = target(rw, rh, 1);
  bl = []; for (let i = 1; i < 6; i++) bl.push(target(Math.max(1, rw >> i), Math.max(1, rh >> i)));
}

function drawInst(pass) {
  for (let i = 0; i < 4; i++) {
    const o = idata[pass][i]; if (!o.n) continue;
    const pr = prims[i];
    gl.bindVertexArray(pr.vao); gl.bindBuffer(gl.ARRAY_BUFFER, pr.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, o.d, 0, o.n * IS);
    gl.drawElementsInstanced(gl.TRIANGLES, pr.n, gl.UNSIGNED_SHORT, 0, o.n);
    o.n = 0;
  }
}
function setMain(p, vp, t) {
  gl.useProgram(p.p);
  gl.uniformMatrix4fv(p.uVP, false, vp);
  gl.uniform3f(p.uCam, cam.x, cam.y, cam.z);
  gl.uniform3fv(p.uAmb, L.th.amb); gl.uniform4f(p.uFog, ...L.th.fog, .028); gl.uniform3f(p.uLc, L.th.l[0] * 5, L.th.l[1] * 5, L.th.l[2] * 5);
  gl.uniform1f(p.uT, t);
  gl.uniform1i(p.uA, 0); gl.uniform1i(p.uNm, 1); gl.uniform1i(p.uSh, 2); gl.uniform1i(p.uLG, 3); gl.uniform1i(p.uLD, 4);
  gl.uniform4fv(p.uDL, DL); gl.uniform3fv(p.uDC, DC);
}

export function render(t) {
  if (cv.width != rw || cv.height != rh) resize();
  const asp = rw / rh;
  view(V, cam.x, cam.y, cam.z, cam.yaw, cam.pitch);
  mul(VP, persp(P, cam.fov, asp, .05, 200), V);
  mul(VP2, persp(P, 1.0, asp, .02, 20), V);
  // dynamic lights: nearest 8
  const key = (a) => Math.hypot(a[0] - cam.x, a[1] - cam.y, a[2] - cam.z) - a[3] - a[7] * 1e3;
  dls.sort((a, b) => key(a) - key(b));
  DL.fill(0);
  for (let i = 0; i < 8 && i < dls.length; i++) { DL.set(dls[i].slice(0, 4), i * 4); DC.set(dls[i].slice(4, 7), i * 3); }
  // static light colours with flicker; the 8 lights nearest to the camera also glow in the air
  const air = dls.filter((l) => !l[7]);   // no glow for the head lamp and for short flashes: near the camera they fill the screen
  L.lights.forEach((l, k) => {
    const f = l.f && Math.abs(Math.sin(Math.floor(t * 11) * 12.9898 + l.f) * 43758.5) % 1 < .32 ? .1 : 1, c = [l.col[0] * 5 * f, l.col[1] * 5 * f, l.col[2] * 5 * f];
    ld.set(c, (ML + k) * 4);
    air.push([l.x, l.y, l.z, l.r * .5, ...c, 0]);
  });
  gl.bindTexture(T2, tLD); gl.texImage2D(T2, 0, gl.RGBA32F, ML, 2, 0, gl.RGBA, gl.FLOAT, ld);
  air.sort((a, b) => key(a) - key(b));
  AL.fill(0);
  for (let i = 0; i < 8 && i < air.length; i++) { AL.set(air[i].slice(0, 4), i * 4); AC.set(air[i].slice(4, 7), i * 3); }
  dls.length = 0;

  gl.bindFramebuffer(FB, ms.f); gl.viewport(0, 0, rw, rh);
  gl.clearColor(...L.th.fog, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(T2A, tA);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(T2A, tN);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(T2A, tSh);
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(T2, tLG);
  gl.activeTexture(gl.TEXTURE4); gl.bindTexture(T2, tLD);
  setMain(pL, VP, t);
  gl.bindVertexArray(lvVao); gl.drawArrays(gl.TRIANGLES, 0, lvN);
  setMain(pI, VP, t); drawInst(0);
  // view model: own projection, in front of everything
  // The head lamp (slot 0) must not light the weapon: replace it with a key light above and left of the camera.
  DL.set([cam.x + V[1] * .5 - V[0] * .4 + V[2] * .2, cam.y + V[5] * .5 - V[4] * .4 + V[6] * .2, cam.z + V[9] * .5 - V[8] * .4 + V[10] * .2, 3]); DC.set([.5, .46, .42]);
  gl.uniform4fv(pI.uDL, DL); gl.uniform3fv(pI.uDC, DC);
  gl.depthRange(0, .08); gl.uniformMatrix4fv(pI.uVP, false, VP2); drawInst(1); gl.depthRange(0, 1);
  // particles
  if (pn) {
    // scene depth for soft particles
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sc.f);
    gl.blitFramebuffer(0, 0, rw, rh, 0, 0, rw, rh, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(FB, ms.f);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(T2, sc.d);
    gl.useProgram(pP.p); gl.uniform1i(pP.uD, 5); gl.uniform2f(pP.uRes, 1 / rw, 1 / rh); gl.uniformMatrix4fv(pP.uVP, false, VP); gl.uniform3f(pP.uCam, cam.x, cam.y, cam.z);
    gl.uniform3f(pP.uR, V[0], V[4], V[8]); gl.uniform3f(pP.uU, V[1], V[5], V[9]);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(pvao); gl.bindBuffer(gl.ARRAY_BUFFER, pbuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pdata, 0, pn * 12);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pn); pn = 0;
    gl.depthMask(true);
  }
  // resolve + bloom
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, sc.f);
  gl.blitFramebuffer(0, 0, rw, rh, 0, 0, rw, rh, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
  gl.bindVertexArray(emptyVao); gl.useProgram(pB.p); gl.uniform1i(pB.uS, 0); gl.activeTexture(gl.TEXTURE0);
  const pass = (src, dst, mode) => {
    gl.bindFramebuffer(FB, dst.f); gl.viewport(0, 0, dst.w, dst.h); gl.bindTexture(T2, src.t);
    gl.uniform2f(pB.uPx, 1 / src.w, 1 / src.h); gl.uniform1i(pB.uMode, mode); gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  pass(sc, bl[0], 0);
  for (let i = 1; i < 5; i++) pass(bl[i - 1], bl[i], 1);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  for (let i = 4; i > 0; i--) pass(bl[i], bl[i - 1], 2);
  gl.disable(gl.BLEND);
  // final
  gl.bindFramebuffer(FB, null); gl.viewport(0, 0, rw, rh); gl.useProgram(pF.p);
  gl.bindTexture(T2, sc.t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(T2, bl[0].t); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(T2, sc.d);
  const ty = Math.tan(cam.fov / 2), tx = ty * asp;
  gl.uniform1i(pF.uS, 0); gl.uniform1i(pF.uB, 1); gl.uniform1i(pF.uD, 2);
  gl.uniform3f(pF.uCam, cam.x, cam.y, cam.z); gl.uniform3f(pF.uRx, V[0] * tx, V[4] * tx, V[8] * tx); gl.uniform3f(pF.uRy, V[1] * ty, V[5] * ty, V[9] * ty); gl.uniform3f(pF.uRz, -V[2], -V[6], -V[10]);
  gl.uniform4fv(pF.uAL, AL); gl.uniform3fv(pF.uAC, AC); gl.uniform2f(pF.uTn, tx, ty); gl.uniform3f(pF.uUp, V[4], V[5], V[6]); gl.uniform4fv(pF.uFl, cam.flash); gl.uniform3f(pF.uX, t % 100, cam.exp, cam.bloom);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
