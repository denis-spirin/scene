// Renderer: procedural textures, baked cube shadow maps, light grid, sun with a baked shadow map, level mesh in culled
// blocks, instanced meshes, sky, particles, half resolution AO + reflections, bloom, composite.
import { gl, cv, prog, uni, tpar } from './gl.js';
import { W, N, F, C, FL, L, NMAT, THEMES } from './level.js';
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

const TS = 512, SS = 192, ML = 64, MI = 8192, MP = 4096, IS = 24, T2A = gl.TEXTURE_2D_ARRAY, T2 = gl.TEXTURE_2D, FB = gl.FRAMEBUFFER;
// Texture units are fixed: 0 albedo, 1 normal, 2 shadow atlas, 3 light grid, 4 light data, 5 scene depth, 6 scene colour,
// 7 bloom, 8 raw AO, 9 blurred AO, 10 bloom pass source, 11 scratch for uploads, 12 average scene brightness (auto exposure),
// 13 sun shadow map (compare), 14 sun gate + sky weight for each cell, 15 sun shadow map (raw depth)
const pL = prog(VS, NZ + FS), pI = prog(VS, NZ + FS, '#define I\n'), pS = prog(SV, SF), pB = prog(PV, NZ + BF), pF = prog(PV, NZ + FF), pP = prog(AV, NZ + AF);
const pO = prog(PV, NZ + OF), pO2 = prog(PV, NZ + OF, '#define B\n'), pK = prog(PV, NZ + KF, `#define H ${W / 2}.\n`);
for (const p of [pL, pI]) uni(p, { uA: 0, uNm: 1, uSh: 2, uLG: 3, uLD: 4, uSS: 13, uSM: 14, uSD: 15 });
uni(pP, { uD: 5 }); uni(pO, { uD: 5, uS: 6 }); uni(pO2, { uD: 5, uH: 8 }); uni(pB, { uS: 10, uE: 12 }); uni(pF, { uS: 6, uB: 7, uH: 9, uE: 12 });
const fbo = gl.createFramebuffer();
gl.depthFunc(gl.LEQUAL);
const emptyVao = gl.createVertexArray();
// vertex attribute i: n floats at byte offset o, stride st; d = 1: one value for each instance
const buf = (d, u = gl.DYNAMIC_DRAW, t = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, u); return b; };
const attr = (i, n, st, o, d = 0) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, st, o); gl.vertexAttribDivisor(i, d); };
const ld = new Float32Array(ML * 8);
let ms, sc, hA, hB, bl = [], rw = 0, rh = 0, gr, lt = 0;
const prims = [];
// instance data: [pass][prim]
const idata = [0, 1].map(() => [0, 1, 2, 3].map(() => ({ d: new Float32Array(IS * MI), n: 0 })));
const pdata = new Float32Array(12 * MP); let pn = 0;
const DL = new Float32Array(32), DC = new Float32Array(24);
const P = m4(), V = m4(), VP = m4(), VP2 = m4();
// per-frame uniform values. NF / NV: instances fade out near the camera (world) / never (view model)
const SC = new Float32Array(3), HS = new Float32Array(3), FG = new Float32Array([0, 0, 0, .02]), LC = new Float32Array(3), GW = new Float32Array(3), RM = new Float32Array(3), NF = [.35, .8], NV = [-2, -1], FG3 = FG.subarray(0, 3);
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
// sun: gate + sky weight (linear), shadow map (made for each level); unit 15 reads the same map as raw depth
tex(14); tpar(T2, 1);
let tSun = 0;
const sRaw = gl.createSampler(); gl.bindSampler(15, sRaw);
for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.samplerParameteri(sRaw, k, v);
// default sun colour of each sector (x strength): foundry warm white-orange, cryo cold white, overgrowth pale green-white,
// core a dim furnace red-orange
const SUNC = [[1, .74, .48], [.78, .88, 1], [.8, .95, .7], [.62, .25, .12]], SUNK = 3.6;
const SX = new Float32Array(16), SB = new Float32Array(16), SD = new Float32Array(3);
let sunP = 0;
const SKW = [1, .6, .28, .08, 0];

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
// The level mesh is sorted into blocks of 8 x 8 cells: [first vertex, vertex count, min x, y, z, max x, y, z] for each.
// The main pass draws only blocks in the view, front to back; each light's shadow bake only blocks in its radius.
const BS = 8, NB = Math.ceil(W / BS) ** 2, blk = new Float32Array(NB * 8), vis = new Uint16Array(NB), vk = new Float32Array(NB), FP = new Float32Array(24);
const drawBlk = (b) => gl.drawArrays(gl.TRIANGLES, blk[b * 8], blk[b * 8 + 1]);
// squared distance from point p to the box of block b
const bd2 = (b, x, y, z) => { let d = 0; for (let k = 0; k < 3; k++) { const p = k ? k > 1 ? z : y : x, e = Math.max(blk[b * 8 + 2 + k] - p, p - blk[b * 8 + 5 + k], 0); d += e * e; } return d; };

