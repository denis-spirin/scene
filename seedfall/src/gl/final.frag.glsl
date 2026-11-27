// Composite: warp blur, auto exposure, AO + reflections (half resolution), bloom, vignette, flash, low-health pulse, tone map, split-tone grade, grain
uniform sampler2D uS, uB, uH, uE;
uniform vec4 uFl;
uniform vec3 uX; // time, exposure, bloom gain
uniform vec3 uGs, uGh; // grade: tint of the shadows and of the highlights
uniform vec2 uW; // warp 0..1, hurt 0..1
in vec2 vU;
out vec4 o;
void main() {
  vec2 d = vU - .5;
  float r2 = dot(d, d);
  // warp: radial blur towards the centre
  vec3 c = vec3(0);
  int n = uW.x > 0. ? 12 : 1;
  for (int i = 0; i < n; i++) {
    vec2 u = .5 + d * (1. - float(i) * uW.x * smoothstep(.02, .2, r2) * .012);
    c += texture(uS, u).rgb;
  }
  c /= float(n);
  vec4 a = texture(uH, vU);
  c = c * a.a + a.rgb + texture(uB, vU).rgb * uX.z;
  // exposure: theme value times auto exposure from the average brightness (unit 12), in limits
  c *= uX.y * ae(uE) * (1. - r2 * 1.15);
  // flash (pickups, damage): a light additive glow at the edges, the image stays readable
  c += uFl.rgb * uFl.a * smoothstep(.06, .5, r2) * .6;
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  c = pow(max(c, 0.), vec3(.4545));
  float l = dot(c, vec3(.3, .59, .11));
  c *= mix(uGs, uGh, smoothstep(.05, .7, l));
  // low health: less colour, red pulse at the edges
  c = mix(c, vec3(l), uW.y * .45) + vec3(.5, 0, .02) * uW.y * smoothstep(.1, .5, r2) * (.6 + .4 * sin(uX.x * 7.));
  c += (fract(sin(dot(gl_FragCoord.xy + uX.x * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5) * .028;
  o = vec4(c, 1);
}
