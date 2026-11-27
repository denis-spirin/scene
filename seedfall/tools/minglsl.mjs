// Small GLSL minifier: removes comments and whitespace. Keeps preprocessor lines intact.
export function minGLSL(s) {
  s = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  let out = '';
  for (let l of s.split('\n')) {
    l = l.trim();
    if (!l) continue;
    if (l[0] === '#') { out += (out.endsWith('\n') || !out ? '' : '\n') + l.replace(/\s+/g, ' ') + '\n'; continue; }
    l = l.replace(/\s+/g, ' ').replace(/ ?([{}()\[\];,=+\-*\/<>!?:&|^%]) ?/g, '$1');
    out += (out && !out.endsWith('\n') && /\w$/.test(out) && /^\w/.test(l) ? ' ' : '') + l;
  }
  return out;
}

