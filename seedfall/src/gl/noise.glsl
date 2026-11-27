// Shared functions for the main, sky, AO and particle shaders (render.js puts them in front): hash, value noise, fbm,
// linear depth from a depth buffer value.
float hs(vec2 p) { p = fract(p * vec2(.1031, .103)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f);
  return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + 1.), f.x), f.y);
}
float fb(vec2 p) { return vn(p) * .5 + vn(p * 2.1 + 5.) * .3 + vn(p * 4.3 + 9.) * .2; }
float lz(float d) { return 20. / (200.05 - (d * 2. - 1.) * 199.95); }
