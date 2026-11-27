// Half resolution: ambient occlusion (a) and floor reflection (rgb) from the depth buffer, with a fixed 4x4 pattern
// of sample rotations. With "#define B": depth-aware 4x4 blur of that result, which removes the pattern.
uniform sampler2D uD;
#ifdef B
uniform sampler2D uH;
#else
uniform sampler2D uS;
uniform vec2 uTn, uPx; // tan of half the field of view (x, y), size of a full resolution pixel
uniform vec3 uUp; // world up in view space
#endif
out vec4 o;
#ifndef B
// view-space position at full resolution texture coordinate u
vec3 vp(vec2 u) { return vec3((u * 2. - 1.) * uTn, -1.) * lz(texture(uD, u).r); }
#endif
void main() {
  ivec2 f = ivec2(gl_FragCoord.xy);
  float z = lz(texelFetch(uD, f * 2, 0).r);
#ifdef B
  vec4 s = vec4(0);
  float w = 0.;
  for (int i = 0; i < 16; i++) {
    ivec2 g = clamp(f + ivec2(i & 3, i >> 2) - 2, ivec2(0), textureSize(uH, 0) - 1);
    float k = exp(-abs(lz(texelFetch(uD, g * 2, 0).r) - z) * 25. / z);
    s += texelFetch(uH, g, 0) * k; w += k;
  }
  o = s / w;
#else
  vec2 u = (vec2(f * 2) + .5) * uPx;
  vec3 p = vp(u), n = normalize(cross(dFdx(p), dFdy(p))), c = vec3(0);
  float j = float((f.x & 3) * 4 + (f.y & 3)) / 16., ao = 0., rn = j * 6.283;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 2.4 + rn, r = (float(i) + fract(j * 5.)) / 8.;
    vec3 q = vp(u + vec2(cos(a), sin(a)) * r * .45 / (-p.z * uTn)) - p;
    float l = length(q);
    ao += max(dot(n, q) / l - .12, 0.) * smoothstep(1.3, .3, l);
  }
  // reflections on floors: march the mirrored view ray through the depth buffer, fade weak hits smoothly
  if (dot(n, uUp) > .9 && z > .4 && z < 150.) {
    vec3 I = normalize(p), R = reflect(I, uUp), q = p;
    float st = .1 + j * .06;
    for (int i = 0; i < 14; i++) {
      q += R * st; st *= 1.35;
      vec2 v = q.xy / -q.z / uTn * .5 + .5, e = abs(v * 2. - 1.);
      if (max(e.x, e.y) > 1. || q.z > -.1) break;
      float sd = texture(uD, v).r, dz = -lz(sd) - q.z;
      if (sd < .08) break; // the view model
      if (dz > 0.) {
        c = min(texture(uS, v).rgb, 2.) * (.03 + .4 * pow(1. - max(dot(-I, uUp), 0.), 3.)) * (1. - pow(max(e.x, e.y), 6.))
          * clamp(2. - dz / (.6 + st), 0., 1.);
        break;
      }
    }
  }
  o = vec4(c, max(1. - ao * .26, 0.));
#endif
}
