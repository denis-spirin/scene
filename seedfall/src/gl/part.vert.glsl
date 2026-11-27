// Particles. Mode 0: billboard, 1: decal on a surface (aB = normal), 2: beam from aA to aB.
layout(location=0) in vec4 aA; // position, size
layout(location=1) in vec4 aC; // premultiplied colour, alpha (0 = additive)
layout(location=2) in vec4 aB; // xyz, mode
uniform mat4 uVP;
uniform vec3 uCam, uR, uU;
out vec2 vU;
out vec4 vC;
flat out float vM;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vec3 p;
  if (aB.w < .5 || aB.w > 4.5 || aB.w == 3.) p = aA.xyz + (uR * c.x + uU * c.y) * aA.w;
  else if (aB.w < 1.5 || aB.w == 4.) {
    vec3 n = aB.xyz, t = normalize(cross(n, abs(n.y) > .9 ? vec3(1, 0, 0) : vec3(0, 1, 0)));
    p = aA.xyz + n * .012 + (t * c.x + cross(n, t) * c.y) * aA.w;
  } else {
    vec3 d = aB.xyz - aA.xyz;
    p = mix(aA.xyz, aB.xyz, c.y * .5 + .5) + normalize(cross(d, uCam - aA.xyz)) * c.x * aA.w;
  }
  gl_Position = uVP * vec4(p, 1.);
  // billboards fade out very near the camera
  vU = c; vM = aB.w; vC = aC * (aB.w < .5 ? smoothstep(.3, .9, gl_Position.w) : 1.);
}
