// Composite: chromatic aberration, bloom, vignette, flash, tone map, grain
uniform sampler2D uS, uB;
uniform vec4 uFl;
uniform vec3 uX; // time, exposure, bloom gain
in vec2 vU;
out vec4 o;
void main() {
  vec2 d = vU - .5;
  float r2 = dot(d, d);
  vec2 k = d * r2 * .018;
  vec3 c = vec3(texture(uS, vU + k).r, texture(uS, vU).g, texture(uS, vU - k).b);
  c += texture(uB, vU).rgb * uX.z;
  c *= uX.y * (1. - r2 * 1.15);
  c = mix(c, uFl.rgb, uFl.a * (.35 + r2 * 2.6));
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  c = pow(max(c, 0.), vec3(.4545));
  c += (fract(sin(dot(gl_FragCoord.xy + uX.x * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5) * .028;
  o = vec4(c, 1);
}
