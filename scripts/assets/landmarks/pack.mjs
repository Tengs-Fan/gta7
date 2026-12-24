// node pack.mjs <dir of export.py's .bin files> <out dir> <kind...>: a landmark's two models in one GLB (nodes "near" and "far"), as the game loads
// them (src/render/city/sightView.ts). The packed vertex: POSITION in whole steps of the node's scale from its place; NORMAL; TEXCOORD_0 the metres of
// its surface x 64 (glass: bays and storeys x 64); _TINT the tint's square root and (a) what of the sky it sees; _KIND the surface's layer
// (models.py LAYERS), how much of the building's own light falls on it, whether the far model paints the floors' edges.
import fs from 'node:fs';
import path from 'node:path';
import { Document } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { io } from '../pipeline.mjs';

const [src, out, ...kinds] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
await MeshoptEncoder.ready;
const K = 16;
const sq = (x) => Math.round(Math.sqrt(Math.min(1, Math.max(0, x))) * 255);
for (const kind of kinds) {
  const doc = new Document();
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const buffer = doc.createBuffer();
  const scene = doc.createScene();
  const told = [];
  for (const lod of ['near', 'far']) {
    const file = fs.readFileSync(path.join(src, `${kind}-${lod}.bin`));
    const n = file.readUInt32LE(0);
    const f = new Float32Array(file.buffer.slice(file.byteOffset + 4, file.byteOffset + 4 + n * K * 4));
    // The model's (right, in, up) to the game's (x, y up, z out to the street).
    const at = (i) => [f[i * K], f[i * K + 2], -f[i * K + 1]];
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) at(i).forEach((v, k) => ((lo[k] = Math.min(lo[k], v)), (hi[k] = Math.max(hi[k], v))));
    const mid = lo.map((v, k) => (v + hi[k]) / 2);
    const step = Math.max(...lo.map((v, k) => (hi[k] - v) / 2)) / 32000;
    const first = new Map();
    const verts = [];
    const index = [];
    for (let i = 0; i < n; i++) {
      const [a, b, c] = [f[i * K + 3], f[i * K + 5], -f[i * K + 4]];
      const l = Math.hypot(a, b, c) || 1;
      const v = [
        ...at(i).map((p, k) => Math.round((p - mid[k]) / step)), ...[a, b, c].map((p) => Math.round((p / l) * 127)), ...[0, 1].map((k) => Math.round(f[i * K + 6 + k] * 64)),
        ...[0, 1, 2].map((k) => sq(f[i * K + 8 + k])), Math.round(f[i * K + 12] * 63) * 4, f[i * K + 11], Math.round(f[i * K + 13] * 255), Math.round(f[i * K + 14]) * 255, 0,
      ];
      const key = v.join();
      let j = first.get(key);
      if (j === undefined) first.set(key, (j = verts.push(v) - 1));
      index.push(j);
    }
    const pick = (T, from, k) => T.from(verts.flatMap((v) => v.slice(from, from + k)));
    const acc = (type, array, norm = false) => doc.createAccessor().setType(type).setArray(array).setNormalized(norm).setBuffer(buffer);
    const prim = doc.createPrimitive().setIndices(acc('SCALAR', verts.length > 65535 ? new Uint32Array(index) : new Uint16Array(index)))
      .setAttribute('POSITION', acc('VEC3', pick(Int16Array, 0, 3))).setAttribute('NORMAL', acc('VEC3', pick(Int8Array, 3, 3), true)).setAttribute('TEXCOORD_0', acc('VEC2', pick(Int16Array, 6, 2)))
      .setAttribute('_TINT', acc('VEC4', pick(Uint8Array, 8, 4), true)).setAttribute('_KIND', acc('VEC4', pick(Uint8Array, 12, 4)));
    scene.addChild(doc.createNode(lod).setMesh(doc.createMesh(lod).addPrimitive(prim)).setTranslation(mid).setScale([step, step, step]));
    told.push(`${lod} ${n / 3} triangles ${verts.length} vertices`);
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
  const glb = await io.writeBinary(doc);
  fs.writeFileSync(path.join(out, `${kind}.glb`), glb);
  console.log(kind, told.join(', '), (glb.length / 1024).toFixed(0), 'KB');
}
