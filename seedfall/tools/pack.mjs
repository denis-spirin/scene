// Packer for the release file. Input: plain HTML string. Output: Buffer with the shipped file.
// Stage 1 (now): no packing. The size pass replaces this.
export async function pack(html) {
  return Buffer.from(html);
}
