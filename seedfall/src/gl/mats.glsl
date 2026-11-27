// Procedural material generator. One draw for each material layer (512 x 512 texels = 2 m x 2 m, tiles in u and v).
// Output A: albedo (sqrt-encoded) + roughness. Output N: normal xy, emission mask, metalness.
// Style: big modules (panels, courses, tiles) with flat colour and a value shift between modules, crisp bevelled seams,
// wear only on edges, micro noise only in roughness. Height h is in uv units (1 = 2 m); main() turns it into the normal.
uniform int uM;
in vec2 vU;
layout(location=0) out vec4 oA;
layout(location=1) out vec4 oN;
vec3 c;
float h, r, e, mt, n, m, g;
#define S smoothstep

float h1(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y); }
// value noise with period w (p in cells)
float vn(vec2 p, vec2 w) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h1(mod(i, w)), h1(mod(i + vec2(1, 0), w)), f.x), mix(h1(mod(i + vec2(0, 1), w)), h1(mod(i + 1., w)), f.x), f.y);
}
// fbm, 4 octaves, base frequency w per uv, about 0..1
float fb(vec2 u, float w) { float s = 0., a = .53; vec2 f = vec2(w); for (int i = 0; i < 4; i++) { s += a * vn(u * f + float(i * 17), f); f += f; a *= .5; } return s; }
// voronoi with w cells per uv: distance to the nearest point, distance to the cell border (cell units), cell id
vec2 vp(vec2 q, float w) { q = mod(q, w); return vec2(h1(q), h1(q + 71.3)) * .8 + .1; }
vec3 vor(vec2 u, float w) {
  vec2 p = u * w, i = floor(p), f = fract(p), g, o, mr, mg; float d = 9., b = 9., id = 0.;
  for (int k = 0; k < 9; k++) { g = vec2(k % 3 - 1, k / 3 - 1); o = g + vp(i + g, w) - f; if (dot(o, o) < d) { d = dot(o, o); mr = o; mg = g; id = h1(mod(i + g, w) + 13.7); } }
  for (int k = 0; k < 9; k++) { g = mg + vec2(k % 3 - 1, k / 3 - 1); o = g + vp(i + g, w) - f; if (dot(o - mr, o - mr) > 1e-4) b = min(b, dot(.5 * (mr + o), normalize(o - mr))); }
  return vec3(sqrt(d), b, id);
}
// grid of n modules, rows shifted by off: edge distance (uv), module id, local uv 0..1
vec4 til(vec2 u, vec2 n, float off) {
  vec2 p = u * n; p.x += off * floor(p.y);
  vec2 i = floor(p), f = fract(p), d = min(f, 1. - f) / n;
  return vec4(min(d.x, d.y), h1(mod(i, n) + 3.1), f);
}
float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
// distance to the segment a-b
float sg(vec2 p, vec2 a, vec2 b) { p -= a; b -= a; return length(p - b * clamp(dot(p, b) / dot(b, b), 0., 1.)); }
// dome profile: 1 at d = 0, 0 at d >= 1
float dm(float d) { return sqrt(max(1. - d * d, 0.)); }
// chamfer: 0 at the edge, 1 at distance w
float bv(float d, float w) { return clamp(d / w, 0., 1.); }
// edge wear: 1 where the edge (distance d, band w) is chipped; k > 0 gives more wear
float wr(float d, float w, float k) { return S(.6, .63, m + .45 * (1. - bv(d, w)) - .2 - .12 * g + k); }
// painted steel: paint colour p, chips w show bright bare metal with a small step in height
void pnt(vec3 p, float w) { c = mix(p, vec3(.4, .4, .41), w); r = mix(.48 + .1 * g, .3, w); mt = w; h -= w * .0005; }
// board-formed concrete: 1 m form panels, 25 cm boards with grain, tie holes, rust drips under some ties
void conc(vec2 u) {
  vec4 t = til(u, vec2(2), 0.), b = til(u, vec2(1, 8), 0.);
  vec2 f = fract(u * 4.) - .5; float l = length(f), k = S(.035, .028, l), s = S(.012, .0, abs(f.x + (g - .5) * .004)) * S(-.48, -.05, -f.y) * step(f.y, -.03) * step(.6, h1(floor(u * 4.) + .5)), d = t.x - .0015;
  c = vec3(.18, .165, .14) * (.9 + .2 * t.y) * (.9 + .2 * b.y) * (.8 + .2 * S(.0, .0015, b.x)) * (.92 + .14 * n) * (.96 + .08 * vn(u * vec2(4, 96), vec2(4, 96)));
  c = mix(c, vec3(.13, .07, .04), s * .6) * (1. - k * .7) * (.75 + .25 * bv(d, .003)) * (1. + .2 * wr(d, .006, -.05));
  h = bv(d, .004) * .003 + b.y * .0012 + S(.0, .002, b.x) * .0006 + vn(u * vec2(4, 96), vec2(4, 96)) * .0002 - k * .004;
  r = .88 - s * .2 + (g - .5) * .1;
}

