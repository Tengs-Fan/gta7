// node scripts/assets/people/cloth.mjs [sheet.jpg] : which of each person's clothes are of one plain colour, so the game
// may wear them in another (src/render/people/cloth.ts). Reads the built GLBs, writes src/assets/people/cloth.json:
// { person: { top?: [r, g, b, spread], legs?: [...], apart?: 1 } }, linear colours (apart: the trousers are not of the shirt's); a garment whose colour is near the skin's, or that
// has no one colour, is left out. With a path, a picture of the texels each key takes.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { io } from '../pipeline.mjs';

const dir = new URL('../../../src/assets/people/', import.meta.url).pathname;
await MeshoptDecoder.ready;
io.registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const lin = Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** How far `c` is from the colour `key` whatever the light on it (the sine of the angle between them): the shader's own measure. */
export const off = (c, key) => {
  const k = (c[0] * key[0] + c[1] * key[1] + c[2] * key[2]) / (key[0] ** 2 + key[1] ** 2 + key[2] ** 2);
  return Math.hypot(c[0] - key[0] * k, c[1] - key[1] * k, c[2] - key[2] * k) / (Math.hypot(...c) + 0.03);
};
/** Wholly of the colour, and not at all, in the shader. */
const whole = (c, key, spread) => off(c, key) < spread * 0.75 && lum(c) > lum(key) * 0.25 && lum(c) < lum(key) * 3.5;
const none = (c, key, spread) => off(c, key) > spread * 1.25 || lum(c) < lum(key) * 0.12;
const near = (c, key, spread) => off(c, key) < spread && lum(c) > lum(key) * 0.2 && lum(c) < lum(key) * 4;
const PARTS = { top: new Set([1, 2, 3, 6, 7, 10, 11]), legs: new Set([14, 15, 18, 19]), skin: new Set([9, 13, ...Array.from({ length: 30 }, (_, i) => 29 + i)]) };

