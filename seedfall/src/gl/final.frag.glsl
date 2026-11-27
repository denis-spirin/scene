// Composite: chromatic aberration, bloom, vignette, flash, tone map, grain
uniform sampler2D uS, uB, uD;
uniform vec4 uFl;
uniform vec3 uX; // time, exposure, bloom gain
uniform vec3 uCam, uRx, uRy, uRz; // camera position and ray basis
uniform vec4 uAL[8]; // lights for the glow in the air: position, radius
uniform vec3 uAC[8];
uniform vec2 uTn; // tan of half the field of view (x, y)
in vec2 vU;
out vec4 o;
// view-space position from the depth buffer
vec3 vp(vec2 u) { return vec3((u * 2. - 1.) * uTn, -1.) * 20. / (200.05 - (texture(uD, u).r * 2. - 1.) * 199.95); }
void main() {
  vec2 d = vU - .5;
  float r2 = dot(d, d);
  vec2 k = d * r2 * .018;
  vec3 c = vec3(texture(uS, vU + k).r, texture(uS, vU).g, texture(uS, vU - k).b);
  // ambient occlusion from the depth buffer
  vec3 p = vp(vU), n = normalize(cross(dFdx(p), dFdy(p)));
  float ao = 0., rn = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) * 6.283;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 2.4 + rn, r = (float(i) + .5) / 8.;
    vec3 q = vp(vU + vec2(cos(a), sin(a)) * r * .45 / (-p.z * uTn)) - p;
    float l = length(q);
    ao += max(dot(n, q) / l - .12, 0.) * smoothstep(1.3, .3, l);
  }
  c *= max(1. - ao * .26, 0.);
  c += texture(uB, vU).rgb * uX.z;
  // light scattered by the air between the camera and the surface (analytic integral, no shadow)
  vec3 D = normalize(uRz + uRx * (vU.x * 2. - 1.) + uRy * (vU.y * 2. - 1.));
  float T = min(-p.z / dot(D, uRz), 70.);
  for (int i = 0; i < 8; i++) if (uAL[i].w > 0.) {
    vec3 q = uAL[i].xyz - uCam;
    float tp = dot(q, D), h = sqrt(max(dot(q, q) - tp * tp, .02)), w = max(1. - h * h / (uAL[i].w * uAL[i].w), 0.);
    c += uAC[i] * w * w * (atan((T - tp) / h) + atan(tp / h)) / h * .011;
  }
  c *= uX.y * (1. - r2 * 1.15);
  c = mix(c, uFl.rgb, uFl.a * (.35 + r2 * 2.6));
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  c = pow(max(c, 0.), vec3(.4545));
  c += (fract(sin(dot(gl_FragCoord.xy + uX.x * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5) * .028;
  o = vec4(c, 1);
}