void M(vec2 u) {
  n = fb(u, 3.); m = fb(u, 12.); g = vn(u * 256., vec2(256));
  c = vec3(1); h = 0.; r = .7; e = 0.; mt = 0.;
  vec4 t; vec3 v; vec2 f, p, q; float a, b, d, k, l;
  switch (uM) {
  case 0: // CONC
    conc(u);
    break;
  case 1: // BRICK: 40 x 12.5 cm bricks, flat colour per brick, chipped bevelled edges, a few burnt bricks
    t = til(u, vec2(5, 16), .5); d = t.x - .003 + (m - .5) * .004; a = bv(d, .006); k = t.y;
    c = mix(vec3(.2, .075, .04), vec3(.3, .14, .075), k) * (k > .88 ? .45 : 1.) * (.9 + .2 * t.w) * (.92 + .14 * n) * (.94 + .12 * m) * (1. + wr(d, .01, -.08) * .25);
    c = mix(vec3(.06, .055, .05) * (.8 + .4 * m), c, S(-.0005, .0005, d));
    h = S(-.001, .0005, d) * (.003 + a * .003 + k * .0008 + m * .002); r = mix(.95, .82, a) + (g - .5) * .08;
    break;
  case 2: // PANEL: 1 m x 1.5 m white-blue panels with an inset, a dark louvred base panel, screws, an orange tag
    p = vec2(fract(u.x * 2.) * .5, u.y); k = step(p.y, .25);
    q = k > 0. ? min(p, vec2(.5, .25) - p) : min(p - vec2(0, .25), vec2(.5, 1) - p); d = min(q.x, q.y) - .0015;
    a = box(p - vec2(.25, .62), vec2(.17, .3)); b = S(.004, .0, abs(fract(p.y * 50.) - .5) * .02) * step(box(p - vec2(.25, .125), vec2(.2, .07)), 0.) * k;
    l = dm(length(q - .018) * 220.);
    pnt(mix(vec3(.3, .34, .39) * (.95 + .1 * h1(floor(u.xx * 2.))), vec3(.06, .075, .1), k), wr(d, .008, -.12) + l * .5);
    c = mix(c, vec3(.5, .18, .03), step(box(p - vec2(.1, .9), vec2(.04, .015)), 0.) * step(.6, h1(floor(u.xx * 2.) + 3.)) * (1. - k));
    c *= (.6 + .4 * bv(d, .002)) * (1. - b * .8) * (1. - S(.002, .0, abs(a)) * .3);
    h += bv(d, .005) * .004 + S(.001, -.002, a) * .0015 * (1. - k) - b * .002 + l * .002;
    break;
  case 3: // TILE: 50 cm floor tiles, flat colour per tile, dark grout, chipped corners, smudges only in roughness
    t = til(u, vec2(4), 0.); d = t.x - .003 + (m - .5) * .002;
    c = vec3(.2, .19, .175) * (.88 + .24 * t.y) * (.95 + .1 * n) * (1. - wr(d, .008, -.1) * .35);
    c = mix(vec3(.045, .042, .04), c, S(-.0005, .0005, d));
    h = S(-.001, .0005, d) * .002 + bv(d, .004) * .0015; r = mix(.9, .3 + .35 * S(.3, .7, fb(u, 2.)) + (g - .5) * .06, S(.0, .001, d));
    break;
  case 4: // PLATE: 1 m tread plates, polished diamond tops, bevelled seams, corner bolts
    t = til(u, vec2(2), 0.); p = u * 16.; f = fract(p) - .5; q = vec2(f.x + f.y, f.x - f.y) * .707;
    if (mod(floor(p.x) + floor(p.y), 2.) < 1.) q = q.yx;
    a = dm(length(q / vec2(.3, .085))); d = t.x - .0015; b = bv(d, .004);
    l = dm(length(min(t.zw, 1. - t.zw) * .5 - .025) * 140.);
    c = vec3(.26, .26, .27) * (.9 + .2 * t.y) * (.9 + .15 * n) * (1. + a * .5) * (.55 + .45 * b);
    h = a * .0008 + b * .002 + l * .0025; r = .6 - a * .3 - l * .2 + (g - .5) * .1; mt = 1.;
    break;
  case 5: // STONE: 50 cm courses of big blocks with worn edges, chisel facets, moss in the seams and on top
    a = floor(u.y * 4.); t = til(u + vec2(h1(vec2(a, 3)), 0), vec2(2. + floor(h1(vec2(a, 7)) * 2.), 4), 0.);
    d = t.x - .004 + (n - .5) * .02 + (m - .5) * .006; v = vor(u, 10.);
    k = S(.55, .62, m + .5 * (1. - bv(d, .02)) + .1 * t.w - .08 - .25 * S(.35, .65, n)) * S(.0, .004, d + .003);
    c = mix(vec3(.12, .115, .095) * (.7 + .5 * t.y) * (.9 + .15 * v.z), vec3(.05, .1, .015) * (.8 + .4 * g), k);
    c = mix(vec3(.02, .025, .015), c, S(-.002, .0, d));
    h = bv(d, .03) * .012 + bv(v.y, .3) * .004 + k * .002 + S(-.003, .0, d) * .002; r = mix(.85 + (g - .5) * .1, .95, k);
    break;
  case 6: // TRIM: dark painted steel strip with a groove every 25 cm and bolts on the grooves
    d = abs(fract(u.y * 8.) - .5) * .125 - .003; l = dm(length(vec2((fract(u.x * 8.) - .5) * .125, d - .012)) * 200.);
    pnt(vec3(.05, .055, .06), wr(d, .006, 0.) + l * .4); c *= .6 + .4 * bv(d, .002);
    h += bv(d, .004) * .003 + l * .002;
    break;
  case 7: // HAZ: 25 cm diagonal stripes, worn in big scuffs
    d = abs(fract((u.x + u.y) * 4.) - .5) - .25;
    pnt(mix(vec3(.6, .38, .02), vec3(.025), S(-.002, .002, d)), S(.76, .79, m + .2 * n));
    break;
  case 8: // LAMP: egg-crate louvre over a diffuser
    f = abs(fract(u * 16.) - .5); a = max(f.x, f.y);
    e = S(.44, .36, a) * (1.1 - a); c = mix(vec3(.15), vec3(1, .96, .9), e);
    h = S(.36, .44, a) * .005; r = .35; mt = 1. - e;
    break;
  case 9: // CRATE: 1 m painted steel crates: bevelled frame, ribbed or braced centre, stencil bar, worn edges
    t = til(u, vec2(2), 0.); p = t.zw - .5; q = abs(p); k = t.y;
    d = .5 - max(q.x, q.y); a = .44 - max(q.x, q.y); b = k > .5 ? dm(abs(fract(p.x * 8.) - .5) * 2.5) : S(.04, .025, min(abs(p.x - p.y), abs(p.x + p.y)));
    pnt(k < .33 ? vec3(.08, .09, .04) : k < .7 ? vec3(.3, .1, .025) : vec3(.06, .075, .09), wr(min(d, abs(a)), .015, 0.));
    c = mix(c, vec3(.5), step(box(p - vec2(0, .3), vec2(.15, .03)), 0.) * (1. - c.r * 3.) * .4) * (.6 + .4 * bv(abs(a), .004));
    h += bv(d, .01) * .004 + S(.0, .003, a) * (b * .002 - .002) + bv(-a, .004) * .002;
    break;
  case 10: // DOOR: 2 m x 2.4 m slab centred at uv 0 (the top and bottom 40 cm share the texel rows around v = .5)
    p = fract(u + .5) - .5; q = abs(p);
    a = min(min(q.x - .02, .46 - q.x), .37 - q.y); b = box(vec2(q.x - .24, q.y - .2), vec2(.13, .1));
    k = step(.4, q.y); d = min(.5 - q.x, abs(q.y - .385));
    l = dm(length(vec2(fract(p.y * 10.) - .5, (q.x - .48) * 10.)) * 3.) * step(q.y, .37);
    pnt(k > 0. ? mix(vec3(.6, .38, .02), vec3(.025), step(.5, fract((p.x + p.y) * 5.))) : vec3(.08, .09, .1), wr(min(abs(a), d), .01, -.05) + l * .4);
    e = S(.008, .004, q.x) * step(q.y, .36); c = mix(c * (.6 + .4 * bv(abs(a), .003)), vec3(.9), e);
    h += S(.0, .006, a) * .005 + S(.0, -.008, b) * .003 + l * .002 + bv(d, .006) * .003 - e * .002;
    break;
  case 11: // TECH: dark 1 m panels with sparse thin circuit traces, end nodes and status dots (emission = theme light)
    t = til(u, vec2(2), 0.); f = t.zw; k = t.y; d = t.x - .0015; l = 9.;
    if (k > .5) for (int i = 0; i < (k > .8 ? 2 : 1); i++) {
      a = .15 + .7 * h1(vec2(k * 7., i)); b = .25 + .4 * h1(vec2(i, k * 5.)); p = vec2(b + .15, a + sign(.5 - a) * .15);
      l = min(l, min(min(sg(f, vec2(.08, a), vec2(b, a)), sg(f, vec2(b, a), p)), min(abs(length(f - p) - .02), abs(length(f - vec2(.08, a)) - .015))));
    }
    a = S(.006, .003, l); b = S(.009, .005, length(vec2(fract(f.x * 25.) - .5, f.y * 25. - 22.) / 25.)) * step(.76, f.x) * step(f.x, .88) * step(.5, k);
    e = max(a * .35, b * .8); c = mix(vec3(.022, .026, .034) * (.85 + .3 * k) * (.6 + .4 * bv(d, .002)), vec3(.3, .5, .6), e);
    h = bv(d, .005) * .004 - S(.0015, .0, abs(box(f - .5, vec2(.42)))) * .001 - e * .0006; r = .35 + (g - .5) * .06; mt = .6 - e * .6;
    break;
  case 12: // ROBOT: light grey machined armour plates (takes the tint): seams, chamfered insets, bolt pairs, worn edges
    t = til(u, vec2(8, 6), 0.); f = t.zw - .5; d = t.x - .0015; a = box(f, vec2(.3));
    l = dm(length(vec2(abs(f.x) - .36, f.y + .34) * vec2(.125, .167)) * 300.);
    pnt(vec3(.42) * (.92 + .16 * t.y), wr(d, .006, -.05) + l * .3); r -= .12 - vn(u * vec2(2, 160), vec2(2, 160)) * .08;
    c *= (.4 + .6 * bv(d, .002)) * (1. - S(.03, .0, abs(a)) * .25);
    h += bv(d, .004) * .004 + S(.0, -.03, a) * .0015 + l * .0015;
    break;
  case 13: // GUN: dark gunmetal, brushed, with fine machined grooves in some areas
    a = vn(u * vec2(3, 300), vec2(3, 300)); b = S(.5, .7, m);
    c = vec3(.12, .125, .14) * (.9 + .12 * a) * (1. - b * .15); h = a * .0002; r = .3 + a * .1 + b * .15; mt = 1.;
    break;
  case 14: // SLUDGE: crust plates over glowing liquid
    v = vor(u + (n - .5) * .3, 5.); a = S(.015, .03, v.y + (m - .5) * .05) * step(.2, v.z);
    e = (1. - a) * (.1 + .4 * S(.025, .0, v.y)); c = mix(vec3(.3, 1, .1), vec3(.05, .06, .02) * (.7 + .5 * v.z), a);
    h = a * (.004 + bv(v.y - .015, .02) * .004) + n * .003; r = mix(.05, .75, a);
    break;
  case 15: // GRATE: bar grating in 1 m frames, polished bar tops
    t = til(u, vec2(2), 0.); f = abs(fract(u * vec2(24, 6)) - .5);
    a = max(max(S(.14, .1, f.x), S(.05, .035, f.y)), S(.022, .018, t.x)) * step(.002, t.x);
    c = mix(vec3(.01), vec3(.3, .31, .32) * (.85 + .2 * t.y) * (.9 + .15 * n) * (1. + dm(f.x / .12) * .3), a);
    h = a * (.02 + dm(f.x / .14) * .002); r = mix(1., .45 - dm(f.x / .12) * .15 + (g - .5) * .1, a); mt = a;
    break;
  case 16: // CEIL: 1 m ceiling panels: vent slots, perforated or plain
    t = til(u, vec2(2), 0.); q = t.zw - .5; d = t.x - .002;
    b = t.y > .6 ? S(.3, .2, abs(fract(q.y * 14.) - .5)) * step(box(q, vec2(.3, .2)), 0.) : t.y < .3 ? S(.3, .22, length(fract(t.zw * 20.) - .5)) * step(box(q, vec2(.38)), 0.) : 0.;
    pnt(vec3(.11, .11, .115) * (.9 + .2 * t.y), wr(d, .006, -.1)); c *= (1. - b * .85) * (.6 + .4 * bv(d, .002)); mt = .4;
    h += bv(d, .006) * .004 - b * .003 + S(.0, -.004, box(q, vec2(.44))) * .001;
    break;
  case 17: // RUST: 1 m corrugated sheets with rivet rows, mostly painted (faded grey-teal); rust at the lower edges, the seams
    // and the rivets, thin rust drips running down from the top rivet row
    t = til(u, vec2(2), 0.); d = t.x - .001; k = cos(u.x * 100.531);
    l = dm(length(vec2((fract(u.x * 16.) - .5) / 16., min(t.w, 1. - t.w) * .5 - .015)) * 180.);
    pnt(vec3(.07, .09, .085) * (.85 + .3 * t.y), 0.);
    a = S(.6, .68, fb(u, 2.) + .3 * (1. - bv(d, .04)) + .22 * (1. - t.w) + l * .4 + (m - .5) * .15 - .24);
    f.x = floor(u.x * 32.); b = S(.3, .05, abs(fract(u.x * 32.) - .5)) * step(.6, h1(vec2(f.x, t.y * 7.))) * S(.15 + .5 * h1(vec2(f.x, 3)), 0., .97 - t.w) * step(t.w, .97);
    c = mix(c, vec3(.17, .065, .025) * (.7 + .6 * m) * (.8 + .3 * g), max(a, b * .55)) * (.6 + .4 * bv(d, .002));
    h = bv(d, .004) * .003 + k * .003 + l * .0025 + a * (.0006 + m * .001); r = mix(r, .9, a); mt = 0.;
    break;
  case 18: // SCREEN: text columns, a scope trace and a status bar
    q = u * vec2(64, 48); f = floor(q); q = fract(q); k = step(.88, u.y) * step(u.y, .93);
    a = step(.35, h1(f)) * step(f.x, 8. + h1(f.yy) * 30.) * step(.45, h1(floor(q * vec2(3, 5)) + f * 7.)) * step(q.y, .75) * step(q.x, .7);
    d = S(.006, .0, abs(u.y - .45 - sin(u.x * 40.) * .06 * sin(u.x * 7.))) + step(.97, max(fract(u.x * 8.), fract(u.y * 8.))) * .1;
    e = ((u.y > .86 ? a * k : u.x < .58 ? a : u.x > .62 ? d : 0.) * .9 + .03) * (.8 + .2 * sin(u.y * 3216.));
    c = mix(vec3(.03), mix(vec3(.25, 1, .45), vec3(1, .7, .2), k), e); r = .15;
    break;
  case 19: // PLAIN: flat white, emissive
    e = 1.; r = .5;
    break;
  case 20: // CRACK: concrete with wide deep cracks, a faint warm glow deep inside (secret wall)
    conc(u);
    v = vor(u + (vec2(fb(u, 2.), fb(u + .3, 2.)) - .5) * .2, 3.); k = S(.035 * S(.4, .7, n) * (.4 + m) + .001, .0, v.y); a = S(.6, 1., k);
    c = mix(c * (1. - S(.0, .3, k) * .8), vec3(.9, .4, .12), a); e = a * .1;
    h -= S(.0, .5, k) * .01; r = mix(r, .9, k);
    break;
  case 21: // HEX: 40 cm hexagon floor tiles, bevelled, glossy domed centre, a few dark tiles
    p = u * vec2(5, 5.196); f = mod(p, vec2(1, 1.732)) - vec2(.5, .866); q = mod(p - vec2(.5, .866), vec2(1, 1.732)) - vec2(.5, .866);
    if (dot(q, q) < dot(f, f)) f = q;
    q = p - f; k = h1(vec2(mod(floor(q.x * 2. + .5), 10.), mod(floor(q.y / .866 + .5), 6.)));
    d = (.5 - max(abs(f.x), dot(abs(f), vec2(.5, .866)))) / 5. - .002;
    c = mix(vec3(.04, .045, .05), vec3(.3, .32, .35) * (k > .85 ? .3 : .9 + .2 * k) * (1. - wr(d, .006, -.1) * .3), S(-.0005, .0005, d));
    h = S(-.001, .0005, d) * .002 + bv(d, .004) * .0012 + dm(length(f) * 1.6) * .0015; r = mix(.9, .5 - .3 * dm(length(f) * 2.2) + (g - .5) * .06, S(.0, .001, d));
    break;
  case 22: // GREEBLE: 50 cm machine modules split in two; halves are vents, pipes, bolted plates or fins; a few red LEDs
    t = til(u, vec2(4), 0.); k = step(.5, t.y); f = k > 0. ? t.wz : t.zw;
    a = floor(f.y * 2.); f.y = fract(f.y * 2.); b = h1(vec2(t.y * 9., a));
    q = min(f, 1. - f) * vec2(.25, .125); d = min(q.x, q.y) - .002; l = step(.008, d);
    h = bv(d, .003) * .003;
    if (b < .25) h -= S(.25, .15, abs(fract(f.y * 5.) - .5)) * l * .003;
    else if (b < .5) h += (dm(abs(fract(f.y * 2.) - .5) * 2.4) * .01 + S(.02, .0, abs(fract(f.x * 3.) - .5) - .03) * .002) * l;
    else if (b < .75) h += bv(d - .006, .003) * .004 + dm(length(q - .014) * 300.) * .002;
    else h += dm(abs(fract(f.x * 12.) - .5) * 3.) * .003 * l;
    e = S(.004, .002, length((f - vec2(.9, .7)) * vec2(.25, .125))) * step(.7, h1(vec2(a, t.y * 5.)));
    c = mix(vec3(.11, .112, .12) * (.7 + .6 * b) * (1. + wr(d, .004, .1) * 2.) * (.5 + .5 * bv(d, .002)), vec3(1, .08, .04), e);
    r = .35 + .25 * b + (g - .5) * .08; mt = .9 - e;
    break;
  case 23: // ORGANIC: thick roots and tendons, wet tops, glowing green-yellow veins
    p.x = u.x * 5. + (fb(u, 2.) - .5) * 1.5; a = floor(p.x); f.x = fract(p.x) - .5;
    b = (.25 + .2 * vn(vec2(a, u.y * 4.), vec2(5, 4))); q.y = fract(u.x * 11. + (fb(u + .5, 3.) - .5) * 3.) - .5;
    k = max(dm(f.x / b), dm(q.y / .3) * .6 - .1);
    l = (1. - S(.0, .12, k)) * S(.66, .78, fb(u, 4.));
    c = mix(mix(vec3(.01, .012, .008), vec3(.045, .042, .03) * (.5 + .7 * k) * (.8 + .4 * n), S(.0, .3, k)), vec3(.45, .9, .2), l);
    e = l * .12; h = k * .016 + m * .002 - l * .0006; r = .5 - .3 * S(.7, 1., k) - .2 * (1. - S(.0, .2, k));
    break;
  case 24: // FROST: frosted steel panels; faceted ice crystals grow out of the seams
    t = til(u, vec2(2), 0.); d = t.x - .0015; v = vor(u, 30.); a = fb(u, 8.);
    k = S(-.001, .001, .09 * S(.5, .8, fb(u + t.y * 7.3, 6.)) * step(.5, t.y) - d);
    c = mix(vec3(.3, .34, .4) * (.9 + .2 * t.y) * (.6 + .4 * bv(d, .002)), vec3(.75, .85, .95) * (.8 + .3 * v.z) * (1. + S(.05, .0, v.y) * .3), k);
    h = bv(d, .004) * .003 + k * (.003 + v.z * .001); r = mix(.5 + S(.4, .7, a) * .1, .2 + .3 * v.z, k); mt = .4 * (1. - k);
    break;
  case 25: // LAVA: black crust plates, cracks of fire
    v = vor(u + (vec2(fb(u, 3.), fb(u + .5, 3.)) - .5) * .12, 5.); k = S(.025 * (.5 + n), .0, v.y); a = S(.3, 1., k);
    c = mix(vec3(.03, .026, .025) * (.8 + .5 * v.z) + vec3(.12, .02, 0) * S(.05, .0, v.y), vec3(1, .32, .05), a);
    e = a * (.6 + .4 * m); h = S(.0, .04, v.y) * .01 + m * .002 - k * .002; r = mix(.85 + (g - .5) * .1, .6, k);
    break;
  case 26: // CABLE: 50 cm bands of rubber cable bundles along u, with metal clamps every 50 cm
    a = floor(u.y * 4.); f = vec2(u.x, fract(u.y * 4. + sin(u.x * 12.566 + a) * .015));
    b = h1(vec2(a, 2)) > .5 ? 7. : 4.; q.y = (f.y - .12) / .76 * b; k = h1(vec2(floor(q.y), a));
    l = step(.12, f.y) * step(f.y, .88) * dm(abs(fract(q.y) - .5) * 2.);
    d = abs(fract(u.x * 2. + h1(vec2(a, 5))) - .5) - .025; p.x = S(.0, -.003, d) * step(.06, f.y) * step(f.y, .94);
    c = mix(vec3(.035, .038, .04), k > .94 ? vec3(.25, .04, .02) : k > .9 ? vec3(.3, .22, .02) : vec3(.02 + .04 * k), S(.0, .3, l)) * (.4 + .6 * l);
    c = mix(c, vec3(.25, .25, .26) * (1. - wr(-d, .005, 0.) * .5), p.x);
    h = l * (b > 5. ? .012 : .02) + p.x * .025; r = mix(.8, .45, l); r = mix(r, .4, p.x); mt = p.x;
    break;
  case 27: // SIGN: dark panel band every 50 cm: groups of three emissive chevrons >>> between two thin bars
    p = vec2(fract(u.x * 8.), fract(u.y * 4.) * 2. - 1.); q = abs(p);
    a = S(.1, .07, abs(p.x - .75 + q.y * .7)) * step(q.y, .45) * step(mod(floor(u.x * 8.), 4.), 2.5);
    b = S(.035, .02, abs(q.y - .72)); d = (.95 - q.y) * .125;
    e = max(a, b * .5); c = mix(vec3(.025, .027, .03) * (.6 + .4 * bv(d, .003)), vec3(.9, .45, .1), e);
    h = bv(d, .004) * .003 - e * .0008; r = .35 + (g - .5) * .06; mt = .3;
    break;
  }
}

void main() {
  vec2 px = vec2(1. / 512., 0);
  M(vU + px); float hx = h; M(vU + px.yx); float hy = h;
  M(vU);
  vec3 nm = normalize(vec3((h - vec2(hx, hy)) * 256., 1));
  oA = vec4(sqrt(clamp(c, 0., 1.)), clamp(r, .02, 1.));
  oN = vec4(nm.xy * .5 + .5, clamp(e, 0., 1.), clamp(mt, 0., 1.));
}
