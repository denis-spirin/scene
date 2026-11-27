// Build: bundles src/main.js into one self-contained HTML file.
//   node build.mjs          -> dev.html (debug hooks, readable) + index.html (release, packed)
//   node build.mjs --dev    -> dev.html only (fast)
//   node build.mjs --tune   -> also search packer parameters for the current source and save
//                              them to tools/pack-params.json (deterministic, ~4-5 min)
import esbuild from 'esbuild';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { minify } from 'terser';
import { pack, loadParams, PARAMS_FILE } from './tools/pack.mjs';
import { tune } from './tools/tune.mjs';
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
  const js = r.outputFiles[0].text.trim();
  if (debug) return js;
  // Second pass: terser's renaming and compression make the packed file ~3% smaller.
  // reduce_vars off: the code gets longer but packs ~30 bytes smaller.
  return (await minify(js, { ecma: 2022, compress: { passes: 2, reduce_vars: false }, mangle: true, format: { ascii_only: true } })).code;
}

const shell = fs.readFileSync('src/shell.html', 'utf8');
const html = (js, size) => shell.replace('/*JS*/', () => js).replace('SIZE00', size);
const fmt = (n) => n.toLocaleString('en-US').padStart(6, '0');

fs.writeFileSync('dev.html', html(await bundle(true), 'dev'));
if (!devOnly) {
  const js = await bundle(false);
  let params = loadParams();
  if (process.argv.includes('--tune')) {
    const b = Buffer.from(html(js, '00,000'));
    ({ p: params } = tune(b, b.every((c) => c < 128) ? 7 : 8, params, { maxEvals: 250, log: (s) => console.log('tune', s) }));
    fs.writeFileSync(PARAMS_FILE, JSON.stringify(params) + '\n');
  }
  // The title screen shows the size of the file, and the size text is inside the packed data.
  // Pack with a guess, then with the resulting size, until the file is not larger than the
  // number it shows; then pad it (with spaces after the script) to exactly that number.
  let n = (await pack(html(js, '00,000'), { params })).length, out;
  for (;;) {
    out = await pack(html(js, fmt(n)), { params });
    if (out.length <= n) break;
    n = out.length;
  }
  if (out.length < n) out = await pack(html(js, fmt(n)), { params, pad: n });
  fs.writeFileSync('index.html', out);
  const plain = Buffer.from(html(js, fmt(n)));
  console.log(`js min      ${js.length} bytes`);
  console.log(`html plain  ${plain.length} bytes (gzip ${zlib.gzipSync(plain, { level: 9 }).length})`);
  console.log(`index.html  ${out.length} bytes  <- shipped`);
}
