in vec2 vU;
in vec4 vC;
flat in float vM;
out vec4 o;
void main() {
  float a = vM < 1.5 ? max(1. - dot(vU, vU), 0.) : 1. - vU.x * vU.x;
  o = vC * a * a;
}
