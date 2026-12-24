// node pack.mjs <baked places dir> <out dir> [kinds...]: the rooms rooms.py built and lit, as the game loads them: one GLB a room
// (whole millimetres, meshopt), its light map, and the two sheets they all share (goods, surfaces) as WebP.
// The packed vertex, by attribute: POSITION mm; NORMAL; TEXCOORD_0 (a cell of goods.webp x 16384, or a surface's own metres x 1024);
// TEXCOORD_1 the light map; COLOR_0 the tint's square root and how much it shines by itself; _LIGHT the lamps' light and (a) the day's,
// square roots, at the corners; _MAT the surface's layer (32: goods), its gloss, whether it has a place on the light map.
import fs from 'node:fs';
import path from 'node:path';
import { Document } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { io } from '../pipeline.mjs';

const [src, out, ...kinds] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
await MeshoptEncoder.ready;
const TYPES = { float32: Float32Array, uint32: Uint32Array };

/** A part's corners that differ by nothing but the grain of their baked light made one, with the mean of it (the weapons' faces come with corners of their own). */
function welded(p) {
  const n = p.p.length / 3;
  const first = new Map();
  const to = new Uint32Array(n);
  const count = [];
  const keep = [];
  for (let i = 0; i < n; i++) {
    const at = (a, k, by) => Array.from(p[a].subarray(i * k, i * k + k), (x) => Math.round(x * by)).join();
    const key = [at('p', 3, 1000), at('n', 3, 127), at('uv', 2, 16384), at('t', 3, 255), at('m', 3, 255), at('lm', 2, 65535)].join('|');
    let j = first.get(key);
    if (j === undefined) first.set(key, (j = keep.push(i) - 1)), count.push(0);
    to[i] = j;
    count[j]++;
  }
  const pick = (a, k) => Float32Array.from(keep.flatMap((i) => Array.from(p[a].subarray(i * k, i * k + k))));
  const l = new Float32Array(keep.length * 4);
  for (let i = 0; i < n; i++) for (let q = 0; q < 4; q++) l[to[i] * 4 + q] += p.l[i * 4 + q] / count[to[i]];
  const i = [];
  for (let t = 0; t < p.i.length; t += 3) {
    const [a, b, c] = [to[p.i[t]], to[p.i[t + 1]], to[p.i[t + 2]]];
    if (a !== b && b !== c && c !== a) i.push(a, b, c);
  }
  return { p: pick('p', 3), n: pick('n', 3), uv: pick('uv', 2), t: pick('t', 3), m: pick('m', 3), lm: pick('lm', 2), l, i: Uint32Array.from(i) };
}

