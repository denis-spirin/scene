// Particles. Mode 0: billboard, 1: decal on a surface (aB = normal), 2: beam from aA to aB, 3: shell (billboard with a bright rim),
// 4: ring on a surface (aB = normal), 5: noise puff (billboard, aB.x erosion, aB.y seed), 6: light shaft (cone from aA down to aB)
layout(location=0) in vec4 aA; // position, size
layout(location=1) in vec4 aC; // premultiplied colour, alpha (0 = additive)
layout(location=2) in vec4 aB; // xyz, mode
uniform mat4 uVP;
uniform vec3 uCam, uR, uU;
out vec2 vU;
out vec4 vC;
flat out vec4 vX; // aB.xy, size, mode
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  float m = aB.w, t = c.y * .5 + .5;
  bool s = m == 1. || m == 4.;
  vec3 p = aA.xyz + (uR * c.x + uU * c.y) * aA.w, n = aB.xyz;
  if (s) {
    vec3 e = normalize(cross(n, abs(n.y) > .9 ? vec3(1, 0, 0) : vec3(0, 1, 0)));
    p = aA.xyz + n * .012 + (e * c.x + cross(n, e) * c.y) * aA.w;
  } else if (m == 2. || m == 6.)
    p = mix(aA.xyz, n, t) + normalize(cross(n - aA.xyz, uCam - aA.xyz)) * c.x * aA.w * (m > 5. ? 1. + t * 2.5 : 1.);
  gl_Position = uVP * vec4(p, 1.);
  // billboards and shafts fade out very near the camera, shells when the camera comes near them or into them
  vU = c; vX = vec4(aB.xy, aA.w, m); vC = aC * (s || m == 2. ? 1. : m == 3. ? smoothstep(aA.w * .8, aA.w * 1.6, gl_Position.w) : smoothstep(.3, m > 5. ? 2. : .9, gl_Position.w));
}
