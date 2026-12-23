#!/usr/bin/env node
// Packs the helicopter built by build.py into src/assets and lists it in the manifest and LICENSES-ASSETS.md:
//   blender -b --factory-startup -P scripts/assets/heli/build.py -- <raw dir>
//   node scripts/assets/heli/add.mjs <raw dir>
// One level of three groups (body, rotor and tailRotor about their hubs): the left half (the game mirrors it) and what
// stands across the middle, a primitive a finish. It is never nearer than a few storeys up, and never many at once.
import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { compact, faced, join, quantized, skinLevel, weld } from '../cars/pack.mjs';
import { OUT_DIR, ROOT, readSources } from '../lib.mjs';
import { writeLicenses } from '../licenses.mjs';

/** The positions' range either side of a group's origin (m). */
const SPAN = 8;
const LEVEL = { error: 0.0035, normal: 0.05, merge: {} };
const ID = 'air.helicopter';
const FILE = 'models/vehicles/helicopter.glb';

await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
const raw = process.argv[2];
const head = JSON.parse(fs.readFileSync(path.join(raw, 'heli.json'), 'utf8'));
const b = fs.readFileSync(path.join(raw, 'heli.bin'));
const bin = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const arr = (n) => {
  const [at, len, type] = head.arrays[n];
  return new (type === 'f' ? Float32Array : Uint32Array)(bin, at, len);
};

const doc = new Document();
doc.createExtension(KHRMeshQuantization).setRequired(true);
const buffer = doc.createBuffer();
const scene = doc.createScene('helicopter');
const mats = new Map();
const lo = [Infinity, Infinity, Infinity];
const hi = [-Infinity, -Infinity, -Infinity];
let count = 0;
for (const group of ['body', 'rotor', 'tailRotor']) {
  const at = group === 'body' ? [0, 0, 0] : group === 'rotor' ? head.meta.hub : head.meta.tail;
  for (const side of ['half', 'whole']) {
    const list = head.skins.filter((s) => s.group === group && side === 'half').flatMap((s) => skinLevel({ names: s.names, V: arr(`V${s.id}`), N: arr(`N${s.id}`), UV: arr(`UV${s.id}`), F: arr(`F${s.id}`), label: arr(`label${s.id}`) }, LEVEL));
    for (const p of head.pieces.filter((q) => q.group === group && q.whole === (side === 'whole'))) {
      const w = weld(arr(`P${p.id}`), arr(`N${p.id}`), arr(`U${p.id}`));
      const [index] = p.name === 'livery' ? [w.index] : MeshoptSimplifier.simplifyWithAttributes(w.index, w.P, 3, w.N, 3, [0.01, 0.01, 0.01], null, 0, 0.0015, ['ErrorAbsolute']);
      list.push(compact(p.name, index, w.P, w.N, w.U));
    }
    if (list.length === 0) continue;
    const mesh = doc.createMesh(`${group}.${side}`);
    for (const g of [...new Set(list.map((q) => q.name))].map((n) => faced(join(n, list.filter((q) => q.name === n))))) {
      if (!mats.has(g.name)) mats.set(g.name, doc.createMaterial(g.name));
      const prim = doc.createPrimitive().setMaterial(mats.get(g.name));
      prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(g.index).setBuffer(buffer));
      prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setNormalized(true).setArray(quantized(g.P, SPAN, 2)).setBuffer(buffer));
      prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setNormalized(true).setArray(quantized(g.N, 1, 64)).setBuffer(buffer));
      if (g.name === 'livery') prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setNormalized(true).setArray(quantized(g.U, 1, 32)).setBuffer(buffer));
      mesh.addPrimitive(prim);
      count += (g.index.length / 3) * (side === 'half' ? 2 : 1);
      for (let i = 0; i < g.P.length; i++) {
        const [k, v] = [i % 3, g.P[i] + at[i % 3]];
        lo[k] = Math.min(lo[k], side === 'half' && k === 0 ? -v : v);
        hi[k] = Math.max(hi[k], v);
      }
    }
    scene.addChild(doc.createNode(mesh.getName()).setMesh(mesh).setScale([SPAN, SPAN, SPAN]));
  }
}
scene.setExtras({ hub: head.meta.hub, tail: head.meta.tail });
await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const glb = Buffer.from(await io.writeBinary(doc));
fs.writeFileSync(path.join(OUT_DIR, FILE), glb);

const manifestFile = path.join(OUT_DIR, 'manifest.json');
const entries = new Map(JSON.parse(fs.readFileSync(manifestFile, 'utf8')).entries.map((e) => [e.id, e]));
const round = (a) => a.map((v) => +v.toFixed(3));
entries.set(ID, { id: ID, file: FILE, kind: 'prop', bytes: glb.length, bounds: { min: round(lo), max: round(hi) }, triangles: count, license: 'own-helicopter', scale: 1 });
const list = [...entries.values()].sort((p, q) => (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
fs.writeFileSync(manifestFile, `{"version":1,"entries":[\n${list.map((e) => `  ${JSON.stringify(e)}`).join(',\n')}\n]}\n`);
writeLicenses(readSources(), list, path.join(ROOT, 'LICENSES-ASSETS.md'));
console.log(`${ID} ${(glb.length / 1024).toFixed(0)} KB, ${count} triangles`);
if (process.env.PARTS) for (const q of doc.getRoot().listMeshes()) console.log(`  ${q.getName()}: ${q.listPrimitives().map((r) => `${r.getMaterial().getName()} ${r.getIndices().getCount() / 3}`).join(', ')}`);
