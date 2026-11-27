// uMode 0: bright pass + downsample, 1: downsample, 2: upsample
uniform sampler2D uS;
uniform vec2 uPx;
uniform int uMode;
in vec2 vU;
out vec4 o;
#define X(a, b) texture(uS, vU + uPx * vec2(a, b)).rgb
void main() {
  vec3 c;
  if (uMode < 2) {
    c = (X(0, 0) * 4. + X(1, 1) + X(-1, -1) + X(1, -1) + X(-1, 1)) / 8.;
    if (uMode < 1) { c = min(c, 40.); float b = max(c.r, max(c.g, c.b)); c *= smoothstep(.7, 1.8, b); }
  } else c = (X(-2, 0) + X(2, 0) + X(0, -2) + X(0, 2) + (X(1, 1) + X(-1, -1) + X(1, -1) + X(-1, 1)) * 2.) / 12.;
  o = vec4(c, 1);
}
