#!/usr/bin/env node
// Packs the motorbikes built by build.py into src/assets and lists them in the manifest and LICENSES-ASSETS.md:
//   blender -b --factory-startup -P scripts/assets/bikes/build.py -- <raw dir> <kind,...>
//   node scripts/assets/bikes/add.mjs <raw dir> <kind,...>
// A file holds three levels of detail of four groups (body, steer in the steering head's frame, wheelF and wheelR about
// their axles): the left half (the game mirrors it) and what stands on one side or across the middle, a primitive a finish.
import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { compact, faced, join, quantized, skinLevel, weld } from '../cars/pack.mjs';
import { OUT_DIR, ROOT, readSources } from '../lib.mjs';
import { writeLicenses } from '../licenses.mjs';

/**
 * Per level: how far a simplified skin (error) and the loose pieces (loose) may lie from the full ones (m), and their normals' weight.
 * The pieces may fold over their hard edges (`Permissive`); a skin of several finishes may not, since they meet along such edges.
 * A piece marked `far` stands in the last level alone, as it is: a thin rod drawn thick enough to be seen from there.
 */
const LEVELS = [
  { error: 0.0009, normal: 0.014, loose: 0.0004, merge: {} },
  { error: 0.0022, normal: 0.010, loose: 0.0020, merge: {}, flags: ['ErrorAbsolute', 'Prune', 'Permissive'] },
  { error: 0.0130, normal: 0.03, loose: 0.0110, flags: ['ErrorAbsolute', 'Prune', 'Permissive'], merge: { gap: null, black: 'plastic', mesh: 'plastic', rubber: 'plastic', engine: 'plastic', graphite: 'plastic', steel: 'satin', chrome: 'satin', alloy: 'satin', titan: 'plastic', mirror: 'satin', glass: 'plastic' } },
];
/** The positions' range either side of the origin (m): 16 bits over it, in steps of 0.08 mm. */
const SPAN = 1.3;

function read(raw, kind) {
  const head = JSON.parse(fs.readFileSync(path.join(raw, `${kind}.json`), 'utf8'));
  const b = fs.readFileSync(path.join(raw, `${kind}.bin`));
  const bin = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const arr = (n) => {
    const [at, len, type] = head.arrays[n];
    return new (type === 'f' ? Float32Array : Uint32Array)(bin, at, len);
  };
  return {
    meta: head.meta,
    skins: head.skins.map((s) => ({ ...s, V: arr(`V${s.id}`), N: arr(`N${s.id}`), UV: arr(`UV${s.id}`), F: arr(`F${s.id}`), label: arr(`label${s.id}`) })),
    pieces: head.pieces.map((p) => ({ ...p, P: arr(`P${p.id}`), N: arr(`N${p.id}`), U: arr(`U${p.id}`) })),
  };
}

/** A skin's face, and its back a finish at a time (the finishes named `back:`), which is seen little and simplified more. */
function sides(s) {
  const part = (names) => {
    const on = [...s.label.keys()].filter((t) => names.includes(s.names[s.label[t]]));
    return { ...s, back: names[0].startsWith('back:'), names: s.names.map((n) => n.replace('back:', '')), F: Uint32Array.from(on.flatMap((t) => [s.F[t * 3], s.F[t * 3 + 1], s.F[t * 3 + 2]])), label: Uint32Array.from(on, (t) => s.label[t]) };
  };
  return [part(s.names.filter((n) => !n.startsWith('back:'))), ...s.names.filter((n) => n.startsWith('back:')).map((n) => part([n]))];
}

/** One level of the loose pieces, by finish. */
function piecesLevel(pieces, level, merge) {
  return pieces.map((p) => {
    const w = weld(p.P, p.N, p.U);
    const [index] = MeshoptSimplifier.simplifyWithAttributes(w.index, w.P, 3, w.N, 3, [0.004, 0.004, 0.004], null, 0, p.far ? 0.001 : level.loose, p.far ? ['ErrorAbsolute'] : level.flags ?? ['ErrorAbsolute']);
    return compact(merge[p.name] ?? p.name, index, w.P, w.N, w.U);
  });
}

