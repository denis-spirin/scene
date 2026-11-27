import { cv } from './gl.js';
import { gen, L } from './level.js';
import { buildMesh } from './mesh.js';
import * as R from './render.js';
import { debugInit } from './debug.js';

const G = { seed: 12345, floor: 1 };
G.load = (floor) => {
  gen(G.seed, G.floor = floor);
  R.setLevel(buildMesh());
  R.cam.x = L.sx; R.cam.y = L.sy + 1.6; R.cam.z = L.sz; R.cam.yaw = 0; R.cam.pitch = 0;
};
function size() { cv.width = innerWidth; cv.height = innerHeight; }
onresize = size; size();
G.load(1);
if (DEBUG) debugInit(G);
function loop(t) {
  t /= 1000;
  R.light(R.cam.x, R.cam.y, R.cam.z, 7, .5, .45, .4);
  if (DEBUG) D.draw(t);
  R.render(t);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