// ---------- level upload: mesh, shadow maps, light grid
export function setLevel(verts) {
  // sort the triangles into blocks (counting sort by the block of the triangle centre)
  const nt = verts.length / 24, nb = Math.ceil(W / BS), tb = new Uint16Array(nt), cnt = new Uint32Array(NB + 1);
  for (let t = 0; t < nt; t++) {
    const o = t * 24, cl = (v) => Math.min(nb - 1, Math.max(0, Math.floor(v / BS)));
    cnt[tb[t] = cl((verts[o] + verts[o + 8] + verts[o + 16]) / 3) + cl((verts[o + 2] + verts[o + 10] + verts[o + 18]) / 3) * nb]++;
  }
  blk.fill(0);
  for (let b = 0, f = 0; b < NB; b++) { blk[b * 8] = f; blk[b * 8 + 1] = 0; f += cnt[b] * 3; blk.fill(1e9, b * 8 + 2, b * 8 + 5); blk.fill(-1e9, b * 8 + 5, b * 8 + 8); }
  const sv = new Float32Array(verts.length);
  let y0 = 1e9, y1 = -1e9;
  for (let t = 0; t < nt; t++) {
    const b = tb[t], o = b * 8;
    sv.set(verts.subarray(t * 24, t * 24 + 24), (blk[o] + blk[o + 1]) * 8); blk[o + 1] += 3;
    for (let v = t * 24; v < t * 24 + 24; v += 8) for (let k = 0; k < 3; k++) {
      blk[o + 2 + k] = Math.min(blk[o + 2 + k], verts[v + k]); blk[o + 5 + k] = Math.max(blk[o + 5 + k], verts[v + k]);
      if (k == 1) { y0 = Math.min(y0, verts[v + 1]); y1 = Math.max(y1, verts[v + 1]); }
    }
  }
  gl.bindVertexArray(lvVao); gl.bindBuffer(gl.ARRAY_BUFFER, lvBuf); gl.bufferData(gl.ARRAY_BUFFER, sv, gl.STATIC_DRAW);

  // light data + grid
  const ls = L.lights, lg = new Uint8Array(N * 8).fill(255), cnt8 = new Uint8Array(N), seen = new Int32Array(N).fill(-1), q = new Int32Array(N);
  ls.forEach((l, k) => {
    ld.set([l.x, l.y, l.z, l.r], k * 4);
    let h = 0, t = 0; const s = (l.z | 0) * W + (l.x | 0); q[t++] = s; seen[s] = k;
    while (h < t) {
      const i = q[h++], x = i % W, z = i / W | 0;
      if (cnt8[i] < 8) { const c = cnt8[i]++; lg[(z * W * 2 + x * 2 + (c >> 2)) * 4 + (c & 3)] = k; }
      for (const j of [i + 1, i - 1, i + W, i - W]) {
        if (seen[j] == k || !(F[j] < C[j])) continue;
        const dx = Math.max(Math.abs(j % W + .5 - l.x) - .5, 0), dz = Math.max(Math.abs((j / W | 0) + .5 - l.z) - .5, 0);
        if (dx * dx + dz * dz < l.r * l.r) { seen[j] = k; q[t++] = j; }
      }
    }
  });
  gl.activeTexture(gl.TEXTURE3); gl.texImage2D(T2, 0, gl.RGBA8UI, W * 2, W, 0, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, lg);

  // Sun texture for each cell: r gate, g sky weight, b ceiling height. Gate and sky weight come from the walk distance
  // through open cells from the open-sky cells (doors stop the walk: a closed door is not in the shadow map). Gate: up to
  // 4 cells (sun patches through doorways and windows), sky weight fades over 3. Surfaces above the ceiling of their
  // cell (roofs of structures, tops of walls in rock) are outdoors too.
  const sd = new Int8Array(N).fill(-1), sm = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) sm[i * 4 + 2] = F[i] < C[i] ? C[i] : -99;
  let h = 0, t = 0;
  for (let i = 0; i < N; i++) if (FL[i] & 64 && F[i] < C[i]) { sd[i] = 0; q[t++] = i; }
  while (h < t) {
    const i = q[h++];
    sm[i * 4] = 1; sm[i * 4 + 1] = SKW[sd[i]];
    if (sd[i] < 4 && !(FL[i] & 1)) for (const j of [i + 1, i - 1, i + W, i - W]) if (sd[j] < 0 && F[j] < C[j]) { sd[j] = sd[i] + 1; q[t++] = j; }
  }
  gl.activeTexture(gl.TEXTURE14); gl.texImage2D(T2, 0, gl.RGBA16F, W, W, 0, gl.RGBA, gl.FLOAT, sm);

  // sun shadow map: oblique projection along the sun onto the ground plane (texel u, v = x, z minus the sun shear times the
  // height), depth = height, so the map lines up with the grid. It covers only what gated cells can see, about 3 cm a texel.
  const sn = L.sun || [.35, .8, .5], sl = Math.hypot(...sn);
  SD.set([sn[0] / sl, Math.max(sn[1] / sl, .3), sn[2] / sl]); const sq = Math.hypot(...SD); SD.forEach((v, i) => SD[i] = v / sq);
  const kx = SD[0] / SD[1], kz = SD[2] / SD[1];
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (let v = 0; v < sv.length; v += 8) {
    // the cell in front of the surface (normals point into the open cell)
    const x = sv[v] + sv[v + 3] * .05, z = sv[v + 2] + sv[v + 5] * .05;
    const j = ((z | 0) * W + (x | 0)) * 4;
    if (x < 0 || z < 0 || x >= W || z >= W || !sm[j] && sv[v + 1] + sv[v + 4] * .05 < sm[j + 2]) continue;
    const u = sv[v] - kx * sv[v + 1], w = sv[v + 2] - kz * sv[v + 1];
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, w); v1 = Math.max(v1, w);
  }
  // and the columns of gated cells (a large quad can have all its corners outside them)
  for (let i = 0; i < N; i++) if (sm[i * 4]) for (const y of [F[i], Math.min(C[i], y1)]) for (let c = 0; c < 4; c++) {
    const u = i % W + (c & 1) - kx * y, w = (i / W | 0) + (c >> 1) - kz * y;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, w); v1 = Math.max(v1, w);
  }
  if (u0 > u1) u0 = v0 = 0, u1 = v1 = 1;
  u0 -= 1; v0 -= 1; u1 += 1; v1 += 1; y0 -= 1; y1 += 1;
  const su = u1 - u0, sw = v1 - v0, sy = y1 - y0, mt = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE)), tw = Math.min(mt, Math.ceil(su * 32)), th = Math.min(mt, Math.ceil(sw * 32));
  SX.set([1 / su, 0, 0, 0, -kx / su, -kz / sw, -1 / sy, 0, 0, 1 / sw, 0, 0, -u0 / su, -v0 / sw, y1 / sy, 1]);
  SX.forEach((v, i) => SB[i] = (i & 3) < 3 ? v * 2 - (i > 11 ? 1 : 0) : v);
  // penumbra: sun angular radius about .6 degrees, in texels for each unit of depth
  sunP = sy / SD[1] * .011 * tw / su;
  if (tSun) gl.deleteTexture(tSun);
  tSun = tex(13); gl.texStorage2D(T2, 1, gl.DEPTH_COMPONENT16, tw, th); tpar(T2, 1);
  gl.texParameteri(T2, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(T2, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  bind(15, tSun);

  gl.bindFramebuffer(FB, fbo); gl.bindVertexArray(lvVao);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
  gl.enable(gl.POLYGON_OFFSET_FILL);
  gl.framebufferTexture2D(FB, gl.DEPTH_ATTACHMENT, T2, tSun, 0);
  gl.viewport(0, 0, tw, th); gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.polygonOffset(2, 4); uni(pS, { uVP: SB }); gl.drawArrays(gl.TRIANGLES, 0, sv.length / 8);
  gl.framebufferTexture2D(FB, gl.DEPTH_ATTACHMENT, T2, null, 0);

  // shadow cube maps, 6 faces in a 3x2 atlas for each light; only the blocks in the light's radius
  gl.polygonOffset(1.5, 3);
  const m = new Float32Array(16), A = 1.005013, B = -.200501, k = 1 / 1.04;
  const RU = [[0, 0, 1, 0, 1, 0], [1, 0, 0, 0, 0, 1], [1, 0, 0, 0, 1, 0]];
  ls.forEach((l, li) => {
    gl.framebufferTextureLayer(FB, gl.DEPTH_ATTACHMENT, tSh, 0, li);
    gl.viewport(0, 0, SS * 3, SS * 2); gl.clear(gl.DEPTH_BUFFER_BIT);
    const lp = [l.x, l.y, l.z], near = [];
    for (let b = 0; b < NB; b++) if (blk[b * 8 + 1] && bd2(b, l.x, l.y, l.z) < l.r * l.r) near.push(b);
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
      uni(pS, { uVP: m }); near.forEach(drawBlk);
    }
  });
  gl.disable(gl.POLYGON_OFFSET_FILL);
  gl.framebufferTextureLayer(FB, gl.DEPTH_ATTACHMENT, null, 0, 0);
}

