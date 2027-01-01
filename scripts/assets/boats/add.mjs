#!/usr/bin/env node
// Packs the boats built by build.py into src/assets and lists them in the manifest and LICENSES-ASSETS.md:
//   blender -b --factory-startup -P scripts/assets/boats/build.py -- <raw dir> speedboat,dinghy,cruiser,sloop,lobster,jetski,rowboat,policeboat
//   node scripts/assets/boats/add.mjs <raw dir> speedboat,dinghy,cruiser,sloop,lobster,jetski,rowboat,policeboat
// Two levels, near and far, each of a left half (the game mirrors it) and what stands across the middle, one primitive a
// finish; the first texture coordinate is how open the point is to the sky (build.py's shade), the second unused.
import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { compact, faced, join, quantized, skinLevel, weld } from '../cars/pack.mjs';
import { OUT_DIR, ROOT, readSources } from '../lib.mjs';
import { writeLicenses } from '../licenses.mjs';

/** Positions are stored as shares of this (m): a sailing boat's mast reaches past the others'. */
const SPANS = { sloop: 16 };
/** Per level: how far the simplified skin may lie from the built one (m), its normals' weight, the pieces it has. */
const LEVELS = [
  { error: 0.0022, normal: 0.03, open: 0.012, lod: 0, merge: {} },
  { error: 0.018, normal: 0.05, open: 0.03, lod: 2, merge: { gap: 'white', satin: 'chrome' } },
];

await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
const [raw, kinds] = process.argv.slice(2);
const manifestFile = path.join(OUT_DIR, 'manifest.json');
const entries = new Map(JSON.parse(fs.readFileSync(manifestFile, 'utf8')).entries.map((e) => [e.id, e]));
const round = (a) => a.map((v) => +v.toFixed(3));

for (const kind of kinds.split(',')) {
  const head = JSON.parse(fs.readFileSync(path.join(raw, `${kind}.json`), 'utf8'));
  const b = fs.readFileSync(path.join(raw, `${kind}.bin`));
  const bin = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const arr = (n) => {
    const [at, len, type] = head.arrays[n];
    return new (type === 'f' ? Float32Array : Uint32Array)(bin, at, len);
  };
  const SPAN = SPANS[kind] ?? 8;
  const doc = new Document();
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  const buffer = doc.createBuffer();
  const scene = doc.createScene(kind);
  const mats = new Map();
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const counts = [];
  LEVELS.forEach((level, l) => {
    let count = 0;
    for (const side of ['half', 'whole']) {
      const list = side === 'whole' ? [] : head.skins.flatMap((s) => skinLevel({ names: s.names, V: arr(`V${s.id}`), N: arr(`N${s.id}`), UV: arr(`UV${s.id}`), F: arr(`F${s.id}`), label: arr(`label${s.id}`) }, level));
      for (const p of head.pieces.filter((q) => q.whole === (side === 'whole') && q.lod >= level.lod)) {
        const w = weld(arr(`P${p.id}`), arr(`N${p.id}`), arr(`U${p.id}`));
        const A = new Float32Array((w.P.length / 3) * 4);
        for (let i = 0; i < w.P.length / 3; i++) A.set([w.N[i * 3], w.N[i * 3 + 1], w.N[i * 3 + 2], w.U[i * 2]], i * 4);
        const [index] = MeshoptSimplifier.simplifyWithAttributes(w.index, w.P, 3, A, 4, [level.normal, level.normal, level.normal, level.open], null, 0, level.error * (l ? 1 : 0.7), ['ErrorAbsolute']);
        if (index.length) list.push(compact(level.merge[p.name] ?? p.name, index, w.P, w.N, w.U));
      }
      if (list.length === 0) continue;
      const mesh = doc.createMesh(`l${l}.${side}`);
      for (const g of [...new Set(list.map((q) => q.name))].map((n) => faced(join(n, list.filter((q) => q.name === n))))) {
        if (!mats.has(g.name)) mats.set(g.name, doc.createMaterial(g.name));
        const prim = doc.createPrimitive().setMaterial(mats.get(g.name));
        prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(g.index).setBuffer(buffer));
        prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setNormalized(true).setArray(quantized(g.P, SPAN, 2)).setBuffer(buffer));
        prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setNormalized(true).setArray(quantized(g.N, 1, 64)).setBuffer(buffer));
        prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setNormalized(true).setArray(quantized(g.U, 1, 512)).setBuffer(buffer));
        mesh.addPrimitive(prim);
        count += (g.index.length / 3) * (side === 'half' ? 2 : 1);
        for (let i = 0; i < g.P.length; i++) {
          const [k, v] = [i % 3, g.P[i]];
          lo[k] = Math.min(lo[k], side === 'half' && k === 0 ? -v : v);
          hi[k] = Math.max(hi[k], v);
        }
      }
      scene.addChild(doc.createNode(mesh.getName()).setMesh(mesh).setScale([SPAN, SPAN, SPAN]));
    }
    counts.push(count);
  });
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const glb = Buffer.from(await io.writeBinary(doc));
  const [id, file] = [`veh.boat.${kind}`, `models/vehicles/${kind}.glb`];
  fs.writeFileSync(path.join(OUT_DIR, file), glb);
  entries.set(id, { id, file, kind: 'boat', bytes: glb.length, bounds: { min: round(lo), max: round(hi) }, triangles: counts[0], license: 'own-boats', scale: 1 });
  console.log(`${id} ${(glb.length / 1024).toFixed(0)} KB, ${counts.join('/')} triangles, ${round(lo)} to ${round(hi)}`);
  if (process.env.PARTS) for (const q of doc.getRoot().listMeshes()) console.log(`  ${q.getName()}: ${q.listPrimitives().map((r) => `${r.getMaterial().getName()} ${r.getIndices().getCount() / 3}`).join(', ')}`);
}
const list = [...entries.values()].sort((p, q) => (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
fs.writeFileSync(manifestFile, `{"version":1,"entries":[\n${list.map((e) => `  ${JSON.stringify(e)}`).join(',\n')}\n]}\n`);
writeLicenses(readSources(), list, path.join(ROOT, 'LICENSES-ASSETS.md'));
