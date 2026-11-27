// Main fragment shader: procedural materials, shadowed static lights from a light grid, sun with a baked shadow map in and
// near open-sky cells, sky ambient, dynamic lights, fog with aerial perspective outdoors.
uniform vec3 uCam, uLc, uRm, uSky; // uRm: rim light colour (instances), uSky: glow of the megashaft
uniform vec3 uSun, uSc, uHs; // direction to the sun, sun colour x strength, sky ambient colour
uniform vec4 uFog;
uniform vec2 uNf; // instances: fade out between these distances to the camera (0 for the view model)
uniform float uT, uSp; // uSp: penumbra radius in texels for each unit of shadow map depth
uniform mat4 uSX; // world -> sun shadow map coordinates (0..1)
uniform sampler2DArray uA, uNm;
uniform sampler2DArrayShadow uSh;
uniform sampler2DShadow uSS;
uniform usampler2D uLG;
uniform sampler2D uLD, uSD, uSM; // uSD: raw depth of the sun map, uSM: r sun gate, g sky weight, b ceiling (for each cell)
uniform vec4 uDL[8];
uniform vec3 uDC[8];
in vec3 vP, vN, vO, vQ;
in vec4 vC, vE;
in float vG;
out vec4 o;
vec3 N, V, dif, F0;
float gls;

// diffuse + specular response to a light from direction l
vec3 brdf(vec3 l) { return max(dot(N, l), 0.) * (dif + F0 * (gls + 8.) * .04 * pow(max(dot(N, normalize(l + V)), 0.), gls)); }
vec3 lit(vec3 L, float r) {
  float d2 = dot(L, L), w = max(1. - d2 / (r * r), 0.);
  return w * w / (1. + d2 * .12) * brdf(L * inversesqrt(d2));
}