// ---------- per-frame data
// Cull test for instances and particles (this frame's camera, set on the first call): false when a sphere at c with
// radius r is surely out of view: behind a cone wider than the view (a quick turn between frames does not pop).
let cf = 0, cfx = 0, cfy = 0, cfz = 0, cco = 0;
function inView(x, y, z, r) {
  if (!cf) {
    cf = 1; const cp = Math.cos(cam.pitch), ty = Math.tan(cam.fov / 2);
    cfx = Math.sin(cam.yaw) * cp; cfy = Math.sin(cam.pitch); cfz = -Math.cos(cam.yaw) * cp;
    cco = Math.cos(Math.min(Math.atan(ty * Math.hypot(1, rw / rh || 1.8)) + .35, 3.1));
  }
  x -= cam.x; y -= cam.y; z -= cam.z;
  const d = Math.hypot(x, y, z);
  return d < r + 1 || x * cfx + y * cfy + z * cfz > cco * d - r;
}
// Instance: prim, matrix, tint, material, emission gain, uv scale, ao, flat glow, pass (1 = view model)
const Q = new Float32Array(25);
export function inst(pr, m, r, g, b, mat, em = 0, uvs = .5, ao = 1, glow = 0, pass = 0) {
  Q[0] = pr; Q.set(m, 1); Q[17] = r; Q[18] = g; Q[19] = b; Q[20] = mat; Q[21] = em; Q[22] = uvs; Q[23] = ao; Q[24] = glow;
  if (gr) gr.push(Q.slice()); else put(Q, pass);
}
// Queues an instance record [prim, 24 instance floats] for this frame.
export function put(q, pass = 0) {
  const o = idata[pass][q[0]];
  if (o.n >= MI) return;
  // world instances out of view are dropped (bounding sphere of the unit primitive)
  if (!pass && !inView(q[13], q[14], q[15], .87 * Math.sqrt(Math.max(q[1] * q[1] + q[2] * q[2] + q[3] * q[3], q[5] * q[5] + q[6] * q[6] + q[7] * q[7], q[9] * q[9] + q[10] * q[10] + q[11] * q[11])))) return;
  o.d.set(q.subarray(1), o.n++ * IS);
}
// Runs fn and returns the instance records it made, instead of drawing them.
export function grab(fn) { gr = []; fn(); const r = gr; gr = 0; return r; }
// World point -> [x, y] in CSS pixels of the canvas, w (<= 0: behind the camera)
export function project(x, y, z) {
  const w = VP[3] * x + VP[7] * y + VP[11] * z + VP[15];
  return [((VP[0] * x + VP[4] * y + VP[8] * z + VP[12]) / w + 1) * cv.clientWidth / 2, (1 - (VP[1] * x + VP[5] * y + VP[9] * z + VP[13]) / w) * cv.clientHeight / 2, w];
}
// Particle: position, size, premultiplied colour + alpha, extra vector, mode
export function part(x, y, z, s, r, g, b, a, bx = 0, by = 0, bz = 0, mode = 0) {
  // beams and shafts span to (bx, by, bz): not culled
  if (pn >= MP || mode != 2 && mode != 6 && !inView(x, y, z, s)) return;
  const o = pn++ * 12;
  pdata[o] = x; pdata[o + 1] = y; pdata[o + 2] = z; pdata[o + 3] = s; pdata[o + 4] = r; pdata[o + 5] = g;
  pdata[o + 6] = b; pdata[o + 7] = a; pdata[o + 8] = bx; pdata[o + 9] = by; pdata[o + 10] = bz; pdata[o + 11] = mode;
}
// Dynamic light for this frame. pri: higher wins when there are more than 8.
const dls = []; let dn = 0;
export function light(x, y, z, r, cr, cg, cb, pri = 0) {
  const l = dls[dn] || (dls[dn] = new Float32Array(9));
  l[0] = x; l[1] = y; l[2] = z; l[3] = r; l[4] = cr; l[5] = cg; l[6] = cb; l[7] = pri; dn++;
}

