uniform sampler2D uD;
uniform vec2 uRes;
in vec2 vU;
in vec4 vC;
flat in float vM;
out vec4 o;
void main() {
  float a = vM < 1.5 || vM > 2.5 ? max(1. - dot(vU, vU), 0.) : 1. - vU.x * vU.x;
  if (vM == 4.) a *= dot(vU, vU) * 2.;
  // billboards fade out where they go into the scene
  if (vM < .5) a *= sqrt(clamp((20. / (200.05 - (texture(uD, gl_FragCoord.xy * uRes).r * 2. - 1.) * 199.95) - 20. / (200.05 - (gl_FragCoord.z * 2. - 1.) * 199.95)) * 3., 0., 1.));
  o = vC * a * a;
}
