uniform sampler2D uD;
uniform vec2 uRes;
uniform float uT;
in vec2 vU;
in vec4 vC;
flat in vec4 vX;
out vec4 o;
void main() {
  float m = vX.w, r = dot(vU, vU), a = max(1. - r, 0.), s = 1.;
  a *= a;
  if (m == 2.) a = (1. - vU.x * vU.x) * (1. - vU.x * vU.x);
  // shell: thin bright rim, faint inside
  if (m == 3.) a = smoothstep(1., .9, r) * (.1 + r * r * r);
  // ring: bright edge, faint disc
  if (m == 4.) a = smoothstep(1., .93, r) * (.12 + smoothstep(.55, .93, r));
  // puff: noise eroded ball, lit from above, hot core when additive
  if (m == 5.) {
    float d = max(1. - sqrt(r), 0.) * 1.3 + fb(vU * 1.4 + vX.y * 17. + vec2(0, uT * .3)) - .75 - vX.x * 1.6;
    a = smoothstep(0., .12, d); s = .3 + d * 2. + vU.y * .3;
  }
  // shaft: path length through a cone, fades towards the floor, dust motes
  if (m == 6.) {
    vec2 g = vec2(vU.x * 8., vU.y * 30. - uT * .5), i = floor(g);
    a = (1. - vU.x * vU.x) * smoothstep(-1., -.8, vU.y) * (1.2 - vU.y * .6)
      * (.7 + step(.92, hs(i + vX.x)) * smoothstep(.2, .05, length(fract(g) - .3 - .4 * vec2(hs(i + .3), hs(i + .6)))) * 2.);
  }
  // billboards fade out where they go into the scene
  if (m != 1. && m != 2. && m != 4.) a *= sqrt(clamp((lz(texture(uD, gl_FragCoord.xy * uRes).r) - lz(gl_FragCoord.z)) / (.3 + vX.z), 0., 1.));
  o = vC * a;
  o.rgb *= s * (1. + vec3(0, .4, .8) * s * s * float(m == 5. && vC.a == 0.));
}