// Discards the per-frame data without drawing (for fast simulation in tests)
export function drop() { dn = pn = cf = 0; for (const p of idata) for (const o of p) o.n = 0; }

function target(w, h, depth) {
  const t = tex(11); gl.texStorage2D(T2, 1, gl.RGBA16F, w, h); tpar(T2, 1);
  const f = gl.createFramebuffer(); gl.bindFramebuffer(FB, f); gl.framebufferTexture2D(FB, gl.COLOR_ATTACHMENT0, T2, t, 0);
  let d;
  if (depth) { d = tex(11); gl.texStorage2D(T2, 1, gl.DEPTH_COMPONENT24, w, h); tpar(T2); gl.framebufferTexture2D(FB, gl.DEPTH_ATTACHMENT, T2, d, 0); }
  return { t, f, w, h, d };
}
// 1 x 1 target: average scene brightness, adapted over time (auto exposure)
const ae = target(1, 1); bind(12, ae.t);
// debug: the adapted average brightness and the scene colour at a pixel (linear, before exposure)
if (DEBUG) window.RAE = (x, y) => { const p = new Float32Array(8); gl.bindFramebuffer(FB, ae.f); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, p); gl.bindFramebuffer(FB, sc.f); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.FLOAT, p.subarray(4)); return [...p].map((v) => +v.toFixed(3)); };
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
  // dynamic lights: nearest 8 (priority first)
  for (let i = 0; i < dn; i++) { const a = dls[i]; a[8] = Math.hypot(a[0] - cam.x, a[1] - cam.y, a[2] - cam.z) - a[3] - a[7] * 1e3; }
  DL.fill(0);
  for (let i = 0; i < 8 && i < dn; i++) {
    let b = i;
    for (let j = i + 1; j < dn; j++) if (dls[j][8] < dls[b][8]) b = j;
    const a = dls[b]; dls[b] = dls[i]; dls[i] = a;
    for (let k = 0; k < 4; k++) DL[i * 4 + k] = a[k];
    for (let k = 0; k < 3; k++) DC[i * 3 + k] = a[4 + k];
  }
  dn = 0;
  // static light colours. Alarm: a slow pulse, a little dimmer and redder; the sector colours stay.
  const red = (c, f, k, d, o) => { for (let i = 0; i < 3; i++) d[o + i] = (c[i] + ([1, .1, .05][i] - c[i]) * al * .3) * f * (1 - al * .25 * (.5 + .5 * Math.sin(t * 2.5 + k * 1.7))); };
  L.lights.forEach((l, k) => {
    // flicker. Light data alpha: fan cookie.
    const o = (ML + k) * 4;
    red(l.col, l.f && Math.abs(Math.sin(Math.floor(t * 11) * 12.9898 + l.f) * 43758.5) % 1 < .32 ? .5 : 5, k, ld, o); ld[o + 3] = l.fan | 0;
    // volumetric shaft from the light down to the floor (sh: width)
    if (l.sh) part(l.x, l.y - .15, l.z, .3 * l.sh, ld[o] * .012, ld[o + 1] * .012, ld[o + 2] * .012, 0, l.x, F[(l.z | 0) * W + (l.x | 0)], l.z, 6);
  });
  red(th.l, 5, 0, LC, 0);
  gl.activeTexture(gl.TEXTURE4); gl.texImage2D(T2, 0, gl.RGBA32F, ML, 2, 0, gl.RGBA, gl.FLOAT, ld);
  // sun colour x strength, sky ambient (sky glow and a little of the sun)
  const su = th.sun || SUNC[Math.max(0, THEMES.indexOf(th))];
  for (let i = 0; i < 3; i++) { SC[i] = su[i] * SUNK; HS[i] = th.sky[i] * .06 + SC[i] * .022; FG[i] = th.fog[i]; }

  gl.bindFramebuffer(FB, ms.f); gl.viewport(0, 0, rw, rh);
  gl.clearColor(...th.fog, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.depthMask(true);
  GW[0] = L.sx; GW[1] = L.sz; GW[2] = cam.gt < 1.7 ? 2 + cam.gt * cam.gt * 50 : 1e4;
  for (let i = 0; i < 3; i++) RM[i] = th.l2[i] * .2;
  const MU = {
    uVP: VP, uCam: E, uSky: th.sky, uFog: FG, uLc: LC, uT: t, uDL: DL, uDC: DC, uGw: GW, uRm: RM, uNf: NF,
    uSun: SD, uSc: SC, uHs: HS, uSX: SX, uSp: sunP,
  };
  uni(pL, MU); gl.bindVertexArray(lvVao);
  // level blocks in the view (all of them while the level grows in: its geometry is displaced), front to back
  let nv = 0;
  for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) FP[r * 4 + k] = VP[k * 4 + 3] + (r & 1 ? -1 : 1) * VP[k * 4 + (r >> 1)];
  for (let b = 0; b < NB; b++) {
    if (!blk[b * 8 + 1]) continue;
    let ok = cam.gt < 1.7;
    for (let p = 0; p < 4 && !ok; p++) {
      const o = p * 4; let d = FP[o + 3];
      for (let k = 0; k < 3; k++) d += FP[o + k] * blk[b * 8 + (FP[o + k] > 0 ? 5 : 2) + k];
      if (d < 0) break;
      ok = p == 3;
    }
    if (ok) { vk[b] = bd2(b, cam.x, cam.y, cam.z); let i = nv++; for (; i && vk[vis[i - 1]] > vk[b]; i--) vis[i] = vis[i - 1]; vis[i] = b; }
  }
  for (let i = 0; i < nv; i++) drawBlk(vis[i]);
  uni(pI, MU); drawInst(0);
  // sky: only where nothing was drawn (depth test at the far plane)
  gl.depthMask(false); uni(pK, { uCam: E, uRx: [V[0] * tx, V[4] * tx, V[8] * tx], uRy: [V[1] * ty, V[5] * ty, V[9] * ty], uRz: [-V[2], -V[6], -V[10]], uT: t, uSky: th.sky, uFog: FG3, uSun: SD, uSc: SC, uHs: HS }); full(); gl.depthMask(true);
  // view model: own projection, in front of everything
  // The head lamp (slot 0) must not light the weapon: replace it with a key light above and left of the camera.
  DL.set([cam.x + V[1] * .5 - V[0] * .4 + V[2] * .2, cam.y + V[5] * .5 - V[4] * .4 + V[6] * .2, cam.z + V[9] * .5 - V[8] * .4 + V[10] * .2, 3]); DC.set([.5, .46, .42]);
  uni(pI, { uDL: DL, uDC: DC, uRm: [0, 0, 0], uVP: VP2, uNf: NV });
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
  // auto exposure: blend this frame's average brightness into the 1 x 1 target (adapts in about 1 s; the exposure
  // follows only the square root of the brightness change, so a door between a yard and a hall does not pump).
  // uE moves to another unit for this pass: the target cannot be read while it is drawn.
  gl.blendColor(0, 0, 0, 1 - Math.exp((lt - (lt = t)) * 1.)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
  uni(pB, { uE: 11 }); pass(sc, ae, 3); uni(pB, { uE: 12 });
  gl.disable(gl.BLEND); cf = 0;
  // composite. Grade: shadows towards the accent colour, highlights towards the light colour.
  const tn = (c, k) => { const l = c[0] * .3 + c[1] * .59 + c[2] * .11; return c.map((v) => 1 + (v / l - 1) * k); };
  gl.bindFramebuffer(FB, null); gl.viewport(0, 0, rw, rh);
  uni(pF, { uGs: tn(th.l2, .2), uGh: tn(th.l, .12), uW: [cam.warp, cam.hurt], uFl: cam.flash, uX: [t % 100, cam.exp * th.ex, cam.bloom] });
  full();
}