const mean = (list) => list.reduce((a, c) => [a[0] + c[0], a[1] + c[1], a[2] + c[2]], [0, 0, 0]).map((v) => v / Math.max(1, list.length));
const EVEN = 0.9;
/** The story's contacts (render/avatars.ts CONTACT_CAST) always wear their own. */
const OWN = ['business_female_02', 'business_female_04', 'business_male_05'];
const cloth = {};
const sheet = [];
for (const f of readdirSync(dir).filter((f) => f.endsWith('.glb') && !OWN.includes(f.slice(0, -4)))) {
  const root = (await io.readBinary(readFileSync(dir + f))).getRoot();
  const prim = root.listNodes().find((n) => n.getName() === 'lod0').getMesh().listPrimitives()[0];
  const { data, info } = await sharp(root.listMaterials()[0].getBaseColorTexture().getImage()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const [uv, bone, weight, index] = [prim.getAttribute('TEXCOORD_0'), prim.getAttribute('_BONE'), prim.getAttribute('_WEIGHT'), prim.getIndices()];
  const at = (u, v) => { const o = (Math.min(info.height - 1, Math.max(0, Math.floor(v * info.height))) * info.width + Math.min(info.width - 1, Math.max(0, Math.floor(u * info.width)))) * 4; return [lin[data[o]], lin[data[o + 1]], lin[data[o + 2]]]; };
  const texels = { top: [], legs: [], skin: [] };
  let seed = 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let t = 0; t < index.getCount(); t += 3) {
    const v = [0, 1, 2].map((i) => index.getScalar(t + i));
    const w = weight.getElement(v[0], []);
    const b = bone.getElement(v[0], [])[w.indexOf(Math.max(...w))];
    const part = Object.keys(PARTS).find((k) => PARTS[k].has(b));
    if (!part) continue;
    const c = v.map((i) => uv.getElement(i, []));
    const area = Math.abs((c[1][0] - c[0][0]) * (c[2][1] - c[0][1]) - (c[2][0] - c[0][0]) * (c[1][1] - c[0][1])) * info.width * info.height;
    for (let n = Math.max(1, Math.round(area / 12)); n > 0; n--) {
      let [x, y] = [rnd(), rnd()];
      if (x + y > 1) [x, y] = [1 - x, 1 - y];
      texels[part].push(at(c[0][0] + (c[1][0] - c[0][0]) * x + (c[2][0] - c[0][0]) * y, c[0][1] + (c[1][1] - c[0][1]) * x + (c[2][1] - c[0][1]) * y));
    }
  }
  // Skin: the hands', but for gloves (told by the head's being unlike them is not needed: a gloved hand only makes the test stricter).
  const skin = mean(texels.skin);
  const entry = {};
  for (const part of ['top', 'legs']) {
    const all = texels[part];
    // The colour most of the garment is within a spread of: tried from a few dozen of its own texels.
    let best = null;
    for (let i = 0; i < 60; i++) {
      const seedColour = all[Math.floor((i + 0.5) / 60 * all.length)];
      if (lum(seedColour) < 0.004) continue;
      for (const spread of [0.09, 0.13, 0.18]) {
        const in1 = all.filter((c) => near(c, seedColour, spread));
        const key = mean(in1);
        const share = all.filter((c) => near(c, key, spread)).length / all.length;
        const score = share - spread * 1.2;
        if (!best || score > best.score) best = { key, spread, share, score };
      }
    }
    if (!best) continue;
    const bare = off(skin, best.key);
    if (process.argv[3]) console.log(f, part, best.share.toFixed(2), 'spread', best.spread, 'skin', bare.toFixed(2), best.key.map((v) => v.toFixed(3)).join(' '));
    // Faded or worn cloth would be dyed in blotches: nearly all of what is of the colour at all has to be wholly.
    const part1 = all.filter((c) => !none(c, best.key, best.spread)).length;
    const even = all.filter((c) => whole(c, best.key, best.spread)).length / Math.max(1, part1);
    if (process.argv[3]) console.log('   even', even.toFixed(2));
    if (best.share > 0.58 && even > EVEN && bare > best.spread + 0.08) entry[part] = [...best.key, best.spread].map((v) => Math.round(v * 1e4) / 1e4);
  }
  // Trousers partly of the shirt's colour (blue jeans under a blue shirt) must not take its new one in patches.
  if (entry.top && texels.legs.filter((c) => near(c, entry.top, entry.top[3])).length / texels.legs.length < 0.9) entry.apart = 1;
  cloth[f.replace('.glb', '')] = entry;
  if (process.argv[2]) {
    const px = Buffer.alloc(info.width * info.height * 3);
    for (let i = 0; i < info.width * info.height; i++) {
      const c = [lin[data[i * 4]], lin[data[i * 4 + 1]], lin[data[i * 4 + 2]]];
      const hit = (k) => entry[k] && i % info.width < info.width / 2 && near(c, entry[k], entry[k][3]);
      const l = 0.3 * data[i * 4] + 0.6 * data[i * 4 + 1] + 0.1 * data[i * 4 + 2];
      const to = hit('top') ? [l * 0.3 + 40, l + 40, l * 0.3 + 40] : hit('legs') ? [l * 0.3 + 40, l * 0.3 + 40, l + 80] : [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
      for (let k = 0; k < 3; k++) px[i * 3 + k] = Math.min(255, to[k]);
    }
    const w = 260;
    sheet.push(await sharp(px, { raw: { width: info.width, height: info.height, channels: 3 } }).resize(w, Math.round((w * info.height) / info.width)).png().toBuffer());
  }
}
writeFileSync(`${dir}cloth.json`, `${JSON.stringify(cloth)}\n`);
console.log(Object.values(cloth).filter((c) => c.top).length, 'tops', Object.values(cloth).filter((c) => c.legs).length, 'legs of', Object.keys(cloth).length);
if (process.argv[2]) {
  const h = (await sharp(sheet[0]).metadata()).height;
  const cols = 8;
  await sharp({ create: { width: cols * 262, height: Math.ceil(sheet.length / cols) * (h + 2), channels: 3, background: '#000' } })
    .composite(sheet.map((input, i) => ({ input, left: (i % cols) * 262, top: Math.floor(i / cols) * (h + 2) }))).jpeg({ quality: 80 }).toFile(process.argv[2]);
}
