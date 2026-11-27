// Main vertex shader. With "#define I" it is the instanced variant.
layout(location=0) in vec3 aP;
layout(location=1) in vec3 aN;
#ifdef I
layout(location=2) in mat4 aM;
layout(location=6) in vec4 aC; // tint rgb, material
layout(location=7) in vec4 aE; // emissive mask gain, uv scale, ao, flat glow
#else
layout(location=2) in vec2 aC; // material, ao
#endif
uniform mat4 uVP;
out vec3 vP, vN, vO, vQ;
out vec4 vC, vE;
void main() {
#ifdef I
  vec3 s = vec3(dot(aM[0].xyz, aM[0].xyz), dot(aM[1].xyz, aM[1].xyz), dot(aM[2].xyz, aM[2].xyz));
  vec4 w = aM * vec4(aP, 1.);
  vN = mat3(aM) * (aN / s);
  vO = aP * sqrt(s) * aE.y;
  vC = aC; vE = aE;
#else
  vec4 w = vec4(aP, 1.);
  vN = aN;
  vO = aP * .5;
  vC = vec4(1, 1, 1, aC.x); vE = vec4(1, 0, aC.y, 0);
#endif
  vQ = aN;
  vP = w.xyz;
  gl_Position = uVP * w;
}
