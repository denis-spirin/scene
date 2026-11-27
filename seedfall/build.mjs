// Build: bundles src/main.js into one self-contained HTML file.
//   node build.mjs          -> dev.html (debug hooks, readable) + index.html (release)
//   node build.mjs --dev    -> dev.html only (fast)
import esbuild from 'esbuild';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { pack } from './tools/pack.mjs';
import { minGLSL } from './tools/minglsl.mjs';

const devOnly = process.argv.includes('--dev');

const glsl = (min) => ({
  name: 'glsl',
  setup(b) {
    b.onLoad({ filter: /\.glsl$/ }, async (a) => {
      const s = await fs.promises.readFile(a.path, 'utf8');
      return { contents: min ? minGLSL(s) : s, loader: 'text' };
    });
  },
});

async function bundle(debug) {
  const r = await esbuild.build({
    entryPoints: ['src/main.js'],
    bundle: true,
    write: false,
    format: 'iife',
    minify: !debug,
    mangleProps: debug ? undefined : /^[a-z][A-Za-z0-9]*_$/,
    define: { DEBUG: String(debug) },
    plugins: [glsl(!debug)],
    target: 'es2022',
    legalComments: 'none',
  });
  return r.outputFiles[0].text.trim();
}

const shell = fs.readFileSync('src/shell.html', 'utf8');
const html = (js, size) => shell.replace('/*JS*/', () => js).replace('SIZE00', size);

fs.writeFileSync('dev.html', html(await bundle(true), 'dev'));
if (!devOnly) {
  const js = await bundle(false);
  // The title screen shows the size of the file. The size text is part of the file, so repeat until stable.
  let size = '00,000', out;
  for (let i = 0; i < 6; i++) {
    out = await pack(html(js, size));
    const s = out.length.toLocaleString('en-US').padStart(6, '0');
    if (s === size) break;
    size = s;
  }
  fs.writeFileSync('index.html', out);
  const plain = Buffer.from(html(js, size));
  console.log(`js min      ${js.length} bytes`);
  console.log(`html plain  ${plain.length} bytes (gzip ${zlib.gzipSync(plain, { level: 9 }).length})`);
  console.log(`index.html  ${out.length} bytes  <- shipped`);
}