async function packBike(raw, kind) {
  await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
  const bike = read(raw, kind);
  const doc = new Document();
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  const buffer = doc.createBuffer();
  const scene = doc.createScene(kind);
  const mats = new Map();
  const tris = [];
  LEVELS.forEach((base, k) => {
    let count = 0;
    for (const group of ['body', 'steer', 'wheelF', 'wheelR']) {
      // (The wheels are half of the middle level, and turn.)
      const rough = k === 1 && group.startsWith('wheel') ? 1.7 : 1;
      const level = { ...base, error: base.error * rough, loose: base.loose * rough };
      for (const side of ['half', 'whole']) {
        const mine = (q) => q.group === group && q.whole === (side === 'whole') && q.lod >= k && (!q.far || k === LEVELS.length - 1);
        const list = bike.skins.filter(mine).flatMap(sides).flatMap((s) => {
          // (Far off a shut line is panel.)
          const merge = { ...level.merge };
          if (merge.gap === null) merge.gap = merge[s.names[0]] ?? s.names[0];
          return skinLevel(s, { ...level, merge, flags: new Set(s.label).size > 1 ? ['ErrorAbsolute'] : level.flags, ...(s.back ? { error: level.error * 3, normal: level.normal / 20 } : {}) });
        });
        const merge = { ...level.merge, gap: level.merge.gap === null ? 'plastic' : 'gap' };
        list.push(...piecesLevel(bike.pieces.filter((q) => mine(q) && q.P.length > 0), level, merge));
        if (process.env.PARTS === String(k)) for (const g of list) if (g.index.length > 450) console.log(`    ${group}.${side} ${g.name} ${g.index.length / 3} at ${[0, 1, 2].map((c) => (g.P.reduce((a, v, i) => a + (i % 3 === c ? v : 0), 0) / (g.P.length / 3)).toFixed(2))}`);
        const names = [...new Set(list.map((g) => g.name))];
        if (names.length === 0) continue;
        const mesh = doc.createMesh(`L${k}.${group}.${side}`);
        for (const g of names.map((n) => faced(join(n, list.filter((q) => q.name === n))))) {
          if (g.index.length === 0) continue;
          if (!mats.has(g.name)) mats.set(g.name, doc.createMaterial(g.name));
          const prim = doc.createPrimitive().setMaterial(mats.get(g.name));
          prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(g.index).setBuffer(buffer));
          prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setNormalized(true).setArray(quantized(g.P, SPAN, 2)).setBuffer(buffer));
          prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setNormalized(true).setArray(quantized(g.N, 1, 64)).setBuffer(buffer));
          if (['head', 'tail', 'plate'].includes(g.name)) prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setNormalized(true).setArray(quantized(g.U, 1, 32)).setBuffer(buffer));
          mesh.addPrimitive(prim);
          count += (g.index.length / 3) * (side === 'half' ? 2 : 1);
        }
        scene.addChild(doc.createNode(mesh.getName()).setMesh(mesh).setScale([SPAN, SPAN, SPAN]));
      }
    }
    tris.push(count);
  });
  if (process.env.PARTS) {
    for (const q of doc.getRoot().listMeshes()) console.log(`  ${q.getName()}: ${q.listPrimitives().map((r) => `${r.getMaterial().getName()} ${r.getIndices().getCount() / 3}`).join(', ')}`);
  }
  const m = bike.meta;
  scene.setExtras({ lamps: m.lamps });
  scene.addChild(doc.createNode('wheelF').setTranslation([0, m.wheelR, m.frontZ]));
  scene.addChild(doc.createNode('wheelR').setTranslation([0, m.wheelR, m.rearZ]));
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  // The bike's extent with its bars straight.
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const [c, s] = [Math.cos(-m.rake), Math.sin(-m.rake)];
  for (const q of [...bike.skins, ...bike.pieces]) {
    const P = q.V ?? q.P;
    for (let i = 0; i < P.length; i += 3) {
      let [x, y, z] = [P[i], P[i + 1], P[i + 2]];
      if (q.group === 'steer') [y, z] = [m.headY + c * y - s * z, m.headZ + s * y + c * z];
      else if (q.group === 'wheelF') [y, z] = [y + m.wheelR, z + m.frontZ];
      else if (q.group === 'wheelR') [y, z] = [y + m.wheelR, z + m.rearZ];
      for (const v of q.whole ? [x] : [x, -x]) [v, y, z].forEach((e, a) => ((lo[a] = Math.min(lo[a], e)), (hi[a] = Math.max(hi[a], e))));
    }
  }
  const round = (a) => a.map((v) => +v.toFixed(3));
  return { glb: Buffer.from(await io.writeBinary(doc)), tris, meta: m, bounds: { min: round(lo), max: round(hi) } };
}

const [raw, kinds] = process.argv.slice(2);
const manifestFile = path.join(OUT_DIR, 'manifest.json');
const entries = new Map(JSON.parse(fs.readFileSync(manifestFile, 'utf8')).entries.map((e) => [e.id, e]));
for (const kind of kinds.split(',')) {
  const { glb, tris, meta, bounds } = await packBike(raw, kind);
  const file = `models/vehicles/bike_${kind}.glb`;
  fs.writeFileSync(path.join(OUT_DIR, file), glb);
  entries.set(`veh.bike.${kind}`, {
    id: `veh.bike.${kind}`, file, kind: 'bike', bytes: glb.length, bounds, triangles: tris[0], license: 'own-bikes', spec: kind, scale: 1,
    wheelNodes: { front: 'wheelF', rear: 'wheelR' }, sockets: { wheelF: [0, meta.wheelR, meta.frontZ], wheelR: [0, meta.wheelR, meta.rearZ] }, wheelRadius: meta.wheelR,
  });
  console.log(`veh.bike.${kind} ${(glb.length / 1024).toFixed(0)} KB, triangles ${tris.join(' / ')}`);
}
const list = [...entries.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
fs.writeFileSync(manifestFile, `{"version":1,"entries":[\n${list.map((e) => `  ${JSON.stringify(e)}`).join(',\n')}\n]}\n`);
writeLicenses(readSources(), list, path.join(ROOT, 'LICENSES-ASSETS.md'));
