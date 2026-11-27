// Shared functions for the main, sky, AO and particle shaders (render.js puts them in front): hash, value noise, fbm,
// linear depth from a depth buffer value.
float hs(vec2 p) { p = fract(p * vec2(.1031, .103)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f);
  return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + 1.), f.x), f.y);
}
float fb(vec2 p) { return vn(p) * .5 + vn(p * 2.1 + 5.) * .3 + vn(p * 4.3 + 9.) * .2; }
// haze of the megashaft for a view ray with vertical component y: fog at the horizon, core glow below, daylight from the top
vec3 hz(float y, vec3 f, vec3 s) { float u = max(y, 0.); return f * 1.5 + s * (.04 + 1.6 * y * y * step(y, 0.) + .1 * u + .15 * pow(u, 4.) + .5 * pow(u, 60.)); }
float lz(float d) { return 20. / (200.05 - (d * 2. - 1.) * 199.95); }
