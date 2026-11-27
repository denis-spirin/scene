// Main fragment shader: procedural materials, shadowed static lights from a light grid, dynamic lights, fog.
uniform vec3 uCam, uAmb;
uniform vec4 uFog;
uniform float uT;
uniform sampler2DArray uA, uNm;
uniform sampler2DArrayShadow uSh;
uniform usampler2D uLG;
uniform sampler2D uLD;
uniform vec4 uDL[8];
uniform vec3 uDC[8];
in vec3 vP, vN, vO, vQ;
in vec4 vC, vE;
out vec4 o;
vec3 N, V, dif, F0;
float gls;

vec3 lit(vec3 L, float r) {
  float d2 = dot(L, L), w = max(1. - d2 / (r * r), 0.);
  vec3 l = L * inversesqrt(d2);
  float nl = max(dot(N, l), 0.);
  vec3 h = normalize(l + V);
  return w * w / (1. + d2 * .12) * nl * (dif + F0 * (gls + 8.) * .04 * pow(max(dot(N, h), 0.), gls));
}

// Cube shadow lookup in a 3x2 atlas layer. L = fragment - light.
float shd(vec3 L, float ly) {
  vec3 a = abs(L);
  float m = max(a.x, max(a.y, a.z)), f;
  vec2 uv;
  if (m == a.x) { uv = L.zy; f = L.x < 0. ? 1. : 0.; }
  else if (m == a.y) { uv = L.xz; f = L.y < 0. ? 3. : 2.; }
  else { uv = L.xy; f = L.z < 0. ? 5. : 4.; }
  uv = clamp(uv / m / 1.04 * .5 + .5, .007, .993);
  uv = (uv + vec2(mod(f, 3.), floor(f / 3.))) / vec2(3, 2);
  float z = (1.005013 - .200501 / m) * .5 + .5;
  vec2 e = vec2(.8 / 576., .8 / 384.);
  return (texture(uSh, vec4(uv + e, ly, z)) + texture(uSh, vec4(uv - e, ly, z))
    + texture(uSh, vec4(uv + e * vec2(1, -1), ly, z)) + texture(uSh, vec4(uv - e * vec2(1, -1), ly, z))) * .25;
}

void main() {
  vec3 G = normalize(vN);
  vec3 q = abs(vQ);
  vec2 uv = q.y > q.x && q.y > q.z ? vO.xz : q.x > q.z ? vO.zy : vO.xy;
  float m = vC.a;
  if (m == 14.) uv += sin(uv.yx * 9. + uT * .7) * .03;
  vec4 a = texture(uA, vec3(uv, m)), n = texture(uNm, vec3(uv, m));
  vec3 alb = a.rgb * a.rgb * vC.rgb;
  // tangent frame from derivatives
  vec3 d1 = dFdx(vP), d2 = dFdy(vP);
  vec2 u1 = dFdx(uv), u2 = dFdy(uv);
  vec3 t1 = cross(d2, G), t2 = cross(G, d1);
  vec3 T = t1 * u1.x + t2 * u2.x, B = t1 * u1.y + t2 * u2.y;
  float im = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-12);
  vec2 nn = n.xy * 2. - 1.;
  N = normalize((T * nn.x + B * nn.y) * im + G * sqrt(max(1. - dot(nn, nn), 0.)));
  V = normalize(uCam - vP);
  float ro = a.a, mt = n.a, ao = vE.z;
  gls = exp2(9. * (1. - ro) + 1.);
  F0 = mix(vec3(.04), alb, mt);
  dif = alb * (1. - mt * .85);
  // ambient: hemisphere + a fake reflection for metals
  vec3 c = uAmb * ao * (dif * (.55 + .45 * N.y) + F0 * (.6 + .5 * reflect(-V, N).y) * (1.2 - ro));
  // static lights of this cell
  float dao = .5 + .5 * ao;
  ivec2 cell = clamp(ivec2(floor(vP.xz + G.xz * .1)), ivec2(0), ivec2(95));
  for (int k = 0; k < 2; k++) {
    uvec4 ids = texelFetch(uLG, ivec2(cell.x * 2 + k, cell.y), 0);
    for (int j = 0; j < 4; j++) {
      uint id = ids[j];
      if (id == 255u) break;
      vec4 lp = texelFetch(uLD, ivec2(id, 0), 0), lc = texelFetch(uLD, ivec2(id, 1), 0);
      vec3 L = lp.xyz - vP;
      float d = length(L);
      if (d > lp.w) continue;
      float fl = lc.a > 0. ? (fract(sin(floor(uT * 11.) * 12.9898 + lc.a) * 43758.5) > .32 ? 1. : .12) : 1.;
      vec3 e = lit(L, lp.w);
      if (e.r + e.g + e.b > 0.) c += lc.rgb * fl * dao * e * shd(-L + G * (.03 + .015 * d), float(id));
    }
  }
  // dynamic lights, no shadow
  for (int i = 0; i < 8; i++) if (uDL[i].w > 0.) c += uDC[i] * lit(uDL[i].xyz - vP, uDL[i].w) * dao;
  // emission
  c += alb * n.b * vE.x * 9. + vC.rgb * vE.w;
  c = mix(uFog.rgb, c, exp(-length(uCam - vP) * uFog.a));
  o = vec4(c, 1);
}
