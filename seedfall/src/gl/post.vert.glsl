// Full-screen triangle at the far plane (the sky pass draws only where the depth buffer is clear)
out vec2 vU;
void main() { vU = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; gl_Position = vec4(vU * 2. - 1., 1, 1); }
