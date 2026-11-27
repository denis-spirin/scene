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
// lit haze for view direction d under the sun (direction sn, colour sc) and the sky ambient (ha): the shaft haze, a faint
// sky veil and forward scattering around the sun. The sky backdrop and the outdoor fog use it, so far walls melt into the sky.
vec3 air(vec3 d, vec3 f, vec3 s, vec3 sn, vec3 sc, vec3 ha) {
  float u = max(dot(d, sn), 0.);
  return hz(d.y, f, s) + ha * (.12 + .2 * max(d.y, 0.)) + sc * (.005 + .04 * pow(u, 6.) + .1 * pow(u, 48.));
}
// auto exposure factor from the adapted average brightness (1 x 1 texture), in limits
float ae(sampler2D e) { return clamp(pow(.144 / dot(texture(e, vec2(.5)).rgb, vec3(.3, .59, .11)), .7), .35, 1.6); }
float lz(float d) { return 20. / (200.05 - (d * 2. - 1.) * 199.95); }
