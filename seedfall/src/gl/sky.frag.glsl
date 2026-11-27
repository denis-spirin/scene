// Megashaft backdrop, drawn at the far plane where no geometry is: the inside of a vast vertical shaft.
// Far wall with decks and rows of small lights, huge ribs and rings nearer, glow of the core far below,
// haze lit by the sun, and the sun itself: a white-hot core inside a dark ring of aperture blades, with a soft halo.
// H (defined by render.js): the centre of the level grid.
uniform vec3 uCam, uRx, uRy, uRz, uSky, uFog, uSun, uSc, uHs;
uniform float uT;
in vec2 vU;
out vec4 o;
vec3 D;
// ray hit on a vertical cylinder of radius r around the level centre: arc length, height, distance
vec3 cyl(float r) {
  vec2 p = uCam.xz - H, d = D.xz;
  float a = max(dot(d, d), 1e-5), b = dot(p, d), t = (sqrt(max(b * b - a * (dot(p, p) - r * r), 0.)) - b) / a;
  p += d * t;
  return vec3(atan(p.y, p.x) * r, uCam.y + D.y * t, t * sqrt(1. + D.y * D.y / a));
}
void main() {
  D = normalize(uRz + uRx * (vU.x * 2. - 1.) + uRy * (vU.y * 2. - 1.));
  float y = D.y, pa = length(fwidth(D));
  vec3 h = air(D, uFog, uSky, uSun, uSc, uHs), c = h;
  // far wall: panels, decks every 14 m with rows of small lights
  vec3 w = cyl(260.);
  vec2 g = w.xy / vec2(4, 14), q = fract(g), i = floor(g);
  float px = w.z * pa + .02, f = exp(-w.z * .0025);
  c = mix(c, h * (.3 + .4 * hs(floor(g * vec2(.1, .5)))) * smoothstep(.0, .1 + px / 14., q.y) + uSky * .15 * smoothstep(.06 + px / 14., .0, abs(q.y - .12)), f);
  c += mix(uSky, vec3(1), hs(i + .5)) * step(.7, hs(i)) * hs(i + .9) * smoothstep(.4 + px, 0., length((q - vec2(.5, .17)) * vec2(4, 14))) * min(6., 1.2 / px) * f;
  // ribs and rings of the structure, nearer
  w = cyl(95.);
  g = abs(fract(w.xy / vec2(33.1, 38.)) - .5) * vec2(33.1, 38.);
  px = w.z * pa;
  float s = max(smoothstep(2. + px, 2., g.x), smoothstep(.9 + px, .9, g.y));
  c = mix(c, mix(h, uFog * .6 + uSky * .1 * smoothstep(2., 0., g.x), exp(-w.z * .002)), s);
  // the sun: core, ring of 12 blades (dark against the halo), halo
  vec3 e1 = normalize(cross(uSun, vec3(0, 1, 0))), e2 = cross(e1, uSun);
  float a = acos(clamp(dot(D, uSun), -1., 1.)), b = abs(fract(atan(dot(D, e2), dot(D, e1)) * 1.91) - .5);
  c += uSc * (.25 * exp(-a * 22.) + .04 * exp(-a * 5.));
  c *= 1. - .9 * smoothstep(.055, .058 + pa, a) * smoothstep(.085 + pa, .082, a) * smoothstep(.05, .1, b);
  c += uSc * smoothstep(.04 + pa, .04, a) * (1.5 + 2.5 * smoothstep(.04, 0., a));
  o = vec4(c, 1);
}
