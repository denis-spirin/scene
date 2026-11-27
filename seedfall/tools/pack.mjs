// Packer for the release file. Input: plain HTML string. Output: Buffer with the shipped file.
//
// Shipped file = UTF-16LE with BOM:
//   <script>D='<data>';eval(unescape(escape('<decoder>').replace(/u(..)/g,'$1%')))</script>
// - The BOM makes every browser decode the file as UTF-16LE, also over HTTP with a
//   "charset=utf-8" header (BOM sniffing wins over the header), and from file://.
// - <data>: context-mixing (tools/cm.mjs) + rANS output in radix 63230; each UTF-16 code unit
//   carries ~15.95 bits. All units are >= 0x100 and not surrogates, so no escaping is needed.
// - <decoder>: the ASCII decoder source, two characters per code unit (1 byte per char).
// - The decoder runs on load, decodes the original HTML and replaces the document with
//   document.write (implicit document.open), so the DOM is the same as the unpacked page.
import fs from 'node:fs';
import { minify } from 'terser';
import * as cm from './cm.mjs';

export const PARAMS_FILE = new URL('./pack-params.json', import.meta.url);
export const loadParams = () => JSON.parse(fs.readFileSync(PARAMS_FILE, 'utf8'));

// Runs a decoder source in node and returns what it writes to the document.
export function runDecoder(dec, D) {
  let out = null;
  const document = { write: (s) => { out = s; }, close() {} };
  const onload = new Function('D', 'document', 'var onload;' + dec + ';return onload')(D, document);
  onload();
  return out;
}

const pairs = (s) => {
  if (s.length & 1) s += ';';
  let u = '';
  for (let i = 0; i < s.length; i += 2) u += String.fromCharCode(s.charCodeAt(i) << 8 | s.charCodeAt(i + 1));
  return u;
};

// pad: optional target size in bytes (>= packed size, even). Padding is spaces after </script>.
export async function pack(html, { params = loadParams(), pad = 0 } = {}) {
  const bytes = Buffer.from(html, 'utf8');
  const ib = bytes.every((c) => c < 128) ? 7 : 8;
  const probs = cm.model(bytes, params, ib);
  const D = cm.toUnits(cm.encode(bytes, probs, params.P, ib));
  const src = cm.decoderSource(params, bytes.length, ib);
  const dec = (await minify(src, { ecma: 2020, mangle: true, compress: { passes: 2 } })).code.replace(/;$/, '');
  if (!/^[\x20-\x7e]+$/.test(dec)) throw new Error('pack: decoder is not printable ASCII');
  if (runDecoder(dec, D) !== html) throw new Error('pack: decoder round trip failed');
  let doc = `<script>D='${D}';eval(unescape(escape('${pairs(dec)}').replace(/u(..)/g,'$1%')))</script>`;
  const size = 2 + doc.length * 2;
  if (pad) {
    if (pad < size || (pad - size) & 1) throw new Error(`pack: cannot pad ${size} to ${pad}`);
    doc += ' '.repeat((pad - size) / 2);
  }
  return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(doc, 'utf16le')]);
}
