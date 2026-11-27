// Prints the minified size of each source file. Use it to see what a change costs.
import esbuild from 'esbuild';
import fs from 'node:fs';
import { minGLSL } from './minglsl.mjs';
let tot = 0;
const row = (n, b) => { tot += b; console.log(String(b).padStart(7), n); };
for (const f of fs.readdirSync('src/gl')) row('src/gl/' + f, minGLSL(fs.readFileSync('src/gl/' + f, 'utf8')).length);
for (const f of fs.readdirSync('src')) if (f.endsWith('.js') && f != 'debug.js')
  row('src/' + f, (await esbuild.transform(fs.readFileSync('src/' + f, 'utf8'), { minify: true, define: { DEBUG: 'false' } })).code.length);
console.log(String(tot).padStart(7), 'total (before bundling and packing)');
