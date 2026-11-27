// Procedural material generator. One draw for each material layer.
// Output A: albedo (sqrt-encoded) + roughness. Output N: normal xy, emission mask, metalness.
uniform int uM;
in vec2 vU;
layout(location=0) out vec4 oA;
layout(location=1) out vec4 oN;
vec3 c, R;
float h, r, e, mt, n, n2, m, g, s;
#define S smoothstep

float h1(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y); }
// tileable value noise, period w (cells)
float vn(vec2 p, vec2 w) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h1(mod(i, w)), h1(mod(i + vec2(1, 0), w)), f.x), mix(h1(mod(i + vec2(0, 1), w)), h1(mod(i + 1., w)), f.x), f.y);
}
float fbm(vec2 u, vec2 w) { float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a * vn(u * w + 17. * float(i), w); w *= 2.; a *= .5; } return s; }
// tileable voronoi: distance to nearest, edge measure, cell id
vec3 vor(vec2 u, float w) {
  vec2 p = u * w, i = floor(p), f = fract(p); float d1 = 9., d2 = 9., id = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), q = mod(i + g, w);
    float d = length(g + vec2(h1(q), h1(q + 71.3)) * .8 + .1 - f);
    if (d < d1) { d2 = d1; d1 = d; id = h1(q + 13.7); } else if (d < d2) d2 = d;
  }
  return vec3(d1, d2 - d1, id);
}
// tiles: n = count, off = row offset. Returns distance to the tile edge (uv units), id, local uv
vec4 til(vec2 u, vec2 n, float off) {
  vec2 p = u * n; p.x += off * floor(p.y);
  vec2 i = floor(p), f = fract(p), d = min(f, 1. - f) / n;
  return vec4(min(d.x, d.y), h1(mod(i, n) + 3.1), f);
}
float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
// dome profile, 1 at d = 0, 0 at d >= 1
float dm(float d) { return sqrt(max(1. - d * d, 0.)); }
// worn paint of colour p over bare steel: chips (more where k is high) and fine scratches
void pnt(vec2 u, vec3 p, float k) {
  float w = max(S(.72, .75, n2 + m * .1 + k), S(.03, .0, abs(vn(u * vec2(6, 96), vec2(6, 96)) - .5)) * S(.6, .72, n));
  c = mix(p * (.8 + .4 * n), vec3(.4, .39, .38) * (.7 + .5 * g), w);
  r = mix(.4 + n2 * .3, .25, w); mt = w; h -= w * .0012;
}