for (const kind of kinds) {
  const head = JSON.parse(fs.readFileSync(path.join(src, `${kind}.json`), 'utf8'));
  const bin = fs.readFileSync(path.join(src, `${kind}.bin`));
  const read = ([at, type, shape]) => {
    const n = shape.reduce((a, b) => a * b, 1);
    return new TYPES[type](bin.buffer.slice(bin.byteOffset + at, bin.byteOffset + at + n * 4));
  };
  const doc = new Document();
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const buffer = doc.createBuffer();
  const scene = doc.createScene();
  const mesh = (name, keys) => {
    const parts = keys.map((k) => Object.fromEntries(Object.entries(head.parts[k]).map(([a, d]) => [a, read(d)]))).map(welded);
    const n = parts.reduce((s, p) => s + p.p.length / 3, 0);
    const pos = new Int16Array(n * 3), nrm = new Int8Array(n * 3), uv = new Int16Array(n * 2), lm = new Uint16Array(n * 2), col = new Uint8Array(n * 4), light = new Uint8Array(n * 4), mat = new Uint8Array(n * 4);
    const index = [];
    let v = 0;
    const sq = (x) => Math.round(Math.sqrt(Math.min(1, Math.max(0, x))) * 255);
    for (const p of parts) {
      const m = p.p.length / 3;
      for (const i of p.i) index.push(i + v);
      for (let i = 0; i < m; i++, v++) {
        // The plan's (across, in, up) to the game's (x, y up, z out to the street).
        const [x, d, h] = p.p.subarray(i * 3, i * 3 + 3);
        pos.set([Math.round(x * 1000), Math.round(h * 1000), Math.round(-d * 1000)], v * 3);
        const [a, b, c] = p.n.subarray(i * 3, i * 3 + 3);
        const l = Math.hypot(a, b, c) || 1;
        nrm.set([Math.round((a / l) * 127), Math.round((c / l) * 127), Math.round((-b / l) * 127)], v * 3);
        const layer = p.m[i * 3];
        const k = layer >= 32 || name === 'glass' ? 16384 : 1024;
        uv.set([Math.round(p.uv[i * 2] * k), Math.round(p.uv[i * 2 + 1] * k)], v * 2);
        lm.set([Math.round(p.lm[i * 2] * 65535), Math.round(p.lm[i * 2 + 1] * 65535)], v * 2);
        col.set([sq(p.t[i * 3]), sq(p.t[i * 3 + 1]), sq(p.t[i * 3 + 2]), Math.round(p.m[i * 3 + 2] * 255)], v * 4);
        light.set([0, 1, 2, 3].map((q) => Math.round(p.l[i * 4 + q] * 255)), v * 4);
        mat.set([layer, Math.round(p.m[i * 3 + 1] * 255), layer < 32 && name === 'room' && p.lm.some((q) => q > 0) ? 1 : 0, 0], v * 4);
      }
    }
    const acc = (type, array, norm = false) => doc.createAccessor().setType(type).setArray(array).setNormalized(norm).setBuffer(buffer);
    const prim = doc.createPrimitive().setIndices(acc('SCALAR', n > 65535 ? new Uint32Array(index) : new Uint16Array(index)))
      .setAttribute('POSITION', acc('VEC3', pos)).setAttribute('NORMAL', acc('VEC3', nrm, true)).setAttribute('TEXCOORD_0', acc('VEC2', uv));
    if (name !== 'glass') prim.setAttribute('TEXCOORD_1', acc('VEC2', lm, true)).setAttribute('COLOR_0', acc('VEC4', col, true)).setAttribute('_LIGHT', acc('VEC4', light, true)).setAttribute('_MAT', acc('VEC4', mat));
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
    return n;
  };
  const n = mesh('room', ['S', 'G']);
  if (head.parts.V) mesh('glass', ['V']);
  // What moves in the bank: the vault's door, from its hinge, the gate, and one load of its money.
  if (head.parts.D) mesh('vault', ['D']);
  if (head.parts.E) mesh('gate', ['E']);
  if (head.parts.F) mesh('load', ['F']);
  // What the story puts into the flat, piece by piece (src/sim/home.ts KEEPSAKES).
  for (let i = 0; head.parts[`T${i}`]; i++) mesh(`keepsake${i}`, [`T${i}`]);
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
  const glb = await io.writeBinary(doc);
  fs.writeFileSync(path.join(out, `${kind}.glb`), glb);
  const light = await sharp(path.join(src, `${kind}_light.png`)).removeAlpha().webp({ quality: 80, smartSubsample: true, effort: 6 }).toBuffer();
  fs.writeFileSync(path.join(out, `${kind}_light.webp`), light);
  console.log(kind, n, 'vertices', (glb.length / 1024).toFixed(0), 'KB, light', (light.length / 1024).toFixed(0), 'KB');
}
for (const [name, quality] of [['goods', 82], ['surfaces', 80]]) {
  const b = await sharp(path.join(src, `${name}.png`)).webp({ quality, smartSubsample: true, effort: 6 }).toBuffer();
  fs.writeFileSync(path.join(out, `${name}.webp`), b);
  console.log(name, (b.length / 1024).toFixed(0), 'KB');
}