// Sun shadow at p: 5 taps find the blockers (none: fully lit), their distance sets the penumbra (contact hardening),
// then 4 x 4 bilinear shadow taps.
float sun(vec3 p) {
  vec3 s = (uSX * vec4(p, 1)).xyz;
  vec2 tx = 1. / vec2(textureSize(uSS, 0));
  float b = 0., n = 0.;
  for (int i = 0; i < 5; i++) {
    float d = texture(uSD, s.xy + (i < 4 ? vec2(i & 1, i >> 1) * 6. - 3. : vec2(0)) * tx).r;
    if (d < s.z) { b += d; n++; }
  }
  if (n < 1.) return 1.;
  float r = clamp((s.z - b / n) * uSp, .6, 2.), l = 0.;
  for (int i = 0; i < 16; i++) l += texture(uSS, vec3(s.xy + (vec2(i & 3, i >> 2) - 1.5) * r * tx, s.z));
  return l / 16.;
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
#ifdef I
  // instances very near the camera (not the view model) dissolve in a 4 x 4 ordered dither instead of filling the screen
  ivec2 bq = ivec2(gl_FragCoord.xy) & 3;
  int ba = bq.x ^ bq.y;
  if (smoothstep(uNf.x, uNf.y, length(vP - uCam)) < (float((ba & 1) << 3 | (bq.y & 1) << 2 | ba & 2 | bq.y >> 1) + .5) / 16.) discard;
#endif
  vec3 G = normalize(vN);
  vec3 q = abs(vQ);
  // side faces read left to right from outside on all four sides (no mirrored copy on the opposite face)
  vec2 uv = q.y > q.x && q.y > q.z ? vO.xz : q.x > q.z ? vec2(-vO.z * sign(vQ.x), vO.y) : vec2(vO.x * sign(vQ.z), vO.y);
  // material + 32: upper wall of an open-sky cell (mesh.js); its ao value is 1 at the bottom of the band, 0 at the top
  float m = floor(vC.a + .5), sk = step(31., m), ao = mix(vE.z, 1., sk);
  m -= sk * 32.;
  if (m == 14. || m == 25.) uv += sin(uv.yx * 9. + uT * .7) * .03;
  vec4 a = texture(uA, vec3(uv, m)), n = texture(uNm, vec3(uv, m));
  // large-scale variation in world space against visible tiling, grime where the ambient occlusion is low
  float mv = vn(uv * .31) * .65 + vn(uv * 1.7) * .35, gr = smoothstep(.8, .3, ao + mv * .5 - .25);
  vec3 alb = a.rgb * a.rgb * vC.rgb * (.72 + .56 * mv) * (1. - gr * vec3(.25, .32, .4));
  // tangent frame from derivatives
  vec3 d1 = dFdx(vP), d2 = dFdy(vP);
  vec2 u1 = dFdx(uv), u2 = dFdy(uv);
  vec3 t1 = cross(d2, G), t2 = cross(G, d1);
  vec3 T = t1 * u1.x + t2 * u2.x, B = t1 * u1.y + t2 * u2.y;
  float im = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-12);
  vec2 nn = n.xy * 2. - 1.;
  N = normalize((T * nn.x + B * nn.y) * im + G * sqrt(max(1. - dot(nn, nn), 0.)));
  V = normalize(uCam - vP);
  float ro = mix(a.a, 1., gr * .6), mt = n.a;
  gls = exp2(9. * (1. - ro) + 1.);
  F0 = mix(vec3(.04), alb, mt);
  dif = alb * (1. - mt * .85);
  // ambient (from the fog colour): hemisphere + a fake reflection for metals
  float ry = reflect(-V, N).y;
  vec3 c = (uFog.rgb * .6 + .03) * ao * (dif * (.55 + .45 * N.y) + F0 * (.6 + .5 * ry) * (1.2 - ro));
  // static lights of this cell
  float dao = .5 + .5 * ao;
  ivec2 cell = clamp(ivec2(floor(vP.xz + G.xz * .1)), ivec2(0), textureSize(uLG, 0).yy - 1);
  // open sky: hemisphere ambient (sky from above, warm bounce from below) and the sun
  // (metals: a part of the albedo answers the sun as diffuse, and the sky reflection is weaker in shadow, so that shadows
  // read on metal floors)
  vec4 sg = texelFetch(uSM, cell, 0);
  float ab = step(sg.b, vP.y + G.y * .05), sa = max(texture(uSM, (vP.xz + G.xz * .5) / vec2(textureSize(uSM, 0))).g, ab), sv = 0.;
  if (sg.r + ab > 0. && dot(G, uSun) > -.05) {
    sv = sun(vP + G * .05 + uSun * .03);
    c += uSc * dao * sv * (brdf(uSun) + alb * mt * .3 * max(dot(N, uSun), 0.));
  }
  c += sa * ao * (dif * (uHs * (.6 + .4 * N.y) + uSc * .05 * (.5 - .5 * N.y)) + F0 * uHs * (.7 + .5 * ry) * (1.2 - ro) * (.4 + .6 * sv));
  for (int k = 0; k < 2; k++) {
    uvec4 ids = texelFetch(uLG, ivec2(cell.x * 2 + k, cell.y), 0);
    for (int j = 0; j < 4; j++) {
      uint id = ids[j];
      if (id == 255u) break;
      vec4 lp = texelFetch(uLD, ivec2(id, 0), 0), lc = texelFetch(uLD, ivec2(id, 1), 0);
      vec3 L = lp.xyz - vP;
      float d = length(L);
      if (d > lp.w) continue;
      vec3 e = lit(L, lp.w);
      // fan: rotating blade shadows around the vertical axis of the light
      if (lc.a > 0.) e *= .2 + .8 * smoothstep(-.3, .3, sin(atan(L.z, L.x) * 4. + uT * 3.));
      if (e.r + e.g + e.b > 0.) c += lc.rgb * dao * e * shd(-L + G * (.03 + .015 * d), float(id));
    }
  }
  c *= vG;
  // dynamic lights, no shadow
  for (int i = 0; i < 8; i++) if (uDL[i].w > 0.) c += uDC[i] * lit(uDL[i].xyz - vP, uDL[i].w) * dao;
  // emission; lava, signs and screens pulse slowly; glow at the front of the grow-in wave
  c += (m == 8. || m == 11. ? uLc * .45 : alb * 5.) * n.b * vE.x * (m == 25. || m == 27. || m == 18. ? .75 + .25 * sin(uT * 2. + dot(vP, vec3(1.3, .4, .9))) : 1.)
    + vC.rgb * vE.w
    // upper walls under the open sky: rows of small deck lights every 3.3 m
    + uLc * sk * step(.96, fract(uv.y * .6)) * step(.75, fract(uv.x * 2.)) * .5;
  // rising geometry: thin glowing lines of the cell grid in the accent colour, only near the wave front
  vec2 gq = abs(fract(uv * 2.) - .5);
  c += uRm * 16. * vG * (1. - vG) * smoothstep(.5 - min(fwidth(uv.x + uv.y) * 3., .06), .5, max(gq.x, gq.y));
#ifdef I
  c += uRm * pow(1. - max(dot(N, V), 0.), 4.) * 2.;
#endif
  // fog: dark indoors; outdoors (and seen through openings) thinner, in the colour of the lit haze of the shaft (aerial
  // perspective). Upper walls under the open sky fade into that haze with height.
  float fd = length(vP - uCam), fo = max(sa, sk);
  c = mix(mix(uFog.rgb, air((vP - uCam) / fd, uFog.rgb, uSky, uSun, uSc, uHs), fo), c,
    exp(-fd * uFog.a * (1. - fo * .45)) * (1. - sk * .8 * smoothstep(0., 1., 1. - vE.z)));
  o = vec4(c, 1);
}