void M(vec2 u) {
  n = fbm(u, vec2(4)); n2 = fbm(u + .37, vec2(16)); m = vn(u * 64., vec2(64)); g = vn(u * 256., vec2(256));
  s = vn(u * vec2(20, 2), vec2(20, 2)) * .7 + vn(u * vec2(60, 4), vec2(60, 4)) * .3;
  R = mix(vec3(.04, .02, .01), vec3(.13, .065, .03), S(.3, .7, n2 * .6 + m * .25 + g * .15));
  c = vec3(1); h = 0.; r = .7; e = 0.; mt = 0.;
  vec4 t; vec3 v; vec2 f, p, q; float a, b, d, k;
  switch (uM) {
  case 0: // concrete: formwork panels with tie holes
    t = til(u, vec2(2, 4), .5); f = fract(u * 4.) - .5; d = length(f);
    a = S(.02 - f.y * .1, .0, abs(f.x + (s - .5) * .03)) * S(-.5, .0, f.y) * step(f.y, 0.) * h1(floor(u * 4.) + .5);
    b = S(.8, .9, vn(u * 128., vec2(128))) * S(.45, .65, n2); k = S(.05, .035, d); d = S(.085, .07, d) - k;
    c = vec3(.14, .145, .15) * (.85 + .3 * t.y) * (.7 + .6 * n) * (.8 + .4 * n2) * (.92 + .16 * g) * (1. - S(.55, .8, s) * .25) * (1. - a * .4) * (1. - b * .5) * (1. - k * .7) * (1. + d * .15) * (1. - S(.003, .0, t.x) * .3);
    h = n * .01 + n2 * .004 + g * .0005 + t.y * .0015 + S(.003, .0, t.x) * .001 - b * .002 - k * .008 + d * .0005;
    r = .9 - S(.55, .8, s) * .2 - d * .2;
    break;
  case 1: // brick
    t = til(u, vec2(8, 24), .5); k = fract(t.y * 7.);
    a = S(.003, .006, t.x + (n2 - .5) * .008 + (m - .5) * .004);
    c = mix(vec3(.09, .085, .075) * (.6 + .8 * g), mix(vec3(.15, .055, .035), vec3(.25, .11, .06), t.y) * (.6 + .7 * k) * (.75 + .5 * n2) * (.9 + .2 * g), a);
    c *= (.8 + .4 * n) * (1. - S(.6, .85, s) * .4);
    h = a * (.006 + n2 * .004 + m * .0015 + t.y * .001) + g * .0015; r = .92 - a * .1 * k;
    break;
  case 2: // metal wall panel
    t = til(u, vec2(2, 2), 0.); f = t.zw; p = fract(f * 10.) - .5;
    a = dm(length(p) * 6.) * step(t.x, .05); b = box(f - .5, vec2(.34));
    d = S(.0, .006, t.x - .002);
    k = min(S(.6, .85, s + (1. - d) * .2) * S(.2, 1., f.y) * .8 + S(.68, .8, n2 + m * .1 + (1. - d) * .25 + a * .2), 1.);
    c = mix(vec3(.34, .35, .36) * (.8 + .35 * vn(u * vec2(4, 512), vec2(4, 512))) * (.75 + .5 * n) * (.85 + .3 * t.y), R, k) * (.35 + .65 * d);
    h = d * .006 + S(.0, -.04, b) * .005 + a * .004 + k * .0006; r = mix(.28 + n2 * .3, .85, k); mt = 1. - k;
    break;
  case 3: // floor tile
    t = til(u, vec2(8, 8), 0.); f = floor(u * 8.); v = vor(u, 12.);
    a = S(.001, .004, t.x - .0015 - S(.65, .8, n2) * .006);
    k = S(.012, .0, v.y) * step(.8, t.y) * a; b = S(.4, .7, n + n2 * .3);
    c = mix(vec3(.04, .035, .03) * (.6 + .6 * g), mix(vec3(.13, .125, .11), vec3(.07, .075, .08), mod(f.x + f.y, 2.)) * (.8 + .4 * t.y) * (1. - k * .6), a);
    c *= (1. - b * .4) * (.8 + .3 * n2) * (.7 + .3 * S(.0, .01, t.x));
    h = a * (.004 + t.y * .0008) - k * .001 + g * .0003; r = mix(.95, .2 + b * .5 + g * .1, a);
    break;
  case 4: // tread plate
    t = til(u, vec2(2, 2), 0.); p = u * 24.; f = fract(p) - .5; q = vec2(f.x + f.y, f.x - f.y) * .707;
    if (mod(floor(p.x) + floor(p.y), 2.) < 1.) q = q.yx;
    a = dm(length(q / vec2(.34, .09))); d = S(.0, .003, t.x - .001);
    b = dm(length(abs(t.zw - .5) - .46) * 40.);
    k = S(.7, .9, n2 + m * .15 - a * .4) * .8;
    c = mix(vec3(.25, .25, .26) * (.75 + .3 * g) * (.7 + .6 * n) * (1. - S(.45, .7, n2) * (1. - a) * .4) * (1. + a * .8), R, k) * (.5 + .5 * d);
    h = a * .0015 + d * .003 + b * .002 + g * .0002; r = mix(.4 + n2 * .3, .9, k) - a * .15; mt = 1. - k;
    break;
  case 5: // rough stone blocks
    a = mod(floor(u.y * 5.), 5.); t = til(u + vec2(h1(vec2(a, 3)), 0), vec2(2. + floor(h1(vec2(a, 7)) * 3.), 5), 0.);
    d = t.x - .004 + (n - .5) * .03 + (m - .5) * .008; a = S(.0, .025, d); k = S(.55, .8, s); v = vor(u, 20.);
    c = mix(vec3(.02, .025, .015), mix(vec3(.04, .04, .035), vec3(.13, .12, .1), t.y) * (.6 + .8 * n2) * (.75 + .5 * n) * (.85 + .3 * v.z), a) * (1. - k * .3);
    h = S(-.002, .015, d) * .015 + a * (n2 * .03 + v.x * .012 + v.z * .004 + t.y * .01) + g * .0008; r = .9 - k * .4;
    break;
  case 6: // painted trim
    d = abs(fract(u.y * 2. + .5) - .5) * .5; q = vec2((fract(u.x * 8.) - .5) * .125, d - .014);
    a = S(.001, .004, d); b = dm(length(q) * 160.);
    h = a * .003 + b * .003;
    pnt(u, vec3(.04, .045, .05), b * .3 + (1. - a) * .2 - .04);
    c *= .6 + .4 * a;
    break;
  case 7: // hazard stripes
    d = abs(fract((u.x + u.y) * 4.) - .5) - .25 + (g - .5) * .015 + (n2 - .5) * .02;
    h = g * .0006;
    pnt(u, mix(vec3(.62, .4, .02), vec3(.025), S(-.005, .005, d)), .06);
    c *= .6 + .4 * n * S(.75, .3, s);
    break;
  case 8: // lamp: egg-crate louvre over a diffuser
    f = abs(fract(u * 16.) - .5); a = max(f.x, f.y);
    e = S(.44, .36, a) * (1.1 - a) * (.8 + .4 * n); c = mix(vec3(.15), vec3(1, .96, .9), e);
    h = S(.36, .44, a) * .006; r = .35; mt = 1. - e;
    break;
  case 9: // crate: 1 m painted steel crates
    f = fract(u * 2.); p = abs(f - .5); a = max(p.x, p.y); k = h1(floor(u * 2.) + 7.);
    b = S(.4, .405, a); d = step(.36, min(p.x, p.y)); q.x = cos(f.y * 50.27);
    h = b * .008 + d * .003 + (1. - b) * q.x * .0015 + dm(length(p - .44) * 70.) * .003 * d;
    pnt(u, mix(mix(vec3(.07, .08, .04), vec3(.14, .055, .02), step(.4, k)), vec3(.05, .06, .07), step(.75, k)), S(.46, .5, a) * .15 + d * .05);
    c *= (.6 + .4 * S(.39, .4, a)) * (1. - (1. - b) * (.1 - q.x * .1));
    break;
  case 10: // door: slab centred at uv 0, 2 m x 2.4 m
    p = fract(u + .5) - .5; q = abs(p);
    a = S(.012, .008, q.y) * step(q.x, .38); b = box(vec2(p.x, q.y - .21), vec2(.36, .15));
    k = step(.44, q.y);
    h = S(.44, .445, q.x) * .004 + S(.0, -.02, b) * .006 + dm(length(vec2(fract(p.y * 16.) - .5, (q.x - .47) * 16.)) * 4.) * .003 * step(q.y, .4) + k * .002;
    pnt(u, mix(vec3(.07, .08, .09), mix(vec3(.62, .4, .02), vec3(.025), step(.5, fract((p.x + p.y) * 6.))), k), 0.);
    e = a; c = mix(c * (.5 + .5 * S(.0, .01, abs(b))), vec3(.15, .8, 1), a);
    break;
  case 11: // tech wall with circuitry
    t = til(u, vec2(2, 4), .5); p = u * 32.; f = fract(p) - .5; q = floor(p);
    a = max(step(.55, h1(mod(q - vec2(step(f.x, 0.), 0), 32.))) * S(.14, .08, abs(f.y)), step(.55, h1(mod(q - vec2(0, step(f.y, 0.)), 32.) + .5)) * S(.14, .08, abs(f.x)));
    b = S(.3, .22, length(f)) * step(.75, h1(mod(q, 32.) + .3));
    a = max(a, b) * step(.012, t.x) * step(t.y, .8); d = S(.002, .008, t.x);
    e = t.y < .1 ? a * .5 : b * step(.93, h1(mod(q, 32.) + .7));
    c = mix(vec3(.03, .035, .045) * (.7 + .5 * n) * (.5 + .5 * d), vec3(.1, .2, .2), a); c = mix(c, vec3(.1, .75, 1), e);
    h = d * .006 + a * .0006 - b * .0004; r = .4 + n2 * .2 - a * .15; mt = .5 + a * .5 - e;
    break;
  case 12: // robot armour (light, takes a tint)
    t = til(u, vec2(4, 3), .5); a = S(.0, .006, t.x - .0015); f = t.zw - .5;
    b = dm(length((abs(f) - .44) / vec2(4, 3)) * 160.);
    h = a * .004 + b * .002 + S(.0, -.03, box(f, vec2(.34))) * .003;
    pnt(u, vec3(.36) * (.9 + .2 * t.y), (1. - a) * .2 - .1);
    c *= .6 + .4 * a; mt *= .9; r -= .1;
    break;
  case 13: // gun metal
    a = S(.55, .75, n2);
    c = vec3(.24, .25, .27) * (.8 + .3 * vn(u * vec2(4, 512), vec2(4, 512))) * (.8 + .4 * n) * (1. + a * .5);
    h = g * .0002 + S(.3, .0, abs(fract(u.x * 128.) - .5)) * .0005 * step(.55, n); r = .5 - a * .25 + m * .1; mt = 1.;
    break;
  case 14: // sludge: floating crust over glowing liquid
    v = vor(u + (n - .5) * .3, 6.);
    a = S(.03, .08, v.y + (n2 - .5) * .15) * step(.15, v.z);
    e = (1. - a) * (.08 + .4 * S(.05, .0, v.y));
    c = mix(vec3(.3, 1, .1), vec3(.05, .06, .02) * (.6 + .8 * n2), a);
    h = a * (.004 + n2 * .004) + n * .003; r = mix(.05, .8, a);
    break;
  case 15: // grate: bar grating in 1 m panels
    t = til(u, vec2(2, 2), 0.); f = abs(fract(u * vec2(32, 8)) - .5);
    a = max(max(S(.13, .09, f.x), S(.04, .03, f.y)), S(.022, .018, t.x)) * step(.002, t.x);
    k = S(.55, .75, n2) * .7;
    c = mix(vec3(.012) * (.5 + n), mix(vec3(.36, .37, .38) * (.6 + .5 * n) * (.8 + .3 * g), R, k), a);
    h = a * (.025 + dm(f.x / .13) * .003); r = mix(1., .35 + k * .5 + n2 * .1, a); mt = a * (1. - k);
    break;
  case 16: // ceiling panels with vents and perforations
    t = til(u, vec2(2, 2), 0.); q = t.zw - .5; a = S(.0, .008, t.x - .002);
    b = t.y > .7 ? S(.3, .2, abs(fract(q.y * 16.) - .5)) * step(box(q, vec2(.3, .2)), 0.) : t.y < .35 ? S(.25, .18, length(fract(t.zw * 24.) - .5)) * step(box(q, vec2(.4)), 0.) : 0.;
    k = S(.62, .64, n2) - S(.64, .75, n2) * .7;
    c = mix(vec3(.1, .1, .105) * (.7 + .4 * n) * (.4 + .6 * a) * (1. - b * .85), vec3(.12, .08, .04), k * .6);
    h = a * .006 - b * .004 + n2 * .001; r = .75; mt = .3;
    break;
  case 17: // rust: rusty sheet metal with paint remnants
    t = til(u, vec2(1, 2), 0.); q = vec2((fract(u.x * 16.) - .5) / 16., t.x - .016);
    b = dm(length(q) * 150.) * step(t.x, .03); d = S(.0, .004, t.x - .001);
    h = d * .003 + b * .003;
    pnt(u, vec3(.045, .05, .04), b * .3);
    a = S(.4, .5, n + n2 * .6 - .3 + S(.5, .8, s) * .25 + (1. - d) * .2 + b * .2);
    c = mix(c, R * (.75 + .5 * n2), a) * (.6 + .4 * d);
    h += a * (n2 * .006 + m * .002 + g * .001) - S(.78, .9, m) * .002 * a; r = mix(r, .92, a); mt *= 1. - a;
    break;
  case 18: // screen
    p = fract(u); q = p * vec2(64, 48); f = floor(q); q = fract(q);
    a = step(.35, h1(f)) * step(f.x, 8. + h1(vec2(f.y, 3)) * 30.) * step(.45, h1(floor(q * vec2(3, 5)) + f * 7.)) * step(q.y, .75) * step(q.x, .7);
    k = step(.88, p.y) * step(p.y, .93);
    a *= max(step(p.x, .58) * step(p.y, .86), k);
    d = S(.006, .0, abs(p.y - .45 - sin(p.x * 40.) * .06 * sin(p.x * 7. + 1.))) * step(.62, p.x) * step(p.y, .86);
    b = S(.47, .45, max(abs(p.x - .5), abs(p.y - .5)));
    e = (max(a, d) * .9 + step(.97, max(fract(p.x * 8.), fract(p.y * 8.))) * step(.62, p.x) * step(p.y, .86) * .1 + .03) * b * (.8 + .2 * sin(p.y * 3216.));
    c = mix(vec3(.03), mix(vec3(.25, 1, .45), vec3(1, .7, .2), k), e); h = (1. - b) * .02; r = .15;
    break;
  default: break;
  }
}

void main() {
  vec2 px = vec2(1. / 512., 0);
  M(vU + px); float hx = h; M(vU - px); hx -= h;
  M(vU + px.yx); float hy = h; M(vU - px.yx); hy -= h;
  M(vU);
  vec3 nm = normalize(vec3(-vec2(hx, hy) * 128., 1));
  oA = vec4(sqrt(clamp(c, 0., 1.)), r);
  oN = vec4(nm.xy * .5 + .5, e, mt);
}
