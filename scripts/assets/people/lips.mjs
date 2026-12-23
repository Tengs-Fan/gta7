// Lips with a colour of their own, for a face whose scan has them hardly redder than the skin: an open mouth is a hole cut
// in it otherwise. build.mjs paints them as it packs an atlas; the export's raw atlases are not kept, so
//   node scripts/assets/people/lips.mjs <name>
// paints those of a person packed without (once: it paints over what is there).
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

/** By person: the lips' outline in his atlas (as a share of its width and height), and what their colour is multiplied by. */
const LIPS = {
  business_female_04: {
    outline: [[1369, 568], [1385, 559], [1400, 555], [1409, 557], [1417, 555], [1432, 561], [1449, 569], [1432, 576], [1420, 583], [1409, 584], [1394, 581], [1379, 572]].map(([x, y]) => [x / 2048, y / 1024]),
    tint: [0.82, 0.6, 0.63],
  },
};

/** Paints them on an atlas of RGBA bytes, `w` by `h`. */
export async function paintLips(name, rgba, w, h) {
  const lips = LIPS[name.toLowerCase()];
  if (!lips) return rgba;
  const shape = `<svg width="${w}" height="${h}"><rect width="100%" height="100%"/><polygon fill="#fff" points="${lips.outline.map(([x, y]) => `${x * w},${y * h}`).join(' ')}"/></svg>`;
  const mask = await sharp(Buffer.from(shape)).blur(0.9).extractChannel(0).raw().toBuffer();
  const px = Buffer.from(rgba);
  for (let i = 0; i < w * h; i++) if (mask[i]) for (let k = 0; k < 3; k++) px[i * 4 + k] = Math.round(px[i * 4 + k] * (1 - (mask[i] / 255) * (1 - lips.tint[k])));
  return px;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const file = new URL(`../../../src/assets/people/${process.argv[2]}.glb`, import.meta.url).pathname;
  const glb = readFileSync(file);
  const n = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + n));
  const view = json.bufferViews[json.images[json.materials[0].pbrMetallicRoughness.baseColorTexture.index].bufferView];
  const at = 28 + n + (view.byteOffset ?? 0);
  const { data, info } = await sharp(glb.subarray(at, at + view.byteLength)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = await paintLips(process.argv[2], data, info.width, info.height);
  // (In the place of the old one, as good as still fits: nothing after it moves.)
  for (let quality = 92; quality >= 76; quality--) {
    const webp = await sharp(px, { raw: { width: info.width, height: info.height, channels: 4 } }).webp({ quality, alphaQuality: 80, effort: 6 }).toBuffer();
    if (webp.length > view.byteLength) continue;
    webp.copy(glb, at);
    glb.fill(0, at + webp.length, at + view.byteLength);
    writeFileSync(file, glb);
    console.log(process.argv[2], 'quality', quality, webp.length, 'of', view.byteLength);
    break;
  }
}
