// Procedural material generator. One draw for each material layer.
// Output A: albedo (sqrt-encoded) + roughness. Output N: normal xy, emission mask, metalness.
uniform int uM;
in vec2 vU;
layout(location=0) out vec4 oA;
layout(location=1) out vec4 oN;
vec3 c;
float h, r, e, mt;

float h1(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y); }
// tileable value noise, period w
float vn(vec2 p, float w) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h1(mod(i, w)), h1(mod(i + vec2(1, 0), w)), f.x), mix(h1(mod(i + vec2(0, 1), w)), h1(mod(i + 1., w)), f.x), f.y);
}
float fbm(vec2 u, float w) { float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a * vn(u * w + 17. * float(i), w); w *= 2.; a *= .5; } return s; }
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
// tiles: n = count, off = row offset, b = bevel width, g = gap. Returns bevel mask, id, local uv
vec4 til(vec2 u, vec2 n, float off, float b, float g) {
  vec2 p = u * n; p.x += off * floor(p.y);
  vec2 i = floor(p), f = fract(p), d = min(f, 1. - f) / n;
  return vec4(smoothstep(0., b, min(d.x, d.y) - g), h1(mod(i, n) + 3.1), f);
}
float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }

void M(vec2 u) {
  float n = fbm(u, 4.), n2 = fbm(u + .37, 16.), g = vn(u * 256., 256.);
  c = vec3(1); h = 0.; r = .7; e = 0.; mt = 0.;
  vec4 t;
  switch (uM) {
  case 0: // concrete
    t = til(u, vec2(1, 2), .5, .004, .002);
    c = vec3(.42, .41, .39) * (.55 + .6 * n) * (.85 + .3 * n2); c *= mix(.6, 1., smoothstep(.3, .5, fbm(u * vec2(1, .3) + .7, 8.)));
    h = n * .02 + n2 * .008 - smoothstep(.7, .9, vn(u * 96., 96.)) * .006 - (1. - t.x) * .012; r = .88 - n2 * .15;
    break;
  case 1: // brick
    t = til(u, vec2(4, 8), .5, .01, .006);
    c = mix(vec3(.3, .28, .25) * (.7 + .5 * g), mix(vec3(.36, .13, .08), vec3(.55, .27, .15), t.y) * (.6 + .7 * n2), t.x);
    c *= .75 + .5 * n; h = t.x * (.03 + t.y * .008) + n2 * .012 * t.x + g * .003; r = .92 - t.x * .12;
    break;
  case 2: // metal wall panel
    t = til(u, vec2(2, 2), 0., .012, .004);
    { float rv = smoothstep(.035, .025, length(abs(t.zw - .5) - .42));
      c = vec3(.3, .34, .38) * (.7 + .4 * vn(u * vec2(8, 512), 512.)) * (.8 + .4 * n); c = mix(c, vec3(.5), rv * .5);
      c = mix(c, vec3(.22, .12, .07), smoothstep(.55, .75, n2 + (1. - t.x) * .3) * .7);
      h = t.x * .025 + rv * .012 + n * .004; r = .32 + n2 * .3; mt = .85; }
    break;
  case 3: // floor tile
    t = til(u, vec2(4, 4), 0., .006, .004);
    c = mix(vec3(.08), (mod(floor(u.x * 4.) + floor(u.y * 4.), 2.) < 1. ? vec3(.5, .5, .47) : vec3(.2, .23, .25)) * (.8 + .3 * t.y), t.x) * (.7 + .5 * n);
    h = t.x * .012 + n2 * .003; r = mix(.9, .22 + n2 * .35, t.x);
    break;
  case 4: // tread plate
    { vec2 p = u * 16., i = floor(p), f = fract(p) - .5; if (mod(i.x + i.y, 2.) < 1.) f = f.yx;
      float d = smoothstep(.12, .02, box(f, vec2(.34, .07)));
      c = vec3(.34, .35, .37) * (.6 + .5 * n) * (.85 + .3 * g); c = mix(c, vec3(.2, .11, .06), smoothstep(.5, .7, n2) * .6);
      h = d * .012 + n * .004; r = .38 + n2 * .3 - d * .1; mt = .9; }
    break;
  case 5: // stone blocks
    { vec3 v = vor(u, 5.);
      c = mix(vec3(.3, .28, .25), vec3(.42, .4, .36), v.z) * (.5 + .8 * n2) * (.7 + .5 * n); c *= smoothstep(0., .08, v.y) * .6 + .4;
      h = smoothstep(0., .12, v.y) * .05 + n2 * .03 + v.z * .01; r = .9; }
    break;
  case 6: // painted trim
    { float ch = smoothstep(.56, .6, n2 + n * .3);
      c = mix(vec3(.07, .08, .1), vec3(.4, .38, .36), ch) * (.8 + .4 * g);
      h = -ch * .004 - smoothstep(.02, .0, abs(fract(u.y * 4.) - .5)) * .01; r = mix(.42, .3, ch); mt = mix(.3, .9, ch); }
    break;
  case 7: // hazard stripes
    { float s = smoothstep(.45, .5, abs(fract((u.x + u.y) * 4.) - .5) * 2.), ch = smoothstep(.5, .62, n2 + n * .2);
      c = mix(vec3(.85, .55, .03), vec3(.03), s) * (.7 + .4 * n); c = mix(c, vec3(.3, .29, .28), ch);
      h = -ch * .005 + g * .002; r = .5; mt = mix(.2, .9, ch); }
    break;
  case 8: // lamp
    { float b = box(fract(u * 2.) - .5, vec2(.36)), gr = smoothstep(.03, .0, abs(fract(u.x * 16.) - .5)) * .5;
      e = smoothstep(.0, -.03, b) * (1. - gr * .5); c = mix(vec3(.1), vec3(1), e); h = smoothstep(-.03, .02, b) * .02; r = .4; mt = .5 * (1. - e); }
    break;
  case 9: // crate
    { vec2 f = fract(u * 2.), a = abs(f - .5); float fr = smoothstep(.39, .41, max(a.x, a.y)), pl = smoothstep(.0, .04, abs(fract(f.x * 5.) - .5));
      float br = smoothstep(.06, .04, abs(a.x - a.y)) * (1. - fr);
      c = mix(vec3(.36, .23, .11) * (.6 + .6 * vn(u * vec2(96, 6), 96.)) * (.5 + .5 * pl), vec3(.25, .26, .28) * (.7 + .5 * n2), fr);
      c = mix(c, vec3(.2, .13, .07), br * .6); c *= .7 + .5 * n;
      h = fr * .02 + br * .012 + pl * .004 * (1. - fr); r = mix(.8, .45, fr); mt = fr * .8; }
    break;
  case 10: // door
    { float rb = smoothstep(.1, .2, abs(fract(u.y * 4.) - .5)), st = smoothstep(.02, .012, abs(fract(u.y * 2.) - .5));
      c = vec3(.2, .22, .25) * (.7 + .4 * n) * (.8 + .4 * vn(u * vec2(512, 4), 512.)); c = mix(c, vec3(.15, .8, 1), st);
      e = st; h = rb * .02 + n2 * .003; r = .4; mt = .8 * (1. - st); }
    break;
  case 11: // tech wall
    { vec2 p = u * 8., i = floor(p), f = fract(p); float k = h1(i), k2 = h1(i + 5.);
      float ln = k < .3 ? smoothstep(.06, .03, abs(f.y - .5)) : k < .5 ? smoothstep(.06, .03, abs(f.x - .5)) : k < .58 ? smoothstep(.2, .16, length(f - .5)) : 0.;
      t = til(u, vec2(2, 4), .5, .008, .004);
      c = vec3(.1, .12, .15) * (.7 + .5 * n) * (.6 + .4 * t.x); e = ln * step(.4, k2) * t.x;
      c = mix(c, vec3(.1, .75, 1), e); h = t.x * .02 - ln * .006; r = .35 + n2 * .2; mt = .8 * (1. - e); }
    break;
  case 12: // robot armour (light, takes a tint)
    t = til(u, vec2(2, 3), .5, .01, .006);
    c = vec3(.78) * (.75 + .3 * vn(u * vec2(256, 16), 256.)) * (.6 + .4 * t.x); c = mix(c, vec3(.25), smoothstep(.6, .7, n2) * .6);
    h = t.x * .015 + g * .002; r = .38 + n2 * .25; mt = .7;
    break;
  case 13: // gun metal
    c = vec3(.16, .17, .19) * (.7 + .5 * g) * (.8 + .4 * n); h = g * .002 + smoothstep(.1, .0, abs(fract(u.x * 8.) - .5)) * .006; r = .36 + n2 * .2; mt = .9;
    break;
  case 14: // sludge
    { vec3 v = vor(u + n * .15, 4.);
      c = mix(vec3(.05, .25, .02), vec3(.45, 1, .15), smoothstep(.5, .0, v.x) * n * 1.6); e = .25 + smoothstep(.45, .0, v.x) * .75; h = n * .02 + v.x * .02; r = .12; }
    break;
  case 15: // grate
    { vec2 f = abs(fract(u * 12.) - .5); float b = smoothstep(.3, .36, max(f.x, f.y)); t = til(u, vec2(1, 1), 0., .01, .012);
      b = max(b, 1. - t.x);
      c = mix(vec3(.012), vec3(.3, .31, .33) * (.6 + .5 * n) * (.8 + .3 * g), b); c = mix(c, vec3(.22, .12, .06), smoothstep(.5, .7, n2) * .5 * b);
      h = b * .03; r = mix(1., .4 + n2 * .2, b); mt = b * .9; }
    break;
  case 16: // ceiling panels
    t = til(u, vec2(2, 2), 0., .008, .006);
    { float vt = t.y > .7 ? smoothstep(.1, .14, abs(fract(t.w * 8.) - .5)) * step(abs(t.z - .5), .3) * step(abs(t.w - .5), .3) : 0.;
      c = vec3(.2, .2, .21) * (.7 + .4 * n) * (.5 + .5 * t.x) * (1. - vt * .8); h = t.x * .02 - vt * .015 + n2 * .004; r = .8; mt = .3; }
    break;
  case 17: // rust
    { float ru = smoothstep(.35, .65, n + n2 * .4 - .1);
      c = mix(vec3(.3, .32, .35) * (.8 + .3 * g), mix(vec3(.3, .12, .04), vec3(.5, .25, .08), n2) * (.6 + .6 * g), ru);
      h = ru * .01 + n2 * .008 * ru + smoothstep(.03, .0, abs(fract(u.x * 2.) - .5)) * .01; r = mix(.4, .92, ru); mt = mix(.9, .1, ru); }
    break;
  case 18: // screen
    { vec2 p = u * vec2(24, 16), i = floor(p), f = fract(p); float on = step(.45, h1(i)) * step(h1(vec2(i.y, 3.)) * 24., 24. - i.x) * step(.2, f.y) * step(f.x, .8);
      float bz = smoothstep(.47, .44, max(abs(fract(u.x) - .5), abs(fract(u.y) - .5)));
      e = (on * .9 + .08) * bz * (.7 + .3 * step(.5, fract(u.y * 128.))); c = mix(vec3(.05), mix(vec3(.2, 1, .4), vec3(1, .7, .2), step(.8, h1(vec2(i.y, 9.)))), e); h = (1. - bz) * .02; r = .15; }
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
