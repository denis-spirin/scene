// WebGL2 context and small helpers.
export const cv = document.getElementById('c');
export const gl = cv.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
gl.getExtension('EXT_color_buffer_float');
const an = gl.getExtension('EXT_texture_filter_anisotropic');
const HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;precision highp sampler2DArrayShadow;precision highp sampler2DShadow;precision highp usampler2D;\n';

// Compiles a program. Returns an object: uniform name -> [location, type], and .p = program.
export function prog(vs, fs, def = '') {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const sh = gl.createShader(t);
    gl.shaderSource(sh, HEAD + def + s); gl.compileShader(sh);
    if (DEBUG && !gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) + '\n' + s.slice(0, 200));
    gl.attachShader(p, sh);
  }
  gl.linkProgram(p);
  if (DEBUG && !gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = { p };
  for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) {
    const a = gl.getActiveUniform(p, i), n = a.name.replace('[0]', '');
    u[n] = [gl.getUniformLocation(p, n), a.type];
  }
  return u;
}
// Selects program p and sets uniforms from an object (name: number or array). The uniform type picks the call.
export function uni(p, o) {
  gl.useProgram(p.p);
  for (const n in o) {
    if (!p[n]) continue;
    const [l, t] = p[n], v = o[n], k = { 5126: 1, 35664: 2, 35665: 3, 35666: 4 }[t];
    k ? gl['uniform' + k + 'fv'](l, k > 1 ? v : [v]) : t == 35676 ? gl.uniformMatrix4fv(l, false, v) : gl.uniform1i(l, v);
  }
}

// Texture with nearest/linear filter and clamp. target-agnostic parameter setup.
export function tpar(t, lin, rep, mip) {
  gl.texParameteri(t, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : lin ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(t, gl.TEXTURE_MAG_FILTER, lin ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(t, gl.TEXTURE_WRAP_S, rep ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.texParameteri(t, gl.TEXTURE_WRAP_T, rep ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  if (mip && an) gl.texParameterf(t, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
}
